/**
 * SV CRM - Typed In-Memory Repository & LocalStorage Data Engine
 * Supports CRUD, Search, Filters, Lead Conversion, WhatsApp Automation, RBAC & Audit Logging.
 * Normalizes any legacy localStorage records transparently into Standard Salesforce Schemas.
 */

import {
  User,
  Lead,
  Contact,
  Account,
  Opportunity,
  Campaign,
  Referrer,
  Referral,
  Course,
  Task,
  WhatsAppMessage,
  WhatsAppTemplate,
  IntegrationConnection,
  AuditLog,
  CRMNote,
  SavedListView,
  ReportConfig,
  DashboardConfig,
  Notification,
  RoleDefinition,
  ProfileDefinition,
  PermissionSetDefinition,
  LeadFlowConfig,
  LeadAssignmentRuleEntry,
  LeadStatus,
  TaskPriority,
  CompanySettings,
  ReferralRewardRule,
  CustomFieldDefinitionRecord,
  ChatterPost,
  FieldDefinition,
  AllocationQueue,
  QueueMemberConfig,
  SLAPolicyConfig,
  SLAEventLog,
  WhatsAppIntegrationConfig,
  WhatsAppWebhookLogRecord,
  CampaignTouchpoint,
  DiscountType,
  DiscountApprovalConfig,
  DiscountApprovalRequest,
  EmailServiceConfig,
  EmailLogRecord,
} from '../types/crm';
import {
  buildDiscountDecisionEmailContent,
  buildDiscountRequestEmailContent,
  checkLeadConversionDiscountGate,
  computeDiscountBreakdown,
  createDefaultDiscountApprovalConfig,
  createDefaultEmailServiceConfig,
  evaluateDiscountDecision,
  getActiveApprovers,
  isApprovalRequestPendingForUser,
  resolveLeadStandardCourseFee,
} from '../utils/discountApprovalEngine';
import {
  buildCampaignTouchpoint,
  IncomingReferralInput,
  normalizeMobileE164,
  resolveMetaCampaignAttribution,
} from '../utils/whatsappMetaEngine';
import { OBJECT_SCHEMAS } from '../metadata/objectSchemas';

import {
  SEED_USERS,
  SEED_ROLES,
  SEED_PROFILES,
  SEED_PERMISSION_SETS,
  SEED_COURSES,
  SEED_CAMPAIGNS,
  SEED_REFERRERS,
  SEED_ACCOUNTS,
  SEED_CONTACTS,
  SEED_LEADS,
  SEED_OPPORTUNITIES,
  SEED_REFERRALS,
  SEED_TASKS,
  SEED_WHATSAPP_TEMPLATES,
  SEED_WHATSAPP_MESSAGES,
  SEED_INTEGRATIONS,
  SEED_REPORTS,
  SEED_DASHBOARDS,
  SEED_SAVED_LIST_VIEWS,
} from './seedData';
import {
  computeSalesforceUserFields,
  isPendingVerificationUser,
} from '../metadata/userManagement';
import {
  computeSalesforceOpportunityFields,
  mapLeadSourceToContactSource,
  mapLeadSourceToSalesforceOpportunity,
  normalizeLegacyStageToSalesforce,
} from '../metadata/opportunityMapping';
import {
  computeSalesforceAccountFields,
  computeSalesforceCampaignFields,
  computeSalesforceContactFields,
  computeSalesforceLeadFields,
  computeSalesforceTaskFields,
  mapChannelSourceToSalesforceLeadSource,
  normalizeLeadTrainingType,
  normalizeLegacyCourse,
  normalizeLegacyReferrer,
} from '../metadata/salesforceMappings';
import {
  createDefaultLeadFlowConfig,
  evaluateLeadAssignmentRule,
} from '../metadata/leadFlow';
import {
  allocateLeadFromQueue,
  computeLeadSlaDeadlines,
  createDefaultAllocationQueues,
  createDefaultSLAPolicy,
  evaluateLeadSlaStatus,
  formatTimestamp,
  getMemberOpenLeadLoad,
  isUserActiveEligible,
  runSlaSchedulerSweep,
} from '../metadata/allocationQueue';
import {
  getOpportunityStageDefaultNextStep,
} from '../metadata/objectWorkflows';
import {
  canManageTargetUser,
  canPerformObjectAction,
  getUserCapabilities,
  resolveConvertedOpportunityOwner,
} from '../metadata/accessControl';

const STORAGE_KEY = 'sv_crm_data_v2';

const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: 'SV Professionals Training Pvt Ltd',
  legalEntity: 'SV Professionals Education & Upskilling India Pvt Ltd',
  gstin: '27AABCS1429B1Z5',
  supportEmail: 'admissions@svprofessionals.in',
  supportPhone: '+91 22 4098 7100',
  website: 'https://www.svprofessionals.in',
  currencyFormat: 'INR (Indian Rupee - ₹ / Lakh / Crore)',
  timezone: 'IST (GMT+5:30)',
  dateFormat: 'DD-MMM-YYYY',
  fiscalYearStartMonth: 'April',
};

const DEFAULT_REFERRAL_REWARD_RULES: ReferralRewardRule[] = [
  {
    id: 'rr-1',
    referrerType: 'Alumni',
    rewardType: 'Fixed INR',
    rewardValue: 5000,
    minCourseFee: 75000,
    autoApproveOnClosedWon: true,
    payoutMethod: 'UPI',
    isActive: true,
    notes: 'Standard SV Alumni flat reward credited after seat confirmation.',
  },
  {
    id: 'rr-2',
    referrerType: 'Staff',
    rewardType: 'Fixed INR',
    rewardValue: 8000,
    minCourseFee: 100000,
    autoApproveOnClosedWon: true,
    payoutMethod: 'Bank Transfer',
    isActive: true,
    notes: 'Faculty & staff academic referral honorarium for verified admissions.',
  },
  {
    id: 'rr-3',
    referrerType: 'Student',
    rewardType: 'Fixed INR',
    rewardValue: 4000,
    minCourseFee: 60000,
    autoApproveOnClosedWon: true,
    payoutMethod: 'UPI',
    isActive: true,
    notes: 'Peer-to-peer referral bonus for active cohort learners.',
  },
  {
    id: 'rr-4',
    referrerType: 'Partner',
    rewardType: 'Percentage',
    rewardValue: 10,
    minCourseFee: 120000,
    autoApproveOnClosedWon: false,
    payoutMethod: 'Bank Transfer',
    isActive: true,
    notes: 'Placement consultancy / corporate HR channel partner commission slab.',
  },
];

// Capture baseline picklists & schema fields at boot so Setup edits & resets work deterministically
const BASELINE_PICKLISTS: Record<string, Record<string, string[]>> = {};
const BASELINE_FIELD_NAMES: Record<string, Set<string>> = {};
Object.keys(OBJECT_SCHEMAS).forEach(objKey => {
  BASELINE_PICKLISTS[objKey] = {};
  BASELINE_FIELD_NAMES[objKey] = new Set(OBJECT_SCHEMAS[objKey].fields.map(f => f.apiName));
  OBJECT_SCHEMAS[objKey].fields.forEach(f => {
    if (f.type === 'picklist' && Array.isArray(f.picklistOptions)) {
      BASELINE_PICKLISTS[objKey][f.apiName] = [...f.picklistOptions];
    }
  });
});

interface DataStore {
  users: User[];
  roles: RoleDefinition[];
  profiles: ProfileDefinition[];
  permissionSets: PermissionSetDefinition[];
  leads: Lead[];
  contacts: Contact[];
  accounts: Account[];
  opportunities: Opportunity[];
  campaigns: Campaign[];
  referrers: Referrer[];
  referrals: Referral[];
  courses: Course[];
  tasks: Task[];
  messages: WhatsAppMessage[];
  templates: WhatsAppTemplate[];
  integrations: IntegrationConnection[];
  reports: ReportConfig[];
  dashboards: DashboardConfig[];
  savedListViews: SavedListView[];
  auditLogs: AuditLog[];
  notes: CRMNote[];
  notifications: Notification[];
  leadFlowConfig: LeadFlowConfig;
  companySettings: CompanySettings;
  referralRewardRules: ReferralRewardRule[];
  customFields: CustomFieldDefinitionRecord[];
  picklistOverrides: Record<string, Record<string, string[]>>;
  chatterPosts: ChatterPost[];
  allocationQueues: AllocationQueue[];
  slaPolicy: SLAPolicyConfig;
  slaEventLogs: SLAEventLog[];
  notifiedOverdueTaskIds: string[];
  whatsappConfig: WhatsAppIntegrationConfig;
  whatsappWebhookLogs: WhatsAppWebhookLogRecord[];
  discountApprovalConfig: DiscountApprovalConfig;
  discountApprovals: DiscountApprovalRequest[];
  emailServiceConfig: EmailServiceConfig;
  emailLogs: EmailLogRecord[];
}

export function createDefaultWhatsAppConfig(): WhatsAppIntegrationConfig {
  return {
    id: 'wa-config-primary',
    wabaId: 'WABA_SVP_INDIA_01',
    primaryPhoneNumberId: '10492837465',
    monitoredNumbers: [
      {
        id: 'wa-num-1',
        label: 'SVP Admissions Desk (Primary)',
        displayPhone: '+91 98200 11223',
        phoneNumberId: '10492837465',
        defaultCourseId: 'crs-1',
        defaultQueueId: 'queue-1',
        isActive: true,
      },
      {
        id: 'wa-num-2',
        label: 'SVP Finance & Executive Desk',
        displayPhone: '+91 98200 44556',
        phoneNumberId: '10492837999',
        defaultCourseId: 'crs-2',
        defaultQueueId: 'queue-2',
        isActive: true,
      },
    ],
    defaultAssignmentMethod: 'CampaignBased',
    defaultLeadSource: 'WhatsApp – Organic',
    autoAcknowledgeEnabled: false,
    webhookStatus: 'Sandbox',
    connectionStatus: 'Sandbox Ready',
    healthSummary: 'Official Meta Cloud API proxy active. Configure server secrets to enable live traffic.',
  };
}

class DataRepository {
  private store: DataStore;
  private firestoreSyncSink?: (collectionName: string, record: Record<string, any>) => void;

  constructor() {
    this.store = this.loadStore();
    this.syncSchemaMetadataFromStore();
  }

  public setFirestoreSyncSink(sink?: (collectionName: string, record: Record<string, any>) => void) {
    this.firestoreSyncSink = sink;
  }

  private emitFirestoreSync(objectOrCollection: string, record: Record<string, any> | null | undefined) {
    if (!this.firestoreSyncSink || !record || !record.id) return;
    const map: Record<string, string> = {
      Lead: 'crm_leads',
      Contact: 'crm_contacts',
      Account: 'crm_accounts',
      Opportunity: 'crm_opportunities',
      Campaign: 'crm_campaigns',
      Referrer: 'crm_referrers',
      Referral: 'crm_referrals',
      Course: 'crm_courses',
      Task: 'crm_tasks',
      User: 'crm_users',
      AllocationQueue: 'crm_queues',
      SLAPolicy: 'crm_sla_policy',
      WhatsAppMessage: 'crm_wa_messages',
      WhatsAppConfig: 'crm_wa_config',
      WhatsAppWebhookLog: 'crm_wa_webhook_logs',
      DiscountApproval: 'crm_discount_approvals',
      DiscountApprovalConfig: 'crm_approval_config',
      EmailServiceConfig: 'crm_email_config',
      EmailLog: 'crm_email_logs',
      Notification: 'crm_notifications',
      AuditLog: 'crm_audit_logs',
    };
    const targetCol = map[objectOrCollection] || objectOrCollection;
    this.firestoreSyncSink(targetCol, record);
  }

  private loadStore(): DataStore {
    try {
      const saved =
        typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      if (saved) {
        const parsed: DataStore = JSON.parse(saved);
        const salesExecProfile = Array.isArray(parsed.profiles)
          ? parsed.profiles.find(p => p.id === 'prof-sales-exec')
          : undefined;
        const isLegacyRbac =
          !Array.isArray(parsed.profiles) ||
          !parsed.profiles.some(p => p.Name === 'Operations Admin') ||
          Boolean(salesExecProfile?.ObjectPermissions?.Opportunity?.read) ||
          Boolean(salesExecProfile?.ObjectPermissions?.Task?.read) ||
          Boolean(salesExecProfile?.ObjectPermissions?.Contact?.read) ||
          (Array.isArray(parsed.users) &&
            parsed.users.some(u => u.ProfileName === 'Standard User'));

        if (isLegacyRbac) {
          parsed.roles = [...SEED_ROLES];
          parsed.profiles = [...SEED_PROFILES];
          parsed.permissionSets = [...SEED_PERMISSION_SETS];
          parsed.users = [...SEED_USERS];
          parsed.leadFlowConfig = createDefaultLeadFlowConfig();

          const ownerNameMap = new Map(SEED_USERS.map(u => [u.id, u.Name]));
          const remapOwnerId = (oid: string | undefined, objectType: string): string => {
            if (oid === 'usr-7' || oid === 'usr-8') {
              return 'usr-2';
            }
            if (objectType === 'Opportunity' && (oid === 'usr-3' || oid === 'usr-4')) {
              return 'usr-2';
            }
            if ((objectType === 'Contact' || objectType === 'Task') && oid === 'usr-4') {
              return 'usr-3';
            }
            if (objectType === 'Account' && oid === 'usr-4') {
              return 'usr-2';
            }
            return oid || 'usr-2';
          };

          const remapList = (arr: any[] | undefined, objectType: string) => {
            if (!Array.isArray(arr)) return;
            arr.forEach(rec => {
              const oldOid = rec.OwnerId || rec.ownerId || rec.assignedToId;
              const nextOid = remapOwnerId(oldOid, objectType);
              if (nextOid !== oldOid) {
                rec.OwnerId = nextOid;
                rec.OwnerName = ownerNameMap.get(nextOid) || 'Priya Sundaram';
              }
            });
          };

          remapList(parsed.leads, 'Lead');
          remapList(parsed.contacts, 'Contact');
          remapList(parsed.accounts, 'Account');
          remapList(parsed.opportunities, 'Opportunity');
          remapList(parsed.campaigns, 'Campaign');
          remapList(parsed.tasks, 'Task');

          if (Array.isArray(parsed.notifications)) {
            parsed.notifications = parsed.notifications.map(n =>
              n.userId === 'usr-7' || n.userId === 'usr-8'
                ? { ...n, userId: 'usr-3' }
                : n
            );
          }
        }

        if (!Array.isArray(parsed.roles) || parsed.roles.length === 0) {
          parsed.roles = [...SEED_ROLES];
        }
        if (!Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
          parsed.profiles = [...SEED_PROFILES];
        } else {
          // Ensure Operations Admin has ManageUsers & ManageQueuesSLA enabled without CustomizeApplication
          parsed.profiles = parsed.profiles.map((p: any) =>
            p.id === 'prof-ops-admin' || p.Name === 'Operations Admin'
              ? {
                  ...p,
                  SystemPermissions: {
                    ...p.SystemPermissions,
                    ManageUsers: true,
                    ManageQueuesSLA: true,
                    CustomizeApplication: false,
                  },
                }
              : p.id === 'prof-sys-admin' || p.Name === 'System Administrator'
              ? {
                  ...p,
                  SystemPermissions: {
                    ...p.SystemPermissions,
                    ManageQueuesSLA: true,
                  },
                }
              : p
          );
        }
        if (!Array.isArray(parsed.permissionSets) || parsed.permissionSets.length === 0) {
          parsed.permissionSets = [...SEED_PERMISSION_SETS];
        }
        if (Array.isArray(parsed.users)) {
          // Upgrade stored users roster smoothly with new default counsellors (usr-5, usr-6) if missing
          const existingIds = new Set(parsed.users.map((u: any) => u.id));
          const mergedRawUsers = [...parsed.users];
          SEED_USERS.forEach(su => {
            if (!existingIds.has(su.id)) {
              mergedRawUsers.push(su);
            }
          });
          parsed.users = mergedRawUsers.reduce<User[]>((acc, raw: any) => {
            acc.push(computeSalesforceUserFields(raw, mergedRawUsers, parsed.roles, parsed.profiles));
            return acc;
          }, []);
        } else {
          parsed.users = [...SEED_USERS];
        }
        const hasLegacyThreeQueues =
          !Array.isArray(parsed.allocationQueues) ||
          parsed.allocationQueues.length !== 2 ||
          parsed.allocationQueues.some((q: any) => q.id === 'queue-3');
        if (hasLegacyThreeQueues) {
          parsed.allocationQueues = createDefaultAllocationQueues();
        }
        if (!parsed.slaPolicy || typeof parsed.slaPolicy.firstResponseSlaMinutes !== 'number') {
          parsed.slaPolicy = createDefaultSLAPolicy();
        } else if (parsed.slaPolicy.warmResponseSlaMinutes === 240) {
          parsed.slaPolicy = {
            ...parsed.slaPolicy,
            warmResponseSlaMinutes: 15,
          };
        }
        if (!Array.isArray(parsed.slaEventLogs)) {
          parsed.slaEventLogs = [];
        }
        if (!Array.isArray(parsed.notifiedOverdueTaskIds)) {
          parsed.notifiedOverdueTaskIds = [];
        }
        if (isLegacyRbac) {
          this.saveStore(parsed);
        }
        // Normalize independent lookup entities first
        if (Array.isArray(parsed.courses)) {
          parsed.courses = parsed.courses.map((raw: any) => normalizeLegacyCourse(raw));
        }
        if (Array.isArray(parsed.referrers)) {
          parsed.referrers = parsed.referrers.map((raw: any) => normalizeLegacyReferrer(raw));
        }
        if (Array.isArray(parsed.campaigns)) {
          parsed.campaigns = parsed.campaigns.map((raw: any) => this.normalizeCampaignRecord(raw, parsed));
        }
        if (Array.isArray(parsed.accounts)) {
          parsed.accounts = parsed.accounts.map((raw: any) => this.normalizeAccountRecord(raw, parsed));
        }
        if (Array.isArray(parsed.contacts)) {
          parsed.contacts = parsed.contacts.map((raw: any) => this.normalizeContactRecord(raw, parsed));
        }
        if (Array.isArray(parsed.leads)) {
          parsed.leads = parsed.leads.map((raw: any) => this.normalizeLeadRecord(raw, parsed));
        }
        if (Array.isArray(parsed.opportunities)) {
          parsed.opportunities = parsed.opportunities.map((raw: any) => this.normalizeOpportunityRecord(raw, parsed));
        }
        if (Array.isArray(parsed.tasks)) {
          parsed.tasks = parsed.tasks.map((raw: any) => this.normalizeTaskRecord(raw, parsed));
        }
        if (Array.isArray(parsed.referrals)) {
          parsed.referrals = parsed.referrals.map((raw: any) => this.normalizeReferralRecord(raw));
        }
        if (Array.isArray(parsed.reports)) {
          parsed.reports = parsed.reports.map(r => this.normalizeReportConfig(r));
        }
        if (
          !parsed.leadFlowConfig ||
          !Array.isArray(parsed.leadFlowConfig.assignmentRules) ||
          parsed.leadFlowConfig.assignmentRules.some(
            (r: LeadAssignmentRuleEntry) =>
              r.queueId === 'queue-3' ||
              r.id === 'lar-5' ||
              ((r.id === 'lar-1' || r.id === 'lar-2' || r.id === 'lar-3') && r.strategy === 'SpecificUser')
          )
        ) {
          parsed.leadFlowConfig = createDefaultLeadFlowConfig();
        }
        if (!parsed.companySettings) {
          parsed.companySettings = { ...DEFAULT_COMPANY_SETTINGS };
        }
        if (!Array.isArray(parsed.referralRewardRules) || parsed.referralRewardRules.length === 0) {
          parsed.referralRewardRules = DEFAULT_REFERRAL_REWARD_RULES.map(r => ({ ...r }));
        }
        if (!Array.isArray(parsed.customFields)) {
          parsed.customFields = [];
        }
        if (!parsed.picklistOverrides || typeof parsed.picklistOverrides !== 'object') {
          parsed.picklistOverrides = {};
        }
        if (!Array.isArray(parsed.chatterPosts)) {
          parsed.chatterPosts = [];
        }
        if (!parsed.discountApprovalConfig || !Array.isArray(parsed.discountApprovalConfig.approvers)) {
          parsed.discountApprovalConfig = createDefaultDiscountApprovalConfig(parsed.users || SEED_USERS);
        }
        if (!Array.isArray(parsed.discountApprovals)) {
          parsed.discountApprovals = this.createSeedDiscountApprovals(
            parsed.users || SEED_USERS,
            parsed.discountApprovalConfig
          );
        }
        if (!parsed.emailServiceConfig || !parsed.emailServiceConfig.id) {
          parsed.emailServiceConfig = createDefaultEmailServiceConfig();
        }
        if (!Array.isArray(parsed.emailLogs)) {
          parsed.emailLogs = this.createSeedEmailLogs();
        }
        return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse localStorage data for SV CRM, loading seed data.', e);
    }

    const initialStore: DataStore = {
      users: [...SEED_USERS],
      roles: [...SEED_ROLES],
      profiles: [...SEED_PROFILES],
      permissionSets: [...SEED_PERMISSION_SETS],
      leads: [...SEED_LEADS],
      contacts: [...SEED_CONTACTS],
      accounts: [...SEED_ACCOUNTS],
      opportunities: [...SEED_OPPORTUNITIES],
      campaigns: [...SEED_CAMPAIGNS],
      referrers: [...SEED_REFERRERS],
      referrals: [...SEED_REFERRALS],
      courses: [...SEED_COURSES],
      tasks: [...SEED_TASKS],
      messages: [...SEED_WHATSAPP_MESSAGES],
      templates: [...SEED_WHATSAPP_TEMPLATES],
      integrations: [...SEED_INTEGRATIONS],
      reports: [...SEED_REPORTS],
      dashboards: [...SEED_DASHBOARDS],
      savedListViews: [...SEED_SAVED_LIST_VIEWS],
      auditLogs: [
        {
          id: 'log-1',
          userId: 'usr-1',
          userName: 'Rajesh Sharma',
          timestamp: '2026-11-12 08:30:00',
          objectType: 'System',
          recordId: 'sys',
          action: 'CREATE',
          fieldChanged: 'System Boot',
          newValue: 'Initial Data Seeded',
        },
      ],
      notes: [
        {
          id: 'note-1',
          relatedObjectType: 'Lead',
          relatedObjectId: 'ld-101',
          content: 'Candidate requested weekend classroom batch details.',
          createdById: 'usr-3',
          createdByName: 'Amitabh Verma',
          createdDate: '2026-11-10 15:00:00',
        },
      ],
      notifications: [
        {
          id: 'notif-1',
          userId: 'usr-3',
          title: 'Overdue Follow-Up',
          message: 'Task "Follow up with Rohan Kapoor" is due today.',
          type: 'task',
          read: false,
          createdDate: '2026-11-12 09:00:00',
          link: '/Leads/ld-101',
        },
        {
          id: 'notif-2',
          userId: 'usr-4',
          title: 'New Incoming Lead',
          message: 'New lead Meenakshi Sundaram assigned to you from LinkedIn Ads.',
          type: 'info',
          read: false,
          createdDate: '2026-11-11 18:20:00',
          link: '/Leads/ld-102',
        },
      ],
      leadFlowConfig: createDefaultLeadFlowConfig(),
      companySettings: { ...DEFAULT_COMPANY_SETTINGS },
      referralRewardRules: DEFAULT_REFERRAL_REWARD_RULES.map(r => ({ ...r })),
      customFields: [],
      picklistOverrides: {},
      chatterPosts: [
        {
          id: 'post-seed-1',
          relatedObjectType: 'Lead',
          relatedObjectId: 'ld-101',
          authorId: 'usr-1',
          authorName: 'Rajesh Sharma',
          authorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
          content: '@Priya Sundaram Please review Rohan Kapoor profile for fast-track weekend batch counselling.',
          timestamp: '2026-11-12 09:15:00',
        },
      ],
      allocationQueues: createDefaultAllocationQueues(),
      slaPolicy: createDefaultSLAPolicy(),
      slaEventLogs: [],
      notifiedOverdueTaskIds: [],
      whatsappConfig: createDefaultWhatsAppConfig(),
      whatsappWebhookLogs: [],
      discountApprovalConfig: createDefaultDiscountApprovalConfig([...SEED_USERS]),
      discountApprovals: [],
      emailServiceConfig: createDefaultEmailServiceConfig(),
      emailLogs: this.createSeedEmailLogs(),
    };

    initialStore.discountApprovals = this.createSeedDiscountApprovals(
      initialStore.users,
      initialStore.discountApprovalConfig
    );

    // Sync seeded discount approval states onto their respective unconverted leads
    const shrutiLead = initialStore.leads.find(l => l.id === 'ld-104');
    if (shrutiLead) {
      shrutiLead.Discount_Approval_Status__c = 'Pending Approval';
      shrutiLead.Active_Discount_Request_Id__c = 'dap-seed-1';
      shrutiLead.Standard_Course_Fee__c = 120000;
      shrutiLead.Requested_Discount_Amount__c = 12000;
      shrutiLead.Requested_Discount_Percent__c = 10;
    }
    const tusharLead = initialStore.leads.find(l => l.id === 'ld-103');
    if (tusharLead) {
      tusharLead.Discount_Approval_Status__c = 'Approved';
      tusharLead.Active_Discount_Request_Id__c = 'dap-seed-2';
      tusharLead.Standard_Course_Fee__c = 95000;
      tusharLead.Requested_Discount_Amount__c = 9500;
      tusharLead.Requested_Discount_Percent__c = 10;
      tusharLead.Approved_Discount_Amount__c = 9500;
      tusharLead.Approved_Net_Fee__c = 85500;
      tusharLead.Discount_Approved_By__c = 'Rajesh Sharma';
      tusharLead.Discount_Approval_Date__c = '2026-11-11 16:45:00';
    }

    this.saveStore(initialStore);
    return initialStore;
  }

  private createSeedDiscountApprovals(
    users: User[],
    config: DiscountApprovalConfig
  ): DiscountApprovalRequest[] {
    const activePanel = getActiveApprovers(config);
    const panelIds = activePanel.map(a => a.userId);
    const panelNames = activePanel.map(a => a.name);
    const panelEmails = activePanel.map(a => a.email);
    const amitabh = users.find(u => u.id === 'usr-3');
    const neha = users.find(u => u.id === 'usr-5');

    return [
      {
        id: 'dap-seed-1',
        requestCode: 'DISC-2026-001',
        leadId: 'ld-104',
        leadName: 'Shruti Joshi',
        leadPhone: '+91 98224 88990',
        leadEmail: 'shruti.joshi@rediffmail.com',
        courseId: 'crs-4',
        courseName: 'HR Analytics & Talent Management',
        standardFee: 120000,
        discountType: 'Percentage',
        requestedDiscountValue: 10,
        discountAmountINR: 12000,
        discountPercent: 10,
        netPayableFee: 108000,
        justification: 'Alumni referral (Rohan Mehta) + full upfront fee commitment for Saturday Pune classroom cohort.',
        requestedByUserId: amitabh?.id || 'usr-3',
        requestedByName: amitabh?.Name || 'Amitabh Verma',
        requestedByEmail: amitabh?.Email || 'amitabh.v@svprofessionals.in',
        requestedAt: '2026-11-12 10:15:00',
        status: 'Pending Approval',
        quorumMode: 'ANY_ONE',
        approverUserIds: panelIds,
        approverNames: panelNames,
        approverEmails: panelEmails,
      },
      {
        id: 'dap-seed-2',
        requestCode: 'DISC-2026-002',
        leadId: 'ld-103',
        leadName: 'Tushar Bhalla',
        leadPhone: '+91 98115 77889',
        leadEmail: 'tushar.bhalla@outlook.com',
        courseId: 'crs-3',
        courseName: 'Digital Marketing Growth Masterclass',
        standardFee: 95000,
        discountType: 'Fixed INR',
        requestedDiscountValue: 9500,
        discountAmountINR: 9500,
        discountPercent: 10,
        netPayableFee: 85500,
        justification: 'Early-bird startup founder cohort grant for Q4 Digital Marketing batch.',
        requestedByUserId: neha?.id || 'usr-5',
        requestedByName: neha?.Name || 'Neha Kulkarni',
        requestedByEmail: neha?.Email || 'neha.k@svprofessionals.in',
        requestedAt: '2026-11-11 14:20:00',
        status: 'Approved',
        quorumMode: 'ANY_ONE',
        approverUserIds: panelIds,
        approverNames: panelNames,
        approverEmails: panelEmails,
        decidedByUserId: 'usr-1',
        decidedByName: 'Rajesh Sharma',
        decidedByEmail: 'rajesh.sharma@svprofessionals.in',
        decidedAt: '2026-11-11 16:45:00',
        decisionRemarks: 'Approved 10% early-bird scholarship for confirmed Q4 enrolment.',
      },
    ];
  }

  private createSeedEmailLogs(): EmailLogRecord[] {
    return [
      {
        id: 'eml-seed-1',
        triggerType: 'DISCOUNT_REQUEST',
        toEmails: [
          'rajesh.sharma@svprofessionals.in',
          'vikram.malhotra@svprofessionals.in',
          'priya.s@svprofessionals.in',
          'deepak.menon@svprofessionals.in',
        ],
        subject: '[Approval Needed] Student Discount ₹12,000 (10%) — Shruti Joshi',
        bodyPreview: 'Amitabh Verma requested a 10% (₹12,000) Alumni referral discount on HR Analytics & Talent Management. Any 1 of 4 Management approvers can decide.',
        status: 'Sandbox Logged',
        providerMode: 'Sandbox',
        relatedObjectType: 'Lead',
        relatedRecordId: 'ld-104',
        relatedRecordName: 'Shruti Joshi',
        approvalRequestId: 'dap-seed-1',
        sentByUserId: 'usr-3',
        sentByName: 'Amitabh Verma',
        sentAt: '2026-11-12 10:15:02',
      },
      {
        id: 'eml-seed-2',
        triggerType: 'DISCOUNT_APPROVED',
        toEmails: ['neha.k@svprofessionals.in'],
        ccEmails: [
          'vikram.malhotra@svprofessionals.in',
          'priya.s@svprofessionals.in',
          'deepak.menon@svprofessionals.in',
        ],
        subject: '[Discount APPROVED] Tushar Bhalla (DISC-2026-002) — Decided by Rajesh Sharma',
        bodyPreview: 'Your discount request for ₹9,500 (10%) on Digital Marketing Growth Masterclass was APPROVED by Rajesh Sharma. Net fee: ₹85,500.',
        status: 'Sandbox Logged',
        providerMode: 'Sandbox',
        relatedObjectType: 'Lead',
        relatedRecordId: 'ld-103',
        relatedRecordName: 'Tushar Bhalla',
        approvalRequestId: 'dap-seed-2',
        sentByUserId: 'usr-1',
        sentByName: 'Rajesh Sharma',
        sentAt: '2026-11-11 16:45:03',
      },
    ];
  }

  private syncSchemaMetadataFromStore() {
    // 1. Restore baseline picklists & remove previously injected dynamic custom fields
    Object.keys(OBJECT_SCHEMAS).forEach(objKey => {
      const schema = OBJECT_SCHEMAS[objKey];
      const baseNames = BASELINE_FIELD_NAMES[objKey] || new Set<string>();
      schema.fields = schema.fields.filter(f => baseNames.has(f.apiName));
      schema.sections = schema.sections.filter(s => s.title !== 'Custom Admin Fields');
      schema.fields.forEach(f => {
        if (f.type === 'picklist' && BASELINE_PICKLISTS[objKey]?.[f.apiName]) {
          f.picklistOptions = [...BASELINE_PICKLISTS[objKey][f.apiName]];
        }
      });
    });

    // 2. Apply persisted dynamic custom fields into schema.fields and Custom Admin Fields section
    (this.store.customFields || []).forEach(entry => {
      const schema = OBJECT_SCHEMAS[entry.objectKey];
      if (!schema) return;
      if (!schema.fields.some(f => f.apiName === entry.field.apiName)) {
        schema.fields.push({ ...entry.field });
      }
      let customSec = schema.sections.find(s => s.title === 'Custom Admin Fields');
      if (!customSec) {
        customSec = { title: 'Custom Admin Fields', fields: [] };
        schema.sections.push(customSec);
      }
      if (!customSec.fields.includes(entry.field.apiName)) {
        customSec.fields.push(entry.field.apiName);
      }
    });

    // 3. Apply persisted picklist overrides
    const overrides = this.store.picklistOverrides || {};
    Object.keys(overrides).forEach(objKey => {
      const schema = OBJECT_SCHEMAS[objKey];
      if (!schema) return;
      const fieldMap = overrides[objKey] || {};
      Object.keys(fieldMap).forEach(apiName => {
        const fieldDef = schema.fields.find(f => f.apiName === apiName);
        if (fieldDef && Array.isArray(fieldMap[apiName])) {
          fieldDef.picklistOptions = [...fieldMap[apiName]];
        }
      });
    });
  }

  private saveStore(store?: DataStore) {
    if (typeof localStorage === 'undefined') return;
    const dataToSave = store || this.store;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
    } catch (e) {
      console.error('Failed to save SV CRM store to localStorage', e);
    }
  }

