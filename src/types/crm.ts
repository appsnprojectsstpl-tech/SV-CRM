/**
 * SV CRM - Core Type Definitions
 * Follows Standard Salesforce Schema naming conventions + SV Professionals Custom Fields (__c).
 */

export type UserRole =
  | 'Super Admin'
  | 'Admin'
  | 'Counsellor'
  | 'Sales Executive'
  | string;

export type UserProfile =
  | 'System Administrator'
  | 'Operations Admin'
  | 'Admissions Counsellor'
  | 'Sales Executive'
  | string;

export interface ObjectPermission {
  objectKey: string;
  create: boolean;
  read: boolean;
  edit: boolean;
  delete: boolean;
  viewAll?: boolean;
  modifyAll?: boolean;
}

export interface RoleDefinition {
  id: string;
  Name: string;
  DeveloperName: string;
  ParentRoleId?: string;
  OpportunityAccessForAccountOwner?: 'None' | 'Read' | 'Edit';
  Description?: string;
}

export interface ProfileDefinition {
  id: string;
  Name: UserProfile;
  Description: string;
  IsCustom?: boolean;
  ObjectPermissions: Record<string, ObjectPermission>;
  SystemPermissions: {
    ManageUsers: boolean;
    CustomizeApplication: boolean;
    ManageQueuesSLA?: boolean;
    ViewReportsDashboards?: boolean;
    ExportReports: boolean;
    BulkImportLeads: boolean;
    SendWhatsAppTemplates: boolean;
    ManageWhatsAppAdmin?: boolean;
  };
}

export interface PermissionSetDefinition {
  id: string;
  Name: string;
  Label: string;
  Description: string;
  ObjectPermissions: Partial<Record<string, Partial<ObjectPermission>>>;
  SystemPermissions?: Partial<ProfileDefinition['SystemPermissions']>;
}

/**
 * Standard Salesforce User Schema (No UserLicense required)
 */
export interface User {
  id: string;
  // Standard Salesforce User Identity Fields
  FirstName: string;
  LastName: string;
  Name: string; // Computed: FirstName + LastName
  Username: string;
  Alias: string;
  Email: string;
  Phone: string;
  MobilePhone?: string;
  Title?: string;
  Department?: string;
  CompanyName?: string;
  // Role, Profile & Hierarchy (No License fields)
  UserRoleId?: string;
  UserRoleName?: UserRole;
  ProfileId?: string;
  ProfileName?: UserProfile;
  PermissionSetIds?: string[];
  ManagerId?: string;
  ManagerName?: string;
  // Access & Status
  IsActive: boolean;
  IsFrozen?: boolean;
  // Locale & Regional Settings (India defaults)
  TimeZoneSidKey: string;
  LocaleSidKey: string;
  EmailEncodingKey?: string;
  LanguageLocaleKey?: string;
  City?: string;
  State?: string;
  Country?: string;
  LastLoginDate: string;
  FullPhotoUrl?: string;
  firebaseUid?: string;
  PasswordResetRequired?: boolean;
  LastPasswordResetDate?: string;
  LastPasswordResetBy?: string;
  createdDate?: string;
  lastModifiedDate?: string;
  // App-level convenience aliases (kept synchronized with Salesforce fields)
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  profile: UserProfile;
  managerId?: string;
  active: boolean;
  avatar: string;
  lastLogin: string;
}

export type LeadStatus =
  | 'New Enquiry'
  | 'Counselling In Progress'
  | 'Demo Confirmed'
  | 'Converted'
  | 'Not Converted';

export type LeadRating = 'Hot' | 'Warm' | 'Cold';

export type LeadSourceOption =
  | 'Website / Digital'
  | 'WhatsApp / Social'
  | 'Phone / Walk-in'
  | 'Referral'
  | 'Campus / Event'
  | 'Other';

export type LeadTrainingType = 'Finance & Accounts' | 'HR Management';

export type SalesforceLeadSource =
  | 'Web'
  | 'Phone Inquiry'
  | 'Partner Referral'
  | 'Purchased List'
  | 'Other';

export type ChannelLeadSource =
  | 'Facebook'
  | 'Instagram'
  | 'Google Ads'
  | 'LinkedIn'
  | 'WhatsApp'
  | 'Website'
  | 'Walk-in'
  | 'Referral'
  | 'Other';

