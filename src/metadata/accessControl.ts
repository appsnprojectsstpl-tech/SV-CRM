/**
 * SV CRM - Central Role-Based Access Control (RBAC) Policy Evaluator
 * Pure, framework-agnostic functions deriving module visibility, CRUD rights,
 * read-only locks, and workflow capabilities from the active User, Profiles & Permission Sets.
 */

import {
  ObjectPermission,
  PermissionSetDefinition,
  ProfileDefinition,
  RoleDefinition,
  User,
  CRMAppMode,
} from '../types/crm';
import {
  DEFAULT_PERMISSION_SETS,
  DEFAULT_PROFILES,
  getEffectiveUserPermissions,
  isSuperAdminUser,
} from './userManagement';

export type RoleCategory =
  | 'Super Admin'
  | 'Admin'
  | 'Counsellor'
  | 'Sales Executive'
  | 'Custom';

export type ObjectAction = 'create' | 'read' | 'edit' | 'delete';

export interface UserCapabilities {
  canLogin: boolean;
  roleCategory: RoleCategory;
  allowedAppModes: CRMAppMode[];
  allowedTabs: string[];
  quickCreateObjects: string[];
  objectPermissions: Record<string, ObjectPermission>;
  canConvertLead: boolean;
  canBulkImportLeads: boolean;
  canCreateCustomReports: boolean;
  canExportCSV: boolean;
  canManageWhatsAppAdmin: boolean;
  canSendWhatsApp: boolean;
  canManageUsers: boolean;
  canManageQueuesSLA: boolean;
  canAccessSetup: boolean;
  canManageReferrals: boolean;
  canDownloadWorkflowDoc: boolean;
  canApproveLeadDiscounts: boolean;
  canViewModule: (tabKey: string) => boolean;
  canCreateObject: (objectKey: string) => boolean;
  canReadObject: (objectKey: string) => boolean;
  canEditObject: (objectKey: string) => boolean;
  canDeleteObject: (objectKey: string) => boolean;
  isObjectReadOnly: (objectKey: string) => boolean;
}

const TAB_TO_OBJECT: Record<string, string> = {
  Leads: 'Lead',
  Contacts: 'Contact',
  Accounts: 'Account',
  Opportunities: 'Opportunity',
  Campaigns: 'Campaign',
  Referrals: 'Referrer',
  Tasks: 'Task',
  Courses: 'Course',
};

export function resolveRoleCategory(user: User): RoleCategory {
  const roleName = (user.UserRoleName || user.role || '').trim();
  const profileName = (user.ProfileName || user.profile || '').trim();

  if (roleName === 'Super Admin' || profileName === 'System Administrator') {
    return 'Super Admin';
  }
  if (roleName === 'Admin' || profileName === 'Operations Admin') {
    return 'Admin';
  }
  if (roleName === 'Counsellor' || profileName === 'Admissions Counsellor') {
    return 'Counsellor';
  }
  if (roleName === 'Sales Executive' || profileName === 'Sales Executive') {
    return 'Sales Executive';
  }
  return 'Custom';
}