  public resetToSeedData() {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
    this.store = this.loadStore();
    this.syncSchemaMetadataFromStore();
  }

  private normalizeReportConfig(r: ReportConfig): ReportConfig {
    if (r.id === 'rpt-1' && (r.groupBy === 'source' || r.columns.includes('firstName'))) {
      return {
        ...r,
        columns: ['Name', 'Channel_Source__c', 'Status', 'createdDate'],
        groupBy: 'Channel_Source__c',
      };
    }
    if (r.id === 'rpt-2' && (r.groupBy === 'status' || r.columns.includes('firstName'))) {
      return {
        ...r,
        columns: ['Name', 'Status', 'CourseName__c'],
        groupBy: 'Status',
      };
    }
    if (r.id === 'rpt-3' && (r.groupBy === 'stage' || r.aggregateField === 'expectedFee')) {
      return {
        ...r,
        description: 'Total Amount (INR) across Salesforce Opportunity stages.',
        columns: ['Name', 'CourseName__c', 'StageName', 'Amount', 'ExpectedRevenue', 'OwnerName'],
        groupBy: 'StageName',
        aggregateField: 'Amount',
      };
    }
    if (r.id === 'rpt-4' && (r.groupBy === 'name' || r.aggregateField === 'leadsCount')) {
      return {
        ...r,
        columns: ['Name', 'Type', 'BudgetedCost', 'ActualCost', 'NumberOfLeads', 'Enrolments_Count__c'],
        groupBy: 'Name',
        aggregateField: 'NumberOfLeads',
      };
    }
    if (r.id === 'rpt-5' && (r.groupBy === 'ownerName' || r.columns.includes('firstName'))) {
      return {
        ...r,
        columns: ['Name', 'OwnerName', 'Status'],
        groupBy: 'OwnerName',
      };
    }
    return r;
  }

  private normalizeLeadRecord(raw: any, storeRef?: DataStore): Lead {
    const users = storeRef?.users || this.store?.users || [];
    const courses = storeRef?.courses || this.store?.courses || [];
    const campaigns = storeRef?.campaigns || this.store?.campaigns || [];
    const referrers = storeRef?.referrers || this.store?.referrers || [];

    const computed = computeSalesforceLeadFields(raw);
    const ownerId = raw.OwnerId || raw.ownerId || users[0]?.id || 'usr-1';
    const courseId = raw.Course__c || raw.courseId;
    const campaignId = raw.Campaign__c || raw.campaignId;
    const referrerId = raw.Referrer__c || raw.referrerId;

    const queues = storeRef?.allocationQueues || this.store?.allocationQueues || [];
    const owner = users.find(u => u.id === ownerId);
    const ownerQueue = ownerId?.startsWith('queue-') ? queues.find(q => q.id === ownerId) : undefined;
    const crs = courses.find(c => c.id === courseId);
    const cmp = campaigns.find(c => c.id === campaignId);
    const ref = referrers.find(r => r.id === referrerId);

    const {
      firstName: _f,
      lastName: _l,
      phone: _p,
      email: _e,
      city: _c,
      courseId: _cid,
      courseName: _cname,
      source: _src,
      campaignId: _cmpId,
      campaignName: _cmpName,
      referrerId: _refId,
      referrerName: _refName,
      status: _st,
      rating: _rt,
      ownerId: _oid,
      ownerName: _oname,
      qualification: _qual,
      yearsExperience: _yoe,
      preferredMode: _pm,
      consentWhatsApp: _cwa,
      consentEmail: _cem,
      consentTimestamp: _cts,
      utmSource: _us,
      utmMedium: _um,
      utmCampaign: _uc,
      notes: _nt,
      lastActivityDate: _lad,
      ...rest
    } = raw;

    return {
      ...rest,
      id: raw.id,
      Salutation: raw.Salutation,
      FirstName: computed.FirstName || '',
      LastName: computed.LastName || '',
      Name: computed.Name || 'Unnamed Lead',
      Title: raw.Title,
      Company: computed.Company || 'Individual Learner',
      Phone: raw.Phone || raw.phone || '',
      MobilePhone: raw.MobilePhone || raw.Phone || raw.phone || '',
      Email: raw.Email || raw.email || '',
      City: raw.City || raw.city || '',
      State: raw.State,
      Country: raw.Country || 'India',
      LeadSource: computed.LeadSource || 'Other',
      Status: computed.Status || 'New Enquiry',
      Rating: raw.Rating || raw.rating || 'Warm',
      Description: raw.Description || raw.notes || '',
      IsConverted: computed.IsConverted ?? false,
      ConvertedDate: computed.ConvertedDate,
      OwnerId: ownerId,
      OwnerName:
        ownerQueue
          ? `Queue: ${ownerQueue.name}`
          : raw.OwnerName || owner?.name || raw.ownerName || 'Unassigned',
      Queue_Status__c: raw.Queue_Status__c || (ownerQueue ? 'Queued - Unclaimed' : 'Assigned'),
      SLA_Status__c: raw.SLA_Status__c || 'On Track',
      SLA_Reassign_Count__c: Number(raw.SLA_Reassign_Count__c ?? 0),
      Assigned_At__c: raw.Assigned_At__c || raw.createdDate || '',
      Course__c: courseId,
      CourseName__c: raw.CourseName__c || crs?.Name || raw.courseName || '',
      Training_Type__c: normalizeLeadTrainingType(raw.Training_Type__c || crs?.Category__c),
      Campaign__c: campaignId,
      CampaignName__c: raw.CampaignName__c || cmp?.Name || raw.campaignName,
      Referrer__c: referrerId,
      ReferrerName__c: raw.ReferrerName__c || ref?.Name || raw.referrerName,
      Channel_Source__c: computed.Channel_Source__c || 'Website',
      Qualification__c: raw.Qualification__c || raw.qualification || 'Other',
      Years_of_Experience__c: Number(raw.Years_of_Experience__c ?? raw.yearsExperience ?? 0),
      Preferred_Mode__c: raw.Preferred_Mode__c || raw.preferredMode || 'Online',
      Basic_Verified__c: Boolean(raw.Basic_Verified__c ?? false),
      Discussion_Comments__c: raw.Discussion_Comments__c || undefined,
      WhatsApp_Opt_In__c: raw.WhatsApp_Opt_In__c ?? raw.consentWhatsApp ?? true,
      Email_Opt_In__c: raw.Email_Opt_In__c ?? raw.consentEmail ?? true,
      Consent_Timestamp__c: raw.Consent_Timestamp__c || raw.consentTimestamp,
      UTM_Source__c: raw.UTM_Source__c || raw.utmSource,
      UTM_Medium__c: raw.UTM_Medium__c || raw.utmMedium,
      UTM_Campaign__c: raw.UTM_Campaign__c || raw.utmCampaign,
      Last_Activity_Date__c: raw.Last_Activity_Date__c || raw.lastActivityDate || raw.createdDate || '',
      createdDate: raw.createdDate || new Date().toISOString().replace('T', ' ').substring(0, 19),
      createdBy: raw.createdBy || 'System',
      lastModifiedBy: raw.lastModifiedBy || 'System',
      lastModifiedDate: raw.lastModifiedDate || new Date().toISOString().replace('T', ' ').substring(0, 19),
    };
  }

  private normalizeAccountRecord(raw: any, storeRef?: DataStore): Account {
    const users = storeRef?.users || this.store?.users || [];
    const accounts = storeRef?.accounts || this.store?.accounts || [];
    const computed = computeSalesforceAccountFields(raw);
    const ownerId = raw.OwnerId || raw.ownerId || users[0]?.id || 'usr-1';
    const owner = users.find(u => u.id === ownerId);
    const parent = raw.ParentId ? accounts.find(a => a.id === raw.ParentId) : undefined;

    const { name: _n, type: _t, phone: _p, email: _e, city: _c, state: _s, website: _w, ownerId: _oi, ownerName: _on, ...rest } = raw;

    return {
      ...rest,
      id: raw.id,
      Name: computed.Name || 'Untitled Account',
      Type: computed.Type || 'Prospect',
      Industry: computed.Industry || 'Education',
      Phone: raw.Phone || raw.phone || '',
      Website: raw.Website || raw.website,
      BillingCity: raw.BillingCity || raw.city || '',
      BillingState: raw.BillingState || raw.state || 'India',
      BillingCountry: raw.BillingCountry || 'India',
      ParentId: raw.ParentId,
      ParentAccountName: raw.ParentAccountName || parent?.Name,
      OwnerId: ownerId,
      OwnerName: raw.OwnerName || owner?.name || raw.ownerName || 'Unassigned',
      Account_Category__c: computed.Account_Category__c || 'College/University',
      Email__c: raw.Email__c || raw.email,
      createdDate: raw.createdDate || new Date().toISOString().substring(0, 10),
      lastModifiedDate: raw.lastModifiedDate || new Date().toISOString().replace('T', ' ').substring(0, 19),
    };
  }

  private normalizeContactRecord(raw: any, storeRef?: DataStore): Contact {
    const users = storeRef?.users || this.store?.users || [];
    const accounts = storeRef?.accounts || this.store?.accounts || [];
    const computed = computeSalesforceContactFields(raw);
    const ownerId = raw.OwnerId || raw.ownerId || users[0]?.id || 'usr-1';
    const accountId = raw.AccountId || raw.accountId;
    const owner = users.find(u => u.id === ownerId);
    const acc = accounts.find(a => a.id === accountId);

    const { firstName: _f, lastName: _l, phone: _p, email: _e, accountId: _ai, accountName: _an, type: _t, city: _c, courseInterested: _ci, ownerId: _oi, ownerName: _on, ...rest } = raw;

    return {
      ...rest,
      id: raw.id,
      Salutation: raw.Salutation,
      FirstName: computed.FirstName || '',
      LastName: computed.LastName || '',
      Name: computed.Name || 'Unnamed Contact',
      AccountId: accountId,
      AccountName: raw.AccountName || acc?.Name || raw.accountName || '',
      Title: raw.Title,
      Department: raw.Department,
      Phone: raw.Phone || raw.phone || '',
      MobilePhone: raw.MobilePhone || raw.Phone || raw.phone,
      Email: raw.Email || raw.email || '',
      LeadSource: raw.LeadSource,
      MailingCity: raw.MailingCity || raw.city || '',
      MailingState: raw.MailingState,
      MailingCountry: raw.MailingCountry || 'India',
      OwnerId: ownerId,
      OwnerName: raw.OwnerName || owner?.name || raw.ownerName || 'Unassigned',
      Contact_Type__c: raw.Contact_Type__c || raw.type || 'Student',
      Course_Interested__c: raw.Course_Interested__c || raw.courseInterested,
      createdDate: raw.createdDate || new Date().toISOString().substring(0, 10),
      lastModifiedDate: raw.lastModifiedDate || new Date().toISOString().replace('T', ' ').substring(0, 19),
    };
  }

  private normalizeCampaignRecord(raw: any, storeRef?: DataStore): Campaign {
    const users = storeRef?.users || this.store?.users || [];
    const computed = computeSalesforceCampaignFields(raw, !raw.Status);
    const ownerId = raw.OwnerId || raw.ownerId || users[0]?.id || 'usr-1';
    const owner = users.find(u => u.id === ownerId);

    const {
      name: _n,
      type: _t,
      status: _s,
      startDate: _sd,
      endDate: _ed,
      budget: _b,
      actualCost: _ac,
      parentCampaignId: _pi,
      parentCampaignName: _pn,
      ownerId: _oi,
      ownerName: _on,
      leadsCount: _lc,
      convertedLeadsCount: _clc,
      enrolmentsCount: _ec,
      ...rest
    } = raw;

    return {
      ...rest,
      id: raw.id,
      Name: computed.Name || 'Untitled Campaign',
      IsActive: computed.IsActive ?? false,
      Type: computed.Type || 'Other',
      Status: computed.Status || 'Planned',
      StartDate: raw.StartDate || raw.startDate || '',
      EndDate: raw.EndDate || raw.endDate || '',
      ExpectedRevenue: raw.ExpectedRevenue,
      BudgetedCost: Number(raw.BudgetedCost ?? raw.budget ?? 0),
      ActualCost: Number(raw.ActualCost ?? raw.actualCost ?? 0),
      ExpectedResponse: raw.ExpectedResponse,
      NumberSent: raw.NumberSent,
      NumberOfLeads: Number(raw.NumberOfLeads ?? raw.leadsCount ?? 0),
      NumberOfConvertedLeads: Number(raw.NumberOfConvertedLeads ?? raw.convertedLeadsCount ?? 0),
      NumberOfOpportunities: raw.NumberOfOpportunities,
      NumberOfWonOpportunities: raw.NumberOfWonOpportunities,
      ParentId: raw.ParentId || raw.parentCampaignId,
      ParentCampaignName: raw.ParentCampaignName || raw.parentCampaignName,
      OwnerId: ownerId,
      OwnerName: raw.OwnerName || owner?.name || raw.ownerName || 'Unassigned',
      Enrolments_Count__c: Number(raw.Enrolments_Count__c ?? raw.enrolmentsCount ?? 0),
      Channel_Type__c: computed.Channel_Type__c || 'Digital Ads',
      createdDate: raw.createdDate || new Date().toISOString().substring(0, 10),
      lastModifiedDate: raw.lastModifiedDate,
    };
  }

  private normalizeTaskRecord(raw: any, storeRef?: DataStore): Task {
    const users = storeRef?.users || this.store?.users || [];
    const computed = computeSalesforceTaskFields(raw);
    const ownerId = raw.OwnerId || raw.assignedToId || users[0]?.id || 'usr-1';
    const owner = users.find(u => u.id === ownerId);

    const {
      type: _t,
      subject: _s,
      dueDate: _dd,
      status: _st,
      priority: _pr,
      relatedObjectType: _rot,
      relatedObjectId: _roi,
      relatedObjectName: _ron,
      assignedToId: _ati,
      assignedToName: _atn,
      notes: _nt,
      outcome: _out,
      ...rest
    } = raw;

    return {
      ...rest,
      id: raw.id,
      Subject: computed.Subject || 'Follow-up Task',
      ActivityDate: computed.ActivityDate || new Date().toISOString().substring(0, 10),
      Status: computed.Status || 'Not Started',
      Priority: computed.Priority || 'Normal',
      TaskSubtype: computed.TaskSubtype || 'Task',
      WhoId: computed.WhoId,
      WhoName: computed.WhoName,
      WhatId: computed.WhatId,
      WhatName: computed.WhatName,
      OwnerId: ownerId,
      OwnerName: raw.OwnerName || owner?.name || raw.assignedToName || 'Unassigned',
      Description: raw.Description ?? raw.notes,
      CallDisposition: raw.CallDisposition ?? raw.outcome,
      IsClosed: computed.IsClosed ?? false,
      IsHighPriority: computed.IsHighPriority ?? false,
      Activity_Channel__c: computed.Activity_Channel__c || 'Call',
      Related_Object_Type__c: computed.Related_Object_Type__c || 'Lead',
      Related_Record_Id__c: computed.Related_Record_Id__c || '',
      Related_Record_Name__c: computed.Related_Record_Name__c || '',
      createdDate: raw.createdDate || new Date().toISOString().substring(0, 10),
      createdById: raw.createdById || ownerId,
      lastModifiedDate: raw.lastModifiedDate,
    };
  }

  private normalizeReferralRecord(raw: any): Referral {
    return {
      id: raw.id,
      Name: raw.Name || `REF-${raw.id}`,
      Referrer__c: raw.Referrer__c || raw.referrerId || '',
      ReferrerName__c: raw.ReferrerName__c || raw.referrerName || '',
      Lead__c: raw.Lead__c || raw.leadId,
      LeadName__c: raw.LeadName__c || raw.leadName,
      Opportunity__c: raw.Opportunity__c || raw.opportunityId,
      OpportunityName__c: raw.OpportunityName__c || raw.opportunityName,
      Course_Name__c: raw.Course_Name__c || raw.courseName || '',
      Status__c: raw.Status__c || raw.status || 'Pending',
      Reward_Amount__c: Number(raw.Reward_Amount__c ?? raw.rewardAmount ?? 0),
      Approval_Date__c: raw.Approval_Date__c || raw.approvalDate,
      Paid_Date__c: raw.Paid_Date__c || raw.paidDate,
      Notes__c: raw.Notes__c || raw.notes,
      createdDate: raw.createdDate || new Date().toISOString().substring(0, 10),
    };
  }

  private normalizeOpportunityRecord(raw: any, storeRef?: DataStore): Opportunity {
    const accounts = storeRef?.accounts || this.store?.accounts || [];
    const users = storeRef?.users || this.store?.users || [];
    const campaigns = storeRef?.campaigns || this.store?.campaigns || [];
    const courses = storeRef?.courses || this.store?.courses || [];
    const contacts = storeRef?.contacts || this.store?.contacts || [];
    const referrers = storeRef?.referrers || this.store?.referrers || [];

    const rawStage = raw.StageName || raw.stage;
    const stageName = normalizeLegacyStageToSalesforce(rawStage);
    const wasLegacyStageMigrated = Boolean(rawStage && rawStage !== stageName);
    const isLegacy = !raw.StageName || raw.expectedFee !== undefined || raw.name !== undefined;
    const computed = computeSalesforceOpportunityFields(
      raw,
      wasLegacyStageMigrated || (isLegacy && raw.Probability === undefined)
    );

    const accountId = raw.AccountId || raw.accountId || accounts[0]?.id || '';
    const ownerId = raw.OwnerId || raw.ownerId || users[0]?.id || 'usr-1';
    const campaignId = raw.CampaignId || raw.campaignId;
    const courseId = raw.Course__c || raw.courseId;
    const contactId = raw.Primary_Contact__c || raw.contactId;
    const referrerId = raw.Referrer__c || raw.referrerId;

    const acc = accounts.find(a => a.id === accountId);
    const owner = users.find(u => u.id === ownerId);
    const cmp = campaigns.find(c => c.id === campaignId);
    const crs = courses.find(c => c.id === courseId);
    const cnt = contacts.find(c => c.id === contactId);
    const ref = referrers.find(r => r.id === referrerId);

    const {
      name: _oldName,
      stage: _oldStage,
      expectedFee: _oldFee,
      accountId: _oldAccId,
      accountName: _oldAccName,
      ownerId: _oldOwnId,
      ownerName: _oldOwnName,
      courseId: _oldCrsId,
      courseName: _oldCrsName,
      contactId: _oldCntId,
      contactName: _oldCntName,
      campaignId: _oldCmpId,
      campaignName: _oldCmpName,
      referrerId: _oldRefId,
      referrerName: _oldRefName,
      closeDate: _oldClose,
      lostReason: _oldLost,
      probability: _oldProb,
      ...rest
    } = raw;

    return {
      ...rest,
      id: raw.id,
      Name: raw.Name || raw.name || 'Untitled Opportunity',
      AccountId: accountId,
      AccountName: raw.AccountName || acc?.Name || raw.accountName || '',
      Amount: computed.Amount ?? 0,
      ExpectedRevenue: computed.ExpectedRevenue ?? 0,
      CloseDate: raw.CloseDate || raw.closeDate || new Date().toISOString().substring(0, 10),
      StageName: computed.StageName || 'Joined Demo',
      Probability: computed.Probability ?? 25,
      ForecastCategoryName: computed.ForecastCategoryName || 'Pipeline',
      LeadSource: mapLeadSourceToSalesforceOpportunity(raw.LeadSource),
      NextStep: raw.NextStep,
      Description: raw.Description,
      CampaignId: campaignId,
      CampaignName: raw.CampaignName || cmp?.Name || raw.campaignName,
      IsClosed: computed.IsClosed ?? false,
      IsWon: computed.IsWon ?? false,
      OwnerId: ownerId,
      OwnerName: raw.OwnerName || owner?.name || raw.ownerName || 'Unassigned',
      Course__c: courseId,
      CourseName__c: raw.CourseName__c || crs?.Name || raw.courseName,
      Primary_Contact__c: contactId,
      PrimaryContactName__c: raw.PrimaryContactName__c || (cnt ? cnt.Name : raw.contactName),
      Referrer__c: referrerId,
      ReferrerName__c: raw.ReferrerName__c || ref?.Name || raw.referrerName,
      Loss_Reason__c: raw.Loss_Reason__c || raw.lostReason,
      createdDate: raw.createdDate || new Date().toISOString().replace('T', ' ').substring(0, 19),
      lastModifiedDate: raw.lastModifiedDate || new Date().toISOString().replace('T', ' ').substring(0, 19),
    };
  }