export type StudyMode = 'Online' | 'Classroom' | 'Hybrid';

export interface Lead {
  id: string;
  // Standard Salesforce Lead Fields
  Salutation?: string;
  FirstName: string;
  LastName: string;
  Name: string; // Computed: FirstName + LastName
  Title?: string;
  Company: string;
  Phone: string;
  MobilePhone?: string;
  Email: string;
  Street?: string;
  City: string;
  State?: string;
  PostalCode?: string;
  Country?: string;
  LeadSource: LeadSourceOption;
  Status: LeadStatus;
  Rating: LeadRating;
  Industry?: string;
  Description?: string;
  IsConverted: boolean;
  ConvertedDate?: string;
  ConvertedAccountId?: string;
  ConvertedContactId?: string;
  ConvertedOpportunityId?: string;
  OwnerId: string;
  OwnerName?: string;
  // SV Professionals Custom Fields (__c)
  Course__c?: string;
  CourseName__c?: string;
  Training_Type__c?: LeadTrainingType;
  Campaign__c?: string;
  CampaignName__c?: string;
  Referrer__c?: string;
  ReferrerName__c?: string;
  Channel_Source__c: ChannelLeadSource;
  Qualification__c: string;
  Years_of_Experience__c: number;
  Preferred_Mode__c: StudyMode;
  Basic_Verified__c?: boolean;
  Discussion_Comments__c?: string;
  WhatsApp_Opt_In__c: boolean;
  Email_Opt_In__c: boolean;
  Consent_Timestamp__c?: string;
  UTM_Source__c?: string;
  UTM_Medium__c?: string;
  UTM_Campaign__c?: string;
  Last_Activity_Date__c: string;
  Unqualified_Reason__c?: string;
  Assignment_Rule_Applied__c?: string;
  // Dynamic Counsellor Allocation Queue & SLA Tracking (__c)
  Allocation_Queue_Id__c?: string;
  Allocation_Queue_Name__c?: string;
  Queue_Status__c?: 'Assigned' | 'Queued - Unclaimed' | 'Reassigned (SLA)' | 'Escalated (SLA)';
  Assigned_At__c?: string;
  First_Response_Due_At__c?: string;
  Counselling_Due_At__c?: string;
  SLA_Status__c?: 'On Track' | 'At Risk' | 'Breached - 15m' | 'Breached - 48h' | 'Escalated';
  SLA_Reassign_Count__c?: number;
  Escalated_To_Id__c?: string;
  Escalated_To_Name__c?: string;
  // Meta Ads & Official WhatsApp Cloud API Attribution (__c)
  Normalized_Phone__c?: string;
  Source_Type__c?: 'Click-to-WhatsApp' | 'Organic WhatsApp' | 'Other';
  Attribution_Status__c?:
    | 'Meta Attributed'
    | 'Manual Attributed'
    | 'WhatsApp – Organic'
    | 'WhatsApp – Unknown Campaign';
  Meta_Campaign_Id__c?: string;
  Meta_Ad_Id__c?: string;
  Meta_Ad_Headline__c?: string;
  Meta_Referral_Url__c?: string;
  Meta_Ctwa_Clid__c?: string;
  WhatsApp_Contact_Id__c?: string;
  Receiving_Phone_Number_Id__c?: string;
  Initial_Enquiry__c?: string;
  WA_Window_Expires_At__c?: string;
  WA_Window_Type__c?: 'CTWA_72H' | 'SERVICE_24H';
  First_Response_At__c?: string;
  Duplicate_Enquiry_Count__c?: number;
  Campaign_Touchpoints__c?: CampaignTouchpoint[];
  // Lead-Stage Student Discount Approval Fields (__c)
  Discount_Approval_Status__c?: 'None' | 'Pending Approval' | 'Approved' | 'Rejected';
  Active_Discount_Request_Id__c?: string;
  Standard_Course_Fee__c?: number;
  Requested_Discount_Amount__c?: number;
  Requested_Discount_Percent__c?: number;
  Approved_Discount_Amount__c?: number;
  Approved_Net_Fee__c?: number;
  Discount_Approved_By__c?: string;
  Discount_Approval_Date__c?: string;
  // System Audit Fields
  createdDate: string;
  createdBy: string;
  lastModifiedBy: string;
  lastModifiedDate: string;
}