export function getUserCapabilities(
  user: User,
  profiles: ProfileDefinition[] = DEFAULT_PROFILES,
  permissionSets: PermissionSetDefinition[] = DEFAULT_PERMISSION_SETS
): UserCapabilities {
  const effective = getEffectiveUserPermissions(user, profiles, permissionSets);
  const roleCategory = resolveRoleCategory(user);
  const objPerms = effective.objectPermissions;
  const sys = effective.systemPermissions;

  if (!effective.canLogin) {
    return {
      canLogin: false,
      roleCategory,
      allowedAppModes: [],
      allowedTabs: [],
      quickCreateObjects: [],
      objectPermissions: objPerms,
      canConvertLead: false,
      canBulkImportLeads: false,
      canCreateCustomReports: false,
      canExportCSV: false,
      canManageWhatsAppAdmin: false,
      canSendWhatsApp: false,
      canManageUsers: false,
      canManageQueuesSLA: false,
      canAccessSetup: false,
      canManageReferrals: false,
      canDownloadWorkflowDoc: false,
      canApproveLeadDiscounts: false,
      canViewModule: () => false,
      canCreateObject: () => false,
      canReadObject: () => false,
      canEditObject: () => false,
      canDeleteObject: () => false,
      isObjectReadOnly: () => true,
    };
  }

  const canRead = (obj: string) => Boolean(objPerms[obj]?.read);
  const canCreate = (obj: string) => Boolean(objPerms[obj]?.create);
  const canEdit = (obj: string) => Boolean(objPerms[obj]?.edit);
  const canDelete = (obj: string) => Boolean(objPerms[obj]?.delete);

  const canAccessSetup = Boolean(sys.CustomizeApplication);
  const canManageUsers = Boolean(sys.ManageUsers || sys.CustomizeApplication);
  const canManageQueuesSLA = Boolean(sys.ManageQueuesSLA || sys.CustomizeApplication);
  const canManageReferrals = canRead('Referrer');
  const canManageWhatsAppAdmin = Boolean(sys.ManageWhatsAppAdmin);
  const canSendWhatsApp = Boolean(sys.SendWhatsAppTemplates);
  const canViewReportsDashboards = Boolean(sys.ViewReportsDashboards);
  const canExportCSV = Boolean(sys.ExportReports);
  const canCreateCustomReports = canViewReportsDashboards && canExportCSV;
  const canBulkImportLeads = Boolean(sys.BulkImportLeads);

  // Counsellor qualifies & converts Leads after Demo join; Admin & Super Admin can convert Leads; Sales Executive is Leads-only
  const canConvertLead =
    canRead('Lead') &&
    canEdit('Lead') &&
    (roleCategory === 'Super Admin' ||
      roleCategory === 'Admin' ||
      roleCategory === 'Counsellor' ||
      (roleCategory === 'Custom' && canCreate('Opportunity')));

  const canDownloadWorkflowDoc =
    roleCategory === 'Super Admin' || roleCategory === 'Admin' || canAccessSetup;

  // Courses tab is visible to Super Admin and Admin;
  // Counsellor only uses Course read permission for Lead dropdown lookup.
  const canViewCoursesTab =
    canRead('Course') && roleCategory !== 'Counsellor';

  const canApproveLeadDiscounts =
    roleCategory === 'Super Admin' || roleCategory === 'Admin';

  const allowedTabs: string[] = ['Home'];
  if (canRead('Lead')) allowedTabs.push('Leads');
  if (canRead('Contact')) allowedTabs.push('Contacts');
  if (canRead('Account')) allowedTabs.push('Accounts');
  if (canRead('Opportunity')) allowedTabs.push('Opportunities');
  if (canRead('Lead') && (canApproveLeadDiscounts || roleCategory === 'Counsellor')) {
    allowedTabs.push('Approvals');
  }
  if (canRead('Campaign')) allowedTabs.push('Campaigns');
  if (canManageReferrals) allowedTabs.push('Referrals');
  if (canRead('Task')) allowedTabs.push('Tasks');
  if (canSendWhatsApp) allowedTabs.push('Messages');
  if (canViewReportsDashboards) {
    allowedTabs.push('Reports');
    allowedTabs.push('Dashboards');
  }
  if (canViewCoursesTab) allowedTabs.push('Courses');
  if (canManageQueuesSLA) allowedTabs.push('Queues');
  if (canManageUsers) allowedTabs.push('Users');
  if (canManageQueuesSLA || canAccessSetup || canManageUsers) allowedTabs.push('Firestore');
  if (canAccessSetup) allowedTabs.push('Setup');

  const allowedAppModes: CRMAppMode[] = ['Sales'];
  if (canRead('Campaign') || canManageWhatsAppAdmin) {
    allowedAppModes.push('Marketing');
  }
  if (canManageReferrals) {
    allowedAppModes.push('Referrals');
  }
  if (canManageUsers || canManageQueuesSLA || canAccessSetup) {
    allowedAppModes.push('Administration');
  }

  const quickCreateCandidates = [
    'Lead',
    'Contact',
    'Account',
    'Opportunity',
    'Task',
    'Campaign',
    'Referrer',
  ];
  const quickCreateObjects = quickCreateCandidates.filter(obj => canCreate(obj));

  const canViewModule = (tabKey: string) => allowedTabs.includes(tabKey);

  return {
    canLogin: true,
    roleCategory,
    allowedAppModes,
    allowedTabs,
    quickCreateObjects,
    objectPermissions: objPerms,
    canConvertLead,
    canBulkImportLeads,
    canCreateCustomReports,
    canExportCSV,
    canManageWhatsAppAdmin,
    canSendWhatsApp,
    canManageUsers,
    canManageQueuesSLA,
    canAccessSetup,
    canManageReferrals,
    canDownloadWorkflowDoc,
    canApproveLeadDiscounts,
    canViewModule,
    canCreateObject: canCreate,
    canReadObject: canRead,
    canEditObject: canEdit,
    canDeleteObject: canDelete,
    isObjectReadOnly: (objectKey: string) => canRead(objectKey) && !canEdit(objectKey),
  };
}