  private resolveRecordLookups(objectType: string, rec: Record<string, any>): Record<string, any> {
    const resolved = { ...rec };

    if (resolved.OwnerId) {
      if (String(resolved.OwnerId).startsWith('queue-')) {
        const q = (this.store.allocationQueues || []).find(item => item.id === resolved.OwnerId);
        if (q) resolved.OwnerName = `Queue: ${q.name}`;
      } else {
        const owner = this.store.users.find(u => u.id === resolved.OwnerId);
        if (owner) resolved.OwnerName = owner.name;
      }
    }

    if (objectType === 'Opportunity') {
      if (resolved.AccountId) {
        const acc = this.store.accounts.find(a => a.id === resolved.AccountId);
        if (acc) resolved.AccountName = acc.Name;
      }
      if (resolved.CampaignId) {
        const cmp = this.store.campaigns.find(c => c.id === resolved.CampaignId);
        if (cmp) resolved.CampaignName = cmp.Name;
      } else if (resolved.CampaignId === '') {
        resolved.CampaignName = '';
      }
      if (resolved.Course__c) {
        const crs = this.store.courses.find(c => c.id === resolved.Course__c);
        if (crs) resolved.CourseName__c = crs.Name;
      } else if (resolved.Course__c === '') {
        resolved.CourseName__c = '';
      }
      if (resolved.Primary_Contact__c) {
        const cnt = this.store.contacts.find(c => c.id === resolved.Primary_Contact__c);
        if (cnt) resolved.PrimaryContactName__c = cnt.Name;
      } else if (resolved.Primary_Contact__c === '') {
        resolved.PrimaryContactName__c = '';
      }
      if (resolved.Referrer__c) {
        const ref = this.store.referrers.find(r => r.id === resolved.Referrer__c);
        if (ref) resolved.ReferrerName__c = ref.Name;
      } else if (resolved.Referrer__c === '') {
        resolved.ReferrerName__c = '';
      }
    } else if (objectType === 'Lead') {
      if (resolved.Course__c) {
        const crs = this.store.courses.find(c => c.id === resolved.Course__c);
        if (crs) {
          resolved.CourseName__c = crs.Name;
          if (!resolved.Training_Type__c) {
            resolved.Training_Type__c = normalizeLeadTrainingType(crs.Category__c);
          }
        }
      } else if (resolved.Course__c === '') {
        resolved.CourseName__c = '';
      }
      if (resolved.Campaign__c) {
        const cmp = this.store.campaigns.find(c => c.id === resolved.Campaign__c);
        if (cmp) resolved.CampaignName__c = cmp.Name;
      } else if (resolved.Campaign__c === '') {
        resolved.CampaignName__c = '';
      }
      if (resolved.Referrer__c) {
        const ref = this.store.referrers.find(r => r.id === resolved.Referrer__c);
        if (ref) resolved.ReferrerName__c = ref.Name;
      } else if (resolved.Referrer__c === '') {
        resolved.ReferrerName__c = '';
      }
    } else if (objectType === 'Contact') {
      if (resolved.AccountId) {
        const acc = this.store.accounts.find(a => a.id === resolved.AccountId);
        if (acc) resolved.AccountName = acc.Name;
      } else if (resolved.AccountId === '') {
        resolved.AccountName = '';
      }
    } else if (objectType === 'Account') {
      if (resolved.ParentId) {
        const parent = this.store.accounts.find(a => a.id === resolved.ParentId);
        if (parent) resolved.ParentAccountName = parent.Name;
      } else if (resolved.ParentId === '') {
        resolved.ParentAccountName = '';
      }
    } else if (objectType === 'Campaign') {
      if (resolved.ParentId) {
        const parent = this.store.campaigns.find(c => c.id === resolved.ParentId);
        if (parent) resolved.ParentCampaignName = parent.Name;
      } else if (resolved.ParentId === '') {
        resolved.ParentCampaignName = '';
      }
    }

    return resolved;
  }

  // AUDIT LOG
  public logAudit(
    userId: string,
    userName: string,
    objectType: string,
    recordId: string,
    action: AuditLog['action'],
    fieldChanged?: string,
    oldValue?: string,
    newValue?: string
  ) {
    const newLog: AuditLog = {
      id: 'log-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
      userId,
      userName,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
      objectType,
      recordId,
      action,
      fieldChanged,
      oldValue,
      newValue,
    };
    this.store.auditLogs.unshift(newLog);
    this.saveStore();
  }

  // GETTERS & GENERIC FETCH
  public getUsers(): User[] { return this.store.users; }
  public getUserById(id: string): User | undefined { return this.store.users.find(u => u.id === id); }
  public getRoles(): RoleDefinition[] { return this.store.roles; }
  public getProfiles(): ProfileDefinition[] { return this.store.profiles; }
  public getPermissionSets(): PermissionSetDefinition[] { return this.store.permissionSets; }
  public getCourses(): Course[] { return this.store.courses; }
  public getCampaigns(): Campaign[] { return this.store.campaigns; }
  public getReferrers(): Referrer[] { return this.store.referrers; }
  public getReferrals(): Referral[] { return this.store.referrals; }
  public getAccounts(): Account[] { return this.store.accounts; }
  public getContacts(): Contact[] { return this.store.contacts; }
  public getLeads(): Lead[] { return this.store.leads; }
  public getOpportunities(): Opportunity[] { return this.store.opportunities; }
  public getTasks(): Task[] { return this.store.tasks; }
  public getMessages(): WhatsAppMessage[] { return this.store.messages; }
  public getTemplates(): WhatsAppTemplate[] { return this.store.templates; }
  public getWhatsAppConfig(): WhatsAppIntegrationConfig {
    if (!this.store.whatsappConfig) {
      this.store.whatsappConfig = createDefaultWhatsAppConfig();
    }
    return this.store.whatsappConfig;
  }
  public getWhatsAppWebhookLogs(): WhatsAppWebhookLogRecord[] {
    if (!Array.isArray(this.store.whatsappWebhookLogs)) {
      this.store.whatsappWebhookLogs = [];
    }
    return this.store.whatsappWebhookLogs;
  }
  public getIntegrations(): IntegrationConnection[] { return this.store.integrations; }
  public getReports(): ReportConfig[] { return this.store.reports; }
  public getDashboards(): DashboardConfig[] { return this.store.dashboards; }
  public getAuditLogs(): AuditLog[] { return this.store.auditLogs; }
  public getNotes(objectType: string, recordId: string): CRMNote[] {
    return this.store.notes.filter(n => n.relatedObjectType === objectType && n.relatedObjectId === recordId);
  }
  public getNotifications(userId: string): Notification[] {
    return this.store.notifications.filter(n => n.userId === userId || n.userId === 'all');
  }

  // GET ALL BY OBJECT TYPE
  public getRecords(objectType: string): any[] {
    switch (objectType) {
      case 'Lead': return this.store.leads;
      case 'Contact': return this.store.contacts;
      case 'Account': return this.store.accounts;
      case 'Opportunity': return this.store.opportunities;
      case 'Campaign': return this.store.campaigns;
      case 'Referrer': return this.store.referrers;
      case 'Referral': return this.store.referrals;
      case 'Course': return this.store.courses;
      case 'Task': return this.store.tasks;
      default: return [];
    }
  }

  // GET BY ID
  public getRecordById(objectType: string, id: string): any {
    switch (objectType) {
      case 'Lead': return this.store.leads.find(r => r.id === id);
      case 'Contact': return this.store.contacts.find(r => r.id === id);
      case 'Account': return this.store.accounts.find(r => r.id === id);
      case 'Opportunity': return this.store.opportunities.find(r => r.id === id);
      case 'Campaign': return this.store.campaigns.find(r => r.id === id);
      case 'Referrer': return this.store.referrers.find(r => r.id === id);
      case 'Course': return this.store.courses.find(r => r.id === id);
      case 'Task': return this.store.tasks.find(r => r.id === id);
      default: return null;
    }
  }

  private applyObjectDerivation(objectType: string, record: Record<string, any>, prevRecord?: Record<string, any>, updates?: Record<string, any>): Record<string, any> {
    let next = { ...record };
    if (objectType === 'Opportunity') {
      const stageChanged = Boolean(updates && 'StageName' in updates && updates.StageName !== prevRecord?.StageName);
      next = { ...next, ...computeSalesforceOpportunityFields(next, stageChanged) };
    } else if (objectType === 'Lead') {
      if (
        next.Course__c &&
        (!updates || ('Course__c' in updates && !('Training_Type__c' in updates)))
      ) {
        const crs = this.store.courses.find(c => c.id === next.Course__c);
        if (crs) {
          const normalizedTt = normalizeLeadTrainingType(crs.Category__c);
          if (normalizedTt) next.Training_Type__c = normalizedTt;
        }
      }
      next = { ...next, ...computeSalesforceLeadFields(next) };
    } else if (objectType === 'Contact') {
      next = { ...next, ...computeSalesforceContactFields(next) };
    } else if (objectType === 'Account') {
      next = { ...next, ...computeSalesforceAccountFields(next) };
    } else if (objectType === 'Campaign') {
      const statusChanged = Boolean(updates && 'Status' in updates && updates.Status !== prevRecord?.Status);
      next = { ...next, ...computeSalesforceCampaignFields(next, statusChanged) };
    } else if (objectType === 'Task') {
      next = { ...next, ...computeSalesforceTaskFields(next) };
    }
    return this.resolveRecordLookups(objectType, next);
  }

  private assertObjectPermission(
    actor: User,
    objectType: string,
    action: 'create' | 'read' | 'edit' | 'delete'
  ) {
    if (
      !canPerformObjectAction(
        actor,
        objectType,
        action,
        this.store.profiles,
        this.store.permissionSets
      )
    ) {
      throw new Error(
        `Access Denied: ${actor.UserRoleName || actor.role} does not have ${action.toUpperCase()} access on ${objectType}.`
      );
    }
  }

  private assertCapability(
    actor: User,
    predicate: (caps: ReturnType<typeof getUserCapabilities>) => boolean,
    actionLabel: string
  ) {
    const caps = getUserCapabilities(actor, this.store.profiles, this.store.permissionSets);
    if (!caps.canLogin || !predicate(caps)) {
      throw new Error(
        `Access Denied: ${actor.UserRoleName || actor.role} is not authorized to ${actionLabel}.`
      );
    }
    return caps;
  }

  // CREATE RECORD
  public createRecord(objectType: string, data: any, currentUser: User): any {
    this.assertObjectPermission(currentUser, objectType, 'create');
    const idPrefix = objectType.toLowerCase().substring(0, 3);
    const newId = `${idPrefix}-${Date.now().toString(36)}`;
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const todayDate = nowStr.substring(0, 10);

    const { useAssignmentRule, ...cleanData } = data || {};

    const baseData: Record<string, any> = {
      ...cleanData,
      OwnerId: cleanData.OwnerId || cleanData.ownerId || cleanData.assignedToId || currentUser.id,
      OwnerName: cleanData.OwnerName || cleanData.ownerName || cleanData.assignedToName || currentUser.name,
    };

    const enriched = this.applyObjectDerivation(objectType, baseData);

    const fullRecord: any = {
      ...enriched,
      id: newId,
      createdDate: cleanData.createdDate || nowStr,
      lastModifiedDate: nowStr,
      createdBy: currentUser.name,
      createdById: cleanData.createdById || currentUser.id,
      lastModifiedBy: currentUser.name,
    };

    let matchedRuleInfo: {
      matchedRuleName: string;
      taskPriority: TaskPriority;
    } | null = null;

    switch (objectType) {
      case 'Lead': {
        if (!fullRecord.Last_Activity_Date__c) fullRecord.Last_Activity_Date__c = nowStr;
        const flow = this.store.leadFlowConfig;
        const shouldAutoAssign =
          useAssignmentRule !== false &&
          Boolean(flow?.isActive) &&
          Boolean(flow?.autoAssignOnCreate);

        let matchedQueueId: string | undefined;
        let matchedQueueStatus: Lead['Queue_Status__c'] = 'Assigned';

        if (shouldAutoAssign) {
          const match = evaluateLeadAssignmentRule(
            fullRecord,
            flow,
            this.store.users,
            this.store.allocationQueues,
            this.store.leads
          );
          fullRecord.OwnerId = match.ownerId;
          fullRecord.OwnerName = match.ownerName;
          fullRecord.Assignment_Rule_Applied__c = match.matchedRuleName;
          fullRecord.Allocation_Queue_Id__c = match.queueId;
          fullRecord.Allocation_Queue_Name__c = match.queueName;
          fullRecord.Queue_Status__c = match.queueStatus || 'Assigned';
          matchedQueueId = match.queueId;
          matchedQueueStatus = fullRecord.Queue_Status__c;
          flow.roundRobinCursor = match.nextCursor;
          if (match.queueId) {
            const targetQ = (this.store.allocationQueues || []).find(q => q.id === match.queueId);
            if (targetQ) targetQ.roundRobinCursor = match.nextCursor;
          }
          matchedRuleInfo = {
            matchedRuleName: match.matchedRuleName,
            taskPriority: match.taskPriority,
          };
        }

        const deadlines = computeLeadSlaDeadlines(fullRecord, this.getSLAPolicy(), new Date());
        fullRecord.Assigned_At__c = fullRecord.Assigned_At__c || nowStr;
        fullRecord.First_Response_Due_At__c = deadlines.firstResponseDueAt;
        fullRecord.Counselling_Due_At__c = deadlines.counsellingDueAt;
        fullRecord.SLA_Status__c = fullRecord.Queue_Status__c === 'Escalated (SLA)' ? 'Escalated' : 'On Track';
        fullRecord.SLA_Reassign_Count__c = Number(fullRecord.SLA_Reassign_Count__c ?? 0);

        this.store.leads.unshift(fullRecord);

        if (fullRecord.Campaign__c) {
          const cmp = this.store.campaigns.find(c => c.id === fullRecord.Campaign__c);
          if (cmp) cmp.NumberOfLeads = Number(cmp.NumberOfLeads ?? 0) + 1;
        }

        if (matchedQueueStatus === 'Queued - Unclaimed' && matchedQueueId) {
          const poolQueue = (this.store.allocationQueues || []).find(q => q.id === matchedQueueId);
          (poolQueue?.members || []).forEach(member => {
            if (member.isAvailable) {
              this.store.notifications.unshift({
                id: 'notif-' + Date.now().toString(36) + '-' + member.userId,
                userId: member.userId,
                title: 'New Unclaimed Lead in Queue Pool',
                message: `${fullRecord.Name} (${fullRecord.Training_Type__c || 'Course'}) arrived in "${poolQueue?.name}". Claim within ${poolQueue?.claimTimeoutMinutes || 15} mins.`,
                type: 'warning',
                read: false,
                createdDate: nowStr,
                link: `/Leads/${newId}`,
              });
            }
          });
        } else if (matchedRuleInfo || fullRecord.OwnerId) {
          this.store.notifications.unshift({
            id: 'notif-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
            userId: fullRecord.OwnerId,
            title: 'New Lead Assigned Alert',
            message: `${fullRecord.Name}${fullRecord.Training_Type__c ? ` (${fullRecord.Training_Type__c})` : ''} assigned to you${matchedRuleInfo ? ` via "${matchedRuleInfo.matchedRuleName}"` : ''}.`,
            type: 'warning',
            read: false,
            createdDate: nowStr,
            link: `/Leads/${newId}`,
          });

          if (matchedRuleInfo && flow.autoCreateInitialTask) {
            const initTask: Task = {
              id: 'tsk-' + Date.now().toString(36) + '-init',
              Subject: `First-Touch Verification Call: ${fullRecord.Name}`,
              ActivityDate: todayDate,
              Status: 'Not Started',
              Priority: matchedRuleInfo.taskPriority,
              TaskSubtype: 'Call',
              WhoId: newId,
              WhoName: fullRecord.Name,
              OwnerId: fullRecord.OwnerId,
              OwnerName: fullRecord.OwnerName,
              Description: `Auto-created by Lead Flow (${matchedRuleInfo.matchedRuleName}). Verify phone, course interest, update discussion comments & schedule Demo.`,
              IsClosed: false,
              IsHighPriority: matchedRuleInfo.taskPriority === 'High',
              Activity_Channel__c: 'Call',
              Related_Object_Type__c: 'Lead',
              Related_Record_Id__c: newId,
              Related_Record_Name__c: fullRecord.Name,
              createdDate: nowStr,
              createdById: 'System',
            };
            this.store.tasks.unshift(initTask);
          }
        }
        break;
      }
      case 'Contact': {
        this.store.contacts.unshift(fullRecord);
        const contactTask: Task = {
          id: 'tsk-' + Date.now().toString(36) + '-cnt',
          Subject: `Contact Onboarding & Portal Verification: ${fullRecord.Name}`,
          ActivityDate: todayDate,
          Status: 'Not Started',
          Priority: 'Normal',
          TaskSubtype: 'Task',
          WhoId: newId,
          WhoName: fullRecord.Name,
          OwnerId: fullRecord.OwnerId,
          OwnerName: fullRecord.OwnerName,
          Description: `Auto-created by Contact Workflow (${fullRecord.Contact_Type__c || 'Student'}).`,
          IsClosed: false,
          IsHighPriority: false,
          Activity_Channel__c: 'To-do',
          Related_Object_Type__c: 'Contact',
          Related_Record_Id__c: newId,
          Related_Record_Name__c: fullRecord.Name,
          createdDate: nowStr,
          createdById: 'System',
        };
        this.store.tasks.unshift(contactTask);
        break;
      }
      case 'Account': {
        this.store.accounts.unshift(fullRecord);
        const accTask: Task = {
          id: 'tsk-' + Date.now().toString(36) + '-acc',
          Subject: `Account Discovery & Stakeholder Mapping: ${fullRecord.Name}`,
          ActivityDate: todayDate,
          Status: 'Not Started',
          Priority: 'Normal',
          TaskSubtype: 'Task',
          WhatId: newId,
          WhatName: fullRecord.Name,
          OwnerId: fullRecord.OwnerId,
          OwnerName: fullRecord.OwnerName,
          Description: `Auto-created by Account Workflow (${fullRecord.Type}).`,
          IsClosed: false,
          IsHighPriority: false,
          Activity_Channel__c: 'To-do',
          Related_Object_Type__c: 'Account',
          Related_Record_Id__c: newId,
          Related_Record_Name__c: fullRecord.Name,
          createdDate: nowStr,
          createdById: 'System',
        };
        this.store.tasks.unshift(accTask);
        break;
      }
      case 'Opportunity': {
        if (!fullRecord.NextStep) {
          fullRecord.NextStep = getOpportunityStageDefaultNextStep(fullRecord.StageName || 'Joined Demo');
        }
        this.store.opportunities.unshift(fullRecord);
        const isFeeQuoteStage = fullRecord.StageName === 'Fee Quote & EMI';
        const oppDue = new Date();
        if (isFeeQuoteStage) oppDue.setDate(oppDue.getDate() + 1);
        const oppTask: Task = {
          id: 'tsk-' + Date.now().toString(36) + '-opp',
          Subject: isFeeQuoteStage
            ? `Collect Registration Fee & Finalize Batch Seat: ${fullRecord.Name}`
            : `Opportunity Post-Demo Alignment & Fee Quote: ${fullRecord.Name}`,
          ActivityDate: oppDue.toISOString().substring(0, 10),
          Status: 'Not Started',
          Priority: isFeeQuoteStage ? 'High' : 'Normal',
          TaskSubtype: 'Call',
          WhatId: newId,
          WhatName: fullRecord.Name,
          OwnerId: fullRecord.OwnerId,
          OwnerName: fullRecord.OwnerName,
          Description: `Auto-created by Opportunity Workflow (${fullRecord.StageName}).`,
          IsClosed: false,
          IsHighPriority: isFeeQuoteStage,
          Activity_Channel__c: 'Call',
          Related_Object_Type__c: 'Opportunity',
          Related_Record_Id__c: newId,
          Related_Record_Name__c: fullRecord.Name,
          createdDate: nowStr,
          createdById: 'System',
        };
        this.store.tasks.unshift(oppTask);
        break;
      }
      case 'Campaign':
        fullRecord.NumberOfLeads = Number(fullRecord.NumberOfLeads ?? 0);
        fullRecord.NumberOfConvertedLeads = Number(fullRecord.NumberOfConvertedLeads ?? 0);
        fullRecord.Enrolments_Count__c = Number(fullRecord.Enrolments_Count__c ?? 0);
        this.store.campaigns.unshift(fullRecord);
        break;
      case 'Referrer': {
        if (!fullRecord.Referral_Code__c) {
          const cleanPrefix = String(fullRecord.Name || 'SV')
            .replace(/[^a-zA-Z]/g, '')
            .toUpperCase()
            .slice(0, 4) || 'SVRF';
          fullRecord.Referral_Code__c = `SV-${cleanPrefix}-${Math.floor(100 + Math.random() * 900)}`;
        }
        if (!fullRecord.Referral_Link__c) {
          fullRecord.Referral_Link__c = `https://svprofessionals.in/apply?ref=${fullRecord.Referral_Code__c}`;
        }
        fullRecord.Total_Referrals__c = Number(fullRecord.Total_Referrals__c ?? 0);
        fullRecord.Total_Earned__c = Number(fullRecord.Total_Earned__c ?? 0);
        this.store.referrers.unshift(fullRecord);
        break;
      }
      case 'Course':
        this.store.courses.unshift(fullRecord);
        break;
      case 'Task':
        this.store.tasks.unshift(fullRecord);
        break;
      default:
        break;
    }

    this.logAudit(
      currentUser.id,
      currentUser.name,
      objectType,
      newId,
      'CREATE',
      'Record',
      '',
      fullRecord.Name || fullRecord.Subject || fullRecord.FirstName || newId
    );
    if (matchedRuleInfo) {
      this.logAudit(
        'System',
        'Salesforce Lead Flow',
        'Lead',
        newId,
        'ASSIGN',
        'OwnerId',
        matchedRuleInfo.matchedRuleName,
        fullRecord.OwnerName
      );
    }
    this.saveStore();
    this.emitFirestoreSync(objectType, fullRecord);
    return fullRecord;
  }

  private createWorkingCounsellingTaskIfNeeded(lead: Lead, nowStr: string) {
    const hasOpenCounsellingTask = this.store.tasks.some(
      t =>
        (t.Related_Record_Id__c === lead.id || t.WhoId === lead.id) &&
        !t.IsClosed &&
        t.Status !== 'Completed' &&
        (t.Subject.toLowerCase().includes('counselling') || t.Subject.toLowerCase().includes('walkthrough'))
    );
    if (hasOpenCounsellingTask) return;

    const due = new Date();
    due.setDate(due.getDate() + 2);
    const dueDateStr = due.toISOString().substring(0, 10);

    const counsellingTask: Task = {
      id: 'tsk-' + Date.now().toString(36) + '-cns',
      Subject: `Schedule Counselling & Fee Walkthrough: ${lead.Name}`,
      ActivityDate: dueDateStr,
      Status: 'Not Started',
      Priority: lead.Rating === 'Hot' ? 'High' : 'Normal',
      TaskSubtype: 'Task',
      WhoId: lead.id,
      WhoName: lead.Name,
      OwnerId: lead.OwnerId,
      OwnerName: lead.OwnerName,
      Description: 'Auto-created by Lead Flow on entering Counselling In Progress stage.',
      IsClosed: false,
      IsHighPriority: lead.Rating === 'Hot',
      Activity_Channel__c: 'To-do',
      Related_Object_Type__c: 'Lead',
      Related_Record_Id__c: lead.id,
      Related_Record_Name__c: lead.Name,
      createdDate: nowStr,
      createdById: 'System',
    };
    this.store.tasks.unshift(counsellingTask);
  }

  private closeOpenLeadTasks(leadId: string, nowStr: string) {
    this.store.tasks = this.store.tasks.map(t => {
      if (
        (t.Related_Record_Id__c === leadId || t.WhoId === leadId) &&
        !t.IsClosed &&
        t.Status !== 'Completed'
      ) {
        return {
          ...t,
          Status: 'Completed',
          IsClosed: true,
          lastModifiedDate: nowStr,
          Description: t.Description
            ? `${t.Description} (Auto-closed by Lead Flow)`
            : 'Auto-closed by Lead Flow on Not Converted.',
        };
      }
      return t;
    });
  }

