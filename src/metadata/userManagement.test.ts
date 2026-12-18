import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PERMISSION_SETS,
  DEFAULT_PROFILES,
  DEFAULT_ROLES,
  buildRoleHierarchyTree,
  computeSalesforceUserFields,
  deriveUserAlias,
  formatPasswordOnboardingMessage,
  generateTemporaryPassword,
  getDefaultProfileForRole,
  getEffectiveUserPermissions,
  isPendingVerificationUser,
  isSuperAdminUser,
  validateUserInput,
} from './userManagement';
import { repository } from '../data/dataLayer';
import { SEED_USERS } from '../data/seedData';

test('deriveUserAlias follows Salesforce 8-character alias convention', () => {
  assert.equal(deriveUserAlias('Rajesh', 'Sharma'), 'rshar');
  assert.equal(deriveUserAlias('Meenakshi', 'Sundaramoorthy'), 'msund');
});

test('computeSalesforceUserFields populates Salesforce User fields and strips any license fields', () => {
  const mgr = computeSalesforceUserFields({
    id: 'usr-2',
    FirstName: 'Priya',
    LastName: 'Sundaram',
    Email: 'priya.s@svprofessionals.in',
    Phone: '+91 98401 22334',
    role: 'Admin',
    profile: 'Operations Admin',
  });

  const user = computeSalesforceUserFields(
    {
      id: 'usr-9',
      name: 'Ritu Nair',
      email: 'ritu.nair@svprofessionals.in',
      phone: '+91 98201 55112',
      role: 'Counsellor',
      profile: 'Admissions Counsellor',
      ManagerId: 'usr-2',
      UserLicense: 'Salesforce',
      licenseType: 'Enterprise',
    },
    [mgr]
  );

  assert.equal(user.FirstName, 'Ritu');
  assert.equal(user.LastName, 'Nair');
  assert.equal(user.Name, 'Ritu Nair');
  assert.equal(user.Alias, 'rnair');
  assert.equal(user.Username, 'ritu.nair@svprofessionals.in');
  assert.equal(user.ManagerName, 'Priya Sundaram');
  assert.equal(user.TimeZoneSidKey, 'Asia/Kolkata');
  assert.equal(user.LocaleSidKey, 'en_IN');
  assert.equal(user.IsActive, true);
  assert.equal(user.IsFrozen, false);
  assert.equal('UserLicense' in user, false);
  assert.equal('licenseType' in user, false);
});

test('validateUserInput rejects duplicate usernames, invalid Indian phones, and circular manager chains', () => {
  const u1 = computeSalesforceUserFields({
    id: 'usr-1',
    FirstName: 'Rajesh',
    LastName: 'Sharma',
    Email: 'rajesh@svprofessionals.in',
    Username: 'rajesh@svprofessionals.in',
    Phone: '+91 98200 11223',
  });
  const u2 = computeSalesforceUserFields(
    {
      id: 'usr-2',
      FirstName: 'Priya',
      LastName: 'Sundaram',
      Email: 'priya@svprofessionals.in',
      Username: 'priya@svprofessionals.in',
      ManagerId: 'usr-1',
    },
    [u1]
  );

  const dup = validateUserInput(
    {
      FirstName: 'Test',
      LastName: 'User',
      Email: 'test@svprofessionals.in',
      Username: 'PRIYA@svprofessionals.in',
      Phone: '+91 98201 11223',
    },
    [u1, u2]
  );
  assert.equal(dup.valid, false);
  assert.ok(dup.errors.some(e => e.includes('already in use')));

  const dupEmail = validateUserInput(
    {
      FirstName: 'Test',
      LastName: 'User',
      Email: 'PRIYA@svprofessionals.in',
      Username: 'priya.alt@svprofessionals.in',
      Phone: '+91 98201 11223',
    },
    [u1, u2]
  );
  assert.equal(dupEmail.valid, false);
  assert.ok(dupEmail.errors.some(e => e.includes('already registered')));

  const badPhone = validateUserInput(
    {
      FirstName: 'Test',
      LastName: 'User',
      Email: 'test@svprofessionals.in',
      Phone: '12345',
    },
    [u1, u2]
  );
  assert.equal(badPhone.valid, false);
  assert.ok(badPhone.errors.some(e => e.includes('+91')));

  const circular = validateUserInput(
    {
      FirstName: 'Rajesh',
      LastName: 'Sharma',
      Email: 'rajesh@svprofessionals.in',
      Username: 'rajesh@svprofessionals.in',
      ManagerId: 'usr-2',
    },
    [u1, u2],
    'usr-1'
  );
  assert.equal(circular.valid, false);
  assert.ok(circular.errors.some(e => e.includes('Circular')));
});

