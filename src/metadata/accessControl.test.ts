import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canManageTargetUser,
  canPerformObjectAction,
  getAssignableProfiles,
  getAssignableRoles,
  getUserCapabilities,
  resolveConvertedOpportunityOwner,
} from './accessControl';
import { SEED_USERS } from '../data/seedData';
import { DEFAULT_PERMISSION_SETS, DEFAULT_PROFILES, DEFAULT_ROLES } from './userManagement';

const superAdmin = SEED_USERS.find(u => u.id === 'usr-1')!;
const admin = SEED_USERS.find(u => u.id === 'usr-2')!;
const counsellor = SEED_USERS.find(u => u.id === 'usr-3')!;
const salesExec = SEED_USERS.find(u => u.id === 'usr-4')!;

test('SEED_USERS roster contains complete tester sets for all 4 core roles (10 active users including 4 Counsellors distributed across 2 queues)', () => {
  assert.equal(SEED_USERS.length, 10);
  assert.equal(superAdmin.UserRoleName, 'Super Admin');
  assert.equal(admin.UserRoleName, 'Admin');
  assert.equal(counsellor.UserRoleName, 'Counsellor');
  assert.equal(salesExec.UserRoleName, 'Sales Executive');
  assert.equal(SEED_USERS.filter(u => u.UserRoleName === 'Super Admin').length, 2);
  assert.equal(SEED_USERS.filter(u => u.UserRoleName === 'Admin').length, 2);
  assert.equal(SEED_USERS.filter(u => u.UserRoleName === 'Counsellor').length, 4);
  assert.equal(SEED_USERS.filter(u => u.UserRoleName === 'Sales Executive').length, 2);

  const superAdmin2 = SEED_USERS.find(u => u.id === 'usr-10')!;
  const admin2 = SEED_USERS.find(u => u.id === 'usr-11')!;
  const salesExec2 = SEED_USERS.find(u => u.id === 'usr-12')!;
  assert.equal(getUserCapabilities(superAdmin2, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canAccessSetup, true);
  assert.equal(getUserCapabilities(admin2, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canManageQueuesSLA, true);
  assert.equal(getUserCapabilities(admin2, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canAccessSetup, false);
  assert.deepEqual(getUserCapabilities(salesExec2, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).allowedTabs, ['Home', 'Leads']);
  assert.equal(getUserCapabilities(admin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canManageQueuesSLA, true);
  assert.equal(getUserCapabilities(counsellor, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canManageQueuesSLA, false);
});

test('Super Admin has full unrestricted access across all tabs, objects, Referrals, and Setup', () => {
  const caps = getUserCapabilities(superAdmin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  assert.equal(caps.roleCategory, 'Super Admin');
  assert.equal(caps.canManageUsers, true);
  assert.equal(caps.canAccessSetup, true);
  assert.equal(caps.canViewModule('Users'), true);
  assert.equal(caps.canViewModule('Setup'), true);
  assert.equal(caps.canManageReferrals, true);
  assert.equal(caps.canManageWhatsAppAdmin, true);
  assert.equal(caps.canConvertLead, true);
  assert.equal(caps.canBulkImportLeads, true);
  assert.equal(caps.canCreateCustomReports, true);
  assert.equal(caps.canExportCSV, true);
  assert.deepEqual(caps.allowedAppModes, ['Sales', 'Marketing', 'Referrals', 'Administration']);

  for (const obj of ['Lead', 'Contact', 'Account', 'Opportunity', 'Campaign', 'Task', 'Referrer', 'Course']) {
    assert.equal(caps.canCreateObject(obj), true);
    assert.equal(caps.canReadObject(obj), true);
    assert.equal(caps.canEditObject(obj), true);
    assert.equal(caps.canDeleteObject(obj), true);
    assert.equal(caps.isObjectReadOnly(obj), false);
  }
});

test('Admin has full operational CRM & Analytics access while hiding Setup and Referrals', () => {
  const caps = getUserCapabilities(admin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  assert.equal(caps.roleCategory, 'Admin');
  assert.equal(caps.canManageUsers, true);
  assert.equal(caps.canAccessSetup, false);
  assert.equal(caps.canManageReferrals, false);
  assert.equal(caps.canViewModule('Users'), true);
  assert.equal(caps.canViewModule('Setup'), false);
  assert.equal(caps.canViewModule('Referrals'), false);
  assert.equal(caps.canViewModule('Leads'), true);
  assert.equal(caps.canViewModule('Campaigns'), true);
  assert.equal(caps.canViewModule('Opportunities'), true);
  assert.equal(caps.canViewModule('Contacts'), true);
  assert.equal(caps.canViewModule('Accounts'), true);
  assert.equal(caps.canViewModule('Reports'), true);
  assert.equal(caps.canViewModule('Dashboards'), true);
  assert.equal(caps.canViewModule('Courses'), true);
  assert.equal(caps.canViewModule('Tasks'), true);
  assert.equal(caps.canViewModule('Messages'), true);
  assert.equal(caps.canManageWhatsAppAdmin, true);
  assert.equal(caps.canConvertLead, true);
  assert.equal(caps.canExportCSV, true);
  assert.deepEqual(caps.allowedAppModes, ['Sales', 'Marketing', 'Administration']);
  assert.equal(caps.canReadObject('Referrer'), false);
  assert.equal(caps.canEditObject('Opportunity'), true);
});

test('Counsellor can C/R/E Contacts, Accounts, Leads (+ Convert), Tasks & WhatsApp, with Read-Only Opportunity lock', () => {
  const caps = getUserCapabilities(counsellor, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  assert.equal(caps.roleCategory, 'Counsellor');
  assert.equal(caps.canAccessSetup, false);
  assert.equal(caps.canManageReferrals, false);
  assert.equal(caps.canManageWhatsAppAdmin, false);
  assert.equal(caps.canSendWhatsApp, true);
  assert.equal(caps.canConvertLead, true);
  assert.equal(caps.canBulkImportLeads, false);
  assert.equal(caps.canExportCSV, false);

  // Module visibility
  assert.equal(caps.canViewModule('Home'), true);
  assert.equal(caps.canViewModule('Leads'), true);
  assert.equal(caps.canViewModule('Contacts'), true);
  assert.equal(caps.canViewModule('Accounts'), true);
  assert.equal(caps.canViewModule('Opportunities'), true);
  assert.equal(caps.canViewModule('Tasks'), true);
  assert.equal(caps.canViewModule('Messages'), true);

  assert.equal(caps.canViewModule('Campaigns'), false);
  assert.equal(caps.canViewModule('Referrals'), false);
  assert.equal(caps.canViewModule('Reports'), false);
  assert.equal(caps.canViewModule('Dashboards'), false);
  assert.equal(caps.canViewModule('Courses'), false);
  assert.equal(caps.canViewModule('Users'), false);
  assert.equal(caps.canViewModule('Setup'), false);
  assert.equal(caps.canManageUsers, false);

  // Opportunity is strictly Read-Only
  assert.equal(caps.canReadObject('Opportunity'), true);
  assert.equal(caps.canCreateObject('Opportunity'), false);
  assert.equal(caps.canEditObject('Opportunity'), false);
  assert.equal(caps.canDeleteObject('Opportunity'), false);
  assert.equal(caps.isObjectReadOnly('Opportunity'), true);

  // Quick Create omits Opportunity, Campaign, Referrer
  assert.deepEqual(caps.quickCreateObjects, ['Lead', 'Contact', 'Account', 'Task']);
  assert.deepEqual(caps.allowedAppModes, ['Sales']);
});

test('Sales Executive strictly has access ONLY to Leads (C/R/E Leads, zero non-Lead access or Lead Conversion)', () => {
  const caps = getUserCapabilities(salesExec, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  assert.equal(caps.roleCategory, 'Sales Executive');
  assert.equal(caps.canAccessSetup, false);
  assert.equal(caps.canManageReferrals, false);
  assert.equal(caps.canManageWhatsAppAdmin, false);
  assert.equal(caps.canSendWhatsApp, false);
  assert.equal(caps.canConvertLead, false);
  assert.equal(caps.canExportCSV, false);

  assert.deepEqual(caps.allowedTabs, ['Home', 'Leads']);
  assert.deepEqual(caps.quickCreateObjects, ['Lead']);
  assert.deepEqual(caps.allowedAppModes, ['Sales']);

  assert.equal(caps.canViewModule('Home'), true);
  assert.equal(caps.canViewModule('Leads'), true);
  assert.equal(caps.canViewModule('Contacts'), false);
  assert.equal(caps.canViewModule('Accounts'), false);
  assert.equal(caps.canViewModule('Opportunities'), false);
  assert.equal(caps.canViewModule('Tasks'), false);
  assert.equal(caps.canViewModule('Messages'), false);
  assert.equal(caps.canViewModule('Courses'), false);
  assert.equal(caps.canViewModule('Campaigns'), false);
  assert.equal(caps.canViewModule('Reports'), false);
  assert.equal(caps.canViewModule('Dashboards'), false);
  assert.equal(caps.canViewModule('Referrals'), false);
  assert.equal(caps.canViewModule('Users'), false);
  assert.equal(caps.canViewModule('Setup'), false);
  assert.equal(caps.canManageUsers, false);

  // Leads Create/Read/Edit only (no Delete, no Convert)
  assert.equal(caps.canCreateObject('Lead'), true);
  assert.equal(caps.canReadObject('Lead'), true);
  assert.equal(caps.canEditObject('Lead'), true);
  assert.equal(caps.canDeleteObject('Lead'), false);

  // Zero access to all non-Lead objects
  for (const obj of ['Contact', 'Account', 'Opportunity', 'Campaign', 'Task', 'Referrer', 'Course']) {
    assert.equal(caps.canReadObject(obj), false);
    assert.equal(caps.canCreateObject(obj), false);
    assert.equal(caps.canEditObject(obj), false);
    assert.equal(caps.canDeleteObject(obj), false);
  }
});

test('resolveConvertedOpportunityOwner hands off Counsellor-converted Opportunities directly to Admin (Priya Sundaram)', () => {
  const handoff = resolveConvertedOpportunityOwner(
    counsellor,
    SEED_USERS,
    DEFAULT_PROFILES,
    DEFAULT_PERMISSION_SETS
  );
  assert.equal(handoff.ownerId, 'usr-2');
  assert.equal(handoff.ownerName, 'Priya Sundaram');
  assert.equal(handoff.handedOff, true);

  const adminOwn = resolveConvertedOpportunityOwner(
    admin,
    SEED_USERS,
    DEFAULT_PROFILES,
    DEFAULT_PERMISSION_SETS
  );
  assert.equal(adminOwn.ownerId, 'usr-2');
  assert.equal(adminOwn.handedOff, false);
});

test('canPerformObjectAction blocks all actions when user is frozen or inactive', () => {
  const frozenAdmin = { ...superAdmin, IsFrozen: true };
  assert.equal(canPerformObjectAction(frozenAdmin, 'Lead', 'read', DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), false);
  assert.equal(canPerformObjectAction(frozenAdmin, 'Opportunity', 'edit', DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), false);
});

test('Admin manages Admin, Counsellor, and Sales Executive only while Super Admin manages all 4 roles', () => {
  // Super Admin can manage everyone and assign any role/profile
  assert.equal(canManageTargetUser(superAdmin, superAdmin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), true);
  assert.equal(canManageTargetUser(superAdmin, admin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), true);
  assert.equal(canManageTargetUser(superAdmin, counsellor, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), true);
  assert.equal(canManageTargetUser(superAdmin, salesExec, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), true);
  assert.deepEqual(
    getAssignableRoles(superAdmin, DEFAULT_ROLES, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).map(r => r.Name),
    ['Super Admin', 'Admin', 'Counsellor', 'Sales Executive']
  );

  // Admin can manage Admin, Counsellor, Sales Executive — never Super Admin
  assert.equal(canManageTargetUser(admin, superAdmin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), false);
  assert.equal(canManageTargetUser(admin, { roleName: 'Super Admin' }, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), false);
  assert.equal(canManageTargetUser(admin, { profileName: 'System Administrator' }, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), false);
  assert.equal(canManageTargetUser(admin, admin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), true);
  assert.equal(canManageTargetUser(admin, counsellor, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), true);
  assert.equal(canManageTargetUser(admin, salesExec, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), true);
  assert.deepEqual(
    getAssignableRoles(admin, DEFAULT_ROLES, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).map(r => r.Name),
    ['Admin', 'Counsellor', 'Sales Executive']
  );
  assert.deepEqual(
    getAssignableProfiles(admin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).map(p => p.Name),
    ['Operations Admin', 'Admissions Counsellor', 'Sales Executive']
  );

  // Counsellor & Sales Executive cannot manage any user
  assert.equal(canManageTargetUser(counsellor, salesExec, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), false);
  assert.equal(canManageTargetUser(salesExec, salesExec, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), false);
  assert.deepEqual(getAssignableRoles(counsellor, DEFAULT_ROLES, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS), []);
});

test('Firestore DB tab is available to Super Admin and Admin only, never Counsellor or Sales Executive', () => {
  assert.equal(getUserCapabilities(superAdmin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canViewModule('Firestore'), true);
  assert.equal(getUserCapabilities(admin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canViewModule('Firestore'), true);
  assert.equal(getUserCapabilities(counsellor, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canViewModule('Firestore'), false);
  assert.equal(getUserCapabilities(salesExec, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS).canViewModule('Firestore'), false);
});