  // UPDATE RECORD
  public updateRecord(objectType: string, id: string, updates: Record<string, any>, currentUser: User): any {
    this.assertObjectPermission(currentUser, objectType, 'edit');
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    let updatedRecord: any = null;
    let previousRecord: any = null;

    const applyUpdate = (arr: any[]) => {
      const idx = arr.findIndex(r => r.id === id);
      if (idx !== -1) {
        const oldVal = { ...arr[idx] };
        previousRecord = oldVal;
        const merged: any = {
          ...arr[idx],
          ...updates,
          lastModifiedDate: nowStr,
          lastModifiedBy: currentUser.name,
        };

        const nextRecord = this.applyObjectDerivation(objectType, merged, oldVal, updates);
        arr[idx] = nextRecord;
        updatedRecord = arr[idx];

        const changedKey = Object.keys(updates)[0];
        if (changedKey) {
          this.logAudit(
            currentUser.id,
            currentUser.name,
            objectType,
            id,
            'UPDATE',
            changedKey,
            String(oldVal[changedKey] || ''),
            String(updates[changedKey])
          );
        }
      }
    };

    switch (objectType) {
      case 'Lead': applyUpdate(this.store.leads); break;
      case 'Contact': applyUpdate(this.store.contacts); break;
      case 'Account': applyUpdate(this.store.accounts); break;
      case 'Opportunity': applyUpdate(this.store.opportunities); break;
      case 'Campaign': applyUpdate(this.store.campaigns); break;
      case 'Referrer': applyUpdate(this.store.referrers); break;
      case 'Course': applyUpdate(this.store.courses); break;
      case 'Task': applyUpdate(this.store.tasks); break;
    }

    if (objectType === 'Lead' && updatedRecord && previousRecord) {
      const leadRec = updatedRecord as Lead;
      const statusChanged = leadRec.Status !== previousRecord.Status;

      if (
        statusChanged &&
        (leadRec.Status === 'Counselling In Progress' ||
          leadRec.Status === 'Demo Confirmed' ||
          leadRec.Status === 'Converted' ||
          leadRec.Status === 'Not Converted')
      ) {
        leadRec.Last_Activity_Date__c = nowStr;
        if (leadRec.Queue_Status__c === 'Escalated (SLA)') {
          leadRec.Queue_Status__c = 'Assigned';
        }
        leadRec.SLA_Status__c = 'On Track';
      } else {
        const evalSla = evaluateLeadSlaStatus(leadRec, this.getSLAPolicy(), this.getAllocationQueues());
        leadRec.SLA_Status__c = evalSla.status;
      }

      if (this.store.leadFlowConfig?.isActive) {
        if (
          statusChanged &&
          leadRec.Status === 'Counselling In Progress' &&
          this.store.leadFlowConfig.autoCreateCounsellingTaskOnWorking
        ) {
          this.createWorkingCounsellingTaskIfNeeded(leadRec, nowStr);
        }
        if (
          statusChanged &&
          leadRec.Status === 'Not Converted' &&
          this.store.leadFlowConfig.autoCloseOpenTasksOnClosedNotConverted
        ) {
          this.closeOpenLeadTasks(id, nowStr);
        }
      }
    }

    // OPPORTUNITY WORKFLOW AUTOMATION
    if (objectType === 'Opportunity' && updatedRecord && previousRecord) {
      const stageChanged = updatedRecord.StageName !== previousRecord.StageName;
      if (stageChanged) {
        const opp = updatedRecord as Opportunity;
        if (!updates.NextStep) {
          opp.NextStep = getOpportunityStageDefaultNextStep(opp.StageName);
        }
        const todayDate = nowStr.substring(0, 10);

        if (opp.StageName === 'Fee Quote & EMI') {
          const due = new Date();
          due.setDate(due.getDate() + 1);
          const stageTask: Task = {
            id: 'tsk-' + Date.now().toString(36) + '-opst',
            Subject: `Collect Registration Fee & Finalize Batch Seat: ${opp.Name}`,
            ActivityDate: due.toISOString().substring(0, 10),
            Status: 'Not Started',
            Priority: 'High',
            TaskSubtype: 'Call',
            WhatId: opp.id,
            WhatName: opp.Name,
            OwnerId: opp.OwnerId,
            OwnerName: opp.OwnerName,
            Description: `Auto-created by Opportunity Workflow on entering ${opp.StageName}. Share fee quote / EMI plan and collect registration payment.`,
            IsClosed: false,
            IsHighPriority: true,
            Activity_Channel__c: 'Call',
            Related_Object_Type__c: 'Opportunity',
            Related_Record_Id__c: opp.id,
            Related_Record_Name__c: opp.Name,
            createdDate: nowStr,
            createdById: 'System',
          };
          this.store.tasks.unshift(stageTask);
        } else if (opp.StageName === 'Closed Won') {
          // 1. Create Student Onboarding & Batch Allocation Task
          const wonTask: Task = {
            id: 'tsk-' + Date.now().toString(36) + '-won',
            Subject: `Student Onboarding & Batch Allocation: ${opp.Name}`,
            ActivityDate: todayDate,
            Status: 'Not Started',
            Priority: 'High',
            TaskSubtype: 'Task',
            WhatId: opp.id,
            WhatName: opp.Name,
            OwnerId: opp.OwnerId,
            OwnerName: opp.OwnerName,
            Description: 'Auto-created by Opportunity Workflow on Closed Won (100%). Verify fee receipt & provision LMS batch access.',
            IsClosed: false,
            IsHighPriority: true,
            Activity_Channel__c: 'To-do',
            Related_Object_Type__c: 'Opportunity',
            Related_Record_Id__c: opp.id,
            Related_Record_Name__c: opp.Name,
            createdDate: nowStr,
            createdById: 'System',
          };
          this.store.tasks.unshift(wonTask);

          // 2. Promote linked Account from Prospect to Customer - Direct
          if (opp.AccountId) {
            const acc = this.store.accounts.find(a => a.id === opp.AccountId);
            if (acc && acc.Type === 'Prospect') {
              acc.Type = 'Customer - Direct';
              acc.lastModifiedDate = nowStr;
            }
          }

          // 3. Increment Campaign Enrolments & Won Opportunities
          if (opp.CampaignId) {
            const cmp = this.store.campaigns.find(c => c.id === opp.CampaignId);
            if (cmp) {
              cmp.Enrolments_Count__c = Number(cmp.Enrolments_Count__c ?? 0) + 1;
              cmp.NumberOfWonOpportunities = Number(cmp.NumberOfWonOpportunities ?? 0) + 1;
            }
          }

          // 4. Approve Referrer Reward if Referrer__c is linked
          if (opp.Referrer__c) {
            const refObj = this.store.referrers.find(r => r.id === opp.Referrer__c);
            const rewardAmt = 8000;
            const existingReferral = this.store.referrals.find(
              rf => rf.Opportunity__c === opp.id || (rf.Referrer__c === opp.Referrer__c && rf.LeadName__c === opp.PrimaryContactName__c)
            );
            if (existingReferral && existingReferral.Status__c === 'Pending') {
              existingReferral.Status__c = 'Approved';
              existingReferral.Approval_Date__c = todayDate;
              if (refObj) {
                refObj.Total_Earned__c = Number(refObj.Total_Earned__c ?? 0) + existingReferral.Reward_Amount__c;
              }
            } else if (!existingReferral && refObj) {
              this.store.referrals.unshift({
                id: 'ref-' + Date.now().toString(36),
                Name: `REF-${Date.now().toString().slice(-4)}`,
                Referrer__c: refObj.id,
                ReferrerName__c: refObj.Name,
                Opportunity__c: opp.id,
                OpportunityName__c: opp.Name,
                LeadName__c: opp.PrimaryContactName__c || opp.Name,
                Course_Name__c: opp.CourseName__c || 'SV Certification Program',
                Status__c: 'Approved',
                Reward_Amount__c: rewardAmt,
                Approval_Date__c: todayDate,
                createdDate: todayDate,
              });
              refObj.Total_Referrals__c = Number(refObj.Total_Referrals__c ?? 0) + 1;
              refObj.Total_Earned__c = Number(refObj.Total_Earned__c ?? 0) + rewardAmt;
            }
          }
        } else if (opp.StageName === 'Closed Lost') {
          this.closeOpenLeadTasks(id, nowStr);
        }
      }
    }

    // CAMPAIGN WORKFLOW AUTOMATION
    if (objectType === 'Campaign' && updatedRecord && previousRecord) {
      const statusChanged = updatedRecord.Status !== previousRecord.Status;
      if (statusChanged) {
        const cmp = updatedRecord as Campaign;
        const todayDate = nowStr.substring(0, 10);
        if (cmp.Status === 'In Progress') {
          this.store.tasks.unshift({
            id: 'tsk-' + Date.now().toString(36) + '-cmp',
            Subject: `Campaign Launch QA & UTM Tracking Verification: ${cmp.Name}`,
            ActivityDate: todayDate,
            Status: 'Not Started',
            Priority: 'High',
            TaskSubtype: 'Task',
            WhatId: cmp.id,
            WhatName: cmp.Name,
            OwnerId: cmp.OwnerId,
            OwnerName: cmp.OwnerName,
            Description: 'Auto-created by Campaign Workflow when status transitioned to In Progress.',
            IsClosed: false,
            IsHighPriority: true,
            Activity_Channel__c: 'To-do',
            Related_Object_Type__c: 'Campaign',
            Related_Record_Id__c: cmp.id,
            Related_Record_Name__c: cmp.Name,
            createdDate: nowStr,
            createdById: 'System',
          });
        } else if (cmp.Status === 'Completed') {
          this.store.tasks.unshift({
            id: 'tsk-' + Date.now().toString(36) + '-cmpr',
            Subject: `Campaign Post-Mortem & Marketing ROI Audit: ${cmp.Name}`,
            ActivityDate: todayDate,
            Status: 'Not Started',
            Priority: 'Normal',
            TaskSubtype: 'Task',
            WhatId: cmp.id,
            WhatName: cmp.Name,
            OwnerId: cmp.OwnerId,
            OwnerName: cmp.OwnerName,
            Description: 'Auto-created by Campaign Workflow on completion.',
            IsClosed: false,
            IsHighPriority: false,
            Activity_Channel__c: 'To-do',
            Related_Object_Type__c: 'Campaign',
            Related_Record_Id__c: cmp.id,
            Related_Record_Name__c: cmp.Name,
            createdDate: nowStr,
            createdById: 'System',
          });
        } else if (cmp.Status === 'Aborted') {
          this.closeOpenLeadTasks(id, nowStr);
        }
      }
    }

    // ACCOUNT WORKFLOW AUTOMATION
    if (objectType === 'Account' && updatedRecord && previousRecord) {
      const typeChanged = updatedRecord.Type !== previousRecord.Type;
      if (typeChanged) {
        const acc = updatedRecord as Account;
        const todayDate = nowStr.substring(0, 10);
        if (acc.Type === 'Customer - Direct' || acc.Type === 'Channel Partner / Reseller') {
          this.store.tasks.unshift({
            id: 'tsk-' + Date.now().toString(36) + '-acct',
            Subject:
              acc.Type === 'Channel Partner / Reseller'
                ? `Quarterly Campus / Partner MoU Review: ${acc.Name}`
                : `Customer Onboarding & Batch Welcome Check-In: ${acc.Name}`,
            ActivityDate: todayDate,
            Status: 'Not Started',
            Priority: 'Normal',
            TaskSubtype: 'Task',
            WhatId: acc.id,
            WhatName: acc.Name,
            OwnerId: acc.OwnerId,
            OwnerName: acc.OwnerName,
            Description: `Auto-created by Account Workflow on Type transition to ${acc.Type}.`,
            IsClosed: false,
            IsHighPriority: false,
            Activity_Channel__c: 'To-do',
            Related_Object_Type__c: 'Account',
            Related_Record_Id__c: acc.id,
            Related_Record_Name__c: acc.Name,
            createdDate: nowStr,
            createdById: 'System',
          });
        }
      }
    }

    this.saveStore();
    if (updatedRecord) {
      this.emitFirestoreSync(objectType, updatedRecord);
    }
    return updatedRecord;
  }

  // DELETE RECORD
  public deleteRecord(objectType: string, id: string, currentUser: User) {
    this.assertObjectPermission(currentUser, objectType, 'delete');
    const filterOut = (arr: any[]) => arr.filter(r => r.id !== id);

    switch (objectType) {
      case 'Lead': this.store.leads = filterOut(this.store.leads); break;
      case 'Contact': this.store.contacts = filterOut(this.store.contacts); break;
      case 'Account': this.store.accounts = filterOut(this.store.accounts); break;
      case 'Opportunity': this.store.opportunities = filterOut(this.store.opportunities); break;
      case 'Campaign': this.store.campaigns = filterOut(this.store.campaigns); break;
      case 'Referrer': this.store.referrers = filterOut(this.store.referrers); break;
      case 'Course': this.store.courses = filterOut(this.store.courses); break;
      case 'Task': this.store.tasks = filterOut(this.store.tasks); break;
    }

    this.logAudit(currentUser.id, currentUser.name, objectType, id, 'DELETE');
    this.saveStore();
  }

  // LEAD CONVERSION WIZARD
  public convertLead(
    leadId: string,
    accountOption: 'create_new' | 'existing' | 'none',
    existingAccountId: string | undefined,
    newAccountName: string | undefined,
    createOpportunity: boolean,
    oppName: string | undefined,
    amount: number | undefined,
    closeDate: string | undefined,
    currentUser: User
  ) {
    this.assertCapability(currentUser, c => c.canConvertLead, 'convert leads');
    const lead = this.store.leads.find(l => l.id === leadId);
    if (!lead) throw new Error('Lead not found');

    const discountGate = checkLeadConversionDiscountGate(
      lead,
      this.getDiscountApprovalsForLead(lead.id)
    );
    if (this.getDiscountApprovalConfig().blockLeadConversionWhilePending && discountGate.blocked) {
      throw new Error(
        discountGate.reason ||
          'Lead has a pending discount approval. Wait for 1 of the 4 Management approvers to decide before converting.'
      );
    }

    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const todayDate = nowStr.substring(0, 10);
    let targetAccountId = accountOption === 'none' ? undefined : existingAccountId;
    let targetAccountName = '';

    // 1. Create Account if needed (Standard Salesforce Account schema)
    if (accountOption === 'create_new' && newAccountName) {
      const newAcc: Account = {
        id: 'acc-' + Date.now().toString(36),
        Name: newAccountName,
        Type: 'Customer - Direct',
        Industry: 'Education',
        Phone: lead.Phone,
        BillingCity: lead.City,
        BillingState: lead.State || 'India',
        BillingCountry: 'India',
        Account_Category__c: 'Family/Individual',
        Email__c: lead.Email,
        OwnerId: currentUser.id,
        OwnerName: currentUser.name,
        createdDate: nowStr,
        lastModifiedDate: nowStr,
      };
      this.store.accounts.unshift(newAcc);
      targetAccountId = newAcc.id;
      targetAccountName = newAcc.Name;
    } else if (accountOption === 'existing' && existingAccountId) {
      const acc = this.store.accounts.find(a => a.id === existingAccountId);
      if (acc) targetAccountName = acc.Name;
    }

    // 2. Create Contact (Standard Salesforce Contact schema)
    const newContact: Contact = {
      id: 'cnt-' + Date.now().toString(36),
      Salutation: lead.Salutation,
      FirstName: lead.FirstName,
      LastName: lead.LastName,
      Name: `${lead.FirstName} ${lead.LastName}`.trim(),
      AccountId: targetAccountId,
      AccountName: targetAccountName,
      Title: lead.Title,
      Phone: lead.Phone,
      MobilePhone: lead.MobilePhone || lead.Phone,
      Email: lead.Email,
      LeadSource: mapLeadSourceToContactSource(lead.LeadSource || lead.Channel_Source__c),
      MailingCity: lead.City,
      MailingState: lead.State,
      MailingCountry: lead.Country || 'India',
      Contact_Type__c: 'Student',
      Course_Interested__c: lead.CourseName__c,
      OwnerId: lead.OwnerId,
      OwnerName: lead.OwnerName,
      createdDate: nowStr,
      lastModifiedDate: nowStr,
    };
    this.store.contacts.unshift(newContact);

    // 3. Create Opportunity if selected (Admissions Pipeline Opportunity schema)
    let newOpp: Opportunity | null = null;
    if (createOpportunity && oppName && amount !== undefined) {
      const oppAmount = Number(amount);
      const computed = computeSalesforceOpportunityFields(
        { StageName: 'Joined Demo', Amount: oppAmount },
        true
      );
      const oppHandoff = resolveConvertedOpportunityOwner(
        currentUser,
        this.store.users,
        this.store.profiles,
        this.store.permissionSets
      );
      newOpp = {
        id: 'opp-' + Date.now().toString(36),
        Name: oppName,
        AccountId: targetAccountId || this.store.accounts[0]?.id || '',
        AccountName: targetAccountName || this.store.accounts[0]?.Name || '',
        Amount: oppAmount,
        ExpectedRevenue: computed.ExpectedRevenue ?? Math.round(oppAmount * 0.25),
        CloseDate: closeDate || todayDate,
        StageName: 'Joined Demo',
        Probability: computed.Probability ?? 25,
        ForecastCategoryName: computed.ForecastCategoryName ?? 'Pipeline',
        LeadSource: mapLeadSourceToSalesforceOpportunity(lead.LeadSource || lead.Channel_Source__c),
        NextStep: getOpportunityStageDefaultNextStep('Joined Demo'),
        CampaignId: lead.Campaign__c,
        CampaignName: lead.CampaignName__c,
        IsClosed: false,
        IsWon: false,
        OwnerId: oppHandoff.ownerId,
        OwnerName: oppHandoff.ownerName,
        Course__c: lead.Course__c || 'crs-1',
        CourseName__c: lead.CourseName__c || 'PG Program in Data Analytics & AI',
        Primary_Contact__c: newContact.id,
        PrimaryContactName__c: newContact.Name,
        Referrer__c: lead.Referrer__c,
        ReferrerName__c: lead.ReferrerName__c,
        Standard_Fee__c: discountGate.standardFee ?? lead.Standard_Course_Fee__c,
        Approved_Discount_Amount__c:
          discountGate.approvedDiscountAmount ?? lead.Approved_Discount_Amount__c,
        Discount_Approval_Id__c:
          lead.Discount_Approval_Status__c === 'Approved'
            ? lead.Active_Discount_Request_Id__c
            : undefined,
        createdDate: nowStr,
        lastModifiedDate: nowStr,
      };
      this.store.opportunities.unshift(newOpp);

      if (oppHandoff.handedOff) {
        this.store.notifications.unshift({
          id: 'notif-' + Date.now().toString(36) + '-ho',
          userId: oppHandoff.ownerId,
          title: 'Demo Joined — Opportunity Assigned',
          message: `${newOpp.Name} joined Demo & was converted by ${currentUser.Name || currentUser.name}. Assigned to you for fee quote & batch closing (Closed Won / Closed Lost).`,
          type: 'warning',
          read: false,
          createdDate: nowStr,
          link: `/Opportunities/${newOpp.id}`,
        });
        this.logAudit(
          'System',
          'Lead Conversion Handoff',
          'Opportunity',
          newOpp.id,
          'ASSIGN',
          'OwnerId',
          currentUser.Name || currentUser.name,
          oppHandoff.ownerName
        );
      }
    }

    const previousLeadStatus = lead.Status;
    // 4. Update Lead status to Converted
    lead.Status = 'Converted';
    lead.IsConverted = true;
    lead.ConvertedDate = todayDate;
    lead.ConvertedAccountId = targetAccountId;
    lead.ConvertedContactId = newContact.id;
    lead.ConvertedOpportunityId = newOpp?.id;
    lead.lastModifiedBy = currentUser.name;
    lead.lastModifiedDate = nowStr;

    // 5. Audit Log
    this.logAudit(
      currentUser.id,
      currentUser.name,
      'Lead',
      lead.id,
      'CONVERT',
      'Status',
      previousLeadStatus,
      'Converted'
    );

    this.saveStore();
    return { contact: newContact, accountId: targetAccountId, opportunity: newOpp };
  }

  // INCOMING LEAD AUTOMATION SIMULATOR
  public simulateIncomingLead(provider: string, rawData: Partial<Lead> & Record<string, any>, currentUser: User) {
    this.assertCapability(currentUser, c => c.canManageWhatsAppAdmin, 'ingest simulated leads');
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const incomingPhone = rawData.Phone || rawData.phone || '+91 98765 00112';
    const incomingEmail = rawData.Email || rawData.email || 'applicant@gmail.com';
    const firstName = rawData.FirstName || rawData.firstName || 'New';
    const lastName = rawData.LastName || rawData.lastName || 'Applicant';

    // Deduplicate check by phone or email
    const existing = this.store.leads.find(
      l =>
        (l.Phone && incomingPhone && l.Phone.includes(incomingPhone.slice(-10))) ||
        (l.Email && incomingEmail && l.Email.toLowerCase() === incomingEmail.toLowerCase())
    );

    if (existing) {
      existing.Description = `[${nowStr}] Re-enquired via ${provider}.\n` + (existing.Description || '');
      existing.Last_Activity_Date__c = nowStr;
      this.saveStore();
      return {
        status: 'merged',
        lead: existing,
        message: `Lead re-engaged! Updated existing lead ${existing.Name}.`,
      };
    }

    const courseObj =
      this.store.courses.find(c => c.id === (rawData.Course__c || rawData.courseId)) || this.store.courses[0];
    const trainingType = normalizeLeadTrainingType(rawData.Training_Type__c || courseObj.Category__c);

    const channelSource = (rawData.Channel_Source__c ||
      rawData.source ||
      (provider.includes('Facebook')
        ? 'Facebook'
        : provider.includes('Instagram')
        ? 'Instagram'
        : provider.includes('LinkedIn')
        ? 'LinkedIn'
        : provider.includes('Google')
        ? 'Google Ads'
        : provider.includes('WhatsApp')
        ? 'WhatsApp'
        : 'Website')) as Lead['Channel_Source__c'];

    const defaultCampaignId =
      rawData.Campaign__c ||
      rawData.campaignId ||
      (channelSource === 'LinkedIn'
        ? 'cmp-4'
        : channelSource === 'WhatsApp'
        ? 'cmp-6'
        : channelSource === 'Website'
        ? 'cmp-2'
        : 'cmp-1');
    const campaignObj =
      this.store.campaigns.find(c => c.id === defaultCampaignId) || this.store.campaigns[0];

    const flow = this.store.leadFlowConfig;
    const sampleLead = {
      Campaign__c: campaignObj?.id,
      CampaignName__c: campaignObj?.Name,
      Training_Type__c: trainingType,
      Channel_Source__c: channelSource,
      LeadSource: mapChannelSourceToSalesforceLeadSource(channelSource),
      City: rawData.City || rawData.city || 'Mumbai',
      CourseName__c: courseObj.Name,
      Rating: 'Hot' as const,
    };

    const match =
      flow?.isActive && flow?.autoAssignOnCreate
        ? evaluateLeadAssignmentRule(
            sampleLead,
            flow,
            this.store.users,
            this.store.allocationQueues,
            this.store.leads
          )
        : null;

    const isQueuedPool = match?.queueStatus === 'Queued - Unclaimed';
    const assignedUser = !isQueuedPool
      ? (match && this.store.users.find(u => u.id === match.ownerId)) ||
        this.store.users.find(
          u =>
            (u.UserRoleName || u.role || '').toLowerCase().includes('counsellor') &&
            Boolean(u.IsActive) &&
            !Boolean(u.IsFrozen)
        ) ||
        currentUser
      : undefined;

    if (match) {
      flow.roundRobinCursor = match.nextCursor;
      if (match.queueId) {
        const targetQ = (this.store.allocationQueues || []).find(q => q.id === match.queueId);
        if (targetQ) targetQ.roundRobinCursor = match.nextCursor;
      }
    }

    const deadlines = computeLeadSlaDeadlines({ Rating: 'Hot' }, this.getSLAPolicy(), new Date());

    const newLead: Lead = {
      id: 'ld-' + Date.now().toString(36).slice(-4),
      FirstName: firstName,
      LastName: lastName,
      Name: `${firstName} ${lastName}`.trim(),
      Company: rawData.Company || 'Individual Learner',
      Phone: incomingPhone,
      MobilePhone: incomingPhone,
      Email: incomingEmail,
      City: rawData.City || rawData.city || 'Mumbai',
      Country: 'India',
      LeadSource: mapChannelSourceToSalesforceLeadSource(channelSource),
      Status: 'New Enquiry',
      Rating: 'Hot',
      Description: `Automated lead ingested from ${provider}${campaignObj ? ` (Campaign: ${campaignObj.Name})` : ''}.`,
      IsConverted: false,
      OwnerId: isQueuedPool ? match!.ownerId : assignedUser!.id,
      OwnerName: isQueuedPool ? match!.ownerName : assignedUser!.name,
      Allocation_Queue_Id__c: match?.queueId,
      Allocation_Queue_Name__c: match?.queueName,
      Queue_Status__c: match?.queueStatus || 'Assigned',
      Assigned_At__c: nowStr,
      First_Response_Due_At__c: deadlines.firstResponseDueAt,
      Counselling_Due_At__c: deadlines.counsellingDueAt,
      SLA_Status__c: match?.queueStatus === 'Escalated (SLA)' ? 'Escalated' : 'On Track',
      SLA_Reassign_Count__c: 0,
      Assignment_Rule_Applied__c: match?.matchedRuleName || 'Dynamic Allocation Queue',
      Course__c: courseObj.id,
      CourseName__c: courseObj.Name,
      Training_Type__c: trainingType,
      Campaign__c: campaignObj?.id,
      CampaignName__c: campaignObj?.Name,
      Channel_Source__c: channelSource,
      Qualification__c: rawData.Qualification__c || rawData.qualification || 'B.Tech / B.E',
      Years_of_Experience__c: Number(rawData.Years_of_Experience__c ?? 2),
      Preferred_Mode__c: 'Online',
      Basic_Verified__c: false,
      WhatsApp_Opt_In__c: true,
      Email_Opt_In__c: true,
      Consent_Timestamp__c: nowStr,
      Last_Activity_Date__c: nowStr,
      createdDate: nowStr,
      createdBy: `System (${provider})`,
      lastModifiedBy: `System (${provider})`,
      lastModifiedDate: nowStr,
    };

    this.store.leads.unshift(newLead);

    if (campaignObj) {
      campaignObj.NumberOfLeads = Number(campaignObj.NumberOfLeads ?? 0) + 1;
    }

    if (isQueuedPool && match?.queueId) {
      const poolQueue = (this.store.allocationQueues || []).find(q => q.id === match.queueId);
      (poolQueue?.members || []).forEach(member => {
        if (member.isAvailable) {
          this.store.notifications.unshift({
            id: 'notif-' + Date.now().toString(36) + '-' + member.userId,
            userId: member.userId,
            title: 'New Lead in Claim Pool',
            message: `${newLead.Name} (${newLead.Training_Type__c}) entered "${poolQueue?.name}". Claim within ${poolQueue?.claimTimeoutMinutes || 15} mins.`,
            type: 'warning',
            read: false,
            createdDate: nowStr,
            link: `/Leads/${newLead.id}`,
          });
        }
      });
    } else if (assignedUser) {
      // Immediate Bell Notification Alert for the assigned Counsellor
      this.store.notifications.unshift({
        id: 'notif-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        userId: assignedUser.id,
        title: 'New Lead Assigned Alert',
        message: `${newLead.Name} (${newLead.Training_Type__c} · ${campaignObj?.Name || provider}) assigned to you via ${match?.queueName || 'Queue'}. Call/WhatsApp within SLA.`,
        type: 'warning',
        read: false,
        createdDate: nowStr,
        link: `/Leads/${newLead.id}`,
      });

      // Auto-create follow-up task for owner (Standard Salesforce Task)
      const newTask: Task = {
        id: 'tsk-' + Date.now().toString(36),
        Subject: `First-Touch Verification Call: ${newLead.Name} (${newLead.Training_Type__c})`,
        ActivityDate: nowStr.substring(0, 10),
        Status: 'Not Started',
        Priority: match?.taskPriority || 'High',
        TaskSubtype: 'Call',
        WhoId: newLead.id,
        WhoName: newLead.Name,
        OwnerId: assignedUser.id,
        OwnerName: assignedUser.name,
        Description: `Auto-created via ${match?.queueName || 'Queue'}. Complete basic verification & log discussion comments before ${deadlines.firstResponseDueAt}.`,
        IsClosed: false,
        IsHighPriority: true,
        Activity_Channel__c: 'Call',
        Related_Object_Type__c: 'Lead',
        Related_Record_Id__c: newLead.id,
        Related_Record_Name__c: newLead.Name,
        createdDate: nowStr,
        createdById: 'System',
      };
      this.store.tasks.unshift(newTask);
    }

    // Auto-send WhatsApp Acknowledgement
    const waMsg: WhatsAppMessage = {
      id: 'msg-' + Date.now().toString(36),
      direction: 'Outbound',
      phone: newLead.Phone,
      senderName: 'SV Automation Bot',
      templateName: 'sv_lead_welcome_v1',
      text: `Hi ${newLead.FirstName}, thank you for your interest in ${newLead.CourseName__c} at SV Professionals! Our expert counsellor ${assignedUser?.name || 'Admissions Team'} will reach out shortly. Reply 1 for brochure.`,
      status: 'delivered',
      timestamp: nowStr,
      relatedObjectType: 'Lead',
      relatedObjectId: newLead.id,
      relatedObjectName: newLead.Name,
    };
    this.store.messages.unshift(waMsg);

    const integ = this.store.integrations.find(i => i.provider === provider);
    if (integ) {
      integ.successCount += 1;
      integ.lastSync = nowStr;
    }

    this.logAudit(currentUser.id, currentUser.name, 'Lead', newLead.id, 'CREATE', 'Lead Ingestion', provider, newLead.Name);
    this.saveStore();

    return {
      status: 'created',
      lead: newLead,
      message: isQueuedPool
        ? `Incoming ${provider} lead added to ${match?.queueName} Claim Pool (${trainingType}).`
        : `Incoming ${provider} lead routed via ${match?.queueName || 'Queue'} (${trainingType}) -> Assigned to ${assignedUser?.name} with SLA timer & alert!`,
    };
  }