export interface CampaignTouchpoint {
  id: string;
  timestamp: string;
  campaignId?: string;
  campaignName: string;
  metaCampaignId?: string;
  metaAdId?: string;
  metaAdHeadline?: string;
  sourcePlatform: 'Facebook' | 'Instagram' | 'WhatsApp' | 'Other';
  attributionStatus:
    | 'Meta Attributed'
    | 'Manual Attributed'
    | 'WhatsApp – Organic'
    | 'WhatsApp – Unknown Campaign';
  messageSnippet: string;
  waMessageId?: string;
}

export type SalesforceAccountType =
  | 'Prospect'
  | 'Customer - Direct'
  | 'Customer - Channel'
  | 'Channel Partner / Reseller'
  | 'Installation Partner'
  | 'Technology Partner'
  | 'Other';

export type SalesforceIndustry =
  | 'Education'
  | 'Technology'
  | 'Financial Services'
  | 'Consulting'
  | 'Other';

export type AccountCategory = 'College/University' | 'Corporate Partner' | 'Family/Individual';

export interface Account {
  id: string;
  // Standard Salesforce Account Fields
  Name: string;
  Type: SalesforceAccountType;
  Industry: SalesforceIndustry;
  Phone: string;
  Website?: string;
  BillingStreet?: string;
  BillingCity: string;
  BillingState: string;
  BillingPostalCode?: string;
  BillingCountry?: string;
  NumberOfEmployees?: number;
  AnnualRevenue?: number;
  Rating?: LeadRating;
  Description?: string;
  ParentId?: string;
  ParentAccountName?: string;
  OwnerId: string;
  OwnerName?: string;
  // SV Professionals Custom Fields (__c)
  Account_Category__c: AccountCategory;
  Email__c?: string;
  // System Audit Fields
  createdDate: string;
  lastModifiedDate: string;
}

export type ContactType = 'Student' | 'Parent' | 'Corporate HR' | 'College Representative';

export interface Contact {
  id: string;
  // Standard Salesforce Contact Fields
  Salutation?: string;
  FirstName: string;
  LastName: string;
  Name: string; // Computed: FirstName + LastName
  AccountId?: string;
  AccountName?: string;
  Title?: string;
  Department?: string;
  Phone: string;
  MobilePhone?: string;
  Email: string;
  LeadSource?: SalesforceLeadSource;
  MailingCity: string;
  MailingState?: string;
  MailingCountry?: string;
  Description?: string;
  OwnerId: string;
  OwnerName?: string;
  // SV Professionals Custom Fields (__c)
  Contact_Type__c: ContactType;
  Course_Interested__c?: string;
  // System Audit Fields
  createdDate: string;
  lastModifiedDate: string;
}

export type OpportunityStage =
  | 'Joined Demo'
  | 'Fee Quote & EMI'
  | 'Closed Won'
  | 'Closed Lost';

export type ForecastCategoryName = 'Pipeline' | 'Best Case' | 'Commit' | 'Omitted' | 'Closed';

export type OpportunityType = string;

export type OpportunityLeadSource = LeadSourceOption;

export interface Opportunity {
  id: string;
  // Standard Salesforce Opportunity Fields
  Name: string;
  AccountId: string;
  AccountName?: string;
  Amount?: number; // in INR
  ExpectedRevenue?: number; // Formula: Amount * Probability / 100
  CloseDate: string;
  StageName: OpportunityStage;
  Probability: number; // percentage 0-100 auto-set by StageName
  ForecastCategoryName: ForecastCategoryName;
  Type?: OpportunityType;
  LeadSource?: OpportunityLeadSource;
  NextStep?: string;
  Description?: string;
  CampaignId?: string;
  CampaignName?: string;
  IsClosed: boolean;
  IsWon: boolean;
  OwnerId: string;
  OwnerName?: string;
  // SV Professionals Custom Fields (__c)
  Course__c?: string;
  CourseName__c?: string;
  Primary_Contact__c?: string;
  PrimaryContactName__c?: string;
  Referrer__c?: string;
  ReferrerName__c?: string;
  Loss_Reason__c?: string;
  Standard_Fee__c?: number;
  Approved_Discount_Amount__c?: number;
  Discount_Approval_Id__c?: string;
  // System Audit Fields
  createdDate: string;
  lastModifiedDate: string;
}

