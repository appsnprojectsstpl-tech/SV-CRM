/**
 * SV CRM - Blueprint-Synchronized Firestore Serializers & Schema Catalog
 * Guarantees every outgoing document strictly conforms to firebase-blueprint.json
 * and firestore.rules (keys, required fields, enums, maxLength bounds, and ID regex).
 */

import blueprint from '../../firebase-blueprint.json';
import {
  normalizeLeadSource,
  normalizeLeadTrainingType,
  normalizeLegacyLeadStatusToSalesforce,
} from '../metadata/salesforceMappings';
import { normalizeLegacyStageToSalesforce } from '../metadata/opportunityMapping';

export type FirestoreCollectionName =
  | 'crm_roles'
  | 'crm_profiles'
  | 'crm_permission_sets'
  | 'crm_users'
  | 'crm_auth_directory'
  | 'crm_queues'
  | 'crm_sla_policy'
  | 'crm_sla_events'
  | 'crm_courses'
  | 'crm_campaigns'
  | 'crm_referrers'
  | 'crm_accounts'
  | 'crm_contacts'
  | 'crm_leads'
  | 'crm_opportunities'
  | 'crm_referrals'
  | 'crm_tasks'
  | 'crm_wa_messages'
  | 'crm_wa_config'
  | 'crm_wa_webhook_logs'
  | 'crm_discount_approvals'
  | 'crm_approval_config'
  | 'crm_email_config'
  | 'crm_email_logs'
  | 'crm_notifications'
  | 'crm_audit_logs'
  | 'crm_meta';

export type CollectionDomainGroup =
  | 'Identity & 4-Role RBAC'
  | 'Allocation Queues & SLA'
  | 'Core CRM Objects'
  | 'Activities & Governance';

export interface BlueprintFieldSpec {
  name: string;
  type: string;
  required: boolean;
  maxLength?: number;
  minLength?: number;
  enumValues?: string[];
  pattern?: string;
  format?: string;
  description?: string;
}