  // GLOBAL SEARCH
  public globalSearch(query: string, currentUser?: User) {
    if (!query || query.trim().length < 2) return [];
    const q = query.toLowerCase().trim();
    const caps = currentUser
      ? getUserCapabilities(currentUser, this.store.profiles, this.store.permissionSets)
      : null;

    const results: { id: string; objectType: string; title: string; subtitle: string; icon: string; link: string }[] = [];

    // Leads
    if (!caps || caps.canReadObject('Lead')) {
      this.store.leads.forEach(l => {
        if (
          l.Name.toLowerCase().includes(q) ||
          l.Phone.includes(q) ||
          l.Email.toLowerCase().includes(q) ||
          (l.City && l.City.toLowerCase().includes(q)) ||
          (l.Company && l.Company.toLowerCase().includes(q))
        ) {
          results.push({
            id: l.id,
            objectType: 'Lead',
            title: l.Name,
            subtitle: `Lead · ${l.Phone} · ${l.Status}`,
            icon: 'UserPlus',
            link: `/Leads/${l.id}`,
          });
        }
      });
    }

    // Contacts
    if (!caps || caps.canReadObject('Contact')) {
      this.store.contacts.forEach(c => {
        if (c.Name.toLowerCase().includes(q) || c.Phone.includes(q) || c.Email.toLowerCase().includes(q)) {
          results.push({
            id: c.id,
            objectType: 'Contact',
            title: c.Name,
            subtitle: `Contact · ${c.Phone} · ${c.MailingCity}`,
            icon: 'Users',
            link: `/Contacts/${c.id}`,
          });
        }
      });
    }

    // Accounts
    if (!caps || caps.canReadObject('Account')) {
      this.store.accounts.forEach(a => {
        if (a.Name.toLowerCase().includes(q) || a.BillingCity.toLowerCase().includes(q)) {
          results.push({
            id: a.id,
            objectType: 'Account',
            title: a.Name,
            subtitle: `Account · ${a.Type} · ${a.BillingCity}`,
            icon: 'Building2',
            link: `/Accounts/${a.id}`,
          });
        }
      });
    }

    // Opportunities
    if (!caps || caps.canReadObject('Opportunity')) {
      this.store.opportunities.forEach(o => {
        if (
          o.Name.toLowerCase().includes(q) ||
          (o.AccountName && o.AccountName.toLowerCase().includes(q)) ||
          (o.CourseName__c && o.CourseName__c.toLowerCase().includes(q))
        ) {
          results.push({
            id: o.id,
            objectType: 'Opportunity',
            title: o.Name,
            subtitle: `Opportunity · Stage: ${o.StageName} · ₹${(o.Amount || 0).toLocaleString('en-IN')}`,
            icon: 'Briefcase',
            link: `/Opportunities/${o.id}`,
          });
        }
      });
    }

    // Campaigns
    if (!caps || caps.canReadObject('Campaign')) {
      this.store.campaigns.forEach(cmp => {
        if (cmp.Name.toLowerCase().includes(q)) {
          results.push({
            id: cmp.id,
            objectType: 'Campaign',
            title: cmp.Name,
            subtitle: `Campaign · ${cmp.Type} · Status: ${cmp.Status}`,
            icon: 'Megaphone',
            link: `/Campaigns/${cmp.id}`,
          });
        }
      });
    }

    // Referrers
    if (!caps || caps.canReadObject('Referrer')) {
      this.store.referrers.forEach(r => {
        if (r.Name.toLowerCase().includes(q) || r.Referral_Code__c.toLowerCase().includes(q) || r.Phone__c.includes(q)) {
          results.push({
            id: r.id,
            objectType: 'Referrer',
            title: r.Name,
            subtitle: `Referrer (${r.Referral_Code__c}) · ${r.Referrer_Type__c}`,
            icon: 'Share2',
            link: `/Referrals/${r.id}`,
          });
        }
      });
    }

    return results.slice(0, 10);
  }

  // ADD NOTE
  public addNote(objectType: string, recordId: string, content: string, currentUser: User) {
    const newNote: CRMNote = {
      id: 'note-' + Date.now().toString(36),
      relatedObjectType: objectType,
      relatedObjectId: recordId,
      content,
      createdById: currentUser.id,
      createdByName: currentUser.name,
      createdDate: new Date().toISOString().replace('T', ' ').substring(0, 19),
    };
    this.store.notes.unshift(newNote);
    this.saveStore();
    return newNote;
  }

  // SEND WHATSAPP MESSAGE (with Meta Cloud API delivery/response metadata)
  public sendWhatsAppMessage(
    relatedObjectType: 'Lead' | 'Contact' | 'Opportunity',
    relatedObjectId: string,
    phone: string,
    text: string,
    templateName: string | undefined,
    currentUser: User,
    meta?: {
      waMessageId?: string;
      phoneNumberId?: string;
      messageType?: WhatsAppMessage['messageType'];
      status?: WhatsAppMessage['status'];
      errorReason?: string;
    }
  ) {
    this.assertCapability(currentUser, c => c.canSendWhatsApp, 'send WhatsApp messages');
    const record = this.getRecordById(relatedObjectType, relatedObjectId);
    const recName = record ? record.Name || record.Subject || 'Record' : 'Record';
    const nowIso = new Date().toISOString();

    const newMsg: WhatsAppMessage = {
      id: 'msg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      waMessageId: meta?.waMessageId || `wamid.out.${Date.now()}`,
      phoneNumberId: meta?.phoneNumberId || this.getWhatsAppConfig().primaryPhoneNumberId,
      direction: 'Outbound',
      phone,
      senderName: currentUser.name,
      templateName,
      messageType: meta?.messageType || (templateName ? 'template' : 'text'),
      text,
      status: meta?.status || 'sent',
      errorReason: meta?.errorReason,
      timestamp: nowIso.replace('T', ' ').substring(0, 19),
      campaignId: record?.Campaign__c || record?.CampaignId,
      campaignName: record?.CampaignName__c || record?.CampaignName,
      metaAdId: record?.Meta_Ad_Id__c,
      metaAdHeadline: record?.Meta_Ad_Headline__c,
      relatedObjectType,
      relatedObjectId,
      relatedObjectName: recName,
    };
    this.store.messages.unshift(newMsg);

    // Record First Response timestamp & advance SLA / status if this is the first rep reply on a Lead
    if (relatedObjectType === 'Lead' && record) {
      const lead = this.store.leads.find(l => l.id === relatedObjectId);
      if (lead) {
        if (!lead.First_Response_At__c) {
          lead.First_Response_At__c = nowIso;
        }
        lead.Last_Activity_Date__c = nowIso.slice(0, 10);
        if (lead.Status === 'New Enquiry') {
          lead.Status = 'Counselling In Progress';
          lead.SLA_Status__c = 'On Track';
        }
        lead.lastModifiedBy = currentUser.id;
        lead.lastModifiedDate = nowIso.replace('T', ' ').substring(0, 19);
        this.emitFirestoreSync('Lead', lead);
      }
    }

    this.emitFirestoreSync('WhatsAppMessage', newMsg);

    // Simulate delivery -> read progression cleanly when running in sandbox mode
    if ((meta?.status || 'sent') === 'sent' && newMsg.waMessageId?.startsWith('wamid.sandbox.')) {
      setTimeout(() => {
        newMsg.status = 'delivered';
        newMsg.deliveryTimestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
        this.saveStore();
        this.emitFirestoreSync('WhatsAppMessage', newMsg);
      }, 1200);
    }

    this.saveStore();
    return newMsg;
  }

  public updateWhatsAppConfig(
    updates: Partial<WhatsAppIntegrationConfig>,
    actor: User
  ): WhatsAppIntegrationConfig {
    this.assertCapability(actor, c => c.canManageWhatsAppAdmin, 'configure WhatsApp Business integration');
    const current = this.getWhatsAppConfig();
    const updated: WhatsAppIntegrationConfig = {
      ...current,
      ...updates,
      id: current.id || 'wa-config-primary',
    };
    this.store.whatsappConfig = updated;
    this.logAudit(
      actor.id,
      actor.name,
      'WhatsAppConfig',
      updated.id,
      'UPDATE',
      'Configuration',
      current.connectionStatus,
      `${updated.connectionStatus} · WABA ${updated.wabaId}`
    );
    this.saveStore();
    this.emitFirestoreSync('WhatsAppConfig', updated);
    return updated;
  }

  public recordWhatsAppWebhookLog(entry: WhatsAppWebhookLogRecord) {
    if (!Array.isArray(this.store.whatsappWebhookLogs)) {
      this.store.whatsappWebhookLogs = [];
    }
    const existingIdx = this.store.whatsappWebhookLogs.findIndex(l => l.id === entry.id);
    if (existingIdx !== -1) {
      this.store.whatsappWebhookLogs[existingIdx] = entry;
    } else {
      this.store.whatsappWebhookLogs.unshift(entry);
      if (this.store.whatsappWebhookLogs.length > 200) {
        this.store.whatsappWebhookLogs.length = 200;
      }
    }
    this.saveStore();
    this.emitFirestoreSync('WhatsAppWebhookLog', entry);
  }

  /**
   * Core End-to-End Meta WhatsApp Cloud API Inbound Ingestion Engine:
   *  - Idempotent on waMessageId (prevents duplicate webhook processing)
   *  - Normalizes mobile number (E.164) & checks active Leads + converted Contacts/Opportunities
   *  - Honest campaign attribution (never fabricates unknown campaign links)
   *  - Preserves original campaign attribution & appends separate Campaign Touchpoint on repeat enquiries
   *  - Routes brand-new Leads via configured assignment rules / Allocation Queues + notifies rep
   */
  public ingestMetaWhatsAppWebhookMessage(
    incoming: {
      waMessageId: string;
      fromPhone: string;
      waContactId?: string;
      profileName: string;
      messageType?: WhatsAppMessage['messageType'];
      text: string;
      timestamp?: string;
      phoneNumberId?: string;
      referral?: IncomingReferralInput;
    },
    actor: User
  ): {
    outcome: 'created_lead' | 'updated_existing_lead' | 'attached_to_converted' | 'duplicate_wamid';
    lead?: Lead;
    relatedObjectType: 'Lead' | 'Contact' | 'Opportunity';
    relatedObjectId: string;
    relatedObjectName: string;
    attributionStatus: string;
    matchedCampaignName?: string;
    messageRecord?: WhatsAppMessage;
    summary: string;
  } {
    // 1. Idempotency guard on Meta wamid
    if (incoming.waMessageId && this.store.messages.some(m => m.waMessageId === incoming.waMessageId)) {
      return {
        outcome: 'duplicate_wamid',
        relatedObjectType: 'Lead',
        relatedObjectId: '',
        relatedObjectName: incoming.profileName,
        attributionStatus: 'Duplicate Skipped',
        summary: `Idempotent skip: message ${incoming.waMessageId} was already processed.`,
      };
    }

    const nowIso = incoming.timestamp || new Date().toISOString();
    const nowFormatted = nowIso.replace('T', ' ').substring(0, 19);
    const normPhone = normalizeMobileE164(incoming.fromPhone);
    const formattedPhone = normPhone.startsWith('+91') && normPhone.length === 13
      ? `+91 ${normPhone.slice(3, 8)} ${normPhone.slice(8)}`
      : normPhone || incoming.fromPhone;

    const attribution = resolveMetaCampaignAttribution(incoming.referral, this.store.campaigns);
    const isCtwa = attribution.sourceType === 'Click-to-WhatsApp';
    const windowHours = isCtwa ? 72 : 24;
    const windowExpiresAt = new Date(Date.parse(nowIso) + windowHours * 3600000).toISOString();
    const windowType: 'CTWA_72H' | 'SERVICE_24H' = isCtwa ? 'CTWA_72H' : 'SERVICE_24H';

    const matchedCamp = attribution.matchedCampaign;
    const touchpoint: CampaignTouchpoint = buildCampaignTouchpoint({
      campaignId: matchedCamp?.id,
      campaignName: matchedCamp?.Name || attribution.attributionStatus,
      metaCampaignId: attribution.metaCampaignId,
      metaAdId: attribution.metaAdId,
      metaAdHeadline: attribution.metaAdHeadline,
      sourcePlatform: attribution.channelSource,
      attributionStatus: attribution.attributionStatus,
      messageSnippet: incoming.text,
      waMessageId: incoming.waMessageId,
      timestamp: nowIso,
    });

    // Helper to record inbound WhatsApp message
    const saveInboundMessage = (
      relType: 'Lead' | 'Contact' | 'Opportunity',
      relId: string,
      relName: string
    ): WhatsAppMessage => {
      const msgRec: WhatsAppMessage = {
        id: 'msg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        waMessageId: incoming.waMessageId || `wamid.in.${Date.now()}`,
        phoneNumberId: incoming.phoneNumberId || this.getWhatsAppConfig().primaryPhoneNumberId,
        direction: 'Inbound',
        phone: formattedPhone,
        senderName: incoming.profileName || relName,
        messageType: incoming.messageType || 'text',
        text: incoming.text,
        status: 'delivered',
        timestamp: nowFormatted,
        campaignId: matchedCamp?.id,
        campaignName: matchedCamp?.Name || attribution.attributionStatus,
        metaCampaignId: attribution.metaCampaignId,
        metaAdId: attribution.metaAdId,
        metaAdHeadline: attribution.metaAdHeadline,
        referralSourcePlatform: attribution.channelSource,
        relatedObjectType: relType,
        relatedObjectId: relId,
        relatedObjectName: relName,
      };
      this.store.messages.unshift(msgRec);
      this.emitFirestoreSync('WhatsAppMessage', msgRec);
      return msgRec;
    };

    // 2. Check existing Leads by canonical E.164 mobile number
    const existingLead = this.store.leads.find(l => {
      const lNorm = l.Normalized_Phone__c || normalizeMobileE164(l.Phone || l.MobilePhone);
      return Boolean(normPhone && lNorm && lNorm === normPhone);
    });

    if (existingLead) {
      // 2a. If lead is already converted into an Opportunity/Contact, do NOT create a duplicate lead
      if (existingLead.IsConverted || existingLead.Status === 'Converted') {
        const targetOpp = existingLead.ConvertedOpportunityId
          ? this.store.opportunities.find(o => o.id === existingLead.ConvertedOpportunityId)
          : undefined;
        const targetContact = existingLead.ConvertedContactId
          ? this.store.contacts.find(c => c.id === existingLead.ConvertedContactId)
          : undefined;

        const relType: 'Opportunity' | 'Contact' | 'Lead' = targetOpp
          ? 'Opportunity'
          : targetContact
          ? 'Contact'
          : 'Lead';
        const relId = targetOpp?.id || targetContact?.id || existingLead.id;
        const relName = targetOpp?.Name || targetContact?.Name || existingLead.Name;
        const notifyOwnerId = targetOpp?.OwnerId || targetContact?.OwnerId || existingLead.OwnerId;

        const msgRec = saveInboundMessage(relType, relId, relName);
        existingLead.Duplicate_Enquiry_Count__c = (existingLead.Duplicate_Enquiry_Count__c || 0) + 1;
        existingLead.Campaign_Touchpoints__c = [...(existingLead.Campaign_Touchpoints__c || []), touchpoint];
        existingLead.WA_Window_Expires_At__c = windowExpiresAt;
        existingLead.WA_Window_Type__c = windowType;

        if (matchedCamp) {
          matchedCamp.Total_WA_Enquiries__c = (matchedCamp.Total_WA_Enquiries__c || 0) + 1;
          matchedCamp.Duplicate_WA_Enquiries__c = (matchedCamp.Duplicate_WA_Enquiries__c || 0) + 1;
          this.emitFirestoreSync('Campaign', matchedCamp);
        }

        this.store.notifications.unshift({
          id: 'notif-' + Date.now().toString(36),
          userId: notifyOwnerId,
          title: `WhatsApp Follow-up from Converted Customer`,
          message: `${incoming.profileName} (${formattedPhone}) messaged on WhatsApp — attached to ${relType} "${relName}" without creating a duplicate Lead.`,
          type: 'info',
          read: false,
          createdDate: nowFormatted,
          link: `/${relType === 'Opportunity' ? 'Opportunities' : relType + 's'}/${relId}`,
        });

        this.store.whatsappConfig = {
          ...this.getWhatsAppConfig(),
          lastWebhookAt: nowIso,
        };
        this.saveStore();
        this.emitFirestoreSync('Lead', existingLead);

        return {
          outcome: 'attached_to_converted',
          lead: existingLead,
          relatedObjectType: relType,
          relatedObjectId: relId,
          relatedObjectName: relName,
          attributionStatus: attribution.attributionStatus,
          matchedCampaignName: matchedCamp?.Name,
          messageRecord: msgRec,
          summary: `Converted customer matched (${formattedPhone}); attached message to ${relType} "${relName}" with zero duplicate Lead created.`,
        };
      }

      // 2b. Existing active Lead -> append enquiry, preserve original campaign, record new touchpoint
      const msgRec = saveInboundMessage('Lead', existingLead.id, existingLead.Name);
      existingLead.Normalized_Phone__c = normPhone;
      existingLead.Duplicate_Enquiry_Count__c = (existingLead.Duplicate_Enquiry_Count__c || 0) + 1;
      existingLead.Campaign_Touchpoints__c = [...(existingLead.Campaign_Touchpoints__c || []), touchpoint];
      existingLead.WA_Window_Expires_At__c = windowExpiresAt;
      existingLead.WA_Window_Type__c = windowType;
      existingLead.Last_Activity_Date__c = nowIso.slice(0, 10);
      existingLead.lastModifiedDate = nowFormatted;

      // Preserve original campaign attribution if already present; only populate if lead had none AND matchedCamp exists
      if (!existingLead.Campaign__c && matchedCamp) {
        existingLead.Campaign__c = matchedCamp.id;
        existingLead.CampaignName__c = matchedCamp.Name;
        existingLead.Attribution_Status__c = 'Meta Attributed';
      }

      if (matchedCamp) {
        matchedCamp.Total_WA_Enquiries__c = (matchedCamp.Total_WA_Enquiries__c || 0) + 1;
        matchedCamp.Duplicate_WA_Enquiries__c = (matchedCamp.Duplicate_WA_Enquiries__c || 0) + 1;
        this.emitFirestoreSync('Campaign', matchedCamp);
      }

      // Activity log task for repeat enquiry
      const repeatTask: Task = {
        id: 'tsk-' + Date.now().toString(36) + '-wa',
        Subject: `Repeat WhatsApp Enquiry (${matchedCamp?.Name || attribution.attributionStatus})`,
        ActivityDate: nowIso.slice(0, 10),
        Status: 'Not Started',
        Priority: 'High',
        TaskSubtype: 'Task',
        WhoId: existingLead.id,
        WhoName: existingLead.Name,
        OwnerId: existingLead.OwnerId,
        OwnerName: existingLead.OwnerName,
        Description: `Incoming repeat enquiry appended (duplicate prevented): "${incoming.text}"`,
        IsClosed: false,
        IsHighPriority: true,
        Activity_Channel__c: 'WhatsApp',
        Related_Object_Type__c: 'Lead',
        Related_Record_Id__c: existingLead.id,
        Related_Record_Name__c: existingLead.Name,
        createdDate: nowFormatted,
        createdById: actor.id,
      };
      this.store.tasks.unshift(repeatTask);
      this.emitFirestoreSync('Task', repeatTask);

      this.store.notifications.unshift({
        id: 'notif-' + Date.now().toString(36),
        userId: existingLead.OwnerId,
        title: `Repeat WhatsApp Enquiry — ${existingLead.Name}`,
        message: `New WhatsApp enquiry appended to existing Lead (${existingLead.CampaignName__c || 'Original Attribution Preserved'}).`,
        type: 'info',
        read: false,
        createdDate: nowFormatted,
        link: `/Leads/${existingLead.id}`,
      });

      this.logAudit(
        actor.id,
        actor.name,
        'Lead',
        existingLead.id,
        'UPDATE',
        'WhatsApp Repeat Enquiry',
        existingLead.CampaignName__c || 'None',
        `Appended touchpoint (${matchedCamp?.Name || attribution.attributionStatus})`
      );

      this.store.whatsappConfig = {
        ...this.getWhatsAppConfig(),
        lastWebhookAt: nowIso,
      };
      this.saveStore();
      this.emitFirestoreSync('Lead', existingLead);

      return {
        outcome: 'updated_existing_lead',
        lead: existingLead,
        relatedObjectType: 'Lead',
        relatedObjectId: existingLead.id,
        relatedObjectName: existingLead.Name,
        attributionStatus: attribution.attributionStatus,
        matchedCampaignName: matchedCamp?.Name,
        messageRecord: msgRec,
        summary: `Duplicate prevented for ${formattedPhone}: appended message to existing Lead "${existingLead.Name}" and preserved original attribution (${existingLead.CampaignName__c || 'None'}).`,
      };
    }

    // 2c. Also check existing Contacts directly (in case a Contact was created manually without Lead)
    const existingContact = this.store.contacts.find(c => {
      const cNorm = normalizeMobileE164(c.Phone || c.MobilePhone);
      return Boolean(normPhone && cNorm && cNorm === normPhone);
    });
    if (existingContact) {
      const msgRec = saveInboundMessage('Contact', existingContact.id, existingContact.Name);
      this.store.notifications.unshift({
        id: 'notif-' + Date.now().toString(36),
        userId: existingContact.OwnerId,
        title: `WhatsApp Message from Contact — ${existingContact.Name}`,
        message: `Attached incoming WhatsApp enquiry (${formattedPhone}) to existing Contact record.`,
        type: 'info',
        read: false,
        createdDate: nowFormatted,
        link: `/Contacts/${existingContact.id}`,
      });
      this.saveStore();
      return {
        outcome: 'attached_to_converted',
        relatedObjectType: 'Contact',
        relatedObjectId: existingContact.id,
        relatedObjectName: existingContact.Name,
        attributionStatus: attribution.attributionStatus,
        matchedCampaignName: matchedCamp?.Name,
        messageRecord: msgRec,
        summary: `Matched existing Contact "${existingContact.Name}" (${formattedPhone}); attached conversation without duplicate Lead.`,
      };
    }

    // 3. Brand-new mobile number -> Create Lead automatically and route via Assignment Rules / Allocation Queues
    const nameParts = (incoming.profileName || 'WhatsApp Prospect').trim().split(/\s+/);
    const firstName = nameParts[0] || 'WhatsApp';
    const lastName = nameParts.slice(1).join(' ') || 'Prospect';

    const waConfig = this.getWhatsAppConfig();
    const matchedDesk = waConfig.monitoredNumbers.find(
      n => n.phoneNumberId === incoming.phoneNumberId && n.isActive
    );
    const defaultCourse = matchedDesk?.defaultCourseId
      ? this.store.courses.find(c => c.id === matchedDesk.defaultCourseId)
      : this.store.courses[0];

    const draftLead: Partial<Lead> = {
      FirstName: firstName,
      LastName: lastName,
      Name: `${firstName} ${lastName}`.trim(),
      Company: 'Individual Learner',
      Phone: formattedPhone,
      MobilePhone: formattedPhone,
      Normalized_Phone__c: normPhone,
      Email: `${firstName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'prospect'}.${normPhone.slice(-4)}@whatsapp.pending`,
      City: 'Mumbai',
      LeadSource: mapChannelSourceToSalesforceLeadSource(attribution.channelSource),
      Channel_Source__c: attribution.channelSource,
      Source_Type__c: attribution.sourceType,
      Attribution_Status__c: attribution.attributionStatus,
      Campaign__c: matchedCamp?.id,
      CampaignName__c: matchedCamp?.Name,
      Meta_Campaign_Id__c: attribution.metaCampaignId,
      Meta_Ad_Id__c: attribution.metaAdId,
      Meta_Ad_Headline__c: attribution.metaAdHeadline,
      Meta_Referral_Url__c: attribution.metaReferralUrl,
      Meta_Ctwa_Clid__c: attribution.metaCtwaClid,
      WhatsApp_Contact_Id__c: incoming.waContactId || normPhone.replace(/^\+/, ''),
      Receiving_Phone_Number_Id__c: incoming.phoneNumberId || waConfig.primaryPhoneNumberId,
      Initial_Enquiry__c: incoming.text,
      WA_Window_Expires_At__c: windowExpiresAt,
      WA_Window_Type__c: windowType,
      Duplicate_Enquiry_Count__c: 0,
      Campaign_Touchpoints__c: [touchpoint],
      Course__c: defaultCourse?.id,
      CourseName__c: defaultCourse?.Name,
      Training_Type__c: normalizeLeadTrainingType(defaultCourse?.Category__c),
      Status: 'New Enquiry',
      Rating: isCtwa ? 'Hot' : 'Warm',
      Qualification__c: 'Other',
      Years_of_Experience__c: 0,
      Preferred_Mode__c: 'Online',
      WhatsApp_Opt_In__c: true,
      Email_Opt_In__c: false,
      Consent_Timestamp__c: nowFormatted,
      Description: `[WhatsApp ${attribution.attributionStatus}] ${incoming.text}`,
    };

    // Route via existing Allocation Queues / Assignment Rules
    const match = evaluateLeadAssignmentRule(
      draftLead,
      this.store.leadFlowConfig,
      this.store.users,
      this.store.allocationQueues,
      this.store.leads
    );

    const eligibleReps = this.store.users.filter(
      u => isUserActiveEligible(u) && (u.UserRoleName === 'Counsellor' || u.UserRoleName === 'Sales Executive')
    );
    const fallbackOwner = eligibleReps[0] || this.store.users[0];
    const assignedOwnerId = match?.ownerId || fallbackOwner?.id || actor.id;
    const assignedOwnerName = match?.ownerName || fallbackOwner?.Name || actor.name;
    const deadlines = computeLeadSlaDeadlines(draftLead, this.getSLAPolicy(), new Date(nowIso));

    if (match) {
      this.store.leadFlowConfig.roundRobinCursor = match.nextCursor;
    }

    const newLeadId = 'ld-wa-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 4);
    const newLead: Lead = this.normalizeLeadRecord(
      {
        ...draftLead,
        id: newLeadId,
        IsConverted: false,
        OwnerId: assignedOwnerId,
        OwnerName: assignedOwnerName,
        Assignment_Rule_Applied__c:
          match?.matchedRuleName || `WhatsApp ${waConfig.defaultAssignmentMethod} Allocation`,
        Allocation_Queue_Id__c: match?.queueId || matchedDesk?.defaultQueueId,
        Allocation_Queue_Name__c: match?.queueName || 'WhatsApp Admissions Queue',
        Queue_Status__c: match?.queueStatus || 'Assigned',
        Assigned_At__c: nowIso,
        First_Response_Due_At__c: deadlines.firstResponseDueAt,
        Counselling_Due_At__c: deadlines.counsellingDueAt,
        SLA_Status__c: 'On Track',
        SLA_Reassign_Count__c: 0,
        Last_Activity_Date__c: nowIso.slice(0, 10),
        createdDate: nowIso,
        createdBy: actor.id,
        lastModifiedBy: actor.id,
        lastModifiedDate: nowFormatted,
      },
      this.store
    );

    this.store.leads.unshift(newLead);
    const msgRec = saveInboundMessage('Lead', newLead.id, newLead.Name);

    // Update Campaign rollups
    if (matchedCamp) {
      matchedCamp.NumberOfLeads = (matchedCamp.NumberOfLeads || 0) + 1;
      matchedCamp.Total_WA_Enquiries__c = (matchedCamp.Total_WA_Enquiries__c || 0) + 1;
      matchedCamp.Unique_WA_Leads__c = (matchedCamp.Unique_WA_Leads__c || 0) + 1;
      this.emitFirestoreSync('Campaign', matchedCamp);
    }

    // Create initial follow-up Task & notify assigned Sales Representative
    const followUpTask: Task = {
      id: 'tsk-' + Date.now().toString(36) + '-new',
      Subject: `WhatsApp SLA Follow-up: ${newLead.Name} (${attribution.attributionStatus})`,
      ActivityDate: nowIso.slice(0, 10),
      Status: 'Not Started',
      Priority: match?.taskPriority || 'High',
      TaskSubtype: 'Task',
      WhoId: newLead.id,
      WhoName: newLead.Name,
      OwnerId: assignedOwnerId,
      OwnerName: assignedOwnerName,
      Description: `New ${attribution.sourceType} lead from ${attribution.channelSource}. Initial enquiry: "${incoming.text}"`,
      IsClosed: false,
      IsHighPriority: true,
      Activity_Channel__c: 'WhatsApp',
      Related_Object_Type__c: 'Lead',
      Related_Record_Id__c: newLead.id,
      Related_Record_Name__c: newLead.Name,
      createdDate: nowFormatted,
      createdById: actor.id,
    };
    this.store.tasks.unshift(followUpTask);
    this.emitFirestoreSync('Task', followUpTask);

    this.store.notifications.unshift({
      id: 'notif-' + Date.now().toString(36),
      userId: assignedOwnerId,
      title: `New WhatsApp Lead (${attribution.channelSource})`,
      message: `${newLead.Name} (${formattedPhone}) captured via ${matchedCamp?.Name || attribution.attributionStatus} and assigned to you.`,
      type: 'success',
      read: false,
      createdDate: nowFormatted,
      link: `/Leads/${newLead.id}`,
    });

    this.logAudit(
      actor.id,
      actor.name,
      'Lead',
      newLead.id,
      'CREATE',
      'WhatsApp Cloud API Lead Capture',
      '',
      `${attribution.channelSource} · ${matchedCamp?.Name || attribution.attributionStatus} -> ${assignedOwnerName}`
    );

    this.store.whatsappConfig = {
      ...waConfig,
      lastWebhookAt: nowIso,
    };

    this.saveStore();
    this.emitFirestoreSync('Lead', newLead);
    this.emitFirestoreSync('WhatsAppConfig', this.store.whatsappConfig);

    return {
      outcome: 'created_lead',
      lead: newLead,
      relatedObjectType: 'Lead',
      relatedObjectId: newLead.id,
      relatedObjectName: newLead.Name,
      attributionStatus: attribution.attributionStatus,
      matchedCampaignName: matchedCamp?.Name,
      messageRecord: msgRec,
      summary: `Created Lead "${newLead.Name}" (${attribution.attributionStatus}${matchedCamp ? `: ${matchedCamp.Name}` : ''}) and assigned to ${assignedOwnerName}.`,
    };
  }