export type CampaignStatus = 'Planned' | 'In Progress' | 'Completed' | 'Aborted';
export type SalesforceCampaignType =
  | 'Conference'
  | 'Webinar'
  | 'Trade Show'
  | 'Public Relations'
  | 'Partners'
  | 'Referral Program'
  | 'Advertisement'
  | 'Banner Ads'
  | 'Direct Mail'
  | 'Email'
  | 'Telemarketing'
  | 'Other';
export type ChannelCampaignType =
  | 'Digital Ads'
  | 'Social Media'
  | 'Email/WhatsApp'
  | 'College Seminar'
  | 'Education Fair'
  | 'Referral Drive';

export interface Campaign {
  id: string;
  // Standard Salesforce Campaign Fields
  Name: string;
  IsActive: boolean;
  Type: SalesforceCampaignType;
  Status: CampaignStatus;
  StartDate: string;
  EndDate: string;
  ExpectedRevenue?: number;
  BudgetedCost: number; // INR
  ActualCost: number; // INR
  ExpectedResponse?: number;
  NumberSent?: number;
  NumberOfLeads: number;
  NumberOfConvertedLeads: number;
  NumberOfOpportunities?: number;
  NumberOfWonOpportunities?: number;
  AmountAllOpportunities?: number;
  AmountWonOpportunities?: number;
  ParentId?: string;
  ParentCampaignName?: string;
  Description?: string;
  OwnerId: string;
  OwnerName?: string;
  // SV Professionals Custom Fields (__c)
  Enrolments_Count__c: number;
  Channel_Type__c: ChannelCampaignType;
  // Meta Ads & WhatsApp Attribution (__c)
  Meta_Campaign_Id__c?: string;
  Meta_Ad_Ids__c?: string; // Comma-separated Meta Ad IDs mapped to this campaign
  Source_Platform__c?: 'Facebook' | 'Instagram' | 'Meta (FB & IG)' | 'WhatsApp' | 'Google Ads' | 'Other';
  Assigned_WA_Number_Id__c?: string;
  Total_WA_Enquiries__c?: number;
  Unique_WA_Leads__c?: number;
  Duplicate_WA_Enquiries__c?: number;
  Meta_Ad_Spend__c?: number;
  // System Audit Fields
  createdDate: string;
  lastModifiedDate?: string;
}

export interface CampaignMember {
  id: string;
  CampaignId: string;
  LeadId?: string;
  ContactId?: string;
  Name: string;
  Type: 'Lead' | 'Contact';
  Status: 'Sent' | 'Responded' | 'Attended' | 'Enrolled';
  createdDate: string;
}

export type ReferrerType = 'Student' | 'Alumni' | 'Staff' | 'Partner';
export type ReferralStatus = 'Pending' | 'Approved' | 'Rejected' | 'Paid';

export interface Referrer {
  id: string;
  // Standard Custom Object Base Fields
  Name: string;
  OwnerId: string;
  OwnerName?: string;
  // Custom Fields (__c)
  Referrer_Type__c: ReferrerType;
  Phone__c: string;
  Email__c: string;
  Referral_Code__c: string; // e.g. SV-ALUMNI-908
  Referral_Link__c: string;
  Bank_UPI_Details__c: string; // Masked UPI / Account
  Total_Referrals__c: number;
  Total_Earned__c: number; // INR
  // System Audit Fields
  createdDate: string;
  lastModifiedDate?: string;
}

export interface Referral {
  id: string;
  Name: string;
  Referrer__c: string;
  ReferrerName__c: string;
  Lead__c?: string;
  LeadName__c?: string;
  Opportunity__c?: string;
  OpportunityName__c?: string;
  Course_Name__c: string;
  Status__c: ReferralStatus;
  Reward_Amount__c: number; // INR
  Approval_Date__c?: string;
  Paid_Date__c?: string;
  Notes__c?: string;
  createdDate: string;
}