test('getEffectiveUserPermissions enforces Counsellor Read-Only Opportunity and respects Active/Frozen flags', () => {
  const counsellor = computeSalesforceUserFields({
    id: 'usr-3',
    FirstName: 'Amitabh',
    LastName: 'Verma',
    Email: 'amitabh@svprofessionals.in',
    UserRoleName: 'Counsellor',
    ProfileName: 'Admissions Counsellor',
    PermissionSetIds: ['pset-reports-analytics'],
    IsActive: true,
    IsFrozen: false,
  });

  const perms = getEffectiveUserPermissions(counsellor, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  assert.equal(perms.canLogin, true);
  assert.equal(perms.objectPermissions.Lead.create, true);
  assert.equal(perms.objectPermissions.Lead.edit, true);
  assert.equal(perms.objectPermissions.Lead.delete, false);
  assert.equal(perms.objectPermissions.Opportunity.read, true);
  assert.equal(perms.objectPermissions.Opportunity.create, false);
  assert.equal(perms.objectPermissions.Opportunity.edit, false);
  assert.equal(perms.objectPermissions.Opportunity.delete, false);
  assert.equal(perms.systemPermissions.ExportReports, true);

  const frozenUser = { ...counsellor, IsFrozen: true };
  assert.equal(
    getEffectiveUserPermissions(frozenUser, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canLogin,
    false
  );
});

test('buildRoleHierarchyTree constructs 4-role parent-child hierarchy with assigned users', () => {
  const superAdmin = computeSalesforceUserFields({
    id: 'usr-1',
    FirstName: 'Rajesh',
    LastName: 'Sharma',
    Email: 'rajesh@svprofessionals.in',
    UserRoleName: 'Super Admin',
  });
  const opsAdmin = computeSalesforceUserFields({
    id: 'usr-2',
    FirstName: 'Priya',
    LastName: 'Sundaram',
    Email: 'priya@svprofessionals.in',
    UserRoleName: 'Admin',
  });

  const tree = buildRoleHierarchyTree(DEFAULT_ROLES, [superAdmin, opsAdmin]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].role.Name, 'Super Admin');
  assert.equal(tree[0].users.length, 1);
  const adminNode = tree[0].children.find(c => c.role.Name === 'Admin');
  assert.ok(adminNode);
  assert.equal(adminNode.users[0].Name, 'Priya Sundaram');
});

test('getDefaultProfileForRole pairs all 4 standard roles and isSuperAdminUser detects Super Admin accurately', () => {
  assert.equal(getDefaultProfileForRole('Super Admin'), 'System Administrator');
  assert.equal(getDefaultProfileForRole('Admin'), 'Operations Admin');
  assert.equal(getDefaultProfileForRole('Counsellor'), 'Admissions Counsellor');
  assert.equal(getDefaultProfileForRole('Sales Executive'), 'Sales Executive');
  assert.equal(isSuperAdminUser({ roleName: 'Super Admin' }), true);
  assert.equal(isSuperAdminUser({ profileName: 'System Administrator' }), true);
  assert.equal(isSuperAdminUser({ roleName: 'Admin', profileName: 'Operations Admin' }), false);
});

test('generateTemporaryPassword produces strong randomized passwords and clean onboarding text', () => {
  const pw1 = generateTemporaryPassword(12);
  const pw2 = generateTemporaryPassword(12);
  assert.equal(pw1.length, 12);
  assert.ok(/[A-Z]/.test(pw1), 'contains uppercase');
  assert.ok(/[a-z]/.test(pw1), 'contains lowercase');
  assert.ok(/[0-9]/.test(pw1), 'contains digit');
  assert.ok(/[!@#$%&*?]/.test(pw1), 'contains symbol');
  assert.notEqual(pw1, pw2);

  const msg = formatPasswordOnboardingMessage(
    { Name: 'Karthik Reddy', Username: 'karthik.r@svprofessionals.in', UserRoleName: 'Sales Executive' },
    pw1,
    true
  );
  assert.ok(msg.includes('Karthik Reddy'));
  assert.ok(msg.includes(pw1));
  assert.ok(msg.includes('profile menu'));

  const directMsg = formatPasswordOnboardingMessage(
    { Name: 'Karthik Reddy', Username: 'karthik.r@svprofessionals.in', UserRoleName: 'Sales Executive' },
    pw1
  );
  assert.ok(directMsg.includes('Here are your SV CRM login credentials'));
  assert.equal(directMsg.includes('Action Required'), false);
});

test('isPendingVerificationUser identifies pending verification and reset-pending records accurately', () => {
  assert.equal(isPendingVerificationUser({ PasswordResetRequired: true }), true);
  assert.equal(isPendingVerificationUser({ verificationStatus: 'Pending Verification' }), true);
  assert.equal(isPendingVerificationUser({ status: 'Pending' }), true);
  assert.equal(isPendingVerificationUser({ PasswordResetRequired: false, IsActive: true }), false);
});

test('repository enforces Admin vs Super Admin boundaries, personal handover resets, and pending user removal', () => {
  repository.resetToSeedData();

  const superAdmin = SEED_USERS.find(u => u.id === 'usr-1')!;
  const opsAdmin = SEED_USERS.find(u => u.id === 'usr-2')!;
  const salesExec = SEED_USERS.find(u => u.id === 'usr-4')!;

  // Admin can create a Sales Executive user
  const created = repository.createUser(
    {
      FirstName: 'Meera',
      LastName: 'Kulkarni',
      Email: 'meera.k@svprofessionals.in',
      Phone: '+91 98201 77889',
      UserRoleName: 'Sales Executive',
      ProfileName: 'Sales Executive',
    },
    opsAdmin
  );
  assert.equal(created.UserRoleName, 'Sales Executive');

  // Admin cannot create, edit, reset password, or delete Super Admin
  assert.throws(
    () =>
      repository.createUser(
        {
          FirstName: 'Fake',
          LastName: 'Root',
          Email: 'fake.root@svprofessionals.in',
          UserRoleName: 'Super Admin',
          ProfileName: 'System Administrator',
        },
        opsAdmin
      ),
    /Access Denied/
  );
  assert.throws(() => repository.resetUserPassword(superAdmin.id, opsAdmin), /Access Denied/);
  assert.throws(() => repository.deleteUser(superAdmin.id, opsAdmin), /Access Denied/);
  assert.throws(() => repository.deleteUser(opsAdmin.id, opsAdmin), /cannot remove your own/);
  assert.throws(
    () => repository.updateUser(salesExec.id, { UserRoleName: 'Super Admin' }, opsAdmin),
    /Access Denied/
  );

  // Admin logs personal password handover without flagging Reset Pending by default
  const res = repository.resetUserPassword(salesExec.id, opsAdmin);
  assert.equal(res.success, true);
  assert.equal(res.user?.PasswordResetRequired, false);
  assert.equal(res.user?.LastPasswordResetBy, opsAdmin.Name);

  const auditEntry = repository
    .getAuditLogs()
    .find(l => l.objectType === 'User' && l.recordId === salesExec.id && l.action === 'PASSWORD_RESET');
  assert.ok(auditEntry);
  assert.ok(auditEntry.newValue?.includes('personal handover'));

  // Purge removes users flagged in pending verification status without touching active non-pending users
  const pendingUser = repository.createUser(
    {
      FirstName: 'Pending',
      LastName: 'Staff',
      Email: 'pending.staff@svprofessionals.in',
      Phone: '+91 98201 88990',
      UserRoleName: 'Counsellor',
      ProfileName: 'Admissions Counsellor',
      PasswordResetRequired: true,
    },
    opsAdmin
  );
  const purged = repository.purgePendingVerificationUsers(opsAdmin);
  assert.equal(purged.some(u => u.id === pendingUser.id), true);
  assert.equal(repository.getUserById(pendingUser.id), undefined);

  // Admin can remove a non-Super-Admin user explicitly
  const deleted = repository.deleteUser(created.id, opsAdmin);
  assert.equal(deleted.deleted, true);
  assert.equal(repository.getUserById(created.id), undefined);

  // Super Admin can still manage Admin & Super Admin accounts
  const superReset = repository.resetUserPassword(opsAdmin.id, superAdmin);
  assert.equal(superReset.success, true);
  assert.equal(superReset.user?.PasswordResetRequired, false);

  repository.resetToSeedData();
});