  /**
   * Applies Meta Cloud API delivery/read/failed status callbacks by wamid.
   */
  public applyWhatsAppStatusUpdate(update: {
    waMessageId: string;
    status: WhatsAppMessage['status'];
    timestamp?: string;
    errorReason?: string;
  }): boolean {
    const msg = this.store.messages.find(m => m.waMessageId === update.waMessageId || m.id === update.waMessageId);
    if (!msg) return false;

    const ts = (update.timestamp || new Date().toISOString()).replace('T', ' ').substring(0, 19);
    msg.status = update.status;
    if (update.status === 'delivered') msg.deliveryTimestamp = ts;
    if (update.status === 'read') {
      if (!msg.deliveryTimestamp) msg.deliveryTimestamp = ts;
      msg.readTimestamp = ts;
    }
    if (update.errorReason) msg.errorReason = update.errorReason;

    this.saveStore();
    this.emitFirestoreSync('WhatsAppMessage', msg);
    return true;
  }

  /**
   * Allows authorized users to manually associate an Organic / Unknown Campaign Lead with an existing CRM Campaign.
   */
  public associateLeadCampaignManually(leadId: string, campaignId: string, actor: User): Lead {
    this.assertCapability(actor, c => c.canEditObject('Lead'), 'associate a Campaign to this Lead');
    const lead = this.store.leads.find(l => l.id === leadId);
    if (!lead) throw new Error('Lead not found.');
    const campaign = this.store.campaigns.find(c => c.id === campaignId);
    if (!campaign) throw new Error('Selected Campaign not found.');

    const prevCampaign = lead.CampaignName__c || lead.Attribution_Status__c || 'Unattributed';
    lead.Campaign__c = campaign.id;
    lead.CampaignName__c = campaign.Name;
    lead.Attribution_Status__c = 'Manual Attributed';
    if (!lead.Meta_Campaign_Id__c && campaign.Meta_Campaign_Id__c) {
      lead.Meta_Campaign_Id__c = campaign.Meta_Campaign_Id__c;
    }
    lead.lastModifiedBy = actor.id;
    lead.lastModifiedDate = new Date().toISOString().replace('T', ' ').substring(0, 19);

    // Update related WhatsApp messages that lacked campaignId
    this.store.messages.forEach(m => {
      if (m.relatedObjectType === 'Lead' && m.relatedObjectId === leadId && !m.campaignId) {
        m.campaignId = campaign.id;
        m.campaignName = campaign.Name;
        this.emitFirestoreSync('WhatsAppMessage', m);
      }
    });

    campaign.NumberOfLeads = (campaign.NumberOfLeads || 0) + 1;
    campaign.Unique_WA_Leads__c = (campaign.Unique_WA_Leads__c || 0) + 1;
    this.emitFirestoreSync('Campaign', campaign);

    this.logAudit(
      actor.id,
      actor.name,
      'Lead',
      lead.id,
      'UPDATE',
      'Campaign__c (Manual Attribution)',
      prevCampaign,
      campaign.Name
    );
    this.saveStore();
    this.emitFirestoreSync('Lead', lead);
    return lead;
  }

  /**
   * Admin / Manager Duplicate Lead Merge:
   * Preserves all WhatsApp messages, Tasks, Campaign Touchpoints, and missing contact fields
   * onto the surviving primary Lead, removes the duplicate cleanly, and writes an Audit entry.
   */
  public mergeDuplicateLeads(primaryLeadId: string, duplicateLeadId: string, actor: User): Lead {
    this.assertCapability(actor, c => c.canManageWhatsAppAdmin || c.canEditObject('Lead'), 'merge duplicate leads');
    if (primaryLeadId === duplicateLeadId) {
      throw new Error('Select two distinct Lead records to merge.');
    }
    const primary = this.store.leads.find(l => l.id === primaryLeadId);
    const dup = this.store.leads.find(l => l.id === duplicateLeadId);
    if (!primary || !dup) throw new Error('One or both Lead records could not be found.');

    // Transfer missing profile details without overwriting primary attribution
    if ((!primary.Email || primary.Email.endsWith('@whatsapp.pending')) && dup.Email && !dup.Email.endsWith('@whatsapp.pending')) {
      primary.Email = dup.Email;
    }
    if (!primary.City && dup.City) primary.City = dup.City;
    if (!primary.Course__c && dup.Course__c) {
      primary.Course__c = dup.Course__c;
      primary.CourseName__c = dup.CourseName__c;
    }
    if (!primary.Campaign__c && dup.Campaign__c) {
      primary.Campaign__c = dup.Campaign__c;
      primary.CampaignName__c = dup.CampaignName__c;
      primary.Attribution_Status__c = dup.Attribution_Status__c || 'Manual Attributed';
    }

    // Preserve secondary campaign touchpoints & enquiry counts
    const mergedTouchpoints: CampaignTouchpoint[] = [
      ...(primary.Campaign_Touchpoints__c || []),
      ...(dup.Campaign_Touchpoints__c || []),
    ];
    if (dup.Campaign__c && dup.Campaign__c !== primary.Campaign__c && !mergedTouchpoints.some(tp => tp.campaignId === dup.Campaign__c)) {
      mergedTouchpoints.push(
        buildCampaignTouchpoint({
          campaignId: dup.Campaign__c,
          campaignName: dup.CampaignName__c || dup.Campaign__c,
          metaCampaignId: dup.Meta_Campaign_Id__c,
          metaAdId: dup.Meta_Ad_Id__c,
          sourcePlatform: dup.Channel_Source__c === 'Instagram' ? 'Instagram' : dup.Channel_Source__c === 'Facebook' ? 'Facebook' : 'WhatsApp',
          attributionStatus: dup.Attribution_Status__c || 'Manual Attributed',
          messageSnippet: dup.Initial_Enquiry__c || dup.Description || 'Merged duplicate lead record',
        })
      );
    }
    primary.Campaign_Touchpoints__c = mergedTouchpoints;
    primary.Duplicate_Enquiry_Count__c =
      (primary.Duplicate_Enquiry_Count__c || 0) + 1 + (dup.Duplicate_Enquiry_Count__c || 0);
    primary.Normalized_Phone__c = primary.Normalized_Phone__c || normalizeMobileE164(primary.Phone);

    // Re-parent WhatsApp messages & Tasks from duplicate Lead to primary Lead
    this.store.messages.forEach(m => {
      if (m.relatedObjectType === 'Lead' && m.relatedObjectId === duplicateLeadId) {
        m.relatedObjectId = primary.id;
        m.relatedObjectName = primary.Name;
        this.emitFirestoreSync('WhatsAppMessage', m);
      }
    });
    this.store.tasks.forEach(t => {
      if (t.Related_Record_Id__c === duplicateLeadId || t.WhoId === duplicateLeadId) {
        t.Related_Record_Id__c = primary.id;
        t.Related_Record_Name__c = primary.Name;
        t.WhoId = primary.id;
        t.WhoName = primary.Name;
        this.emitFirestoreSync('Task', t);
      }
    });

    // Remove duplicate Lead from active store
    this.store.leads = this.store.leads.filter(l => l.id !== duplicateLeadId);

    this.logAudit(
      actor.id,
      actor.name,
      'Lead',
      primary.id,
      'UPDATE',
      'Merged Duplicate Lead',
      `${dup.Name} (${dup.id})`,
      `Merged into ${primary.Name} (${primary.id})`
    );
    this.saveStore();
    this.emitFirestoreSync('Lead', primary);
    return primary;
  }

  private assertCanManageTarget(
    actor: User,
    targetOrRole: User | { roleName?: string; profileName?: string },
    actionLabel: string
  ) {
    this.assertCapability(actor, c => c.canManageUsers, actionLabel);
    if (
      !canManageTargetUser(
        actor,
        targetOrRole,
        this.store.profiles,
        this.store.permissionSets
      )
    ) {
      throw new Error(
        `Access Denied: ${actor.UserRoleName || actor.role} cannot ${actionLabel} for Super Admin accounts.`
      );
    }
  }

  // USER MANAGEMENT (Salesforce User Schema — No License Required)
  public createUser(data: Partial<User> & Record<string, any>, actor: User): User {
    this.assertCanManageTarget(
      actor,
      {
        roleName: data.UserRoleName || data.role,
        profileName: data.ProfileName || data.profile,
      },
      'create users'
    );
    const newId = 'usr-' + Date.now().toString(36);
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const newUser = computeSalesforceUserFields(
      {
        ...data,
        id: newId,
        createdDate: nowStr,
        lastModifiedDate: nowStr,
        LastLoginDate: data.LastLoginDate || 'Never',
      },
      this.store.users,
      this.store.roles,
      this.store.profiles
    );

    this.store.users.unshift(newUser);
    this.logAudit(
      actor.id,
      actor.name,
      'User',
      newId,
      'CREATE',
      'User',
      '',
      `${newUser.Name} (${newUser.UserRoleName} · ${newUser.ProfileName})`
    );
    this.saveStore();
    this.emitFirestoreSync('User', newUser);
    return newUser;
  }

  public updateUser(id: string, updates: Partial<User> & Record<string, any>, actor: User): User | null {
    this.assertCapability(actor, c => c.canManageUsers, 'update users');
    const idx = this.store.users.findIndex(u => u.id === id);
    if (idx === -1) return null;

    const oldUser = this.store.users[idx];
    this.assertCanManageTarget(actor, oldUser, 'modify this user');
    this.assertCanManageTarget(
      actor,
      {
        roleName: updates.UserRoleName || updates.role || oldUser.UserRoleName || oldUser.role,
        profileName: updates.ProfileName || updates.profile || oldUser.ProfileName || oldUser.profile,
      },
      'assign or escalate to Super Admin'
    );

    if (id === actor.id && (updates.IsActive === false || updates.IsFrozen === true)) {
      throw new Error('Action Blocked: You cannot deactivate or freeze your own active session.');
    }

    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const nextUser = computeSalesforceUserFields(
      {
        ...oldUser,
        ...updates,
        id,
        lastModifiedDate: nowStr,
      },
      this.store.users,
      this.store.roles,
      this.store.profiles
    );

    this.store.users[idx] = nextUser;
    const changedField = Object.keys(updates)[0] || 'Profile';
    this.logAudit(
      actor.id,
      actor.name,
      'User',
      id,
      'UPDATE',
      changedField,
      String((oldUser as any)[changedField] ?? ''),
      String((nextUser as any)[changedField] ?? '')
    );
    this.saveStore();
    this.emitFirestoreSync('User', nextUser);
    return nextUser;
  }

  public toggleUserActive(id: string, actor: User): User | null {
    const user = this.getUserById(id);
    if (!user) return null;
    this.assertCanManageTarget(actor, user, 'change user status');
    if (id === actor.id && user.IsActive) {
      throw new Error('Action Blocked: You cannot deactivate your own active session.');
    }
    const nextActive = !user.IsActive;
    return this.updateUser(id, { IsActive: nextActive, active: nextActive }, actor);
  }

  public toggleUserFreeze(id: string, actor: User): User | null {
    const user = this.getUserById(id);
    if (!user) return null;
    this.assertCanManageTarget(actor, user, 'freeze/unfreeze users');
    if (id === actor.id && !user.IsFrozen) {
      throw new Error('Action Blocked: You cannot freeze your own active session.');
    }
    const nextFrozen = !user.IsFrozen;
    return this.updateUser(id, { IsFrozen: nextFrozen }, actor);
  }

  public recordUserLogin(
    id: string,
    options?: { skipFirestoreSync?: boolean }
  ): User | null {
    const idx = this.store.users.findIndex(u => u.id === id);
    if (idx === -1) return null;
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const updatedUser = {
      ...this.store.users[idx],
      LastLoginDate: nowStr,
      lastLogin: nowStr,
      PasswordResetRequired: false,
    };
    this.store.users[idx] = updatedUser;
    this.saveStore();
    if (!options?.skipFirestoreSync) {
      this.emitFirestoreSync('User', updatedUser);
    }
    return updatedUser;
  }

  public resetUserPassword(
    id: string,
    actor: User,
    options?: { requireChangeOnNextLogin?: boolean; methodLabel?: string }
  ): { success: boolean; user?: User; timestamp?: string } {
    const idx = this.store.users.findIndex(u => u.id === id);
    if (idx === -1) return { success: false };

    const target = this.store.users[idx];
    this.assertCanManageTarget(actor, target, 'reset passwords');

    const requireChange = options?.requireChangeOnNextLogin ?? false;
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const updatedUser = computeSalesforceUserFields(
      {
        ...target,
        PasswordResetRequired: requireChange,
        LastPasswordResetDate: nowStr,
        LastPasswordResetBy: actor.Name || actor.name,
        lastModifiedDate: nowStr,
      },
      this.store.users,
      this.store.roles,
      this.store.profiles
    );
    this.store.users[idx] = updatedUser;

    // Masked audit summary (plaintext temporary password is never stored)
    const label = options?.methodLabel || 'Temporary password issued for personal handover';
    this.logAudit(
      actor.id,
      actor.name,
      'User',
      id,
      'PASSWORD_RESET',
      'PasswordReset',
      '',
      `${label} for ${updatedUser.Name} (${updatedUser.Username})${
        requireChange ? ' · Reset Pending' : ''
      }`
    );
    this.saveStore();
    this.emitFirestoreSync('User', updatedUser);
    return { success: true, user: updatedUser, timestamp: nowStr };
  }

  public deleteUser(id: string, actor: User): { deleted: boolean; removedUser?: User } {
    this.assertCapability(actor, c => c.canManageUsers, 'remove users');
    const idx = this.store.users.findIndex(u => u.id === id);
    if (idx === -1) return { deleted: false };

    const target = this.store.users[idx];
    this.assertCanManageTarget(actor, target, 'remove this user');
    if (id === actor.id) {
      throw new Error('Action Blocked: You cannot remove your own active account.');
    }

    this.store.users = this.store.users.filter(u => u.id !== id);
    this.logAudit(
      actor.id,
      actor.name,
      'User',
      id,
      'DELETE',
      'User',
      `${target.Name} (${target.Email || target.Username})`,
      'Removed from staff directory'
    );
    this.saveStore();
    return { deleted: true, removedUser: target };
  }

  public purgePendingVerificationUsers(actor: User): User[] {
    this.assertCapability(actor, c => c.canManageUsers, 'remove pending verification users');
    const toRemove = this.store.users.filter(u => {
      if (u.id === actor.id || (actor.firebaseUid && u.firebaseUid === actor.firebaseUid)) {
        return false;
      }
      if (!isPendingVerificationUser(u)) return false;
      return canManageTargetUser(actor, u, this.store.profiles, this.store.permissionSets);
    });

    if (toRemove.length === 0) return [];
    const removeIds = new Set(toRemove.map(u => u.id));
    this.store.users = this.store.users.filter(u => !removeIds.has(u.id));
    for (const removed of toRemove) {
      this.logAudit(
        actor.id,
        actor.name,
        'User',
        removed.id,
        'DELETE',
        'PendingVerification',
        `${removed.Name} (${removed.Email || removed.Username})`,
        'Removed user in pending verification status'
      );
    }
    this.saveStore();
    return toRemove;
  }

  public completeOwnPasswordReset(userId: string): User | null {
    const idx = this.store.users.findIndex(u => u.id === userId);
    if (idx === -1) return null;

    const target = this.store.users[idx];
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const updatedUser = computeSalesforceUserFields(
      {
        ...target,
        PasswordResetRequired: false,
        lastModifiedDate: nowStr,
      },
      this.store.users,
      this.store.roles,
      this.store.profiles
    );
    this.store.users[idx] = updatedUser;

    this.logAudit(
      updatedUser.id,
      updatedUser.Name || updatedUser.name,
      'User',
      updatedUser.id,
      'PASSWORD_RESET',
      'PasswordChanged',
      'Password Handover',
      `User ${updatedUser.Name} updated their account password`
    );
    this.saveStore();
    this.emitFirestoreSync('User', updatedUser);
    return updatedUser;
  }

  public assignPermissionSetsToUser(id: string, permissionSetIds: string[], actor: User): User | null {
    return this.updateUser(id, { PermissionSetIds: permissionSetIds }, actor);
  }

  public createRole(data: Partial<RoleDefinition>, actor: User): RoleDefinition {
    this.assertCapability(actor, c => c.canAccessSetup, 'create roles in Setup');
    const newId = 'role-' + Date.now().toString(36);
    const name = String(data.Name || 'New Role').trim();
    const role: RoleDefinition = {
      id: newId,
      Name: name,
      DeveloperName: data.DeveloperName || name.replace(/[^a-zA-Z0-9]+/g, '_'),
      ParentRoleId: data.ParentRoleId || undefined,
      OpportunityAccessForAccountOwner: data.OpportunityAccessForAccountOwner || 'Read',
      Description: data.Description || '',
    };
    this.store.roles.push(role);
    this.logAudit(actor.id, actor.name, 'Role', newId, 'CREATE', 'Name', '', role.Name);
    this.saveStore();
    return role;
  }

  public updateProfile(id: string, updates: Partial<ProfileDefinition>, actor: User): ProfileDefinition | null {
    this.assertCapability(actor, c => c.canAccessSetup, 'modify profiles in Setup');
    const idx = this.store.profiles.findIndex(p => p.id === id);
    if (idx === -1) return null;
    this.store.profiles[idx] = {
      ...this.store.profiles[idx],
      ...updates,
    };
    this.logAudit(actor.id, actor.name, 'Profile', id, 'UPDATE', 'Permissions', '', this.store.profiles[idx].Name);
    this.saveStore();
    return this.store.profiles[idx];
  }

  public createPermissionSet(data: Partial<PermissionSetDefinition>, actor: User): PermissionSetDefinition {
    this.assertCapability(actor, c => c.canAccessSetup, 'create permission sets in Setup');
    const newId = 'pset-' + Date.now().toString(36);
    const label = String(data.Label || 'Custom Permission Set').trim();
    const ps: PermissionSetDefinition = {
      id: newId,
      Label: label,
      Name: data.Name || label.replace(/[^a-zA-Z0-9]+/g, '_'),
      Description: data.Description || '',
      ObjectPermissions: data.ObjectPermissions || {},
      SystemPermissions: data.SystemPermissions || {},
    };
    this.store.permissionSets.push(ps);
    this.logAudit(actor.id, actor.name, 'PermissionSet', newId, 'CREATE', 'Label', '', ps.Label);
    this.saveStore();
    return ps;
  }

  public updatePermissionSet(id: string, updates: Partial<PermissionSetDefinition>, actor: User): PermissionSetDefinition | null {
    this.assertCapability(actor, c => c.canAccessSetup, 'modify permission sets in Setup');
    const idx = this.store.permissionSets.findIndex(p => p.id === id);
    if (idx === -1) return null;
    this.store.permissionSets[idx] = {
      ...this.store.permissionSets[idx],
      ...updates,
    };
    this.logAudit(actor.id, actor.name, 'PermissionSet', id, 'UPDATE', 'Permissions', '', this.store.permissionSets[idx].Label);
    this.saveStore();
    return this.store.permissionSets[idx];
  }

  // =====================================================================
  // SALESFORCE DEFAULT LEAD FLOW & ASSIGNMENT ENGINE
  // =====================================================================
  public getLeadFlowConfig(): LeadFlowConfig {
    if (!this.store.leadFlowConfig) {
      this.store.leadFlowConfig = createDefaultLeadFlowConfig();
    }
    return this.store.leadFlowConfig;
  }

  public updateLeadFlowConfig(updates: Partial<LeadFlowConfig>, actor: User): LeadFlowConfig {
    this.assertCapability(actor, c => c.canAccessSetup, 'configure Lead Flow');
    const current = this.getLeadFlowConfig();
    this.store.leadFlowConfig = {
      ...current,
      ...updates,
      assignmentRules: updates.assignmentRules
        ? updates.assignmentRules.map(r => ({ ...r }))
        : current.assignmentRules,
    };
    this.logAudit(
      actor.id,
      actor.name,
      'LeadFlow',
      this.store.leadFlowConfig.id,
      'UPDATE',
      'LeadFlowConfig',
      '',
      Object.keys(updates).join(', ')
    );
    this.saveStore();
    return this.store.leadFlowConfig;
  }

  public updateLeadAssignmentRules(rules: LeadAssignmentRuleEntry[], actor: User): LeadFlowConfig {
    return this.updateLeadFlowConfig(
      {
        assignmentRules: rules.map((r, idx) => ({ ...r, sortOrder: idx + 1 })),
      },
      actor
    );
  }

  public resetLeadFlowConfig(actor: User): LeadFlowConfig {
    this.assertCapability(actor, c => c.canAccessSetup, 'reset Lead Flow');
    this.store.leadFlowConfig = createDefaultLeadFlowConfig();
    this.logAudit(actor.id, actor.name, 'LeadFlow', 'flow-lead-default', 'UPDATE', 'Reset', '', 'Standard Default');
    this.saveStore();
    return this.store.leadFlowConfig;
  }

  public previewLeadAssignment(sample: Partial<Lead> & Record<string, any>) {
    return evaluateLeadAssignmentRule(
      sample,
      this.getLeadFlowConfig(),
      this.store.users,
      this.getAllocationQueues(),
      this.store.leads
    );
  }

  public assignRecordOwner(
    objectType: string,
    recordId: string,
    newOwnerId: string | 'AUTO_RULE',
    actor: User
  ): { ownerId: string; ownerName: string; ruleName?: string } | null {
    this.assertObjectPermission(actor, objectType, 'edit');
    const record = this.getRecordById(objectType, recordId);
    if (!record) return null;

    const now = new Date();
    const nowStr = formatTimestamp(now);
    const oldOwnerName = record.OwnerName || 'Unassigned';

    if (newOwnerId === 'AUTO_RULE' && objectType === 'Lead') {
      const flow = this.getLeadFlowConfig();
      const match = evaluateLeadAssignmentRule(
        record,
        flow,
        this.store.users,
        this.getAllocationQueues(),
        this.store.leads,
        now
      );
      flow.roundRobinCursor = match.nextCursor;
      if (match.queueId) {
        const targetQ = (this.store.allocationQueues || []).find(q => q.id === match.queueId);
        if (targetQ) targetQ.roundRobinCursor = match.nextCursor;
      }
      const deadlines = computeLeadSlaDeadlines(record, this.getSLAPolicy(), now);

      this.updateRecord(
        'Lead',
        recordId,
        {
          OwnerId: match.ownerId,
          OwnerName: match.ownerName,
          Assignment_Rule_Applied__c: match.matchedRuleName,
          Allocation_Queue_Id__c: match.queueId,
          Allocation_Queue_Name__c: match.queueName,
          Queue_Status__c: match.queueStatus || 'Assigned',
          Assigned_At__c: nowStr,
          First_Response_Due_At__c: deadlines.firstResponseDueAt,
          Counselling_Due_At__c: deadlines.counsellingDueAt,
          SLA_Status__c: match.queueStatus === 'Escalated (SLA)' ? 'Escalated' : 'On Track',
        },
        actor
      );
      this.logAudit(
        actor.id,
        actor.name,
        'Lead',
        recordId,
        'ASSIGN',
        'OwnerId',
        oldOwnerName,
        `${match.ownerName} (${match.matchedRuleName})`
      );
      if (match.queueStatus !== 'Queued - Unclaimed') {
        this.store.notifications.unshift({
          id: 'notif-' + Date.now().toString(36),
          userId: match.ownerId,
          title: 'Lead Reassigned via Queue',
          message: `${record.Name} assigned to you via "${match.queueName || match.matchedRuleName}".`,
          type: 'info',
          read: false,
          createdDate: nowStr,
          link: `/Leads/${recordId}`,
        });
      }
      this.saveStore();
      return { ownerId: match.ownerId, ownerName: match.ownerName, ruleName: match.matchedRuleName };
    }

    const targetUser = this.getUserById(newOwnerId);
    if (!targetUser) return null;

    const updates: Record<string, any> = {
      OwnerId: targetUser.id,
      OwnerName: targetUser.Name || targetUser.name,
    };
    if (objectType === 'Lead') {
      const deadlines = computeLeadSlaDeadlines(record, this.getSLAPolicy(), now);
      updates.Assignment_Rule_Applied__c = `Manual Reassignment by ${actor.Name || actor.name}`;
      updates.Queue_Status__c = 'Assigned';
      updates.Assigned_At__c = nowStr;
      updates.First_Response_Due_At__c = deadlines.firstResponseDueAt;
      updates.Counselling_Due_At__c = deadlines.counsellingDueAt;
      updates.SLA_Status__c = 'On Track';
    }

    this.updateRecord(objectType, recordId, updates, actor);
    this.logAudit(
      actor.id,
      actor.name,
      objectType,
      recordId,
      'ASSIGN',
      'OwnerId',
      oldOwnerName,
      targetUser.Name || targetUser.name
    );
    this.store.notifications.unshift({
      id: 'notif-' + Date.now().toString(36),
      userId: targetUser.id,
      title: `${objectType} Owner Changed`,
      message: `${record.Name || record.Subject || recordId} was assigned to you by ${actor.Name || actor.name}.`,
      type: 'info',
      read: false,
      createdDate: nowStr,
      link: `/${objectType === 'Opportunity' ? 'Opportunities' : objectType === 'Referrer' ? 'Referrals' : objectType + 's'}/${recordId}`,
    });
    this.saveStore();
    return { ownerId: targetUser.id, ownerName: targetUser.Name || targetUser.name };
  }

