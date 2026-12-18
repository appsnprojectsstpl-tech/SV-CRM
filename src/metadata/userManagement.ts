/**
 * SV CRM - Standard Salesforce User Management, Roles, Profiles & Permission Sets
 * 4-User RBAC Architecture: Super Admin, Admin, Counsellor, Sales Executive (No License Required).
 */

import {
  ObjectPermission,
  PermissionSetDefinition,
  ProfileDefinition,
  RoleDefinition,
  User,
} from '../types/crm';

export const USER_MANAGED_OBJECTS = [
  'Lead',
  'Contact',
  'Account',
  'Opportunity',
  'Campaign',
  'Task',
  'Referrer',
  'Course',
] as const;

export const SALESFORCE_USER_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'America/New_York',
];

export const SALESFORCE_USER_LOCALES = [
  'en_IN',
  'en_US',
  'en_GB',
];

export const SALESFORCE_USER_LANGUAGES = [
  'en_US',
  'en_GB',
  'hi',
];

export const DEFAULT_ROLES: RoleDefinition[] = [
  {
    id: 'role-super-admin',
    Name: 'Super Admin',
    DeveloperName: 'SV_Super_Admin',
    OpportunityAccessForAccountOwner: 'Edit',
    Description: 'Unrestricted access across the complete SV CRM platform, Referrals, and Setup Console.',
  },
  {
    id: 'role-admin',
    Name: 'Admin',
    DeveloperName: 'SV_Operations_Admin',
    ParentRoleId: 'role-super-admin',
    OpportunityAccessForAccountOwner: 'Edit',
    Description: 'Full operational access to Leads, Campaigns, Opportunities, Contacts, Accounts, Reports, Dashboards, Courses, Tasks & WhatsApp.',
  },
  {
    id: 'role-counsellor',
    Name: 'Counsellor',
    DeveloperName: 'SV_Counsellor',
    ParentRoleId: 'role-admin',
    OpportunityAccessForAccountOwner: 'Read',
    Description: 'Counsels assigned Leads via Phone & WhatsApp, completes Basic Verification & Comments, confirms Demo & converts to Opportunity; Read-Only access to Opportunities.',
  },
  {
    id: 'role-sales-exec',
    Name: 'Sales Executive',
    DeveloperName: 'SV_Sales_Executive',
    ParentRoleId: 'role-admin',
    OpportunityAccessForAccountOwner: 'None',
    Description: 'Leads-only intake & qualification access; zero access to Contacts, Accounts, Opportunities, Campaigns, Tasks, WhatsApp, Courses, Reports, Referrals, or Setup.',
  },
];

function fullAccess(objectKey: string): ObjectPermission {
  return {
    objectKey,
    create: true,
    read: true,
    edit: true,
    delete: true,
    viewAll: true,
    modifyAll: true,
  };
}

function creAccess(objectKey: string): ObjectPermission {
  return {
    objectKey,
    create: true,
    read: true,
    edit: true,
    delete: false,
    viewAll: true,
    modifyAll: false,
  };
}

function reAccess(objectKey: string): ObjectPermission {
  return {
    objectKey,
    create: false,
    read: true,
    edit: true,
    delete: false,
    viewAll: true,
    modifyAll: false,
  };
}

function readOnlyAccess(objectKey: string): ObjectPermission {
  return {
    objectKey,
    create: false,
    read: true,
    edit: false,
    delete: false,
    viewAll: true,
    modifyAll: false,
  };
}

function noAccess(objectKey: string): ObjectPermission {
  return {
    objectKey,
    create: false,
    read: false,
    edit: false,
    delete: false,
    viewAll: false,
    modifyAll: false,
  };
}