/**
 * Checks whether an actor can create, edit, freeze, deactivate, reset passwords for,
 * or assign roles/permission sets to a target user or role/profile configuration.
 * - Super Admin (or Setup Owner) can manage all users including Super Admins.
 * - Operations Admin can manage Admin, Counsellor, and Sales Executive users only.
 */
export function canManageTargetUser(
  actor: User,
  targetOrRole: User | { roleName?: string; profileName?: string },
  profiles: ProfileDefinition[] = DEFAULT_PROFILES,
  permissionSets: PermissionSetDefinition[] = DEFAULT_PERMISSION_SETS
): boolean {
  const actorCaps = getUserCapabilities(actor, profiles, permissionSets);
  if (!actorCaps.canLogin || !actorCaps.canManageUsers) return false;
  if (actorCaps.roleCategory === 'Super Admin' || actorCaps.canAccessSetup) {
    return true;
  }
  return !isSuperAdminUser(targetOrRole);
}

export function getAssignableRoles(
  actor: User,
  roles: RoleDefinition[],
  profiles: ProfileDefinition[] = DEFAULT_PROFILES,
  permissionSets: PermissionSetDefinition[] = DEFAULT_PERMISSION_SETS
): RoleDefinition[] {
  const actorCaps = getUserCapabilities(actor, profiles, permissionSets);
  if (!actorCaps.canLogin || !actorCaps.canManageUsers) return [];
  if (actorCaps.roleCategory === 'Super Admin' || actorCaps.canAccessSetup) {
    return roles;
  }
  return roles.filter(r => r.Name !== 'Super Admin');
}

export function getAssignableProfiles(
  actor: User,
  profiles: ProfileDefinition[],
  permissionSets: PermissionSetDefinition[] = DEFAULT_PERMISSION_SETS
): ProfileDefinition[] {
  const actorCaps = getUserCapabilities(actor, profiles, permissionSets);
  if (!actorCaps.canLogin || !actorCaps.canManageUsers) return [];
  if (actorCaps.roleCategory === 'Super Admin' || actorCaps.canAccessSetup) {
    return profiles;
  }
  return profiles.filter(p => p.Name !== 'System Administrator');
}

export function canPerformObjectAction(
  user: User,
  objectKey: string,
  action: ObjectAction,
  profiles: ProfileDefinition[] = DEFAULT_PROFILES,
  permissionSets: PermissionSetDefinition[] = DEFAULT_PERMISSION_SETS
): boolean {
  const caps = getUserCapabilities(user, profiles, permissionSets);
  if (!caps.canLogin) return false;
  if (action === 'create') return caps.canCreateObject(objectKey);
  if (action === 'read') return caps.canReadObject(objectKey);
  if (action === 'edit') return caps.canEditObject(objectKey);
  if (action === 'delete') return caps.canDeleteObject(objectKey);
  return false;
}

export function getObjectKeyForTab(tabKey: string): string | undefined {
  return TAB_TO_OBJECT[tabKey];
}

/**
 * Selects the default owner for an Opportunity created via Lead Conversion.
 * If the converting user cannot edit Opportunities (e.g., Counsellor), routes
 * ownership directly to an active Admin (with Super Admin fallback) so Admin / Super Admin
 * manages batch enrolment & Opportunity closing (Closed Won / Closed Lost / On Hold).
 */
export function resolveConvertedOpportunityOwner(
  convertingUser: User,
  users: User[],
  profiles: ProfileDefinition[] = DEFAULT_PROFILES,
  permissionSets: PermissionSetDefinition[] = DEFAULT_PERMISSION_SETS
): { ownerId: string; ownerName: string; handedOff: boolean } {
  const caps = getUserCapabilities(convertingUser, profiles, permissionSets);
  if (caps.canEditObject('Opportunity')) {
    return {
      ownerId: convertingUser.id,
      ownerName: convertingUser.Name || convertingUser.name,
      handedOff: false,
    };
  }

  const eligibleUsers = users.filter(u => Boolean(u.IsActive) && !Boolean(u.IsFrozen));
  const opsAdmin = eligibleUsers.find(u => (u.UserRoleName || u.role) === 'Admin');
  const superAdmin = eligibleUsers.find(u => (u.UserRoleName || u.role) === 'Super Admin');
  const chosen = opsAdmin || superAdmin || convertingUser;

  return {
    ownerId: chosen.id,
    ownerName: chosen.Name || chosen.name,
    handedOff: chosen.id !== convertingUser.id,
  };
}