  // =====================================================================
  // DYNAMIC COUNSELLOR ALLOCATION QUEUES & SLA SCHEDULER ENGINE
  // =====================================================================
  public getAllocationQueues(): AllocationQueue[] {
    if (!Array.isArray(this.store.allocationQueues) || this.store.allocationQueues.length === 0) {
      this.store.allocationQueues = createDefaultAllocationQueues();
    }
    return this.store.allocationQueues;
  }

  public updateAllocationQueue(
    queueId: string,
    updates: Partial<AllocationQueue>,
    actor: User
  ): AllocationQueue | null {
    this.assertCapability(actor, c => c.canManageQueuesSLA, 'configure Lead Allocation Queues');
    const queues = this.getAllocationQueues();
    const idx = queues.findIndex(q => q.id === queueId);
    if (idx === -1) return null;

    queues[idx] = {
      ...queues[idx],
      ...updates,
      criteria: updates.criteria ? { ...queues[idx].criteria, ...updates.criteria } : queues[idx].criteria,
      members: updates.members ? updates.members.map(m => ({ ...m })) : queues[idx].members,
    };

    this.logAudit(
      actor.id,
      actor.name,
      'AllocationQueue',
      queueId,
      'UPDATE',
      queues[idx].name,
      '',
      Object.keys(updates).join(', ')
    );
    this.saveStore();
    this.emitFirestoreSync('AllocationQueue', queues[idx]);
    return queues[idx];
  }

  public updateQueueMember(
    queueId: string,
    userId: string,
    updates: Partial<QueueMemberConfig>,
    actor: User
  ): AllocationQueue | null {
    this.assertCapability(actor, c => c.canManageQueuesSLA, 'update Queue Counsellor capacity & shift');
    const queues = this.getAllocationQueues();
    const queue = queues.find(q => q.id === queueId);
    if (!queue) return null;

    const mIdx = queue.members.findIndex(m => m.userId === userId);
    if (mIdx === -1) return null;

    queue.members[mIdx] = {
      ...queue.members[mIdx],
      ...updates,
    };

    this.logAudit(
      actor.id,
      actor.name,
      'AllocationQueue',
      queueId,
      'UPDATE',
      `Member ${queue.members[mIdx].userName || userId}`,
      '',
      Object.keys(updates).join(', ')
    );
    this.saveStore();
    this.emitFirestoreSync('AllocationQueue', queue);
    return queue;
  }

  public addQueueMember(
    queueId: string,
    member: QueueMemberConfig,
    actor: User
  ): AllocationQueue | null {
    this.assertCapability(actor, c => c.canManageQueuesSLA, 'add Counsellor to Queue');
    const queues = this.getAllocationQueues();
    const queue = queues.find(q => q.id === queueId);
    if (!queue) return null;

    if (queue.members.some(m => m.userId === member.userId)) {
      return this.updateQueueMember(queueId, member.userId, member, actor);
    }
    const targetUser = this.getUserById(member.userId);
    queue.members.push({
      ...member,
      userName: member.userName || targetUser?.Name || targetUser?.name || member.userId,
    });
    this.logAudit(
      actor.id,
      actor.name,
      'AllocationQueue',
      queueId,
      'UPDATE',
      'Add Member',
      '',
      targetUser?.Name || member.userId
    );
    this.saveStore();
    return queue;
  }

  public removeQueueMember(
    queueId: string,
    userId: string,
    actor: User
  ): AllocationQueue | null {
    this.assertCapability(actor, c => c.canManageQueuesSLA, 'remove Counsellor from Queue');
    const queues = this.getAllocationQueues();
    const queue = queues.find(q => q.id === queueId);
    if (!queue) return null;

    queue.members = queue.members.filter(m => m.userId !== userId);
    this.logAudit(actor.id, actor.name, 'AllocationQueue', queueId, 'DELETE', 'QueueMember', userId, '');
    this.saveStore();
    return queue;
  }

  public resetAllocationQueues(actor: User): AllocationQueue[] {
    this.assertCapability(actor, c => c.canManageQueuesSLA, 'reset Lead Allocation Queues');
    this.store.allocationQueues = createDefaultAllocationQueues();
    this.logAudit(
      actor.id,
      actor.name,
      'AllocationQueue',
      'all',
      'UPDATE',
      'Reset',
      '',
      '2 Default Queues (FirstAvailable · 15m Grace)'
    );
    this.saveStore();
    return this.store.allocationQueues;
  }

  public getSLAPolicy(): SLAPolicyConfig {
    if (!this.store.slaPolicy) {
      this.store.slaPolicy = createDefaultSLAPolicy();
    }
    return this.store.slaPolicy;
  }

  public updateSLAPolicy(updates: Partial<SLAPolicyConfig>, actor: User): SLAPolicyConfig {
    this.assertCapability(actor, c => c.canManageQueuesSLA, 'configure Lead SLA thresholds & scheduler');
    const current = this.getSLAPolicy();
    this.store.slaPolicy = {
      ...current,
      ...updates,
    };

    // Recompute live deadlines & SLA statuses for active leads after Admin adjusts SLA policy
    const policy = this.store.slaPolicy;
    const now = new Date();
    this.store.leads = this.store.leads.map(l => {
      if (
        l.IsConverted ||
        l.Status === 'Converted' ||
        l.Status === 'Not Converted'
      ) {
        return l;
      }
      const evalRes = evaluateLeadSlaStatus(l, policy, this.getAllocationQueues(), now);
      return {
        ...l,
        SLA_Status__c: evalRes.status,
      };
    });

    this.logAudit(
      actor.id,
      actor.name,
      'SLAPolicy',
      policy.id,
      'UPDATE',
      'SLAPolicyConfig',
      '',
      `1stResp=${policy.firstResponseSlaMinutes}m, Counselling=${policy.counsellingSlaHours}h, AutoReassign=${policy.autoReassignOnFirstResponseBreach}`
    );
    this.saveStore();
    this.emitFirestoreSync('SLAPolicy', this.store.slaPolicy);
    return this.store.slaPolicy;
  }

  public getSLAEventLogs(): SLAEventLog[] {
    if (!Array.isArray(this.store.slaEventLogs)) {
      this.store.slaEventLogs = [];
    }
    return this.store.slaEventLogs;
  }

  public claimLeadFromQueue(
    leadId: string,
    actor: User
  ): { success: boolean; lead?: Lead; message: string } {
    this.assertObjectPermission(actor, 'Lead', 'edit');
    if (!isUserActiveEligible(actor)) {
      return { success: false, message: 'Your user account is inactive or frozen.' };
    }
    const leadIdx = this.store.leads.findIndex(l => l.id === leadId);
    if (leadIdx === -1) {
      return { success: false, message: 'Lead record not found.' };
    }
    const lead = this.store.leads[leadIdx];
    if (lead.Queue_Status__c !== 'Queued - Unclaimed' && !String(lead.OwnerId).startsWith('queue-')) {
      return { success: false, message: `Lead was already claimed by ${lead.OwnerName}.` };
    }

    const queue = this.getAllocationQueues().find(q => q.id === (lead.Allocation_Queue_Id__c || lead.OwnerId));
    const memberCfg = queue?.members.find(m => m.userId === actor.id);
    if (memberCfg) {
      const openLoad = getMemberOpenLeadLoad(actor.id, this.store.leads);
      if (openLoad >= memberCfg.maxActiveLeads) {
        return {
          success: false,
          message: `Capacity Limit Reached: You currently handle ${openLoad}/${memberCfg.maxActiveLeads} active leads in ${queue?.name}.`,
        };
      }
    }

    const now = new Date();
    const nowStr = formatTimestamp(now);
    const todayDate = nowStr.substring(0, 10);
    const prevOwner = lead.OwnerName || queue?.name || 'Queue Pool';
    const deadlines = computeLeadSlaDeadlines(lead, this.getSLAPolicy(), now);

    const updated = this.updateRecord(
      'Lead',
      leadId,
      {
        OwnerId: actor.id,
        OwnerName: actor.Name || actor.name,
        Queue_Status__c: 'Assigned',
        Assigned_At__c: nowStr,
        First_Response_Due_At__c: deadlines.firstResponseDueAt,
        Counselling_Due_At__c: deadlines.counsellingDueAt,
        SLA_Status__c: 'On Track',
        Last_Activity_Date__c: nowStr,
        Assignment_Rule_Applied__c: `${queue?.name || 'Queue Pool'} (Claimed by ${actor.Name || actor.name})`,
      },
      actor
    );

    this.store.tasks.unshift({
      id: 'tsk-claim-' + Date.now().toString(36),
      Subject: `First-Touch Verification Call (Claimed): ${lead.Name}`,
      ActivityDate: todayDate,
      Status: 'Not Started',
      Priority: lead.Rating === 'Hot' ? 'High' : 'Normal',
      TaskSubtype: 'Call',
      WhoId: lead.id,
      WhoName: lead.Name,
      OwnerId: actor.id,
      OwnerName: actor.Name || actor.name,
      Description: `Claimed from ${queue?.name || 'Queue Pool'}. First response SLA due by ${deadlines.firstResponseDueAt}.`,
      IsClosed: false,
      IsHighPriority: lead.Rating === 'Hot',
      Activity_Channel__c: 'Call',
      Related_Object_Type__c: 'Lead',
      Related_Record_Id__c: lead.id,
      Related_Record_Name__c: lead.Name,
      createdDate: nowStr,
      createdById: actor.id,
    });

    this.store.notifications.unshift({
      id: 'notif-claim-' + Date.now().toString(36),
      userId: actor.id,
      title: 'Queue Lead Claimed',
      message: `You claimed ${lead.Name} from ${queue?.name || 'Queue Pool'}. SLA timer started.`,
      type: 'success',
      read: false,
      createdDate: nowStr,
      link: `/Leads/${lead.id}`,
    });

    this.logAudit(
      actor.id,
      actor.name,
      'Lead',
      lead.id,
      'ASSIGN',
      'QueueClaim',
      prevOwner,
      actor.Name || actor.name
    );
    this.saveStore();
    return {
      success: true,
      lead: updated,
      message: `${lead.Name} claimed from ${queue?.name || 'Queue Pool'}!`,
    };
  }

  public runBackgroundSLAScheduler(actor?: User, now?: Date) {
    const sweep = runSlaSchedulerSweep({
      leads: this.store.leads,
      tasks: this.store.tasks,
      queues: this.getAllocationQueues(),
      users: this.store.users,
      policy: this.getSLAPolicy(),
      now,
      notifiedOverdueTaskIds: this.store.notifiedOverdueTaskIds || [],
    });

    this.store.leads = sweep.updatedLeads;
    this.store.allocationQueues = sweep.updatedQueues;
    if (sweep.newTasks.length > 0) {
      this.store.tasks = [...sweep.newTasks, ...this.store.tasks];
    }
    if (sweep.notifications.length > 0) {
      this.store.notifications = [...sweep.notifications, ...this.store.notifications];
    }
    if (sweep.auditLogs.length > 0) {
      this.store.auditLogs = [...sweep.auditLogs, ...this.store.auditLogs];
    }
    if (sweep.slaEvents.length > 0) {
      this.store.slaEventLogs = [...sweep.slaEvents, ...(this.store.slaEventLogs || [])].slice(0, 100);
    }
    if (sweep.escalatedTaskIds.length > 0) {
      const flaggedSet = new Set(sweep.escalatedTaskIds);
      this.store.tasks = this.store.tasks.map(t =>
        flaggedSet.has(t.id) ? { ...t, Priority: 'High', IsHighPriority: true } : t
      );
      this.store.notifiedOverdueTaskIds = Array.from(
        new Set([...(this.store.notifiedOverdueTaskIds || []), ...sweep.escalatedTaskIds])
      );
    }

    this.store.slaPolicy = {
      ...this.getSLAPolicy(),
      ...sweep.nextPolicyTotals,
    };

    if (actor && (sweep.reassignedCount > 0 || sweep.escalatedCount > 0)) {
      this.logAudit(
        actor.id,
        actor.name,
        'SLAPolicy',
        this.store.slaPolicy.id,
        'UPDATE',
        'SLASchedulerRun',
        '',
        `Reassigned=${sweep.reassignedCount}, Escalated=${sweep.escalatedCount}, OverdueTasks=${sweep.overdueTasksFlaggedCount}`
      );
    }

    this.saveStore();
    return sweep;
  }

  /**
   * Simulates the 15-minute grace period elapsing for an active New Enquiry Lead
   * (or the first active New Enquiry Lead if leadId is omitted) and executes the SLA scheduler sweep
   * to reassign it to the next available counsellor in its queue.
   */
  public simulateLeadGracePeriodElapsed(
    leadId?: string,
    minutesElapsed = 16,
    actor?: User
  ): {
    simulated: boolean;
    leadId?: string;
    leadName?: string;
    queueName?: string;
    previousOwnerName?: string;
    newOwnerId?: string;
    newOwnerName?: string;
    reassignedCount: number;
    escalatedCount: number;
  } {
    const targetLead = leadId
      ? this.store.leads.find(l => l.id === leadId && !l.IsConverted && l.Status === 'New Enquiry')
      : this.store.leads.find(
          l =>
            !l.IsConverted &&
            l.Status === 'New Enquiry' &&
            l.Queue_Status__c !== 'Escalated (SLA)' &&
            String(l.OwnerId || '').startsWith('usr-')
        );

    if (!targetLead) {
      return { simulated: false, reassignedCount: 0, escalatedCount: 0 };
    }

    const prevOwnerName = targetLead.OwnerName || targetLead.OwnerId;
    const queueName = targetLead.Allocation_Queue_Name__c || 'Allocation Queue';
    const rewindDate = new Date(Date.now() - Math.max(15, minutesElapsed) * 60_000);
    const rewindStr = rewindDate.toISOString().replace('T', ' ').substring(0, 19);
    const dueDate = new Date(rewindDate.getTime() + this.getSLAPolicy().firstResponseSlaMinutes * 60_000);
    const dueStr = dueDate.toISOString().replace('T', ' ').substring(0, 19);

    targetLead.Assigned_At__c = rewindStr;
    targetLead.First_Response_Due_At__c = dueStr;
    targetLead.Last_Activity_Date__c = rewindStr;
    targetLead.SLA_Status__c = 'Breached - 15m';

    const sweep = this.runBackgroundSLAScheduler(actor);
    const updatedLead = this.store.leads.find(l => l.id === targetLead.id) || targetLead;

    return {
      simulated: true,
      leadId: updatedLead.id,
      leadName: updatedLead.Name,
      queueName: updatedLead.Allocation_Queue_Name__c || queueName,
      previousOwnerName: prevOwnerName,
      newOwnerId: updatedLead.OwnerId,
      newOwnerName: updatedLead.OwnerName,
      reassignedCount: sweep.reassignedCount,
      escalatedCount: sweep.escalatedCount,
    };
  }

  public logLeadEngagementAndAutoAdvance(
    leadId: string,
    channel: string,
    actor: User
  ): { advanced: boolean; newStatus?: LeadStatus } {
    const lead = this.store.leads.find(l => l.id === leadId);
    if (!lead) return { advanced: false };

    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const flow = this.getLeadFlowConfig();

    if (flow.isActive && flow.autoAdvanceOnActivity && lead.Status === 'New Enquiry') {
      this.updateRecord(
        'Lead',
        leadId,
        {
          Status: 'Counselling In Progress',
          Last_Activity_Date__c: nowStr,
        },
        actor
      );
      this.logAudit(
        'System',
        'Salesforce Lead Flow',
        'Lead',
        leadId,
        'UPDATE',
        'Status',
        'New Enquiry',
        `Counselling In Progress (Auto on ${channel})`
      );
      this.saveStore();
      return { advanced: true, newStatus: 'Counselling In Progress' };
    }

    this.updateRecord('Lead', leadId, { Last_Activity_Date__c: nowStr }, actor);
    return { advanced: false };
  }

  // =====================================================================
  // SETUP CONSOLE: COMPANY SETTINGS, PICKLISTS, CUSTOM FIELDS, REFERRAL RULES
  // =====================================================================
  public getCompanySettings(): CompanySettings {
    if (!this.store.companySettings) {
      this.store.companySettings = { ...DEFAULT_COMPANY_SETTINGS };
    }
    return { ...this.store.companySettings };
  }

  public updateCompanySettings(updates: Partial<CompanySettings>, actor: User): CompanySettings {
    this.assertCapability(actor, c => c.canAccessSetup, 'update Company Settings');
    this.store.companySettings = {
      ...this.getCompanySettings(),
      ...updates,
    };
    this.logAudit(
      actor.id,
      actor.name,
      'CompanySettings',
      'org-settings',
      'UPDATE',
      Object.keys(updates).join(', '),
      '',
      this.store.companySettings.companyName
    );
    this.saveStore();
    return { ...this.store.companySettings };
  }

  public getReferralRewardRules(): ReferralRewardRule[] {
    if (!Array.isArray(this.store.referralRewardRules) || this.store.referralRewardRules.length === 0) {
      this.store.referralRewardRules = DEFAULT_REFERRAL_REWARD_RULES.map(r => ({ ...r }));
    }
    return this.store.referralRewardRules;
  }

  public addReferralRewardRule(rule: Omit<ReferralRewardRule, 'id'>, actor: User): ReferralRewardRule {
    this.assertCapability(actor, c => c.canAccessSetup, 'add referral reward rules');
    const created: ReferralRewardRule = {
      ...rule,
      id: 'rr-' + Date.now().toString(36),
    };
    this.store.referralRewardRules.push(created);
    this.logAudit(
      actor.id,
      actor.name,
      'ReferralRule',
      created.id,
      'CREATE',
      created.referrerType,
      '',
      `${created.rewardType}: ${created.rewardValue}`
    );
    this.saveStore();
    return created;
  }

  public updateReferralRewardRule(
    id: string,
    updates: Partial<ReferralRewardRule>,
    actor: User
  ): ReferralRewardRule | null {
    this.assertCapability(actor, c => c.canAccessSetup, 'update referral reward rules');
    const idx = this.store.referralRewardRules.findIndex(r => r.id === id);
    if (idx === -1) return null;
    const prev = this.store.referralRewardRules[idx];
    const next = { ...prev, ...updates };
    this.store.referralRewardRules[idx] = next;
    this.logAudit(
      actor.id,
      actor.name,
      'ReferralRule',
      id,
      'UPDATE',
      prev.referrerType,
      String(prev.rewardValue),
      String(next.rewardValue)
    );
    this.saveStore();
    return next;
  }

  public deleteReferralRewardRule(id: string, actor: User) {
    this.assertCapability(actor, c => c.canAccessSetup, 'delete referral reward rules');
    this.store.referralRewardRules = this.store.referralRewardRules.filter(r => r.id !== id);
    this.logAudit(actor.id, actor.name, 'ReferralRule', id, 'DELETE');
    this.saveStore();
  }

  public updateReferralStatus(
    referralId: string,
    status: Referral['Status__c'],
    actor: User
  ): Referral | null {
    this.assertObjectPermission(actor, 'Referrer', 'edit');
    const idx = this.store.referrals.findIndex(r => r.id === referralId);
    if (idx === -1) return null;

    const todayDate = new Date().toISOString().substring(0, 10);
    const prev = this.store.referrals[idx];
    const next: Referral = {
      ...prev,
      Status__c: status,
      Approval_Date__c: status === 'Approved' || status === 'Paid' ? prev.Approval_Date__c || todayDate : prev.Approval_Date__c,
      Paid_Date__c: status === 'Paid' ? todayDate : prev.Paid_Date__c,
    };
    this.store.referrals[idx] = next;

    // Roll up paid/approved totals to parent Referrer
    const parentReferrer = this.store.referrers.find(r => r.id === next.Referrer__c);
    if (parentReferrer) {
      const relatedReferrals = this.store.referrals.filter(r => r.Referrer__c === parentReferrer.id);
      const earnedSum = relatedReferrals
        .filter(r => r.Status__c === 'Approved' || r.Status__c === 'Paid')
        .reduce((sum, r) => sum + (Number(r.Reward_Amount__c) || 0), 0);
      parentReferrer.Total_Earned__c = Math.max(parentReferrer.Total_Earned__c || 0, earnedSum);
    }

    this.logAudit(
      actor.id,
      actor.name,
      'Referral',
      referralId,
      'APPROVE',
      'Status__c',
      prev.Status__c,
      status
    );
    this.saveStore();
    return next;
  }

  public getCustomFields(objectKey?: string): CustomFieldDefinitionRecord[] {
    const list = this.store.customFields || [];
    return objectKey ? list.filter(c => c.objectKey === objectKey) : list;
  }

  public addCustomField(objectKey: string, field: FieldDefinition, actor: User): CustomFieldDefinitionRecord {
    this.assertCapability(actor, c => c.canAccessSetup, 'create custom fields in Setup');
    const entry: CustomFieldDefinitionRecord = {
      objectKey,
      field: { ...field, isCustom: true },
    };
    if (!Array.isArray(this.store.customFields)) this.store.customFields = [];
    this.store.customFields = [
      ...this.store.customFields.filter(c => !(c.objectKey === objectKey && c.field.apiName === field.apiName)),
      entry,
    ];
    this.syncSchemaMetadataFromStore();
    this.logAudit(actor.id, actor.name, objectKey, field.apiName, 'CREATE', 'CustomField', '', `${field.label} (${field.type})`);
    this.saveStore();
    return entry;
  }

  public deleteCustomField(objectKey: string, apiName: string, actor: User) {
    this.assertCapability(actor, c => c.canAccessSetup, 'delete custom fields in Setup');
    this.store.customFields = (this.store.customFields || []).filter(
      c => !(c.objectKey === objectKey && c.field.apiName === apiName)
    );
    this.syncSchemaMetadataFromStore();
    this.logAudit(actor.id, actor.name, objectKey, apiName, 'DELETE', 'CustomField', apiName, '');
    this.saveStore();
  }

  public getPicklistOptions(objectKey: string, fieldApiName: string): string[] {
    const schema = OBJECT_SCHEMAS[objectKey];
    const field = schema?.fields.find(f => f.apiName === fieldApiName);
    return field?.picklistOptions ? [...field.picklistOptions] : [];
  }

  public updatePicklistOptions(objectKey: string, fieldApiName: string, values: string[], actor: User): string[] {
    this.assertCapability(actor, c => c.canAccessSetup, 'edit picklists in Setup');
    const cleaned = Array.from(new Set(values.map(v => v.trim()).filter(Boolean)));
    if (!this.store.picklistOverrides) this.store.picklistOverrides = {};
    if (!this.store.picklistOverrides[objectKey]) this.store.picklistOverrides[objectKey] = {};
    this.store.picklistOverrides[objectKey][fieldApiName] = cleaned;
    this.syncSchemaMetadataFromStore();
    this.logAudit(
      actor.id,
      actor.name,
      objectKey,
      fieldApiName,
      'UPDATE',
      'PicklistOptions',
      '',
      cleaned.join(', ')
    );
    this.saveStore();
    return cleaned;
  }

  public resetPicklistOptions(objectKey: string, fieldApiName: string, actor: User): string[] {
    this.assertCapability(actor, c => c.canAccessSetup, 'reset picklists in Setup');
    if (this.store.picklistOverrides?.[objectKey]) {
      delete this.store.picklistOverrides[objectKey][fieldApiName];
    }
    this.syncSchemaMetadataFromStore();
    const restored = this.getPicklistOptions(objectKey, fieldApiName);
    this.logAudit(actor.id, actor.name, objectKey, fieldApiName, 'UPDATE', 'PicklistReset', '', restored.join(', '));
    this.saveStore();
    return restored;
  }

  // =====================================================================
  // SAVED LIST VIEWS, REPORTS, WHATSAPP TEMPLATES, NOTIFICATIONS & CHATTER
  // =====================================================================
  public getSavedListViews(objectType: string): SavedListView[] {
    return (this.store.savedListViews || []).filter(v => v.objectType === objectType);
  }

  public createSavedListView(view: Omit<SavedListView, 'id'>, actor: User): SavedListView {
    const created: SavedListView = {
      ...view,
      id: 'view-' + Date.now().toString(36),
    };
    this.store.savedListViews.push(created);
    this.logAudit(actor.id, actor.name, view.objectType, created.id, 'CREATE', 'SavedListView', '', created.name);
    this.saveStore();
    return created;
  }

  public deleteSavedListView(id: string) {
    this.store.savedListViews = this.store.savedListViews.filter(v => v.id !== id);
    this.saveStore();
  }

  public togglePinListView(objectType: string, viewName: string): boolean {
    const existing = this.store.savedListViews.find(v => v.objectType === objectType && v.name === viewName);
    let nextPinned = true;
    this.store.savedListViews.forEach(v => {
      if (v.objectType === objectType) {
        if (v.name === viewName) {
          nextPinned = !v.isPinned;
          v.isPinned = nextPinned;
        } else {
          v.isPinned = false;
        }
      }
    });
    if (!existing) {
      this.store.savedListViews.push({
        id: 'view-pin-' + Date.now().toString(36),
        objectType,
        name: viewName,
        isPinned: true,
        filters: [],
        columns: OBJECT_SCHEMAS[objectType]?.defaultListColumns || [],
        createdBy: 'System',
      });
      nextPinned = true;
    }
    this.saveStore();
    return nextPinned;
  }

  public createReport(data: Omit<ReportConfig, 'id' | 'createdDate'>, actor: User): ReportConfig {
    this.assertCapability(actor, c => c.canCreateCustomReports, 'create custom reports');
    const created: ReportConfig = {
      ...data,
      id: 'rpt-' + Date.now().toString(36),
      createdDate: new Date().toISOString().substring(0, 10),
    };
    this.store.reports.unshift(created);
    this.logAudit(actor.id, actor.name, 'Report', created.id, 'CREATE', 'Report', '', created.name);
    this.saveStore();
    return created;
  }

  public deleteReport(id: string, actor: User) {
    this.assertCapability(actor, c => c.canCreateCustomReports, 'delete custom reports');
    this.store.reports = this.store.reports.filter(r => r.id !== id);
    this.logAudit(actor.id, actor.name, 'Report', id, 'DELETE');
    this.saveStore();
  }

  public createWhatsAppTemplate(data: Omit<WhatsAppTemplate, 'id'>, actor: User): WhatsAppTemplate {
    this.assertCapability(actor, c => c.canManageWhatsAppAdmin, 'create WhatsApp templates');
    const created: WhatsAppTemplate = {
      ...data,
      id: 'tpl-' + Date.now().toString(36),
    };
    this.store.templates.unshift(created);
    this.logAudit(actor.id, actor.name, 'WhatsAppTemplate', created.id, 'CREATE', 'Template', '', created.name);
    this.saveStore();
    return created;
  }

  public markNotificationRead(id: string) {
    const target = this.store.notifications.find(n => n.id === id);
    if (target) {
      target.read = true;
      this.saveStore();
    }
  }

  public markAllNotificationsRead(userId: string) {
    this.store.notifications.forEach(n => {
      if (n.userId === userId || !n.userId) {
        n.read = true;
      }
    });
    this.saveStore();
  }