export type CourseCategory =
  | 'Finance & Accounts'
  | 'HR Management'
  | 'Data Analytics'
  | 'Digital Marketing'
  | 'Software & Tech'
  | 'Leadership';

export interface Course {
  id: string;
  // Standard Custom Object Fields
  Name: string;
  OwnerId?: string;
  OwnerName?: string;
  // Custom Fields (__c)
  Category__c: CourseCategory;
  Duration_Weeks__c: number;
  Training_Mode__c: StudyMode;
  Course_Fee__c: number; // INR
  Is_Active__c: boolean;
  Description__c: string;
  createdDate?: string;
  lastModifiedDate?: string;
}

export type TaskSubtype = 'Call' | 'Email' | 'Task' | 'ListEmail';
export type ActivityChannel = 'Call' | 'Email' | 'Meeting' | 'WhatsApp' | 'To-do';
export type TaskPriority = 'High' | 'Normal' | 'Low';
export type TaskStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Completed'
  | 'Waiting on someone else'
  | 'Deferred';

export interface Task {
  id: string;
  // Standard Salesforce Task Fields
  Subject: string;
  ActivityDate: string;
  Status: TaskStatus;
  Priority: TaskPriority;
  TaskSubtype: TaskSubtype;
  WhoId?: string;
  WhoName?: string;
  WhatId?: string;
  WhatName?: string;
  OwnerId: string;
  OwnerName?: string;
  Description?: string;
  CallDisposition?: string;
  IsClosed: boolean;
  IsHighPriority: boolean;
  // SV Professionals Custom Fields (__c)
  Activity_Channel__c: ActivityChannel;
  Related_Object_Type__c: 'Lead' | 'Contact' | 'Opportunity' | 'Account' | 'Campaign';
  Related_Record_Id__c: string;
  Related_Record_Name__c: string;
  // System Audit Fields
  createdDate: string;
  createdById: string;
  lastModifiedDate?: string;
}

export type MessageDirection = 'Inbound' | 'Outbound';
export type MessageStatus = 'queued' | 'sent' | 'delivered' | 'read' | 'failed';

export interface WhatsAppMessage {
  id: string;
  waMessageId?: string;
  phoneNumberId?: string;
  direction: MessageDirection;
  phone: string;
  senderName: string;
  templateName?: string;
  messageType?: 'text' | 'template' | 'interactive' | 'image' | 'document' | 'other';
  text: string;
  status: MessageStatus;
  timestamp: string;
  deliveryTimestamp?: string;
  readTimestamp?: string;
  errorReason?: string;
  campaignId?: string;
  campaignName?: string;
  metaCampaignId?: string;
  metaAdId?: string;
  metaAdHeadline?: string;
  referralSourcePlatform?: 'Facebook' | 'Instagram' | 'WhatsApp';
  relatedObjectType: 'Lead' | 'Contact' | 'Opportunity';
  relatedObjectId: string;
  relatedObjectName: string;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
  language: string;
  body: string; // text with {{1}}, {{2}} placeholders
  approvalStatus: 'APPROVED' | 'PENDING' | 'REJECTED';
}

export interface WhatsAppMonitoredNumber {
  id: string;
  label: string;
  displayPhone: string;
  phoneNumberId: string;
  defaultCourseId?: string;
  defaultQueueId?: string;
  isActive: boolean;
}

export interface WhatsAppIntegrationConfig {
  id: string;
  wabaId: string;
  primaryPhoneNumberId: string;
  monitoredNumbers: WhatsAppMonitoredNumber[];
  defaultAssignmentMethod:
    | 'RoundRobin'
    | 'CampaignBased'
    | 'CourseBased'
    | 'AvailabilityBased'
    | 'Manual';
  defaultLeadSource: 'WhatsApp – Organic' | 'WhatsApp – Unknown Campaign';
  autoAcknowledgeEnabled: boolean;
  webhookStatus: 'Verified' | 'Sandbox' | 'Error';
  connectionStatus: 'Connected' | 'Sandbox Ready' | 'Disconnected' | 'Error';
  lastWebhookAt?: string;
  lastTestedAt?: string;
  healthSummary?: string;
}