export interface CollectionSchemaCatalogEntry {
  collectionName: FirestoreCollectionName;
  firestorePath: string;
  entityName: string;
  label: string;
  group: CollectionDomainGroup;
  description: string;
  fields: BlueprintFieldSpec[];
  securitySummary: string;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function sanitizeDocId(rawId: string | undefined, fallbackPrefix: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  if (cleaned.length > 0 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`.slice(0, 128);
}

function clampString(value: unknown, maxLength: number, fallback = ''): string {
  const s = value === undefined || value === null ? fallback : String(value);
  return s.slice(0, maxLength);
}

function clampNonEmptyString(value: unknown, maxLength: number, fallback: string): string {
  const trimmed = clampString(value, maxLength, '').trim();
  return trimmed.length > 0 ? trimmed : fallback.slice(0, maxLength);
}

function safeEnum(value: unknown, allowed: readonly string[], fallback: string): string {
  const s = String(value ?? '');
  return allowed.includes(s) ? s : fallback;
}

function safeNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function stripUndefinedDeep(value: unknown): any {
  if (Array.isArray(value)) {
    return value.map(item => stripUndefinedDeep(item)).filter(v => v !== undefined);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out;
  }
  return value;
}

function pickAllowed(obj: Record<string, any>, allowedKeys: readonly string[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (obj[key] !== undefined) {
      out[key] = obj[key];
    }
  }
  return out;
}

export function serializeForCollection(
  collectionName: FirestoreCollectionName,
  raw: Record<string, any>,
  firebaseOwnerUid: string
): Record<string, any> {
  const ownerUid = clampNonEmptyString(firebaseOwnerUid, 128, 'owner');
  const id = sanitizeDocId(raw.id, collectionName);

  switch (collectionName) {
    case 'crm_roles': {
      return pickAllowed(
        {
          id,
          Name: clampNonEmptyString(raw.Name, 120, 'Role'),
          DeveloperName: clampNonEmptyString(raw.DeveloperName, 120, id),
          ParentRoleId: raw.ParentRoleId ? clampString(raw.ParentRoleId, 128) : undefined,
          OpportunityAccessForAccountOwner: raw.OpportunityAccessForAccountOwner
            ? safeEnum(raw.OpportunityAccessForAccountOwner, ['None', 'Read', 'Edit'], 'Read')
            : undefined,
          Description: raw.Description !== undefined ? clampString(raw.Description, 500) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        ['id', 'Name', 'DeveloperName', 'ParentRoleId', 'OpportunityAccessForAccountOwner', 'Description', 'firebaseOwnerUid']
      );
    }

    case 'crm_profiles': {
      return pickAllowed(
        {
          id,
          Name: clampNonEmptyString(raw.Name, 120, 'Profile'),
          Description: clampString(raw.Description, 500, 'SV CRM Profile'),
          IsCustom: raw.IsCustom !== undefined ? Boolean(raw.IsCustom) : undefined,
          ObjectPermissions: stripUndefinedDeep(raw.ObjectPermissions || {}),
          SystemPermissions: stripUndefinedDeep(raw.SystemPermissions || {}),
          firebaseOwnerUid: ownerUid,
        },
        ['id', 'Name', 'Description', 'IsCustom', 'ObjectPermissions', 'SystemPermissions', 'firebaseOwnerUid']
      );
    }

    case 'crm_permission_sets': {
      return pickAllowed(
        {
          id,
          Name: clampNonEmptyString(raw.Name, 120, id),
          Label: clampNonEmptyString(raw.Label || raw.Name, 150, 'Permission Set'),
          Description: raw.Description !== undefined ? clampString(raw.Description, 500) : undefined,
          ObjectPermissions: stripUndefinedDeep(raw.ObjectPermissions || {}),
          SystemPermissions: raw.SystemPermissions ? stripUndefinedDeep(raw.SystemPermissions) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        ['id', 'Name', 'Label', 'Description', 'ObjectPermissions', 'SystemPermissions', 'firebaseOwnerUid']
      );
    }

    case 'crm_users': {
      const firstName = clampNonEmptyString(raw.FirstName, 100, 'CRM');
      const lastName = clampNonEmptyString(raw.LastName, 100, 'User');
      const fullName = clampNonEmptyString(raw.Name || raw.name || `${firstName} ${lastName}`, 200, `${firstName} ${lastName}`);
      const email = clampString(raw.Email || raw.email, 160, '');
      const username = clampNonEmptyString(raw.Username || email, 160, `${id}@svprofessionals.in`);
      const permSetIds = Array.isArray(raw.PermissionSetIds)
        ? raw.PermissionSetIds.filter((v: any) => typeof v === 'string').slice(0, 50)
        : [];
      return pickAllowed(
        {
          id,
          FirstName: firstName,
          LastName: lastName,
          Name: fullName,
          Username: username,
          Alias: raw.Alias ? clampNonEmptyString(raw.Alias, 20, 'svuser') : undefined,
          Email: email,
          Phone: raw.Phone !== undefined ? clampString(raw.Phone, 40) : undefined,
          Title: raw.Title ? clampString(raw.Title, 120) : undefined,
          Department: raw.Department ? clampString(raw.Department, 120) : undefined,
          UserRoleId: raw.UserRoleId ? clampString(raw.UserRoleId, 128) : undefined,
          UserRoleName: clampNonEmptyString(raw.UserRoleName || raw.role, 80, 'Counsellor'),
          ProfileId: raw.ProfileId ? clampString(raw.ProfileId, 128) : undefined,
          ProfileName: clampNonEmptyString(raw.ProfileName || raw.profile, 80, 'Admissions Counsellor'),
          PermissionSetIds: permSetIds,
          ManagerId: raw.ManagerId ? clampString(raw.ManagerId, 128) : undefined,
          ManagerName: raw.ManagerName ? clampString(raw.ManagerName, 160) : undefined,
          IsActive: Boolean(raw.IsActive ?? raw.active ?? true),
          IsFrozen: Boolean(raw.IsFrozen ?? false),
          TimeZoneSidKey: raw.TimeZoneSidKey ? clampString(raw.TimeZoneSidKey, 60) : 'Asia/Kolkata',
          LocaleSidKey: raw.LocaleSidKey ? clampString(raw.LocaleSidKey, 20) : 'en_IN',
          City: raw.City ? clampString(raw.City, 100) : undefined,
          State: raw.State ? clampString(raw.State, 100) : undefined,
          LastLoginDate: raw.LastLoginDate ? clampString(raw.LastLoginDate, 60) : undefined,
          avatar: raw.avatar || raw.FullPhotoUrl ? clampString(raw.avatar || raw.FullPhotoUrl, 400) : undefined,
          firebaseUid: raw.firebaseUid ? clampString(raw.firebaseUid, 128) : undefined,
          PasswordResetRequired:
            raw.PasswordResetRequired !== undefined ? Boolean(raw.PasswordResetRequired) : undefined,
          LastPasswordResetDate: raw.LastPasswordResetDate
            ? clampString(raw.LastPasswordResetDate, 60)
            : undefined,
          LastPasswordResetBy: raw.LastPasswordResetBy
            ? clampString(raw.LastPasswordResetBy, 160)
            : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'FirstName', 'LastName', 'Name', 'Username', 'Alias', 'Email', 'Phone', 'Title',
          'Department', 'UserRoleId', 'UserRoleName', 'ProfileId', 'ProfileName', 'PermissionSetIds',
          'ManagerId', 'ManagerName', 'IsActive', 'IsFrozen', 'TimeZoneSidKey', 'LocaleSidKey',
          'City', 'State', 'LastLoginDate', 'avatar', 'firebaseUid', 'PasswordResetRequired',
          'LastPasswordResetDate', 'LastPasswordResetBy', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_auth_directory': {
      return pickAllowed(
        {
          id,
          crmUserId: clampNonEmptyString(raw.crmUserId, 128, 'usr_admin'),
          email: clampNonEmptyString(raw.email, 160, 'staff@svprofessionals.in').toLowerCase(),
          role: safeEnum(
            raw.role,
            ['Super Admin', 'Admin', 'Counsellor', 'Sales Executive'],
            'Counsellor'
          ),
          isActive: Boolean(raw.isActive ?? true),
          isFrozen: Boolean(raw.isFrozen ?? false),
          firebaseOwnerUid: ownerUid,
        },
        ['id', 'crmUserId', 'email', 'role', 'isActive', 'isFrozen', 'firebaseOwnerUid']
      );
    }

    case 'crm_queues': {
      const members = Array.isArray(raw.members)
        ? raw.members.slice(0, 50).map((m: any) => stripUndefinedDeep(m))
        : [];
      return pickAllowed(
        {
          id,
          name: clampNonEmptyString(raw.name, 160, 'Allocation Queue'),
          developerName: clampNonEmptyString(raw.developerName, 120, id),
          description: raw.description !== undefined ? clampString(raw.description, 500) : undefined,
          isActive: Boolean(raw.isActive ?? true),
          priority: safeNumber(raw.priority, 1),
          assignmentMode: safeEnum(
            raw.assignmentMode,
            ['FirstAvailable', 'RoundRobin', 'LeastLoad', 'WeightedCapacity', 'QueueClaiming'],
            'FirstAvailable'
          ),
          enforceShiftLimits: Boolean(raw.enforceShiftLimits ?? true),
          claimTimeoutMinutes: safeNumber(raw.claimTimeoutMinutes, 15),
          roundRobinCursor: safeNumber(raw.roundRobinCursor, 0),
          criteria: stripUndefinedDeep(raw.criteria || {}),
          members,
          overflowStrategy: safeEnum(
            raw.overflowStrategy,
            ['ReassignNextCounsellor', 'EscalateToAdmin', 'ReturnToQueuePool'],
            'ReassignNextCounsellor'
          ),
          fallbackAdminId: clampNonEmptyString(raw.fallbackAdminId, 128, 'usr-2'),
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'name', 'developerName', 'description', 'isActive', 'priority', 'assignmentMode',
          'enforceShiftLimits', 'claimTimeoutMinutes', 'roundRobinCursor', 'criteria', 'members',
          'overflowStrategy', 'fallbackAdminId', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_sla_policy': {
      return pickAllowed(
        {
          id,
          firstResponseSlaMinutes: safeNumber(raw.firstResponseSlaMinutes, 15),
          warmResponseSlaMinutes: safeNumber(raw.warmResponseSlaMinutes, 15),
          counsellingSlaHours: safeNumber(raw.counsellingSlaHours, 48),
          demoFollowUpHours: safeNumber(raw.demoFollowUpHours, 24),
          schedulerEnabled: Boolean(raw.schedulerEnabled ?? true),
          schedulerIntervalSeconds: safeNumber(raw.schedulerIntervalSeconds, 30),
          autoReassignOnFirstResponseBreach: Boolean(raw.autoReassignOnFirstResponseBreach ?? true),
          autoEscalateOnCounsellingBreach: Boolean(raw.autoEscalateOnCounsellingBreach ?? true),
          notifyManagerOnBreach: Boolean(raw.notifyManagerOnBreach ?? true),
          escalationTargetUserId: clampNonEmptyString(raw.escalationTargetUserId, 128, 'usr-2'),
          maxReassignmentsPerLead: safeNumber(raw.maxReassignmentsPerLead, 2),
          lastSchedulerRunAt: raw.lastSchedulerRunAt ? clampString(raw.lastSchedulerRunAt, 60) : undefined,
          totalAutoReassigned: safeNumber(raw.totalAutoReassigned, 0),
          totalEscalated: safeNumber(raw.totalEscalated, 0),
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'firstResponseSlaMinutes', 'warmResponseSlaMinutes', 'counsellingSlaHours',
          'demoFollowUpHours', 'schedulerEnabled', 'schedulerIntervalSeconds',
          'autoReassignOnFirstResponseBreach', 'autoEscalateOnCounsellingBreach',
          'notifyManagerOnBreach', 'escalationTargetUserId', 'maxReassignmentsPerLead',
          'lastSchedulerRunAt', 'totalAutoReassigned', 'totalEscalated', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_sla_events': {
      return pickAllowed(
        {
          id,
          timestamp: clampString(raw.timestamp, 60, new Date().toISOString()),
          leadId: clampNonEmptyString(raw.leadId, 128, 'ld-unknown'),
          leadName: clampString(raw.leadName, 200, 'Lead'),
          queueId: raw.queueId ? clampString(raw.queueId, 128) : undefined,
          queueName: raw.queueName ? clampString(raw.queueName, 160) : undefined,
          breachType: safeEnum(
            raw.breachType,
            ['FirstResponseSLA', 'CounsellingSLA', 'QueueClaimTimeout'],
            'FirstResponseSLA'
          ),
          actionTaken: safeEnum(
            raw.actionTaken,
            ['AutoReassigned', 'EscalatedToAdmin', 'ReturnedToPool', 'AlertOnly'],
            'AlertOnly'
          ),
          previousOwnerId: raw.previousOwnerId ? clampString(raw.previousOwnerId, 128) : undefined,
          previousOwnerName: raw.previousOwnerName ? clampString(raw.previousOwnerName, 160) : undefined,
          newOwnerId: raw.newOwnerId ? clampString(raw.newOwnerId, 128) : undefined,
          newOwnerName: raw.newOwnerName ? clampString(raw.newOwnerName, 160) : undefined,
          slaThresholdLabel: raw.slaThresholdLabel ? clampString(raw.slaThresholdLabel, 100) : undefined,
          elapsedLabel: raw.elapsedLabel ? clampString(raw.elapsedLabel, 100) : undefined,
          reason: clampString(raw.reason, 500, 'SLA threshold exceeded'),
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'timestamp', 'leadId', 'leadName', 'queueId', 'queueName', 'breachType',
          'actionTaken', 'previousOwnerId', 'previousOwnerName', 'newOwnerId', 'newOwnerName',
          'slaThresholdLabel', 'elapsedLabel', 'reason', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_courses': {
      return pickAllowed(
        {
          id,
          Name: clampNonEmptyString(raw.Name, 200, 'Course'),
          Category__c: clampString(raw.Category__c, 80, 'Data Analytics'),
          Duration_Weeks__c: safeNumber(raw.Duration_Weeks__c, 12),
          Training_Mode__c: safeEnum(raw.Training_Mode__c, ['Online', 'Classroom', 'Hybrid'], 'Online'),
          Course_Fee__c: safeNumber(raw.Course_Fee__c, 0),
          Is_Active__c: Boolean(raw.Is_Active__c ?? true),
          Description__c: raw.Description__c !== undefined ? clampString(raw.Description__c, 1000) : undefined,
          OwnerId: raw.OwnerId ? clampString(raw.OwnerId, 128) : undefined,
          OwnerName: raw.OwnerName ? clampString(raw.OwnerName, 160) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'Name', 'Category__c', 'Duration_Weeks__c', 'Training_Mode__c', 'Course_Fee__c',
          'Is_Active__c', 'Description__c', 'OwnerId', 'OwnerName', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_campaigns': {
      return pickAllowed(
        {
          id,
          Name: clampNonEmptyString(raw.Name, 200, 'Campaign'),
          IsActive: Boolean(raw.IsActive ?? true),
          Type: clampString(raw.Type, 80, 'Advertisement'),
          Status: safeEnum(raw.Status, ['Planned', 'In Progress', 'Completed', 'Aborted'], 'Planned'),
          StartDate: raw.StartDate ? clampString(raw.StartDate, 40) : undefined,
          EndDate: raw.EndDate ? clampString(raw.EndDate, 40) : undefined,
          BudgetedCost: safeNumber(raw.BudgetedCost, 0),
          ActualCost: safeNumber(raw.ActualCost, 0),
          ExpectedRevenue: raw.ExpectedRevenue !== undefined ? safeNumber(raw.ExpectedRevenue, 0) : undefined,
          NumberOfLeads: safeNumber(raw.NumberOfLeads, 0),
          NumberOfConvertedLeads: safeNumber(raw.NumberOfConvertedLeads, 0),
          Enrolments_Count__c: safeNumber(raw.Enrolments_Count__c, 0),
          Channel_Type__c: raw.Channel_Type__c ? clampString(raw.Channel_Type__c, 80) : undefined,
          Meta_Campaign_Id__c: raw.Meta_Campaign_Id__c ? clampString(raw.Meta_Campaign_Id__c, 128) : undefined,
          Meta_Ad_Ids__c: raw.Meta_Ad_Ids__c ? clampString(raw.Meta_Ad_Ids__c, 500) : undefined,
          Source_Platform__c: raw.Source_Platform__c ? clampString(raw.Source_Platform__c, 40) : undefined,
          Assigned_WA_Number_Id__c: raw.Assigned_WA_Number_Id__c ? clampString(raw.Assigned_WA_Number_Id__c, 128) : undefined,
          Total_WA_Enquiries__c: raw.Total_WA_Enquiries__c !== undefined ? safeNumber(raw.Total_WA_Enquiries__c, 0) : undefined,
          Unique_WA_Leads__c: raw.Unique_WA_Leads__c !== undefined ? safeNumber(raw.Unique_WA_Leads__c, 0) : undefined,
          Duplicate_WA_Enquiries__c: raw.Duplicate_WA_Enquiries__c !== undefined ? safeNumber(raw.Duplicate_WA_Enquiries__c, 0) : undefined,
          Meta_Ad_Spend__c: raw.Meta_Ad_Spend__c !== undefined ? safeNumber(raw.Meta_Ad_Spend__c, 0) : undefined,
          Description: raw.Description ? clampString(raw.Description, 1000) : undefined,
          OwnerId: clampNonEmptyString(raw.OwnerId, 128, 'usr-2'),
          OwnerName: raw.OwnerName ? clampString(raw.OwnerName, 160) : undefined,
          createdDate: raw.createdDate ? clampString(raw.createdDate, 40) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'Name', 'IsActive', 'Type', 'Status', 'StartDate', 'EndDate', 'BudgetedCost',
          'ActualCost', 'ExpectedRevenue', 'NumberOfLeads', 'NumberOfConvertedLeads',
          'Enrolments_Count__c', 'Channel_Type__c', 'Meta_Campaign_Id__c', 'Meta_Ad_Ids__c',
          'Source_Platform__c', 'Assigned_WA_Number_Id__c', 'Total_WA_Enquiries__c',
          'Unique_WA_Leads__c', 'Duplicate_WA_Enquiries__c', 'Meta_Ad_Spend__c', 'Description',
          'OwnerId', 'OwnerName', 'createdDate', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_referrers': {
      return pickAllowed(
        {
          id,
          Name: clampNonEmptyString(raw.Name, 200, 'Referrer'),
          Referrer_Type__c: safeEnum(raw.Referrer_Type__c, ['Student', 'Alumni', 'Staff', 'Partner'], 'Alumni'),
          Phone__c: raw.Phone__c ? clampString(raw.Phone__c, 40) : undefined,
          Email__c: raw.Email__c ? clampString(raw.Email__c, 160) : undefined,
          Referral_Code__c: clampString(raw.Referral_Code__c, 80, `SV-REF-${id}`),
          Referral_Link__c: raw.Referral_Link__c ? clampString(raw.Referral_Link__c, 300) : undefined,
          Bank_UPI_Details__c: raw.Bank_UPI_Details__c ? clampString(raw.Bank_UPI_Details__c, 160) : undefined,
          Total_Referrals__c: safeNumber(raw.Total_Referrals__c, 0),
          Total_Earned__c: safeNumber(raw.Total_Earned__c, 0),
          OwnerId: clampNonEmptyString(raw.OwnerId, 128, 'usr-2'),
          OwnerName: raw.OwnerName ? clampString(raw.OwnerName, 160) : undefined,
          createdDate: raw.createdDate ? clampString(raw.createdDate, 40) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'Name', 'Referrer_Type__c', 'Phone__c', 'Email__c', 'Referral_Code__c',
          'Referral_Link__c', 'Bank_UPI_Details__c', 'Total_Referrals__c', 'Total_Earned__c',
          'OwnerId', 'OwnerName', 'createdDate', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_accounts': {
      return pickAllowed(
        {
          id,
          Name: clampNonEmptyString(raw.Name, 200, 'Account'),
          Type: clampString(raw.Type, 80, 'Prospect'),
          Industry: clampString(raw.Industry, 80, 'Education'),
          Phone: raw.Phone ? clampString(raw.Phone, 40) : undefined,
          Website: raw.Website ? clampString(raw.Website, 240) : undefined,
          BillingCity: clampString(raw.BillingCity, 120, 'Mumbai'),
          BillingState: raw.BillingState ? clampString(raw.BillingState, 120) : undefined,
          BillingCountry: raw.BillingCountry ? clampString(raw.BillingCountry, 80) : 'India',
          Account_Category__c: clampString(raw.Account_Category__c, 80, 'College/University'),
          Email__c: raw.Email__c ? clampString(raw.Email__c, 160) : undefined,
          Description: raw.Description ? clampString(raw.Description, 1000) : undefined,
          OwnerId: clampNonEmptyString(raw.OwnerId, 128, 'usr-2'),
          OwnerName: raw.OwnerName ? clampString(raw.OwnerName, 160) : undefined,
          createdDate: raw.createdDate ? clampString(raw.createdDate, 40) : undefined,
          lastModifiedDate: raw.lastModifiedDate ? clampString(raw.lastModifiedDate, 40) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'Name', 'Type', 'Industry', 'Phone', 'Website', 'BillingCity', 'BillingState',
          'BillingCountry', 'Account_Category__c', 'Email__c', 'Description', 'OwnerId',
          'OwnerName', 'createdDate', 'lastModifiedDate', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_contacts': {
      const firstName = clampNonEmptyString(raw.FirstName, 100, 'Contact');
      const lastName = clampNonEmptyString(raw.LastName, 100, 'Learner');
      return pickAllowed(
        {
          id,
          Salutation: raw.Salutation ? clampString(raw.Salutation, 20) : undefined,
          FirstName: firstName,
          LastName: lastName,
          Name: clampNonEmptyString(raw.Name || `${firstName} ${lastName}`, 200, `${firstName} ${lastName}`),
          AccountId: raw.AccountId ? clampString(raw.AccountId, 128) : undefined,
          AccountName: raw.AccountName ? clampString(raw.AccountName, 200) : undefined,
          Title: raw.Title ? clampString(raw.Title, 120) : undefined,
          Department: raw.Department ? clampString(raw.Department, 120) : undefined,
          Phone: clampString(raw.Phone, 40, ''),
          Email: clampString(raw.Email, 160, ''),
          MailingCity: clampString(raw.MailingCity, 120, 'Mumbai'),
          MailingState: raw.MailingState ? clampString(raw.MailingState, 120) : undefined,
          Contact_Type__c: clampString(raw.Contact_Type__c, 60, 'Student'),
          Course_Interested__c: raw.Course_Interested__c ? clampString(raw.Course_Interested__c, 200) : undefined,
          OwnerId: clampNonEmptyString(raw.OwnerId, 128, 'usr-3'),
          OwnerName: raw.OwnerName ? clampString(raw.OwnerName, 160) : undefined,
          createdDate: raw.createdDate ? clampString(raw.createdDate, 40) : undefined,
          lastModifiedDate: raw.lastModifiedDate ? clampString(raw.lastModifiedDate, 40) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'Salutation', 'FirstName', 'LastName', 'Name', 'AccountId', 'AccountName',
          'Title', 'Department', 'Phone', 'Email', 'MailingCity', 'MailingState',
          'Contact_Type__c', 'Course_Interested__c', 'OwnerId', 'OwnerName',
          'createdDate', 'lastModifiedDate', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_leads': {
      const firstName = clampNonEmptyString(raw.FirstName, 100, 'New');
      const lastName = clampNonEmptyString(raw.LastName, 100, 'Lead');
      const extraFields = stripUndefinedDeep({
        Assigned_At__c: raw.Assigned_At__c,
        First_Response_Due_At__c: raw.First_Response_Due_At__c,
        Counselling_Due_At__c: raw.Counselling_Due_At__c,
        Escalated_To_Id__c: raw.Escalated_To_Id__c,
        Escalated_To_Name__c: raw.Escalated_To_Name__c,
        Assignment_Rule_Applied__c: raw.Assignment_Rule_Applied__c,
        Referrer__c: raw.Referrer__c,
        ReferrerName__c: raw.ReferrerName__c,
        ConvertedDate: raw.ConvertedDate,
        ConvertedAccountId: raw.ConvertedAccountId,
        ConvertedContactId: raw.ConvertedContactId,
        ConvertedOpportunityId: raw.ConvertedOpportunityId,
        Last_Activity_Date__c: raw.Last_Activity_Date__c,
        Normalized_Phone__c: raw.Normalized_Phone__c,
        Source_Type__c: raw.Source_Type__c,
        Attribution_Status__c: raw.Attribution_Status__c,
        Meta_Campaign_Id__c: raw.Meta_Campaign_Id__c,
        Meta_Ad_Id__c: raw.Meta_Ad_Id__c,
        Meta_Ad_Headline__c: raw.Meta_Ad_Headline__c,
        Meta_Referral_Url__c: raw.Meta_Referral_Url__c,
        Meta_Ctwa_Clid__c: raw.Meta_Ctwa_Clid__c,
        WhatsApp_Contact_Id__c: raw.WhatsApp_Contact_Id__c,
        Receiving_Phone_Number_Id__c: raw.Receiving_Phone_Number_Id__c,
        Initial_Enquiry__c: raw.Initial_Enquiry__c,
        WA_Window_Expires_At__c: raw.WA_Window_Expires_At__c,
        WA_Window_Type__c: raw.WA_Window_Type__c,
        First_Response_At__c: raw.First_Response_At__c,
        Duplicate_Enquiry_Count__c: raw.Duplicate_Enquiry_Count__c,
        Campaign_Touchpoints__c: Array.isArray(raw.Campaign_Touchpoints__c)
          ? raw.Campaign_Touchpoints__c.slice(0, 50)
          : undefined,
        Discount_Approval_Status__c: raw.Discount_Approval_Status__c,
        Active_Discount_Request_Id__c: raw.Active_Discount_Request_Id__c,
        Standard_Course_Fee__c: raw.Standard_Course_Fee__c,
        Requested_Discount_Amount__c: raw.Requested_Discount_Amount__c,
        Requested_Discount_Percent__c: raw.Requested_Discount_Percent__c,
        Approved_Discount_Amount__c: raw.Approved_Discount_Amount__c,
        Approved_Net_Fee__c: raw.Approved_Net_Fee__c,
        Discount_Approved_By__c: raw.Discount_Approved_By__c,
        Discount_Approval_Date__c: raw.Discount_Approval_Date__c,
        createdDate: raw.createdDate,
        createdBy: raw.createdBy,
        lastModifiedBy: raw.lastModifiedBy,
        lastModifiedDate: raw.lastModifiedDate,
      });

      return pickAllowed(
        {
          id,
          FirstName: firstName,
          LastName: lastName,
          Name: clampNonEmptyString(raw.Name || `${firstName} ${lastName}`, 200, `${firstName} ${lastName}`),
          Company: raw.Company ? clampString(raw.Company, 200) : 'Individual Learner',
          Phone: clampString(raw.Phone, 40, ''),
          Email: clampString(raw.Email, 160, ''),
          City: raw.City ? clampString(raw.City, 120) : '',
          LeadSource: normalizeLeadSource(raw.LeadSource, raw.Channel_Source__c),
          Status: normalizeLegacyLeadStatusToSalesforce(raw.Status),
          Rating: safeEnum(raw.Rating, ['Hot', 'Warm', 'Cold'], 'Warm'),
          Description: raw.Description ? clampString(raw.Description, 1000) : undefined,
          IsConverted: Boolean(raw.IsConverted ?? false),
          OwnerId: clampNonEmptyString(raw.OwnerId, 128, 'usr-3'),
          OwnerName: raw.OwnerName ? clampString(raw.OwnerName, 160) : undefined,
          Allocation_Queue_Id__c: raw.Allocation_Queue_Id__c ? clampString(raw.Allocation_Queue_Id__c, 128) : undefined,
          Allocation_Queue_Name__c: raw.Allocation_Queue_Name__c ? clampString(raw.Allocation_Queue_Name__c, 160) : undefined,
          Queue_Status__c: raw.Queue_Status__c ? clampString(raw.Queue_Status__c, 60) : undefined,
          SLA_Status__c: raw.SLA_Status__c ? clampString(raw.SLA_Status__c, 60) : undefined,
          SLA_Reassign_Count__c: safeNumber(raw.SLA_Reassign_Count__c, 0),
          Course__c: raw.Course__c ? clampString(raw.Course__c, 128) : undefined,
          CourseName__c: raw.CourseName__c ? clampString(raw.CourseName__c, 200) : undefined,
          Training_Type__c: normalizeLeadTrainingType(raw.Training_Type__c),
          Campaign__c: raw.Campaign__c ? clampString(raw.Campaign__c, 128) : undefined,
          CampaignName__c: raw.CampaignName__c ? clampString(raw.CampaignName__c, 200) : undefined,
          Channel_Source__c: clampString(raw.Channel_Source__c, 60, 'Website'),
          Qualification__c: raw.Qualification__c ? clampString(raw.Qualification__c, 120) : undefined,
          Years_of_Experience__c: safeNumber(raw.Years_of_Experience__c, 0),
          Preferred_Mode__c: safeEnum(raw.Preferred_Mode__c, ['Online', 'Classroom', 'Hybrid'], 'Online'),
          Basic_Verified__c: Boolean(raw.Basic_Verified__c ?? false),
          Discussion_Comments__c: raw.Discussion_Comments__c ? clampString(raw.Discussion_Comments__c, 1000) : undefined,
          WhatsApp_Opt_In__c: Boolean(raw.WhatsApp_Opt_In__c ?? true),
          Email_Opt_In__c: Boolean(raw.Email_Opt_In__c ?? true),
          extraFields,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'FirstName', 'LastName', 'Name', 'Company', 'Phone', 'Email', 'City', 'LeadSource',
          'Status', 'Rating', 'Description', 'IsConverted', 'OwnerId', 'OwnerName',
          'Allocation_Queue_Id__c', 'Allocation_Queue_Name__c', 'Queue_Status__c', 'SLA_Status__c',
          'SLA_Reassign_Count__c', 'Course__c', 'CourseName__c', 'Training_Type__c', 'Campaign__c',
          'CampaignName__c', 'Channel_Source__c', 'Qualification__c', 'Years_of_Experience__c',
          'Preferred_Mode__c', 'Basic_Verified__c', 'Discussion_Comments__c', 'WhatsApp_Opt_In__c',
          'Email_Opt_In__c', 'extraFields', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_opportunities': {
      return pickAllowed(
        {
          id,
          Name: clampNonEmptyString(raw.Name, 240, 'Opportunity'),
          AccountId: clampString(raw.AccountId, 128, ''),
          AccountName: raw.AccountName ? clampString(raw.AccountName, 200) : undefined,
          Amount: safeNumber(raw.Amount, 0),
          ExpectedRevenue: safeNumber(raw.ExpectedRevenue, 0),
          CloseDate: clampString(raw.CloseDate, 40, new Date().toISOString().slice(0, 10)),
          StageName: normalizeLegacyStageToSalesforce(raw.StageName),
          Probability: safeNumber(raw.Probability, 25),
          ForecastCategoryName: raw.ForecastCategoryName ? clampString(raw.ForecastCategoryName, 40) : undefined,
          LeadSource: raw.LeadSource ? normalizeLeadSource(raw.LeadSource) : undefined,
          IsClosed: Boolean(raw.IsClosed ?? false),
          IsWon: Boolean(raw.IsWon ?? false),
          OwnerId: clampNonEmptyString(raw.OwnerId, 128, 'usr-2'),
          OwnerName: raw.OwnerName ? clampString(raw.OwnerName, 160) : undefined,
          Course__c: raw.Course__c ? clampString(raw.Course__c, 128) : undefined,
          CourseName__c: raw.CourseName__c ? clampString(raw.CourseName__c, 200) : undefined,
          Primary_Contact__c: raw.Primary_Contact__c ? clampString(raw.Primary_Contact__c, 128) : undefined,
          PrimaryContactName__c: raw.PrimaryContactName__c ? clampString(raw.PrimaryContactName__c, 200) : undefined,
          NextStep: raw.NextStep ? clampString(raw.NextStep, 400) : undefined,
          Loss_Reason__c: raw.Loss_Reason__c ? clampString(raw.Loss_Reason__c, 300) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'Name', 'AccountId', 'AccountName', 'Amount', 'ExpectedRevenue', 'CloseDate',
          'StageName', 'Probability', 'ForecastCategoryName', 'LeadSource', 'IsClosed', 'IsWon',
          'OwnerId', 'OwnerName', 'Course__c', 'CourseName__c', 'Primary_Contact__c',
          'PrimaryContactName__c', 'NextStep', 'Loss_Reason__c', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_referrals': {
      return pickAllowed(
        {
          id,
          Name: clampNonEmptyString(raw.Name, 120, `REF-${id}`),
          Referrer__c: clampNonEmptyString(raw.Referrer__c, 128, 'ref-1'),
          ReferrerName__c: raw.ReferrerName__c ? clampString(raw.ReferrerName__c, 200) : undefined,
          Lead__c: raw.Lead__c ? clampString(raw.Lead__c, 128) : undefined,
          LeadName__c: raw.LeadName__c ? clampString(raw.LeadName__c, 200) : undefined,
          Opportunity__c: raw.Opportunity__c ? clampString(raw.Opportunity__c, 128) : undefined,
          OpportunityName__c: raw.OpportunityName__c ? clampString(raw.OpportunityName__c, 200) : undefined,
          Course_Name__c: raw.Course_Name__c ? clampString(raw.Course_Name__c, 200) : undefined,
          Status__c: safeEnum(raw.Status__c, ['Pending', 'Approved', 'Rejected', 'Paid'], 'Pending'),
          Reward_Amount__c: safeNumber(raw.Reward_Amount__c, 0),
          Notes__c: raw.Notes__c ? clampString(raw.Notes__c, 500) : undefined,
          createdDate: raw.createdDate ? clampString(raw.createdDate, 40) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'Name', 'Referrer__c', 'ReferrerName__c', 'Lead__c', 'LeadName__c',
          'Opportunity__c', 'OpportunityName__c', 'Course_Name__c', 'Status__c',
          'Reward_Amount__c', 'Notes__c', 'createdDate', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_tasks': {
      return pickAllowed(
        {
          id,
          Subject: clampNonEmptyString(raw.Subject, 240, 'Follow-up Task'),
          ActivityDate: clampString(raw.ActivityDate, 40, new Date().toISOString().slice(0, 10)),
          Status: safeEnum(
            raw.Status,
            ['Not Started', 'In Progress', 'Completed', 'Waiting on someone else', 'Deferred'],
            'Not Started'
          ),
          Priority: safeEnum(raw.Priority, ['High', 'Normal', 'Low'], 'Normal'),
          TaskSubtype: raw.TaskSubtype ? clampString(raw.TaskSubtype, 40) : undefined,
          OwnerId: clampNonEmptyString(raw.OwnerId, 128, 'usr-3'),
          OwnerName: raw.OwnerName ? clampString(raw.OwnerName, 160) : undefined,
          Description: raw.Description ? clampString(raw.Description, 1000) : undefined,
          IsClosed: Boolean(raw.IsClosed ?? false),
          IsHighPriority: Boolean(raw.IsHighPriority ?? false),
          Activity_Channel__c: raw.Activity_Channel__c ? clampString(raw.Activity_Channel__c, 40) : undefined,
          Related_Object_Type__c: raw.Related_Object_Type__c ? clampString(raw.Related_Object_Type__c, 40) : undefined,
          Related_Record_Id__c: raw.Related_Record_Id__c ? clampString(raw.Related_Record_Id__c, 128) : undefined,
          Related_Record_Name__c: raw.Related_Record_Name__c ? clampString(raw.Related_Record_Name__c, 200) : undefined,
          createdDate: raw.createdDate ? clampString(raw.createdDate, 40) : undefined,
          createdById: raw.createdById ? clampString(raw.createdById, 128) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'Subject', 'ActivityDate', 'Status', 'Priority', 'TaskSubtype', 'OwnerId',
          'OwnerName', 'Description', 'IsClosed', 'IsHighPriority', 'Activity_Channel__c',
          'Related_Object_Type__c', 'Related_Record_Id__c', 'Related_Record_Name__c',
          'createdDate', 'createdById', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_wa_messages': {
      return pickAllowed(
        {
          id,
          waMessageId: raw.waMessageId ? clampString(raw.waMessageId, 160) : undefined,
          phoneNumberId: raw.phoneNumberId ? clampString(raw.phoneNumberId, 128) : undefined,
          direction: safeEnum(raw.direction, ['Inbound', 'Outbound'], 'Outbound'),
          phone: clampString(raw.phone, 40, ''),
          senderName: clampString(raw.senderName, 160, 'Counsellor'),
          templateName: raw.templateName ? clampString(raw.templateName, 120) : undefined,
          messageType: raw.messageType
            ? safeEnum(raw.messageType, ['text', 'template', 'interactive', 'image', 'document', 'other'], 'text')
            : undefined,
          text: clampNonEmptyString(raw.text, 2000, 'Message'),
          status: safeEnum(raw.status, ['queued', 'sent', 'delivered', 'read', 'failed'], 'sent'),
          timestamp: raw.timestamp ? clampString(raw.timestamp, 40) : undefined,
          deliveryTimestamp: raw.deliveryTimestamp ? clampString(raw.deliveryTimestamp, 40) : undefined,
          readTimestamp: raw.readTimestamp ? clampString(raw.readTimestamp, 40) : undefined,
          errorReason: raw.errorReason ? clampString(raw.errorReason, 300) : undefined,
          campaignId: raw.campaignId ? clampString(raw.campaignId, 128) : undefined,
          campaignName: raw.campaignName ? clampString(raw.campaignName, 200) : undefined,
          metaCampaignId: raw.metaCampaignId ? clampString(raw.metaCampaignId, 128) : undefined,
          metaAdId: raw.metaAdId ? clampString(raw.metaAdId, 128) : undefined,
          metaAdHeadline: raw.metaAdHeadline ? clampString(raw.metaAdHeadline, 240) : undefined,
          referralSourcePlatform: raw.referralSourcePlatform
            ? safeEnum(raw.referralSourcePlatform, ['Facebook', 'Instagram', 'WhatsApp'], 'WhatsApp')
            : undefined,
          relatedObjectType: safeEnum(raw.relatedObjectType, ['Lead', 'Contact', 'Opportunity'], 'Lead'),
          relatedObjectId: clampString(raw.relatedObjectId, 128, ''),
          relatedObjectName: raw.relatedObjectName ? clampString(raw.relatedObjectName, 200) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'waMessageId', 'phoneNumberId', 'direction', 'phone', 'senderName', 'templateName',
          'messageType', 'text', 'status', 'timestamp', 'deliveryTimestamp', 'readTimestamp',
          'errorReason', 'campaignId', 'campaignName', 'metaCampaignId', 'metaAdId',
          'metaAdHeadline', 'referralSourcePlatform', 'relatedObjectType', 'relatedObjectId',
          'relatedObjectName', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_wa_config': {
      const monitoredNumbers = Array.isArray(raw.monitoredNumbers)
        ? raw.monitoredNumbers.slice(0, 30).map((n: any) => stripUndefinedDeep(n))
        : [];
      return pickAllowed(
        {
          id,
          wabaId: clampString(raw.wabaId, 128, ''),
          primaryPhoneNumberId: clampString(raw.primaryPhoneNumberId, 128, ''),
          monitoredNumbers,
          defaultAssignmentMethod: safeEnum(
            raw.defaultAssignmentMethod,
            ['RoundRobin', 'CampaignBased', 'CourseBased', 'AvailabilityBased', 'Manual'],
            'CampaignBased'
          ),
          defaultLeadSource: safeEnum(
            raw.defaultLeadSource,
            ['WhatsApp – Organic', 'WhatsApp – Unknown Campaign'],
            'WhatsApp – Organic'
          ),
          autoAcknowledgeEnabled: Boolean(raw.autoAcknowledgeEnabled ?? false),
          webhookStatus: raw.webhookStatus
            ? safeEnum(raw.webhookStatus, ['Verified', 'Sandbox', 'Error'], 'Sandbox')
            : 'Sandbox',
          connectionStatus: raw.connectionStatus
            ? safeEnum(raw.connectionStatus, ['Connected', 'Sandbox Ready', 'Disconnected', 'Error'], 'Sandbox Ready')
            : 'Sandbox Ready',
          lastWebhookAt: raw.lastWebhookAt ? clampString(raw.lastWebhookAt, 60) : undefined,
          lastTestedAt: raw.lastTestedAt ? clampString(raw.lastTestedAt, 60) : undefined,
          healthSummary: raw.healthSummary ? clampString(raw.healthSummary, 400) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'wabaId', 'primaryPhoneNumberId', 'monitoredNumbers', 'defaultAssignmentMethod',
          'defaultLeadSource', 'autoAcknowledgeEnabled', 'webhookStatus', 'connectionStatus',
          'lastWebhookAt', 'lastTestedAt', 'healthSummary', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_wa_webhook_logs': {
      return pickAllowed(
        {
          id,
          eventId: clampNonEmptyString(raw.eventId, 180, id),
          receivedAt: clampString(raw.receivedAt, 60, new Date().toISOString()),
          eventType: safeEnum(raw.eventType, ['message', 'status', 'unknown'], 'message'),
          status: safeEnum(raw.status, ['Processed', 'Duplicate Skipped', 'Failed', 'Retried'], 'Processed'),
          retryCount: safeNumber(raw.retryCount, 0),
          errorMessage: raw.errorMessage ? clampString(raw.errorMessage, 400) : undefined,
          phoneNumberId: raw.phoneNumberId ? clampString(raw.phoneNumberId, 128) : undefined,
          fromPhone: raw.fromPhone ? clampString(raw.fromPhone, 40) : undefined,
          matchedLeadId: raw.matchedLeadId ? clampString(raw.matchedLeadId, 128) : undefined,
          matchedCampaignId: raw.matchedCampaignId ? clampString(raw.matchedCampaignId, 128) : undefined,
          summary: clampString(raw.summary, 400, 'Meta webhook event'),
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'eventId', 'receivedAt', 'eventType', 'status', 'retryCount', 'errorMessage',
          'phoneNumberId', 'fromPhone', 'matchedLeadId', 'matchedCampaignId', 'summary',
          'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_notifications': {
      return pickAllowed(
        {
          id,
          userId: clampNonEmptyString(raw.userId, 128, 'usr-3'),
          title: clampNonEmptyString(raw.title, 180, 'CRM Alert'),
          message: clampNonEmptyString(raw.message, 600, 'Notification'),
          type: safeEnum(raw.type, ['info', 'warning', 'success', 'task'], 'info'),
          read: Boolean(raw.read ?? false),
          createdDate: raw.createdDate ? clampString(raw.createdDate, 40) : undefined,
          link: raw.link ? clampString(raw.link, 200) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        ['id', 'userId', 'title', 'message', 'type', 'read', 'createdDate', 'link', 'firebaseOwnerUid']
      );
    }

    case 'crm_audit_logs': {
      return pickAllowed(
        {
          id,
          userId: clampNonEmptyString(raw.userId, 128, 'usr-1'),
          userName: clampNonEmptyString(raw.userName, 160, 'System'),
          timestamp: raw.timestamp ? clampString(raw.timestamp, 40) : undefined,
          objectType: clampNonEmptyString(raw.objectType, 60, 'System'),
          recordId: clampNonEmptyString(raw.recordId, 128, 'sys'),
          action: safeEnum(
            raw.action,
            ['CREATE', 'UPDATE', 'DELETE', 'CONVERT', 'ASSIGN', 'APPROVE', 'REJECT', 'EMAIL', 'PASSWORD_RESET'],
            'CREATE'
          ),
          fieldChanged: raw.fieldChanged ? clampString(raw.fieldChanged, 120) : undefined,
          oldValue: raw.oldValue ? clampString(raw.oldValue, 400) : undefined,
          newValue: raw.newValue ? clampString(raw.newValue, 400) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'userId', 'userName', 'timestamp', 'objectType', 'recordId', 'action',
          'fieldChanged', 'oldValue', 'newValue', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_meta': {
      return pickAllowed(
        {
          id,
          seeded: Boolean(raw.seeded ?? false),
          seededAt: raw.seededAt ? clampString(raw.seededAt, 60) : undefined,
          seededByEmail: raw.seededByEmail ? clampString(raw.seededByEmail, 160) : undefined,
          totalSeededDocs: raw.totalSeededDocs !== undefined ? safeNumber(raw.totalSeededDocs, 0) : undefined,
          rolesBootstrapped: raw.rolesBootstrapped !== undefined ? Boolean(raw.rolesBootstrapped) : undefined,
          companySettings: raw.companySettings ? stripUndefinedDeep(raw.companySettings) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'seeded', 'seededAt', 'seededByEmail', 'totalSeededDocs',
          'rolesBootstrapped', 'companySettings', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_discount_approvals': {
      const approverUserIds = Array.isArray(raw.approverUserIds)
        ? raw.approverUserIds.filter((v: any) => typeof v === 'string').slice(0, 4)
        : [];
      const approverNames = Array.isArray(raw.approverNames)
        ? raw.approverNames.filter((v: any) => typeof v === 'string').slice(0, 4)
        : [];
      const approverEmails = Array.isArray(raw.approverEmails)
        ? raw.approverEmails.filter((v: any) => typeof v === 'string').slice(0, 4)
        : [];
      return pickAllowed(
        {
          id,
          requestCode: clampNonEmptyString(raw.requestCode, 40, `DISC-${id}`),
          leadId: clampNonEmptyString(raw.leadId, 128, 'ld-unknown'),
          leadName: clampNonEmptyString(raw.leadName, 200, 'Lead'),
          leadPhone: raw.leadPhone ? clampString(raw.leadPhone, 40) : undefined,
          leadEmail: raw.leadEmail ? clampString(raw.leadEmail, 160) : undefined,
          courseId: raw.courseId ? clampString(raw.courseId, 128) : undefined,
          courseName: clampNonEmptyString(raw.courseName, 200, 'Course'),
          standardFee: safeNumber(raw.standardFee, 0),
          discountType: safeEnum(raw.discountType, ['Fixed INR', 'Percentage'], 'Fixed INR'),
          requestedDiscountValue: safeNumber(raw.requestedDiscountValue, 0),
          discountAmountINR: safeNumber(raw.discountAmountINR, 0),
          discountPercent: safeNumber(raw.discountPercent, 0),
          netPayableFee: safeNumber(raw.netPayableFee, 0),
          justification: clampNonEmptyString(raw.justification, 1000, 'Student fee discount request'),
          requestedByUserId: clampNonEmptyString(raw.requestedByUserId, 128, 'usr-3'),
          requestedByName: clampNonEmptyString(raw.requestedByName, 160, 'Counsellor'),
          requestedByEmail: raw.requestedByEmail ? clampString(raw.requestedByEmail, 160) : undefined,
          requestedAt: clampString(raw.requestedAt, 40, new Date().toISOString().slice(0, 19)),
          status: safeEnum(
            raw.status,
            ['Pending Approval', 'Approved', 'Rejected', 'Withdrawn'],
            'Pending Approval'
          ),
          quorumMode: safeEnum(raw.quorumMode, ['ANY_ONE'], 'ANY_ONE'),
          approverUserIds,
          approverNames,
          approverEmails,
          decidedByUserId: raw.decidedByUserId ? clampString(raw.decidedByUserId, 128) : undefined,
          decidedByName: raw.decidedByName ? clampString(raw.decidedByName, 160) : undefined,
          decidedByEmail: raw.decidedByEmail ? clampString(raw.decidedByEmail, 160) : undefined,
          decidedAt: raw.decidedAt ? clampString(raw.decidedAt, 40) : undefined,
          decisionRemarks: raw.decisionRemarks ? clampString(raw.decisionRemarks, 600) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'requestCode', 'leadId', 'leadName', 'leadPhone', 'leadEmail', 'courseId', 'courseName',
          'standardFee', 'discountType', 'requestedDiscountValue', 'discountAmountINR', 'discountPercent',
          'netPayableFee', 'justification', 'requestedByUserId', 'requestedByName', 'requestedByEmail',
          'requestedAt', 'status', 'quorumMode', 'approverUserIds', 'approverNames', 'approverEmails',
          'decidedByUserId', 'decidedByName', 'decidedByEmail', 'decidedAt', 'decisionRemarks',
          'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_approval_config': {
      const approvers = Array.isArray(raw.approvers)
        ? raw.approvers.slice(0, 4).map((a: any) => stripUndefinedDeep(a))
        : [];
      return pickAllowed(
        {
          id,
          isEnabled: Boolean(raw.isEnabled ?? true),
          quorumMode: safeEnum(raw.quorumMode, ['ANY_ONE'], 'ANY_ONE'),
          maxApproverSlots: safeNumber(raw.maxApproverSlots, 4),
          blockLeadConversionWhilePending: Boolean(raw.blockLeadConversionWhilePending ?? true),
          maxRecommendedDiscountPercent:
            raw.maxRecommendedDiscountPercent !== undefined
              ? safeNumber(raw.maxRecommendedDiscountPercent, 25)
              : undefined,
          approvers,
          updatedBy: raw.updatedBy ? clampString(raw.updatedBy, 160) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'isEnabled', 'quorumMode', 'maxApproverSlots', 'blockLeadConversionWhilePending',
          'maxRecommendedDiscountPercent', 'approvers', 'updatedBy', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_email_config': {
      return pickAllowed(
        {
          id,
          isEnabled: Boolean(raw.isEnabled ?? true),
          senderDisplayName: clampNonEmptyString(raw.senderDisplayName, 160, 'SV Professionals CRM Alerts'),
          replyToEmail: raw.replyToEmail ? clampString(raw.replyToEmail, 160) : undefined,
          notifyManagersOnDiscountRequest: Boolean(raw.notifyManagersOnDiscountRequest ?? true),
          notifyCounsellorOnDiscountDecision: Boolean(raw.notifyCounsellorOnDiscountDecision ?? true),
          notifyOtherManagersOnResolution: Boolean(raw.notifyOtherManagersOnResolution ?? true),
          lastTestedAt: raw.lastTestedAt ? clampString(raw.lastTestedAt, 60) : undefined,
          lastTestStatus: raw.lastTestStatus
            ? safeEnum(raw.lastTestStatus, ['Sent', 'Sandbox Logged', 'Failed'], 'Sandbox Logged')
            : undefined,
          lastTestSummary: raw.lastTestSummary ? clampString(raw.lastTestSummary, 400) : undefined,
          updatedBy: raw.updatedBy ? clampString(raw.updatedBy, 160) : undefined,
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'isEnabled', 'senderDisplayName', 'replyToEmail', 'notifyManagersOnDiscountRequest',
          'notifyCounsellorOnDiscountDecision', 'notifyOtherManagersOnResolution', 'lastTestedAt',
          'lastTestStatus', 'lastTestSummary', 'updatedBy', 'firebaseOwnerUid',
        ]
      );
    }

    case 'crm_email_logs': {
      const toEmails = Array.isArray(raw.toEmails)
        ? raw.toEmails.filter((v: any) => typeof v === 'string').slice(0, 20)
        : [];
      const ccEmails = Array.isArray(raw.ccEmails)
        ? raw.ccEmails.filter((v: any) => typeof v === 'string').slice(0, 20)
        : undefined;
      return pickAllowed(
        {
          id,
          triggerType: safeEnum(
            raw.triggerType,
            ['DISCOUNT_REQUEST', 'DISCOUNT_APPROVED', 'DISCOUNT_REJECTED', 'DIRECT_CRM_EMAIL', 'TEST_EMAIL', 'STAFF_WELCOME'],
            'DIRECT_CRM_EMAIL'
          ),
          toEmails,
          ccEmails: ccEmails && ccEmails.length > 0 ? ccEmails : undefined,
          subject: clampNonEmptyString(raw.subject, 240, 'SV CRM Email'),
          bodyPreview: clampString(raw.bodyPreview, 600, ''),
          status: safeEnum(raw.status, ['Sent', 'Sandbox Logged', 'Failed'], 'Sandbox Logged'),
          providerMode: safeEnum(raw.providerMode, ['Gmail SMTP', 'Sandbox'], 'Sandbox'),
          messageId: raw.messageId ? clampString(raw.messageId, 200) : undefined,
          errorMessage: raw.errorMessage ? clampString(raw.errorMessage, 400) : undefined,
          relatedObjectType: raw.relatedObjectType ? clampString(raw.relatedObjectType, 40) : undefined,
          relatedRecordId: raw.relatedRecordId ? clampString(raw.relatedRecordId, 128) : undefined,
          relatedRecordName: raw.relatedRecordName ? clampString(raw.relatedRecordName, 200) : undefined,
          approvalRequestId: raw.approvalRequestId ? clampString(raw.approvalRequestId, 128) : undefined,
          sentByUserId: raw.sentByUserId ? clampString(raw.sentByUserId, 128) : undefined,
          sentByName: raw.sentByName ? clampString(raw.sentByName, 160) : undefined,
          sentAt: clampString(raw.sentAt, 40, new Date().toISOString().slice(0, 19)),
          firebaseOwnerUid: ownerUid,
        },
        [
          'id', 'triggerType', 'toEmails', 'ccEmails', 'subject', 'bodyPreview', 'status',
          'providerMode', 'messageId', 'errorMessage', 'relatedObjectType', 'relatedRecordId',
          'relatedRecordName', 'approvalRequestId', 'sentByUserId', 'sentByName', 'sentAt',
          'firebaseOwnerUid',
        ]
      );
    }
  }
}

const COLLECTION_META: Record<
  FirestoreCollectionName,
  { label: string; group: CollectionDomainGroup; securitySummary: string }
> = {
  crm_roles: {
    label: 'Roles (4-Role Hierarchy)',
    group: 'Identity & 4-Role RBAC',
    securitySummary: 'Verified User + Owner/Admin · Strict schema & immutable timestamps',
  },
  crm_profiles: {
    label: 'Profiles (4 Role Matrices)',
    group: 'Identity & 4-Role RBAC',
    securitySummary: 'Verified User + Owner/Admin · Object & System permission maps',
  },
  crm_permission_sets: {
    label: 'Permission Sets',
    group: 'Identity & 4-Role RBAC',
    securitySummary: 'Verified User + Owner/Admin · Additive permission grants',
  },
  crm_users: {
    label: 'CRM Users Roster',
    group: 'Identity & 4-Role RBAC',
    securitySummary: 'Active Staff Read · Admin-only Create/Role/Freeze · Self LastLoginDate update',
  },
  crm_auth_directory: {
    label: 'Auth Directory (UID → Role)',
    group: 'Identity & 4-Role RBAC',
    securitySummary: 'Self-Get or Admin · Enforces Role, Active & Frozen checks directly in firestore.rules',
  },
  crm_queues: {
    label: 'Allocation Queues (2 Queues)',
    group: 'Allocation Queues & SLA',
    securitySummary: 'Verified User + Owner/Admin · First-Available & 15m grace window validation',
  },
  crm_sla_policy: {
    label: 'SLA Policy Config (15m / 48h)',
    group: 'Allocation Queues & SLA',
    securitySummary: 'Verified User + Owner/Admin · Numeric threshold validation',
  },
  crm_sla_events: {
    label: 'SLA Breach & Escalation Logs',
    group: 'Allocation Queues & SLA',
    securitySummary: 'Append-only for non-admins · Admin-only edit/delete',
  },
  crm_leads: {
    label: 'Leads',
    group: 'Core CRM Objects',
    securitySummary: 'PII Isolated · Terminal status lock (Converted/Not Converted) + Claim action allowlist',
  },
  crm_opportunities: {
    label: 'Opportunities (11 Stages)',
    group: 'Core CRM Objects',
    securitySummary: 'Terminal stage lock (Closed Won/Closed Lost) for non-admins · Enum stage guard',
  },
  crm_contacts: {
    label: 'Contacts',
    group: 'Core CRM Objects',
    securitySummary: 'PII Isolated · Verified Owner/Admin only',
  },
  crm_accounts: {
    label: 'Accounts',
    group: 'Core CRM Objects',
    securitySummary: 'Verified User + Owner/Admin · Strict key allowlist',
  },
  crm_campaigns: {
    label: 'Campaigns',
    group: 'Core CRM Objects',
    securitySummary: 'Terminal status lock (Completed/Aborted) for non-admins',
  },
  crm_courses: {
    label: 'Courses & Batches',
    group: 'Core CRM Objects',
    securitySummary: 'Verified User + Owner/Admin · INR fee & Training Mode enum check',
  },
  crm_referrers: {
    label: 'Referrers',
    group: 'Core CRM Objects',
    securitySummary: 'PII Isolated · Verified Owner/Admin only',
  },
  crm_referrals: {
    label: 'Referrals & Payouts',
    group: 'Core CRM Objects',
    securitySummary: 'Terminal status lock (Paid) for non-admins',
  },
  crm_tasks: {
    label: 'Tasks & Follow-ups',
    group: 'Activities & Governance',
    securitySummary: 'Verified User + Owner/Admin · Status & Priority enum enforcement',
  },
  crm_wa_messages: {
    label: 'WhatsApp Messages',
    group: 'Activities & Governance',
    securitySummary: 'PII Isolated · Delivery/Read status & Meta referral metadata · Verified Owner/Admin',
  },
  crm_wa_config: {
    label: 'WhatsApp Cloud API Config',
    group: 'Activities & Governance',
    securitySummary: 'Admin-only · Zero secrets in Firestore (tokens stay on server)',
  },
  crm_wa_webhook_logs: {
    label: 'Meta Webhook Event Logs',
    group: 'Activities & Governance',
    securitySummary: 'Admin-only · Idempotent wamid tracking & retry audit',
  },
  crm_discount_approvals: {
    label: 'Lead Discount Approvals (1-of-4)',
    group: 'Activities & Governance',
    securitySummary: 'Single-level 4-Management quorum (any 1 approves) · Terminal decision lock',
  },
  crm_approval_config: {
    label: 'Discount Approval Rules',
    group: 'Activities & Governance',
    securitySummary: 'Admin-only · 4-seat Management approval panel configuration',
  },
  crm_email_config: {
    label: 'Gmail Email Service Config',
    group: 'Activities & Governance',
    securitySummary: 'Admin-only · Non-secret alert preferences (App Password stays on server)',
  },
  crm_email_logs: {
    label: 'Gmail Email Delivery Logs',
    group: 'Activities & Governance',
    securitySummary: 'Append-only audit trail of Gmail SMTP alerts & direct CRM emails',
  },
  crm_notifications: {
    label: 'Notifications',
    group: 'Activities & Governance',
    securitySummary: 'Verified User + Owner/Admin · Read-flag-only update for non-admins',
  },
  crm_audit_logs: {
    label: 'Audit Logs',
    group: 'Activities & Governance',
    securitySummary: 'Immutable for non-admins · Append-only create, Admin-only update/delete',
  },
  crm_meta: {
    label: 'Workspace Meta & Seed Sentinel',
    group: 'Activities & Governance',
    securitySummary: 'Verified User + Owner/Admin · Guards one-click dummy data seeding',
  },
};

export const FIRESTORE_COLLECTIONS_ORDER: FirestoreCollectionName[] = [
  'crm_roles',
  'crm_profiles',
  'crm_permission_sets',
  'crm_users',
  'crm_auth_directory',
  'crm_queues',
  'crm_sla_policy',
  'crm_sla_events',
  'crm_courses',
  'crm_campaigns',
  'crm_referrers',
  'crm_accounts',
  'crm_contacts',
  'crm_leads',
  'crm_opportunities',
  'crm_referrals',
  'crm_tasks',
  'crm_wa_messages',
  'crm_wa_config',
  'crm_wa_webhook_logs',
  'crm_discount_approvals',
  'crm_approval_config',
  'crm_email_config',
  'crm_email_logs',
  'crm_notifications',
  'crm_audit_logs',
  'crm_meta',
];

export function buildSchemaCatalogFromBlueprint(): CollectionSchemaCatalogEntry[] {
  const entities = (blueprint as any).entities || {};
  const firestorePaths = (blueprint as any).firestore || {};

  return FIRESTORE_COLLECTIONS_ORDER.map(colName => {
    const pathKey = Object.keys(firestorePaths).find(k => k.startsWith(`/${colName}/`)) || `/${colName}/{docId}`;
    const pathDef = firestorePaths[pathKey];
    const refStr: string =
      typeof pathDef?.schema === 'string'
        ? pathDef.schema
        : pathDef?.schema?.$ref || '';
    const entityName = refStr.replace('#/entities/', '');
    const entityDef = entities[entityName] || { properties: {}, required: [], description: '' };
    const requiredSet = new Set<string>(entityDef.required || []);

    const fields: BlueprintFieldSpec[] = Object.entries(entityDef.properties || {}).map(
      ([fieldName, def]: [string, any]) => ({
        name: fieldName,
        type: def.type || 'string',
        required: requiredSet.has(fieldName),
        maxLength: def.maxLength,
        minLength: def.minLength,
        enumValues: Array.isArray(def.enum) ? def.enum.map(String) : undefined,
        pattern: def.pattern,
        format: def.format,
        description: def.description,
      })
    );

    const meta = COLLECTION_META[colName];
    return {
      collectionName: colName,
      firestorePath: pathKey,
      entityName,
      label: meta.label,
      group: meta.group,
      description: pathDef?.description || entityDef.description || '',
      fields,
      securitySummary: meta.securitySummary,
    };
  });
}

export const FIRESTORE_SCHEMA_CATALOG: CollectionSchemaCatalogEntry[] = buildSchemaCatalogFromBlueprint();