export const DEFAULT_PROFILES: ProfileDefinition[] = [
  {
    id: 'prof-sysadmin',
    Name: 'System Administrator',
    Description: 'Complete platform access across all 8 CRM objects, Referrals & Payouts, Analytics, and Setup Console.',
    ObjectPermissions: {
      Lead: fullAccess('Lead'),
      Contact: fullAccess('Contact'),
      Account: fullAccess('Account'),
      Opportunity: fullAccess('Opportunity'),
      Campaign: fullAccess('Campaign'),
      Task: fullAccess('Task'),
      Referrer: fullAccess('Referrer'),
      Course: fullAccess('Course'),
    },
    SystemPermissions: {
      ManageUsers: true,
      CustomizeApplication: true,
      ManageQueuesSLA: true,
      ViewReportsDashboards: true,
      ExportReports: true,
      BulkImportLeads: true,
      SendWhatsAppTemplates: true,
      ManageWhatsAppAdmin: true,
    },
  },
  {
    id: 'prof-ops-admin',
    Name: 'Operations Admin',
    Description: 'Runs Campaigns, drives Opportunity batch enrolment (Closed Won / Closed Lost / On Hold), and manages Leads, Contacts, Accounts, Reports, Dashboards, Courses, Tasks & WhatsApp.',
    ObjectPermissions: {
      Lead: fullAccess('Lead'),
      Contact: fullAccess('Contact'),
      Account: fullAccess('Account'),
      Opportunity: fullAccess('Opportunity'),
      Campaign: fullAccess('Campaign'),
      Task: fullAccess('Task'),
      Referrer: noAccess('Referrer'),
      Course: fullAccess('Course'),
    },
    SystemPermissions: {
      ManageUsers: true,
      CustomizeApplication: false,
      ManageQueuesSLA: true,
      ViewReportsDashboards: true,
      ExportReports: true,
      BulkImportLeads: true,
      SendWhatsAppTemplates: true,
      ManageWhatsAppAdmin: true,
    },
  },
  {
    id: 'prof-counsellor',
    Name: 'Admissions Counsellor',
    Description: 'Engages assigned Leads via Phone & WhatsApp, records Basic Verification & Discussion Comments, converts Demo-joined Leads to Opportunities, manages Contacts/Accounts/Tasks; strict Read-Only on Opportunities.',
    ObjectPermissions: {
      Lead: creAccess('Lead'),
      Contact: creAccess('Contact'),
      Account: creAccess('Account'),
      Opportunity: readOnlyAccess('Opportunity'),
      Campaign: noAccess('Campaign'),
      Task: creAccess('Task'),
      Referrer: noAccess('Referrer'),
      Course: readOnlyAccess('Course'), // Read-only lookup for Lead dropdowns; Courses tab hidden
    },
    SystemPermissions: {
      ManageUsers: false,
      CustomizeApplication: false,
      ManageQueuesSLA: false,
      ViewReportsDashboards: false,
      ExportReports: false,
      BulkImportLeads: false,
      SendWhatsAppTemplates: true,
      ManageWhatsAppAdmin: false,
    },
  },
  {
    id: 'prof-sales-exec',
    Name: 'Sales Executive',
    Description: 'Leads-only access (Create/Read/Edit Leads). Zero access to Contacts, Accounts, Opportunities, Campaigns, Tasks, WhatsApp, Courses, Reports, Dashboards, Referrals, or Setup.',
    ObjectPermissions: {
      Lead: creAccess('Lead'),
      Contact: noAccess('Contact'),
      Account: noAccess('Account'),
      Opportunity: noAccess('Opportunity'),
      Campaign: noAccess('Campaign'),
      Task: noAccess('Task'),
      Referrer: noAccess('Referrer'),
      Course: noAccess('Course'),
    },
    SystemPermissions: {
      ManageUsers: false,
      CustomizeApplication: false,
      ManageQueuesSLA: false,
      ViewReportsDashboards: false,
      ExportReports: false,
      BulkImportLeads: false,
      SendWhatsAppTemplates: false,
      ManageWhatsAppAdmin: false,
    },
  },
];

export const DEFAULT_PERMISSION_SETS: PermissionSetDefinition[] = [
  {
    id: 'pset-lead-conv',
    Name: 'Lead_Conversion_Specialist',
    Label: 'Lead Qualification & Conversion',
    Description: 'Grants Lead Create/Edit & Lead Conversion access without granting Opportunity editing.',
    ObjectPermissions: {
      Lead: { create: true, read: true, edit: true, viewAll: true },
    },
    SystemPermissions: {
      SendWhatsAppTemplates: true,
    },
  },
  {
    id: 'pset-whatsapp-admin',
    Name: 'WhatsApp_Automation_Admin',
    Label: 'WhatsApp & Campaign Manager',
    Description: 'Enables Meta/Google webhook configuration, template creation, and Campaign management.',
    ObjectPermissions: {
      Campaign: { create: true, read: true, edit: true, delete: true },
    },
    SystemPermissions: {
      SendWhatsAppTemplates: true,
      ManageWhatsAppAdmin: true,
    },
  },
  {
    id: 'pset-referral-approver',
    Name: 'Referral_Payout_Approver',
    Label: 'Referral Payout Approver',
    Description: 'Allows approving partner/alumni referral rewards and editing Referrer records.',
    ObjectPermissions: {
      Referrer: { create: true, read: true, edit: true, viewAll: true },
    },
  },
  {
    id: 'pset-reports-analytics',
    Name: 'Reports_And_Analytics_Access',
    Label: 'Reports & Dashboards Viewer',
    Description: 'Additive access to Reports, Dashboards, and CSV export.',
    ObjectPermissions: {},
    SystemPermissions: {
      ViewReportsDashboards: true,
      ExportReports: true,
    },
  },
];