export interface WhatsAppWebhookLogRecord {
  id: string;
  eventId: string;
  receivedAt: string;
  eventType: 'message' | 'status' | 'unknown';
  status: 'Processed' | 'Duplicate Skipped' | 'Failed' | 'Retried';
  retryCount: number;
  errorMessage?: string;
  phoneNumberId?: string;
  fromPhone?: string;
  matchedLeadId?: string;
  matchedCampaignId?: string;
  summary: string;
}

export type IntegrationProvider =
  | 'Facebook Lead Ads'
  | 'Instagram Lead Ads'
  | 'Google Ads'
  | 'LinkedIn Lead Gen'
  | 'WhatsApp Business API'
  | 'Website Form';

export interface IntegrationConnection {
  id: string;
  provider: IntegrationProvider;
  status: 'Connected' | 'Disconnected' | 'Syncing' | 'Error';
  lastSync: string;
  successCount: number;
  errorCount: number;
  fieldMapping: Record<string, string>;
  webhookUrl: string;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'task';
  read: boolean;
  createdDate: string;
  link?: string;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  timestamp: string;
  objectType: string;
  recordId: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'CONVERT' | 'ASSIGN' | 'APPROVE' | 'REJECT' | 'EMAIL' | 'PASSWORD_RESET';
  fieldChanged?: string;
  oldValue?: string;
  newValue?: string;
}

export interface CRMNote {
  id: string;
  relatedObjectType: string;
  relatedObjectId: string;
  content: string;
  createdById: string;
  createdByName: string;
  createdDate: string;
}

export interface SavedListView {
  id: string;
  objectType: string;
  name: string;
  isPinned?: boolean;
  filters: ListFilter[];
  columns: string[];
  sortColumn?: string;
  sortDirection?: 'asc' | 'desc';
  sharedRoles?: UserRole[];
  createdBy: string;
}

export interface ListFilter {
  field: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'greater_than' | 'less_than' | 'in';
  value: string | number | boolean | string[];
}

// Reports & Dashboards
export type ChartType = 'bar' | 'donut' | 'line' | 'funnel' | 'metric' | 'table';

export interface ReportConfig {
  id: string;
  name: string;
  description: string;
  objectType: string;
  columns: string[];
  groupBy?: string;
  aggregateField?: string;
  aggregateType?: 'count' | 'sum' | 'avg';
  filters: ListFilter[];
  chartType: ChartType;
  folder: 'Standard Reports' | 'Custom Reports' | 'Executive Dashboards';
  createdDate: string;
}

export interface DashboardWidget {
  id: string;
  title: string;
  reportId?: string;
  chartType: ChartType;
  objectType: string;
  metricLabel?: string;
  metricValue?: string | number;
  gridSpan: number; // 1 to 3 cols
}

export interface DashboardConfig {
  id: string;
  name: string;
  description: string;
  widgets: DashboardWidget[];
  isDefault?: boolean;
}

// App Launcher Apps
export type CRMAppMode = 'Sales' | 'Marketing' | 'Referrals' | 'Administration';

// Metadata Schema interfaces
export type FieldType =
  | 'text'
  | 'number'
  | 'currency'
  | 'date'
  | 'picklist'
  | 'lookup'
  | 'boolean'
  | 'email'
  | 'phone'
  | 'textarea';

export interface FieldDefinition {
  apiName: string;
  label: string;
  type: FieldType;
  required?: boolean;
  picklistOptions?: string[];
  lookupObject?: string;
  helpText?: string;
  showInList?: boolean;
  isCustom?: boolean;
}

export interface LayoutSection {
  title: string;
  fields: string[]; // array of apiNames
}

export interface ObjectSchema {
  objectKey: string;
  label: string;
  labelPlural: string;
  iconName: string; // Lucide icon identifier
  nameField: string;
  fields: FieldDefinition[];
  sections: LayoutSection[];
  defaultListColumns: string[];
  relatedLists?: {
    targetObject: string;
    relationshipField: string;
    label: string;
    visibleColumns: string[];
  }[];
}

// Salesforce Default Lead Flow & Assignment Rules
export interface LeadStageFlowSpec {
  status: LeadStatus;
  stepOrder: number;
  label: string;
  slaTarget: string;
  guidance: string;
  keyFields: string[];
  automatedActions: string[];
  isTerminal?: boolean;
}

export type LeadAssignmentStrategy = 'SpecificUser' | 'RoundRobinCounsellors' | 'AllocationQueue';