  public getChatterPosts(relatedObjectType: string, relatedObjectId: string): ChatterPost[] {
    return (this.store.chatterPosts || []).filter(
      p => p.relatedObjectType === relatedObjectType && p.relatedObjectId === relatedObjectId
    );
  }

  public addChatterPost(
    relatedObjectType: string,
    relatedObjectId: string,
    content: string,
    actor: User
  ): ChatterPost {
    const created: ChatterPost = {
      id: 'post-' + Date.now().toString(36),
      relatedObjectType,
      relatedObjectId,
      authorId: actor.id,
      authorName: actor.Name || actor.name,
      authorAvatar: actor.avatar,
      content,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
    };
    if (!Array.isArray(this.store.chatterPosts)) this.store.chatterPosts = [];
    this.store.chatterPosts.unshift(created);
    this.logAudit(actor.id, actor.name, relatedObjectType, relatedObjectId, 'CREATE', 'ChatterPost', '', content.slice(0, 80));
    this.saveStore();
    return created;
  }

  // =========================================================================
  // 1-LEVEL LEAD DISCOUNT APPROVALS (4 MANAGEMENT APPROVERS · ANY 1 APPROVES)
  // & NORMAL GMAIL SMTP EMAIL SERVICE CONFIG + LOGS
  // =========================================================================

  public getDiscountApprovalConfig(): DiscountApprovalConfig {
    if (!this.store.discountApprovalConfig || !Array.isArray(this.store.discountApprovalConfig.approvers)) {
      this.store.discountApprovalConfig = createDefaultDiscountApprovalConfig(this.store.users);
      this.saveStore();
    }
    return this.store.discountApprovalConfig;
  }

  public updateDiscountApprovalConfig(
    updates: Partial<DiscountApprovalConfig>,
    actor: User
  ): DiscountApprovalConfig {
    this.assertCapability(actor, c => c.canManageUsers || c.canAccessSetup, 'update Discount Approval Rules');
    const current = this.getDiscountApprovalConfig();
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const updated: DiscountApprovalConfig = {
      ...current,
      ...updates,
      id: current.id || 'discount-approval-config-primary',
      quorumMode: 'ANY_ONE',
      maxApproverSlots: 4,
      approvers: Array.isArray(updates.approvers)
        ? updates.approvers.slice(0, 4)
        : current.approvers,
      updatedBy: actor.Name || actor.name,
      updatedAt: nowStr,
    };
    this.store.discountApprovalConfig = updated;
    this.logAudit(
      actor.id,
      actor.Name || actor.name,
      'System',
      updated.id,
      'UPDATE',
      'DiscountApprovalConfig',
      `${current.approvers.length} approvers`,
      `${updated.approvers.filter(a => a.isActive).length} active Management approvers`
    );
    this.saveStore();
    this.emitFirestoreSync('DiscountApprovalConfig', updated);
    return updated;
  }

  public getDiscountApprovals(): DiscountApprovalRequest[] {
    return this.store.discountApprovals || [];
  }

  public getDiscountApprovalsForLead(leadId: string): DiscountApprovalRequest[] {
    return (this.store.discountApprovals || []).filter(r => r.leadId === leadId);
  }

  public getPendingDiscountApprovalsCountForUser(user: User): number {
    const config = this.getDiscountApprovalConfig();
    return (this.store.discountApprovals || []).filter(req =>
      isApprovalRequestPendingForUser(req, user, config)
    ).length;
  }

  public requestLeadDiscount(
    leadId: string,
    payload: {
      discountType: DiscountType;
      requestedDiscountValue: number;
      justification: string;
    },
    actor: User
  ): {
    request: DiscountApprovalRequest;
    lead: Lead;
    emailPayload: {
      to: string[];
      subject: string;
      text: string;
      html: string;
    };
  } {
    const lead = this.store.leads.find(l => l.id === leadId);
    if (!lead) throw new Error('Lead not found.');
    if (lead.IsConverted || lead.Status === 'Converted') {
      throw new Error('Cannot request a Lead-stage discount on an already converted Lead.');
    }

    const existingPending = (this.store.discountApprovals || []).find(
      r => r.leadId === lead.id && r.status === 'Pending Approval'
    );
    if (existingPending) {
      throw new Error(
        `Discount request ${existingPending.requestCode} is already Pending Management Approval for this Lead.`
      );
    }

    const justification = String(payload.justification || '').trim();
    if (justification.length < 5) {
      throw new Error('Please provide a clear justification (at least 5 characters) for Management review.');
    }

    const courseInfo = resolveLeadStandardCourseFee(lead, this.store.courses);
    const breakdown = computeDiscountBreakdown(
      courseInfo.standardFee,
      payload.discountType,
      payload.requestedDiscountValue
    );
    if (!breakdown.valid) {
      throw new Error(breakdown.error || 'Invalid discount values.');
    }

    const config = this.getDiscountApprovalConfig();
    const activePanel = getActiveApprovers(config);
    if (activePanel.length === 0) {
      throw new Error('No active Management approvers are configured in Setup -> Discount Approval Rules.');
    }

    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const seq = (this.store.discountApprovals || []).length + 1;
    const requestCode = `DISC-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;
    const actorName = actor.Name || actor.name;
    const actorEmail = actor.Email || actor.email || '';

    const request: DiscountApprovalRequest = {
      id: 'dap-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      requestCode,
      leadId: lead.id,
      leadName: lead.Name,
      leadPhone: lead.Phone || lead.MobilePhone,
      leadEmail: lead.Email,
      courseId: courseInfo.courseId,
      courseName: courseInfo.courseName,
      standardFee: breakdown.standardFee,
      discountType: payload.discountType,
      requestedDiscountValue: payload.requestedDiscountValue,
      discountAmountINR: breakdown.discountAmountINR,
      discountPercent: breakdown.discountPercent,
      netPayableFee: breakdown.netPayableFee,
      justification,
      requestedByUserId: actor.id,
      requestedByName: actorName,
      requestedByEmail: actorEmail,
      requestedAt: nowStr,
      status: 'Pending Approval',
      quorumMode: 'ANY_ONE',
      approverUserIds: activePanel.map(a => a.userId),
      approverNames: activePanel.map(a => a.name),
      approverEmails: activePanel.map(a => a.email).filter(Boolean),
    };

    this.store.discountApprovals.unshift(request);

    // Move Lead into Pending Approval state
    lead.Discount_Approval_Status__c = 'Pending Approval';
    lead.Active_Discount_Request_Id__c = request.id;
    lead.Standard_Course_Fee__c = breakdown.standardFee;
    lead.Requested_Discount_Amount__c = breakdown.discountAmountINR;
    lead.Requested_Discount_Percent__c = breakdown.discountPercent;
    lead.lastModifiedBy = actorName;
    lead.lastModifiedDate = nowStr;

    // Notify all active Managers in the Managers Approval Queue (Admin & Super Admin + configured seats)
    const managerQueueRecipients = new Map<string, string>();
    activePanel.forEach(seat => managerQueueRecipients.set(seat.userId, seat.name));
    this.store.users.forEach(u => {
      const r = (u.UserRoleName || u.role || '').trim();
      if ((r === 'Admin' || r === 'Super Admin') && u.IsActive !== false && !u.IsFrozen) {
        managerQueueRecipients.set(u.id, u.Name || u.name);
      }
    });

    managerQueueRecipients.forEach((_mgrName, mgrUserId) => {
      const notif: Notification = {
        id: 'notif-' + Date.now().toString(36) + '-' + mgrUserId,
        userId: mgrUserId,
        title: `Managers Queue: Discount Approval (${request.requestCode})`,
        message: `${actorName} submitted ₹${breakdown.discountAmountINR.toLocaleString('en-IN')} (${breakdown.discountPercent}%) discount for ${lead.Name} (${courseInfo.courseName}) to the Managers Approval Queue.`,
        type: 'warning',
        read: false,
        createdDate: nowStr,
        link: `/Approvals`,
      };
      this.store.notifications.unshift(notif);
      this.emitFirestoreSync('Notification', notif);
    });

    this.logAudit(
      actor.id,
      actorName,
      'Lead',
      lead.id,
      'CREATE',
      'Discount_Approval_Status__c',
      'None',
      `Pending Approval (${request.requestCode}: ₹${breakdown.discountAmountINR.toLocaleString('en-IN')})`
    );

    this.saveStore();
    this.emitFirestoreSync('DiscountApproval', request);
    this.emitFirestoreSync('Lead', lead);

    const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const emailContent = buildDiscountRequestEmailContent(request, appUrl);
    return {
      request,
      lead,
      emailPayload: {
        to: request.approverEmails,
        ...emailContent,
      },
    };
  }

  public decideDiscountApproval(
    requestId: string,
    decision: 'Approved' | 'Rejected',
    remarks: string,
    actor: User
  ): {
    ok: boolean;
    alreadyDecided?: boolean;
    error?: string;
    request?: DiscountApprovalRequest;
    lead?: Lead;
    counsellorEmailPayload?: {
      to: string[];
      cc: string[];
      subject: string;
      text: string;
      html: string;
    };
  } {
    const idx = (this.store.discountApprovals || []).findIndex(r => r.id === requestId);
    if (idx === -1) {
      return { ok: false, error: 'Discount approval request not found.' };
    }
    const existing = this.store.discountApprovals[idx];
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const config = this.getDiscountApprovalConfig();

    const evalRes = evaluateDiscountDecision(existing, decision, actor, remarks, nowStr, config);
    if (!evalRes.ok || !evalRes.updatedRequest || !evalRes.leadPatch) {
      return {
        ok: false,
        alreadyDecided: evalRes.alreadyDecided,
        error: evalRes.error,
      };
    }

    this.store.discountApprovals[idx] = evalRes.updatedRequest;

    const lead = this.store.leads.find(l => l.id === existing.leadId);
    if (lead) {
      Object.assign(lead, evalRes.leadPatch, {
        lastModifiedBy: actor.Name || actor.name,
        lastModifiedDate: nowStr,
      });
      this.emitFirestoreSync('Lead', lead);
    }

    // Notify requesting counsellor in-app
    const counsellorNotif: Notification = {
      id: 'notif-' + Date.now().toString(36) + '-dec',
      userId: existing.requestedByUserId,
      title: `Discount ${decision} (${existing.requestCode})`,
      message: `${actor.Name || actor.name} ${decision.toLowerCase()} ₹${existing.discountAmountINR.toLocaleString('en-IN')} (${existing.discountPercent}%) discount for ${existing.leadName}.${
        decision === 'Approved'
          ? ` Approved Net Fee: ₹${existing.netPayableFee.toLocaleString('en-IN')}.`
          : ''
      }`,
      type: decision === 'Approved' ? 'success' : 'warning',
      read: false,
      createdDate: nowStr,
      link: `/Leads/${existing.leadId}`,
    };
    this.store.notifications.unshift(counsellorNotif);
    this.emitFirestoreSync('Notification', counsellorNotif);

    this.logAudit(
      actor.id,
      actor.Name || actor.name,
      'Lead',
      existing.leadId,
      decision === 'Approved' ? 'APPROVE' : 'REJECT',
      'Discount_Approval_Status__c',
      'Pending Approval',
      `${decision} by ${actor.Name || actor.name} (${existing.requestCode})`
    );

    this.saveStore();
    this.emitFirestoreSync('DiscountApproval', evalRes.updatedRequest);

    const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const emailContent = buildDiscountDecisionEmailContent(evalRes.updatedRequest, appUrl);
    const emailCfg = this.getEmailServiceConfig();

    return {
      ok: true,
      request: evalRes.updatedRequest,
      lead,
      counsellorEmailPayload: {
        to: existing.requestedByEmail ? [existing.requestedByEmail] : [],
        cc: emailCfg.notifyOtherManagersOnResolution ? evalRes.otherManagerEmails || [] : [],
        ...emailContent,
      },
    };
  }

  public withdrawDiscountApproval(requestId: string, actor: User): DiscountApprovalRequest {
    const idx = (this.store.discountApprovals || []).findIndex(r => r.id === requestId);
    if (idx === -1) throw new Error('Discount request not found.');
    const existing = this.store.discountApprovals[idx];
    if (existing.status !== 'Pending Approval') {
      throw new Error(`Cannot withdraw request because it is already ${existing.status}.`);
    }
    const actorRole = actor.UserRoleName || actor.role;
    const isOwnerOrAdmin =
      existing.requestedByUserId === actor.id ||
      actorRole === 'Super Admin' ||
      actorRole === 'Admin';
    if (!isOwnerOrAdmin) {
      throw new Error('Only the requesting Counsellor or Management Admin can withdraw this request.');
    }

    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const updated: DiscountApprovalRequest = {
      ...existing,
      status: 'Withdrawn',
      decidedByUserId: actor.id,
      decidedByName: actor.Name || actor.name,
      decidedByEmail: actor.Email || actor.email,
      decidedAt: nowStr,
      decisionRemarks: 'Withdrawn prior to Management decision.',
    };
    this.store.discountApprovals[idx] = updated;

    const lead = this.store.leads.find(l => l.id === existing.leadId);
    if (lead) {
      lead.Discount_Approval_Status__c = 'None';
      lead.Active_Discount_Request_Id__c = undefined;
      lead.Requested_Discount_Amount__c = undefined;
      lead.Requested_Discount_Percent__c = undefined;
      lead.lastModifiedBy = actor.Name || actor.name;
      lead.lastModifiedDate = nowStr;
      this.emitFirestoreSync('Lead', lead);
    }

    this.logAudit(
      actor.id,
      actor.Name || actor.name,
      'Lead',
      existing.leadId,
      'UPDATE',
      'Discount_Approval_Status__c',
      'Pending Approval',
      'Withdrawn'
    );
    this.saveStore();
    this.emitFirestoreSync('DiscountApproval', updated);
    return updated;
  }

  public getEmailServiceConfig(): EmailServiceConfig {
    if (!this.store.emailServiceConfig || !this.store.emailServiceConfig.id) {
      this.store.emailServiceConfig = createDefaultEmailServiceConfig();
      this.saveStore();
    }
    return this.store.emailServiceConfig;
  }

  public updateEmailServiceConfig(
    updates: Partial<EmailServiceConfig>,
    actor: User
  ): EmailServiceConfig {
    this.assertCapability(actor, c => c.canManageUsers || c.canAccessSetup, 'update Gmail Email Service settings');
    const current = this.getEmailServiceConfig();
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const updated: EmailServiceConfig = {
      ...current,
      ...updates,
      id: current.id || 'email-service-config-primary',
      updatedBy: actor.Name || actor.name,
      updatedAt: nowStr,
    };
    this.store.emailServiceConfig = updated;
    this.logAudit(
      actor.id,
      actor.Name || actor.name,
      'System',
      updated.id,
      'UPDATE',
      'EmailServiceConfig',
      current.senderDisplayName,
      updated.senderDisplayName
    );
    this.saveStore();
    this.emitFirestoreSync('EmailServiceConfig', updated);
    return updated;
  }

  public getEmailLogs(): EmailLogRecord[] {
    return this.store.emailLogs || [];
  }

  public getEmailLogsForRecord(objectType: string, recordId: string): EmailLogRecord[] {
    return (this.store.emailLogs || []).filter(
      l => l.relatedObjectType === objectType && l.relatedRecordId === recordId
    );
  }

  public recordEmailLog(entry: Omit<EmailLogRecord, 'id' | 'sentAt'> & { id?: string; sentAt?: string }): EmailLogRecord {
    const nowStr = entry.sentAt || new Date().toISOString().replace('T', ' ').substring(0, 19);
    const record: EmailLogRecord = {
      ...entry,
      id: entry.id || 'eml-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      sentAt: nowStr,
    };
    if (!Array.isArray(this.store.emailLogs)) {
      this.store.emailLogs = [];
    }
    this.store.emailLogs.unshift(record);
    if (this.store.emailLogs.length > 200) {
      this.store.emailLogs = this.store.emailLogs.slice(0, 200);
    }

    this.logAudit(
      record.sentByUserId || 'System',
      record.sentByName || 'SV CRM Email Service',
      record.relatedObjectType || 'System',
      record.relatedRecordId || record.id,
      'EMAIL',
      record.triggerType,
      record.toEmails.join(', '),
      `${record.status} (${record.providerMode}): ${record.subject}`
    );

    this.saveStore();
    this.emitFirestoreSync('EmailLog', record);
    return record;
  }

  public initializeCleanWorkspace(adminUser: User, instituteName?: string) {
    const cleanAdmin = computeSalesforceUserFields(
      adminUser,
      [],
      [...SEED_ROLES],
      [...SEED_PROFILES]
    );
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    this.store = {
      users: [cleanAdmin],
      roles: [...SEED_ROLES],
      profiles: [...SEED_PROFILES],
      permissionSets: [...SEED_PERMISSION_SETS],
      leads: [],
      contacts: [],
      accounts: [],
      opportunities: [],
      campaigns: [],
      referrers: [],
      referrals: [],
      courses: [],
      tasks: [],
      messages: [],
      templates: [...SEED_WHATSAPP_TEMPLATES],
      integrations: [...SEED_INTEGRATIONS],
      reports: [...SEED_REPORTS],
      dashboards: [...SEED_DASHBOARDS],
      savedListViews: [...SEED_SAVED_LIST_VIEWS],
      auditLogs: [
        {
          id: 'log-init-' + Date.now().toString(36),
          userId: cleanAdmin.id,
          userName: cleanAdmin.Name || cleanAdmin.name,
          timestamp: nowStr,
          objectType: 'System',
          recordId: cleanAdmin.id,
          action: 'CREATE',
          fieldChanged: 'Workspace Setup',
          newValue: `Super Admin ${cleanAdmin.Email} initialized clean production workspace`,
        },
      ],
      notes: [],
      notifications: [],
      leadFlowConfig: createDefaultLeadFlowConfig(),
      companySettings: {
        ...DEFAULT_COMPANY_SETTINGS,
        companyName: instituteName?.trim() || DEFAULT_COMPANY_SETTINGS.companyName,
      },
      referralRewardRules: DEFAULT_REFERRAL_REWARD_RULES.map(r => ({ ...r })),
      customFields: [],
      picklistOverrides: {},
      chatterPosts: [],
      allocationQueues: [],
      slaPolicy: createDefaultSLAPolicy(),
      slaEventLogs: [],
      notifiedOverdueTaskIds: [],
      whatsappConfig: createDefaultWhatsAppConfig(),
      whatsappWebhookLogs: [],
      discountApprovalConfig: createDefaultDiscountApprovalConfig([cleanAdmin]),
      discountApprovals: [],
      emailServiceConfig: createDefaultEmailServiceConfig(),
      emailLogs: [],
    };
    this.saveStore();
  }

  public clearWorkspaceForSignOut() {
    this.store.users = [];
    this.store.leads = [];
    this.store.contacts = [];
    this.store.accounts = [];
    this.store.opportunities = [];
    this.store.campaigns = [];
    this.store.referrers = [];
    this.store.referrals = [];
    this.store.courses = [];
    this.store.tasks = [];
    this.store.messages = [];
    this.store.notes = [];
    this.store.notifications = [];
    this.store.auditLogs = [];
    this.store.chatterPosts = [];
    this.store.discountApprovals = [];
    this.store.emailLogs = [];
    this.store.slaEventLogs = [];
    this.store.whatsappWebhookLogs = [];
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  public hydrateFromFirestore(
    collections: Partial<Record<string, Record<string, any>[]>>,
    options?: { replaceMissingWithEmpty?: boolean }
  ) {
    const clearIfMissing = Boolean(options?.replaceMissingWithEmpty);

    if (Array.isArray(collections.crm_roles) && collections.crm_roles.length > 0) {
      this.store.roles = collections.crm_roles as RoleDefinition[];
    }
    if (Array.isArray(collections.crm_profiles) && collections.crm_profiles.length > 0) {
      this.store.profiles = collections.crm_profiles as ProfileDefinition[];
    }
    if (Array.isArray(collections.crm_permission_sets) && collections.crm_permission_sets.length > 0) {
      this.store.permissionSets = collections.crm_permission_sets as PermissionSetDefinition[];
    }
    if (Array.isArray(collections.crm_users) && collections.crm_users.length > 0) {
      const rawUsers = collections.crm_users;
      this.store.users = rawUsers.reduce<User[]>((acc, raw: any) => {
        acc.push(computeSalesforceUserFields(raw, rawUsers as any, this.store.roles, this.store.profiles));
        return acc;
      }, []);
    } else if (clearIfMissing) {
      this.store.users = [];
    }

    if (Array.isArray(collections.crm_queues) && collections.crm_queues.length > 0) {
      this.store.allocationQueues = collections.crm_queues as AllocationQueue[];
    } else if (clearIfMissing) {
      this.store.allocationQueues = [];
    }

    if (Array.isArray(collections.crm_sla_policy) && collections.crm_sla_policy.length > 0) {
      this.store.slaPolicy = {
        ...createDefaultSLAPolicy(),
        ...(collections.crm_sla_policy[0] as SLAPolicyConfig),
      };
    }

    if (Array.isArray(collections.crm_sla_events) && collections.crm_sla_events.length > 0) {
      this.store.slaEventLogs = collections.crm_sla_events as SLAEventLog[];
    } else if (clearIfMissing) {
      this.store.slaEventLogs = [];
    }

    if (Array.isArray(collections.crm_courses) && collections.crm_courses.length > 0) {
      this.store.courses = collections.crm_courses.map(raw => normalizeLegacyCourse(raw));
    } else if (clearIfMissing) {
      this.store.courses = [];
    }

    if (Array.isArray(collections.crm_referrers) && collections.crm_referrers.length > 0) {
      this.store.referrers = collections.crm_referrers.map(raw => normalizeLegacyReferrer(raw));
    } else if (clearIfMissing) {
      this.store.referrers = [];
    }

    if (Array.isArray(collections.crm_campaigns) && collections.crm_campaigns.length > 0) {
      this.store.campaigns = collections.crm_campaigns.map(raw => this.normalizeCampaignRecord(raw, this.store));
    } else if (clearIfMissing) {
      this.store.campaigns = [];
    }

    if (Array.isArray(collections.crm_accounts) && collections.crm_accounts.length > 0) {
      this.store.accounts = collections.crm_accounts.map(raw => this.normalizeAccountRecord(raw, this.store));
    } else if (clearIfMissing) {
      this.store.accounts = [];
    }

    if (Array.isArray(collections.crm_contacts) && collections.crm_contacts.length > 0) {
      this.store.contacts = collections.crm_contacts.map(raw => this.normalizeContactRecord(raw, this.store));
    } else if (clearIfMissing) {
      this.store.contacts = [];
    }

    if (Array.isArray(collections.crm_leads) && collections.crm_leads.length > 0) {
      this.store.leads = collections.crm_leads.map(raw => {
        const unpacked = raw.extraFields && typeof raw.extraFields === 'object' ? { ...raw.extraFields, ...raw } : raw;
        return this.normalizeLeadRecord(unpacked, this.store);
      });
    } else if (clearIfMissing) {
      this.store.leads = [];
    }

    if (Array.isArray(collections.crm_opportunities) && collections.crm_opportunities.length > 0) {
      this.store.opportunities = collections.crm_opportunities.map(raw => this.normalizeOpportunityRecord(raw, this.store));
    } else if (clearIfMissing) {
      this.store.opportunities = [];
    }

    if (Array.isArray(collections.crm_referrals) && collections.crm_referrals.length > 0) {
      this.store.referrals = collections.crm_referrals.map(raw => this.normalizeReferralRecord(raw));
    } else if (clearIfMissing) {
      this.store.referrals = [];
    }

    if (Array.isArray(collections.crm_tasks) && collections.crm_tasks.length > 0) {
      this.store.tasks = collections.crm_tasks.map(raw => this.normalizeTaskRecord(raw, this.store));
    } else if (clearIfMissing) {
      this.store.tasks = [];
    }

    if (Array.isArray(collections.crm_wa_messages) && collections.crm_wa_messages.length > 0) {
      this.store.messages = collections.crm_wa_messages as WhatsAppMessage[];
    } else if (clearIfMissing) {
      this.store.messages = [];
    }

    if (Array.isArray(collections.crm_wa_config) && collections.crm_wa_config.length > 0) {
      this.store.whatsappConfig = {
        ...createDefaultWhatsAppConfig(),
        ...(collections.crm_wa_config[0] as WhatsAppIntegrationConfig),
      };
    }

    if (Array.isArray(collections.crm_wa_webhook_logs) && collections.crm_wa_webhook_logs.length > 0) {
      this.store.whatsappWebhookLogs = collections.crm_wa_webhook_logs as WhatsAppWebhookLogRecord[];
    } else if (clearIfMissing) {
      this.store.whatsappWebhookLogs = [];
    }

    if (Array.isArray(collections.crm_notifications) && collections.crm_notifications.length > 0) {
      this.store.notifications = collections.crm_notifications as Notification[];
    } else if (clearIfMissing) {
      this.store.notifications = [];
    }

    if (Array.isArray(collections.crm_audit_logs) && collections.crm_audit_logs.length > 0) {
      this.store.auditLogs = collections.crm_audit_logs as AuditLog[];
    } else if (clearIfMissing) {
      this.store.auditLogs = [];
    }

    if (Array.isArray(collections.crm_discount_approvals) && collections.crm_discount_approvals.length > 0) {
      this.store.discountApprovals = collections.crm_discount_approvals as DiscountApprovalRequest[];
    } else if (clearIfMissing) {
      this.store.discountApprovals = [];
    }

    if (Array.isArray(collections.crm_approval_config) && collections.crm_approval_config.length > 0) {
      this.store.discountApprovalConfig = {
        ...createDefaultDiscountApprovalConfig(this.store.users),
        ...(collections.crm_approval_config[0] as DiscountApprovalConfig),
      };
    } else if (clearIfMissing) {
      this.store.discountApprovalConfig = createDefaultDiscountApprovalConfig(this.store.users);
    }

    if (Array.isArray(collections.crm_email_config) && collections.crm_email_config.length > 0) {
      this.store.emailServiceConfig = {
        ...createDefaultEmailServiceConfig(),
        ...(collections.crm_email_config[0] as EmailServiceConfig),
      };
    }

    if (Array.isArray(collections.crm_email_logs) && collections.crm_email_logs.length > 0) {
      this.store.emailLogs = collections.crm_email_logs as EmailLogRecord[];
    } else if (clearIfMissing) {
      this.store.emailLogs = [];
    }

    if (Array.isArray(collections.crm_meta) && collections.crm_meta.length > 0) {
      const seedDoc = collections.crm_meta.find(d => d.id === 'seed_status') || collections.crm_meta[0];
      if (seedDoc?.companySettings && typeof seedDoc.companySettings === 'object') {
        this.store.companySettings = {
          ...this.store.companySettings,
          ...seedDoc.companySettings,
        };
      }
    }

    if (clearIfMissing) {
      this.store.notes = [];
      this.store.chatterPosts = [];
    }

    this.saveStore();
  }

  public applyLiveLeadsFromFirestore(leads: Record<string, any>[]) {
    if (!Array.isArray(leads)) return;
    this.store.leads = leads.map(raw => {
      const unpacked = raw.extraFields && typeof raw.extraFields === 'object' ? { ...raw.extraFields, ...raw } : raw;
      return this.normalizeLeadRecord(unpacked, this.store);
    });
    this.saveStore();
  }
}

export const repository = new DataRepository();