export const STANDARD_ROLE_TO_PROFILE: Record<string, string> = {
  'Super Admin': 'System Administrator',
  Admin: 'Operations Admin',
  Counsellor: 'Admissions Counsellor',
  'Sales Executive': 'Sales Executive',
};

export const ROLE_ACCESS_SUMMARY: Record<string, string> = {
  'Super Admin':
    'Full access across all CRM modules, Referrals & Payouts, User Management, and Setup Console.',
  Admin:
    'Access to Leads, Campaigns, Opportunities, Contacts, Accounts, Reports, Dashboards, Courses, Tasks, WhatsApp, and non-Super Admin User Management.',
  Counsellor:
    'Access to Leads (with Demo Qualification & Conversion), Contacts, Accounts, Tasks & WhatsApp; Read-Only on Opportunities.',
  'Sales Executive':
    'Leads-only access (Create, Read & Edit Leads). No access to Contacts, Accounts, Opportunities, Campaigns, Tasks, Reports, Referrals, or User Management.',
};

export function getDefaultProfileForRole(roleName?: string): string | undefined {
  if (!roleName) return undefined;
  return STANDARD_ROLE_TO_PROFILE[roleName];
}

export function isSuperAdminUser(
  target: Partial<User> | { roleName?: string; profileName?: string }
): boolean {
  const roleName = String(
    ('UserRoleName' in target ? target.UserRoleName : undefined) ||
      ('role' in target ? target.role : undefined) ||
      ('roleName' in target ? target.roleName : undefined) ||
      ''
  ).trim();
  const profileName = String(
    ('ProfileName' in target ? target.ProfileName : undefined) ||
      ('profile' in target ? target.profile : undefined) ||
      ('profileName' in target ? target.profileName : undefined) ||
      ''
  ).trim();
  return roleName === 'Super Admin' || profileName === 'System Administrator';
}