export interface LeadAssignmentRuleEntry {
  id: string;
  sortOrder: number;
  name: string;
  isActive: boolean;
  criteriaSummary: string;
  campaignIds?: string[];
  trainingTypes?: string[];
  channelSources?: string[];
  leadSources?: string[];
  cities?: string[];
  courseKeywords?: string[];
  ratings?: LeadRating[];
  matchAll?: boolean;
  strategy: LeadAssignmentStrategy;
  assignToUserId?: string;
  queueId?: string;
  taskPriority: TaskPriority;
}

export type QueueAssignmentMode = 'FirstAvailable' | 'RoundRobin' | 'LeastLoad' | 'WeightedCapacity' | 'QueueClaiming';
export type CounsellorShiftDays = 'Mon-Sat' | 'Mon-Fri' | 'All Days';

export interface QueueMemberConfig {
  userId: string;
  userName?: string;
  weight: number; // 1 to 5
  maxActiveLeads: number; // Capacity cap
  shiftStartHour: number; // 0-23 IST
  shiftEndHour: number; // 1-24 IST
  shiftDays: CounsellorShiftDays;
  isAvailable: boolean;
  skills?: string[];
}

export interface AllocationQueueCriteria {
  campaignIds?: string[];
  trainingTypes?: string[];
  channelSources?: string[];
  courseKeywords?: string[];
  matchAll?: boolean;
}

export interface AllocationQueue {
  id: string;
  name: string;
  developerName: string;
  description: string;
  isActive: boolean;
  priority: number;
  assignmentMode: QueueAssignmentMode;
  enforceShiftLimits: boolean;
  claimTimeoutMinutes: number;
  roundRobinCursor: number;
  criteria: AllocationQueueCriteria;
  members: QueueMemberConfig[];
  overflowStrategy: 'ReassignNextCounsellor' | 'EscalateToAdmin' | 'ReturnToQueuePool';
  fallbackAdminId: string;
}

export interface SLAPolicyConfig {
  id: string;
  firstResponseSlaMinutes: number; // Default 15 mins grace window before reassigning
  warmResponseSlaMinutes: number; // Default 15 mins grace window before reassigning
  counsellingSlaHours: number; // Default 48 hrs
  demoFollowUpHours: number; // Default 24 hrs
  schedulerEnabled: boolean;
  schedulerIntervalSeconds: number;
  autoReassignOnFirstResponseBreach: boolean;
  autoEscalateOnCounsellingBreach: boolean;
  notifyManagerOnBreach: boolean;
  escalationTargetUserId: string;
  maxReassignmentsPerLead: number;
  lastSchedulerRunAt?: string;
  totalAutoReassigned: number;
  totalEscalated: number;
}

export interface SLAEventLog {
  id: string;
  timestamp: string;
  leadId: string;
  leadName: string;
  queueId?: string;
  queueName?: string;
  breachType: 'FirstResponseSLA' | 'CounsellingSLA' | 'QueueClaimTimeout';
  actionTaken: 'AutoReassigned' | 'EscalatedToAdmin' | 'ReturnedToPool' | 'AlertOnly';
  previousOwnerId?: string;
  previousOwnerName?: string;
  newOwnerId?: string;
  newOwnerName?: string;
  slaThresholdLabel: string;
  elapsedLabel: string;
  reason: string;
}

export interface LeadFlowConfig {
  id: string;
  name: string;
  isActive: boolean;
  autoAssignOnCreate: boolean;
  autoCreateInitialTask: boolean;
  autoAdvanceOnActivity: boolean;
  autoCreateCounsellingTaskOnWorking: boolean;
  autoCloseOpenTasksOnClosedNotConverted: boolean;
  launchConvertModalOnClosedConverted: boolean;
  roundRobinCursor: number;
  assignmentRules: LeadAssignmentRuleEntry[];
}

export interface LeadAssignmentMatch {
  ownerId: string;
  ownerName: string;
  matchedRuleId: string;
  matchedRuleName: string;
  taskPriority: TaskPriority;
  nextCursor: number;
  queueId?: string;
  queueName?: string;
  queueStatus?: Lead['Queue_Status__c'];
}