export function generateTemporaryPassword(length = 12): string {
  const safeLength = Math.max(10, Math.min(24, length));
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = `${upper}${lower}${digits}${symbols}`;

  const getRand = (max: number): number => {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  };

  const chars = [
    upper[getRand(upper.length)],
    lower[getRand(lower.length)],
    digits[getRand(digits.length)],
    symbols[getRand(symbols.length)],
  ];

  while (chars.length < safeLength) {
    chars.push(all[getRand(all.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = getRand(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export function formatPasswordOnboardingMessage(
  user: Pick<User, 'Name' | 'Username' | 'UserRoleName'>,
  tempPassword: string,
  requireChange = false
): string {
  const lines = [
    `Hello ${user.Name},`,
    `Here are your SV CRM login credentials:`,
    `Username: ${user.Username}`,
    `Role: ${user.UserRoleName || 'CRM User'}`,
    `Password: ${tempPassword}`,
  ];
  if (requireChange) {
    lines.push('Note: You can update your password anytime from your profile menu.');
  }
  return lines.join('\n');
}

export function isPendingVerificationUser(
  user: (Partial<User> & Record<string, any>) | null | undefined
): boolean {
  if (!user) return false;
  if (Boolean(user.PasswordResetRequired)) return true;
  const rawStatus = String(
    user.verificationStatus || user.VerificationStatus || user.status || user.Status || ''
  )
    .trim()
    .toLowerCase();
  return (
    rawStatus === 'pending' ||
    rawStatus === 'pending verification' ||
    rawStatus === 'reset pending' ||
    rawStatus === 'unverified'
  );
}

export function deriveUserAlias(firstName: string, lastName: string): string {
  const cleanFirst = firstName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const cleanLast = lastName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const raw = `${cleanFirst.charAt(0)}${cleanLast.slice(0, 4)}`.trim();
  return (raw || 'svuser').slice(0, 8);
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: 'CRM', lastName: 'User' };
  if (parts.length === 1) return { firstName: parts[0], lastName: 'User' };
  return {
    firstName: parts.slice(0, -1).join(' '),
    lastName: parts[parts.length - 1],
  };
}

function mapLegacyRoleName(rawRole?: string): string | undefined {
  if (!rawRole) return undefined;
  const legacyMap: Record<string, string> = {
    'Admissions Manager': 'Admin',
    'Senior Counsellor': 'Counsellor',
    'Junior Counsellor': 'Counsellor',
    'Marketing Executive': 'Admin',
    'Auditor': 'Counsellor',
  };
  return legacyMap[rawRole] || rawRole;
}

function mapLegacyProfileName(rawProfile?: string, resolvedRoleName?: string): string | undefined {
  if (!rawProfile && !resolvedRoleName) return undefined;
  if (rawProfile === 'Standard User') {
    if (resolvedRoleName === 'Admin') return 'Operations Admin';
    if (resolvedRoleName === 'Sales Executive') return 'Sales Executive';
    return 'Admissions Counsellor';
  }
  if (rawProfile === 'Read Only Manager') {
    return 'Admissions Counsellor';
  }
  return rawProfile;
}

export function computeSalesforceUserFields(
  raw: Partial<User> & Record<string, any>,
  existingUsers: User[] = [],
  roles: RoleDefinition[] = DEFAULT_ROLES,
  profiles: ProfileDefinition[] = DEFAULT_PROFILES
): User {
  // Strip any accidental Salesforce License fields (no license required)
  const {
    UserLicense: _ul,
    UserLicenseId: _ulid,
    license: _lic,
    licenseType: _lt,
    ...cleanRaw
  } = raw;

  const fallbackSplit = splitFullName(String(cleanRaw.Name || cleanRaw.name || ''));
  const FirstName = String(cleanRaw.FirstName ?? fallbackSplit.firstName).trim();
  const LastName = String(cleanRaw.LastName ?? fallbackSplit.lastName).trim();
  const Name = `${FirstName} ${LastName}`.trim();

  const Email = String(cleanRaw.Email ?? cleanRaw.email ?? '').trim();
  const Username = String(cleanRaw.Username || Email || `${deriveUserAlias(FirstName, LastName)}@svprofessionals.in`).trim();
  const Alias = String(cleanRaw.Alias || deriveUserAlias(FirstName, LastName)).slice(0, 8);
  const Phone = String(cleanRaw.Phone ?? cleanRaw.phone ?? '').trim();
  const MobilePhone = String(cleanRaw.MobilePhone ?? Phone).trim();

  const rawRoleCandidate = mapLegacyRoleName(cleanRaw.UserRoleName || cleanRaw.role);
  const resolvedRole =
    roles.find(r => r.id === cleanRaw.UserRoleId) ||
    roles.find(r => r.Name === rawRoleCandidate) ||
    roles.find(r => r.Name === 'Counsellor') ||
    roles[0];

  const rawProfileCandidate = mapLegacyProfileName(
    cleanRaw.ProfileName || cleanRaw.profile,
    resolvedRole?.Name
  );
  const resolvedProfile =
    profiles.find(p => p.id === cleanRaw.ProfileId) ||
    profiles.find(p => p.Name === rawProfileCandidate) ||
    profiles.find(p => p.Name === 'Admissions Counsellor') ||
    profiles[0];

  const ManagerId = cleanRaw.ManagerId !== undefined ? cleanRaw.ManagerId || undefined : cleanRaw.managerId || undefined;
  const manager = ManagerId ? existingUsers.find(u => u.id === ManagerId) : undefined;
  const ManagerName = manager ? manager.Name || manager.name : cleanRaw.ManagerName;

  const IsActive = cleanRaw.IsActive ?? cleanRaw.active ?? true;
  const IsFrozen = Boolean(cleanRaw.IsFrozen ?? false);
  const LastLoginDate = String(cleanRaw.LastLoginDate || cleanRaw.lastLogin || 'Never');
  const avatar = String(
    cleanRaw.FullPhotoUrl ||
      cleanRaw.avatar ||
      `https://ui-avatars.com/api/?name=${encodeURIComponent(Name)}&background=1E5BC6&color=fff&bold=true`
  );

  const finalRoleName = resolvedRole?.Name || rawRoleCandidate || 'Counsellor';
  const finalProfileName = resolvedProfile?.Name || rawProfileCandidate || 'Admissions Counsellor';

  return {
    ...cleanRaw,
    id: String(cleanRaw.id || ''),
    FirstName,
    LastName,
    Name,
    Username,
    Alias,
    Email,
    Phone,
    MobilePhone,
    Title: cleanRaw.Title || finalRoleName,
    Department:
      cleanRaw.Department ||
      (finalRoleName === 'Super Admin'
        ? 'Executive & Platform'
        : finalRoleName === 'Admin'
        ? 'Operations & Marketing'
        : finalRoleName === 'Sales Executive'
        ? 'Sales & Enrolments'
        : 'Admissions Counselling'),
    CompanyName: cleanRaw.CompanyName || 'SV Professionals India',
    UserRoleId: resolvedRole?.id,
    UserRoleName: finalRoleName,
    ProfileId: resolvedProfile?.id,
    ProfileName: finalProfileName,
    PermissionSetIds: Array.isArray(cleanRaw.PermissionSetIds) ? cleanRaw.PermissionSetIds : [],
    ManagerId,
    ManagerName,
    IsActive: Boolean(IsActive),
    IsFrozen,
    TimeZoneSidKey: cleanRaw.TimeZoneSidKey || 'Asia/Kolkata',
    LocaleSidKey: cleanRaw.LocaleSidKey || 'en_IN',
    EmailEncodingKey: cleanRaw.EmailEncodingKey || 'UTF-8',
    LanguageLocaleKey: cleanRaw.LanguageLocaleKey || 'en_US',
    Country: cleanRaw.Country || 'India',
    LastLoginDate,
    FullPhotoUrl: avatar,
    // Keep convenience aliases synchronized
    name: Name,
    email: Email,
    phone: Phone,
    role: finalRoleName,
    profile: finalProfileName,
    managerId: ManagerId,
    active: Boolean(IsActive),
    avatar,
    lastLogin: LastLoginDate,
  };
}

export interface UserValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateUserInput(
  input: Partial<User> & Record<string, any>,
  existingUsers: User[],
  editingUserId?: string
): UserValidationResult {
  const errors: string[] = [];

  const firstName = String(input.FirstName ?? '').trim();
  const lastName = String(input.LastName ?? '').trim();
  const email = String(input.Email ?? input.email ?? '').trim();
  const username = String(input.Username || email).trim();
  const phone = String(input.Phone ?? input.phone ?? '').trim();
  const managerId = input.ManagerId ?? input.managerId;

  if (!firstName) errors.push('First Name is required.');
  if (!lastName) errors.push('Last Name is required.');

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push('A valid Email Address is required.');
  } else {
    const duplicateEmail = existingUsers.find(
      u => u.id !== editingUserId && (u.Email || u.email || '').trim().toLowerCase() === email.toLowerCase()
    );
    if (duplicateEmail) {
      errors.push(`Email "${email}" is already registered to ${duplicateEmail.Name || duplicateEmail.name}.`);
    }
  }

  if (!username) {
    errors.push('Username is required.');
  } else {
    const duplicate = existingUsers.find(
      u => u.id !== editingUserId && (u.Username || u.email).toLowerCase() === username.toLowerCase()
    );
    if (duplicate) {
      errors.push(`Username "${username}" is already in use by ${duplicate.Name || duplicate.name}.`);
    }
  }

  if (phone) {
    const digits = phone.replace(/\D/g, '');
    const stripped = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
    if (stripped.length !== 10 || !/^[6-9]/.test(stripped)) {
      errors.push('Phone must be a valid 10-digit Indian +91 mobile number.');
    }
  }

  if (managerId && editingUserId) {
    if (managerId === editingUserId) {
      errors.push('A user cannot be their own Manager.');
    } else {
      const visited = new Set<string>([editingUserId]);
      let cursor: string | undefined = managerId;
      while (cursor) {
        if (visited.has(cursor)) {
          errors.push('Circular Manager hierarchy detected.');
          break;
        }
        visited.add(cursor);
        const mgr = existingUsers.find(u => u.id === cursor);
        cursor = mgr?.ManagerId ?? mgr?.managerId;
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export interface EffectivePermissions {
  canLogin: boolean;
  objectPermissions: Record<string, ObjectPermission>;
  systemPermissions: Required<ProfileDefinition['SystemPermissions']>;
}

export function getEffectiveUserPermissions(
  user: User,
  profiles: ProfileDefinition[] = DEFAULT_PROFILES,
  permissionSets: PermissionSetDefinition[] = DEFAULT_PERMISSION_SETS
): EffectivePermissions {
  const baseProfile =
    profiles.find(p => p.id === user.ProfileId || p.Name === (user.ProfileName || user.profile)) ||
    profiles.find(p => p.Name === 'Admissions Counsellor') ||
    DEFAULT_PROFILES[2];

  const objectPermissions: Record<string, ObjectPermission> = {};
  for (const objectKey of USER_MANAGED_OBJECTS) {
    const p = baseProfile.ObjectPermissions[objectKey] || noAccess(objectKey);
    objectPermissions[objectKey] = { ...p };
  }

  const systemPermissions: Required<ProfileDefinition['SystemPermissions']> = {
    ManageUsers: Boolean(baseProfile.SystemPermissions.ManageUsers),
    ManageQueuesSLA: Boolean(baseProfile.SystemPermissions.ManageQueuesSLA),
    CustomizeApplication: Boolean(baseProfile.SystemPermissions.CustomizeApplication),
    ViewReportsDashboards: Boolean(baseProfile.SystemPermissions.ViewReportsDashboards),
    ExportReports: Boolean(baseProfile.SystemPermissions.ExportReports),
    BulkImportLeads: Boolean(baseProfile.SystemPermissions.BulkImportLeads),
    SendWhatsAppTemplates: Boolean(baseProfile.SystemPermissions.SendWhatsAppTemplates),
    ManageWhatsAppAdmin: Boolean(baseProfile.SystemPermissions.ManageWhatsAppAdmin),
  };

  const assignedSets = permissionSets.filter(ps => (user.PermissionSetIds || []).includes(ps.id));
  for (const ps of assignedSets) {
    for (const objectKey of USER_MANAGED_OBJECTS) {
      const grant = ps.ObjectPermissions[objectKey];
      if (!grant) continue;
      const cur = objectPermissions[objectKey];
      objectPermissions[objectKey] = {
        objectKey,
        create: cur.create || Boolean(grant.create),
        read: cur.read || Boolean(grant.read),
        edit: cur.edit || Boolean(grant.edit),
        delete: cur.delete || Boolean(grant.delete),
        viewAll: Boolean(cur.viewAll) || Boolean(grant.viewAll),
        modifyAll: Boolean(cur.modifyAll) || Boolean(grant.modifyAll),
      };
    }
    if (ps.SystemPermissions) {
      systemPermissions.ManageUsers = systemPermissions.ManageUsers || Boolean(ps.SystemPermissions.ManageUsers);
      systemPermissions.ManageQueuesSLA =
        systemPermissions.ManageQueuesSLA || Boolean(ps.SystemPermissions.ManageQueuesSLA);
      systemPermissions.CustomizeApplication = systemPermissions.CustomizeApplication || Boolean(ps.SystemPermissions.CustomizeApplication);
      systemPermissions.ViewReportsDashboards =
        systemPermissions.ViewReportsDashboards || Boolean(ps.SystemPermissions.ViewReportsDashboards);
      systemPermissions.ExportReports = systemPermissions.ExportReports || Boolean(ps.SystemPermissions.ExportReports);
      systemPermissions.BulkImportLeads = systemPermissions.BulkImportLeads || Boolean(ps.SystemPermissions.BulkImportLeads);
      systemPermissions.SendWhatsAppTemplates =
        systemPermissions.SendWhatsAppTemplates || Boolean(ps.SystemPermissions.SendWhatsAppTemplates);
      systemPermissions.ManageWhatsAppAdmin =
        systemPermissions.ManageWhatsAppAdmin || Boolean(ps.SystemPermissions.ManageWhatsAppAdmin);
    }
  }

  return {
    canLogin: Boolean(user.IsActive) && !Boolean(user.IsFrozen),
    objectPermissions,
    systemPermissions,
  };
}

export interface RoleTreeNode {
  role: RoleDefinition;
  users: User[];
  children: RoleTreeNode[];
}

export function buildRoleHierarchyTree(
  roles: RoleDefinition[],
  users: User[]
): RoleTreeNode[] {
  const roleMap = new Map<string, RoleTreeNode>();
  for (const role of roles) {
    const roleUsers = users.filter(
      u => u.UserRoleId === role.id || (u.UserRoleName || u.role) === role.Name
    );
    roleMap.set(role.id, { role, users: roleUsers, children: [] });
  }

  const roots: RoleTreeNode[] = [];
  for (const role of roles) {
    const node = roleMap.get(role.id)!;
    if (role.ParentRoleId && roleMap.has(role.ParentRoleId) && role.ParentRoleId !== role.id) {
      roleMap.get(role.ParentRoleId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}