export interface CompanySettings {
  companyName: string;
  legalEntity: string;
  gstin: string;
  supportEmail: string;
  supportPhone: string;
  website: string;
  currencyFormat: string;
  timezone: string;
  dateFormat: string;
  fiscalYearStartMonth: string;
}

export interface ReferralRewardRule {
  id: string;
  referrerType: ReferrerType;
  rewardType: 'Fixed INR' | 'Percentage';
  rewardValue: number;
  minCourseFee: number;
  autoApproveOnClosedWon: boolean;
  payoutMethod: 'UPI' | 'Bank Transfer';
  isActive: boolean;
  notes?: string;
}

export interface CustomFieldDefinitionRecord {
  objectKey: string;
  field: FieldDefinition;
}

export interface ChatterPost {
  id: string;
  relatedObjectType: string;
  relatedObjectId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  timestamp: string;
}

// =============================================================================
// 1-Level Lead Discount Approval Process (4 Management Approvers, Any 1 Completes)
// =============================================================================
export type DiscountType = 'Fixed INR' | 'Percentage';
export type DiscountApprovalStatus = 'Pending Approval' | 'Approved' | 'Rejected' | 'Withdrawn';

export interface ManagementApproverSeat {
  userId: string;
  name: string;
  role: string;
  email: string;
  isActive: boolean;
}

export interface DiscountApprovalConfig {
  id: string;
  isEnabled: boolean;
  quorumMode: 'ANY_ONE';
  maxApproverSlots: number;
  blockLeadConversionWhilePending: boolean;
  maxRecommendedDiscountPercent: number;
  approvers: ManagementApproverSeat[];
  updatedBy?: string;
  updatedAt?: string;
  updatedByName?: string;
  updatedAtIso?: string;
}

export interface DiscountApprovalRequest {
  id: string;
  requestCode: string;
  leadId: string;
  leadName: string;
  leadPhone?: string;
  leadEmail?: string;
  courseId?: string;
  courseName: string;
  standardFee: number;
  discountType: DiscountType;
  requestedDiscountValue: number;
  discountAmountINR: number;
  discountPercent: number;
  netPayableFee: number;
  justification: string;
  requestedByUserId: string;
  requestedByName: string;
  requestedByEmail: string;
  requestedAt: string;
  approvalLevel?: 1;
  quorumMode: 'ANY_ONE';
  approverUserIds: string[];
  approverNames: string[];
  approverEmails: string[];
  status: DiscountApprovalStatus;
  decidedByUserId?: string;
  decidedByName?: string;
  decidedByEmail?: string;
  decidedAt?: string;
  decisionRemarks?: string;
  requestEmailLogId?: string;
  decisionEmailLogId?: string;
}

// =============================================================================
// Normal Gmail SMTP Email Alert Service & Delivery Logs
// =============================================================================
export type EmailTriggerType =
  | 'DISCOUNT_REQUEST'
  | 'DISCOUNT_APPROVED'
  | 'DISCOUNT_REJECTED'
  | 'DIRECT_CRM_EMAIL'
  | 'TEST_EMAIL'
  | 'STAFF_WELCOME';

export type EmailDeliveryStatus = 'Sent' | 'Sandbox Logged' | 'Failed';

export interface EmailServiceConfig {
  id: string;
  isEnabled: boolean;
  senderDisplayName: string;
  replyToEmail?: string;
  notifyManagersOnDiscountRequest: boolean;
  notifyCounsellorOnDiscountDecision: boolean;
  notifyOtherManagersOnResolution: boolean;
  lastTestedAt?: string;
  lastTestStatus?: 'Sent' | 'Sandbox Logged' | 'Failed';
  lastTestSummary?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface EmailLogRecord {
  id: string;
  triggerType: EmailTriggerType;
  toEmails: string[];
  ccEmails?: string[];
  subject: string;
  bodyText?: string;
  bodyPreview: string;
  relatedObjectType?: string;
  relatedRecordId?: string;
  relatedRecordName?: string;
  approvalRequestId?: string;
  status: EmailDeliveryStatus;
  providerMode: 'Gmail SMTP' | 'Sandbox';
  messageId?: string;
  errorMessage?: string;
  sentByUserId?: string;
  sentByName?: string;
  sentAt: string;
}



