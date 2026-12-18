/**
 * SV CRM - Standard Salesforce Schema Mappings & Derivation Rules
 * Covers Lead, Account, Contact, Campaign, and Task standard Salesforce fields & legacy normalization.
 */

import {
  Account,
  AccountCategory,
  ActivityChannel,
  Campaign,
  CampaignStatus,
  ChannelCampaignType,
  ChannelLeadSource,
  Contact,
  Course,
  Lead,
  LeadSourceOption,
  LeadStatus,
  LeadTrainingType,
  Referrer,
  SalesforceAccountType,
  SalesforceCampaignType,
  SalesforceIndustry,
  SalesforceLeadSource,
  Task,
  TaskPriority,
  TaskStatus,
  TaskSubtype,
} from '../types/crm';

export const SALESFORCE_LEAD_STATUSES: LeadStatus[] = [
  'New Enquiry',
  'Counselling In Progress',
  'Demo Confirmed',
  'Converted',
  'Not Converted',
];

export const LEAD_SOURCE_OPTIONS: LeadSourceOption[] = [
  'Website / Digital',
  'WhatsApp / Social',
  'Phone / Walk-in',
  'Referral',
  'Campus / Event',
  'Other',
];

export const LEAD_TRAINING_TYPES: LeadTrainingType[] = [
  'Finance & Accounts',
  'HR Management',
];

export const SALESFORCE_LEAD_SOURCES: SalesforceLeadSource[] = [
  'Web',
  'Phone Inquiry',
  'Partner Referral',
  'Purchased List',
  'Other',
];

export const SALESFORCE_CAMPAIGN_STATUSES: CampaignStatus[] = [
  'Planned',
  'In Progress',
  'Completed',
  'Aborted',
];

export const SALESFORCE_CAMPAIGN_TYPES: SalesforceCampaignType[] = [
  'Conference',
  'Webinar',
  'Trade Show',
  'Public Relations',
  'Partners',
  'Referral Program',
  'Advertisement',
  'Banner Ads',
  'Direct Mail',
  'Email',
  'Telemarketing',
  'Other',
];

export const SALESFORCE_TASK_STATUSES: TaskStatus[] = [
  'Not Started',
  'In Progress',
  'Completed',
  'Waiting on someone else',
  'Deferred',
];

export const SALESFORCE_TASK_PRIORITIES: TaskPriority[] = ['High', 'Normal', 'Low'];

export const SALESFORCE_ACCOUNT_TYPES: SalesforceAccountType[] = [
  'Prospect',
  'Customer - Direct',
  'Customer - Channel',
  'Channel Partner / Reseller',
  'Installation Partner',
  'Technology Partner',
  'Other',
];

export function normalizeLeadSource(source?: string, channel?: string): LeadSourceOption {
  if (source && (LEAD_SOURCE_OPTIONS as string[]).includes(source)) {
    return source as LeadSourceOption;
  }
  const candidate = source || channel;
  switch (candidate) {
    case 'Website':
    case 'Google Ads':
    case 'LinkedIn':
    case 'Web':
    case 'Website / Digital':
      return 'Website / Digital';
    case 'Facebook':
    case 'Instagram':
    case 'WhatsApp':
    case 'WhatsApp / Social':
      return 'WhatsApp / Social';
    case 'Walk-in':
    case 'Phone Inquiry':
    case 'Phone / Walk-in':
      return 'Phone / Walk-in';
    case 'Referral':
    case 'Partner Referral':
      return 'Referral';
    case 'College Seminar':
    case 'Education Fair':
    case 'Campus / Event':
      return 'Campus / Event';
    case 'Purchased List':
    case 'Other':
    default:
      if (channel && channel !== candidate) {
        return mapChannelSourceToSalesforceLeadSource(channel);
      }
      return 'Other';
  }
}

export function mapChannelSourceToSalesforceLeadSource(channel?: string): LeadSourceOption {
  switch (channel) {
    case 'Website':
    case 'Google Ads':
    case 'LinkedIn':
    case 'Web':
      return 'Website / Digital';
    case 'Facebook':
    case 'Instagram':
    case 'WhatsApp':
      return 'WhatsApp / Social';
    case 'Walk-in':
    case 'Phone Inquiry':
      return 'Phone / Walk-in';
    case 'Referral':
    case 'Partner Referral':
      return 'Referral';
    case 'College Seminar':
    case 'Education Fair':
    case 'Campus / Event':
      return 'Campus / Event';
    case 'Purchased List':
    default:
      return 'Other';
  }
}

export function normalizeLeadTrainingType(value?: string): LeadTrainingType | undefined {
  if (!value) return undefined;
  const trimmed = String(value).trim();
  if (trimmed === 'Finance & Accounts' || trimmed === 'HR Management') {
    return trimmed;
  }
  return undefined;
}

export function normalizeLegacyLeadStatusToSalesforce(status?: string): LeadStatus {
  if (!status) return 'New Enquiry';
  if ((SALESFORCE_LEAD_STATUSES as string[]).includes(status)) {
    return status as LeadStatus;
  }
  switch (status) {
    case 'New':
    case 'Open - Not Contacted':
      return 'New Enquiry';
    case 'Contacted':
    case 'Counselling Scheduled':
    case 'Qualified':
    case 'Working - Contacted':
      return 'Counselling In Progress';
    case 'Demo Scheduled':
    case 'Demo Attended':
    case 'Demo Confirmed':
      return 'Demo Confirmed';
    case 'Converted':
    case 'Closed - Converted':
      return 'Converted';
    case 'Unqualified':
    case 'Closed - Not Converted':
    case 'Not Converted':
      return 'Not Converted';
    default:
      return 'New Enquiry';
  }
}

export function computeSalesforceLeadFields(
  lead: Partial<Lead> & Record<string, any>
): Partial<Lead> {
  const firstName = String(lead.FirstName ?? lead.firstName ?? '').trim();
  const lastName = String(lead.LastName ?? lead.lastName ?? '').trim();
  const fullName = `${firstName} ${lastName}`.trim() || String(lead.Name || 'Unnamed Lead');
  const status = normalizeLegacyLeadStatusToSalesforce(lead.Status || lead.status);
  const channelSource = (lead.Channel_Source__c || lead.source || 'Website') as ChannelLeadSource;
  const leadSource = normalizeLeadSource(lead.LeadSource, channelSource);
  const trainingType = normalizeLeadTrainingType(lead.Training_Type__c);
  const isConverted = status === 'Converted';
  const company = String(lead.Company || '').trim() || 'Individual Learner';

  return {
    FirstName: firstName,
    LastName: lastName,
    Name: fullName,
    Company: company,
    Status: status,
    LeadSource: leadSource,
    Channel_Source__c: channelSource,
    Training_Type__c: trainingType,
    IsConverted: isConverted,
    ConvertedDate:
      isConverted && !lead.ConvertedDate
        ? new Date().toISOString().substring(0, 10)
        : lead.ConvertedDate,
  };
}

export function computeSalesforceContactFields(
  contact: Partial<Contact> & Record<string, any>
): Partial<Contact> {
  const firstName = String(contact.FirstName ?? contact.firstName ?? '').trim();
  const lastName = String(contact.LastName ?? contact.lastName ?? '').trim();
  const fullName = `${firstName} ${lastName}`.trim() || String(contact.Name || 'Unnamed Contact');

  return {
    FirstName: firstName,
    LastName: lastName,
    Name: fullName,
  };
}

export function mapAccountCategoryToSalesforceType(
  category?: AccountCategory | string
): SalesforceAccountType {
  switch (category) {
    case 'Corporate Partner':
      return 'Customer - Direct';
    case 'College/University':
      return 'Channel Partner / Reseller';
    case 'Family/Individual':
      return 'Customer - Direct';
    default:
      return 'Prospect';
  }
}

export function mapAccountCategoryToIndustry(
  category?: AccountCategory | string
): SalesforceIndustry {
  switch (category) {
    case 'Corporate Partner':
      return 'Technology';
    case 'College/University':
    case 'Family/Individual':
    default:
      return 'Education';
  }
}

export function computeSalesforceAccountFields(
  account: Partial<Account> & Record<string, any>
): Partial<Account> {
  const legacyType = account.type as AccountCategory | undefined;
  const category = (account.Account_Category__c || legacyType || 'College/University') as AccountCategory;
  const sfType = (
    account.Type && (SALESFORCE_ACCOUNT_TYPES as string[]).includes(account.Type)
      ? account.Type
      : mapAccountCategoryToSalesforceType(category)
  ) as SalesforceAccountType;
  const industry = (account.Industry || mapAccountCategoryToIndustry(category)) as SalesforceIndustry;

  return {
    Name: account.Name || account.name || 'Untitled Account',
    Type: sfType,
    Industry: industry,
    Account_Category__c: category,
  };
}

export function normalizeCampaignStatusToSalesforce(status?: string): CampaignStatus {
  if (!status) return 'Planned';
  if ((SALESFORCE_CAMPAIGN_STATUSES as string[]).includes(status)) {
    return status as CampaignStatus;
  }
  switch (status) {
    case 'Planning':
      return 'Planned';
    case 'Active':
      return 'In Progress';
    case 'Completed':
      return 'Completed';
    case 'Aborted':
      return 'Aborted';
    default:
      return 'Planned';
  }
}

export function mapChannelTypeToSalesforceCampaignType(channel?: string): SalesforceCampaignType {
  switch (channel) {
    case 'Digital Ads':
      return 'Advertisement';
    case 'Social Media':
      return 'Banner Ads';
    case 'Email/WhatsApp':
      return 'Email';
    case 'College Seminar':
      return 'Conference';
    case 'Education Fair':
      return 'Trade Show';
    case 'Referral Drive':
      return 'Referral Program';
    default:
      return 'Other';
  }
}

export function computeSalesforceCampaignFields(
  campaign: Partial<Campaign> & Record<string, any>,
  statusChanged = false
): Partial<Campaign> {
  const status = normalizeCampaignStatusToSalesforce(campaign.Status || campaign.status);
  const channelType = (campaign.Channel_Type__c || campaign.type || 'Digital Ads') as ChannelCampaignType;
  const sfType = (
    campaign.Type && (SALESFORCE_CAMPAIGN_TYPES as string[]).includes(campaign.Type)
      ? campaign.Type
      : mapChannelTypeToSalesforceCampaignType(channelType)
  ) as SalesforceCampaignType;

  const isActive =
    statusChanged || campaign.IsActive === undefined ? status === 'In Progress' : Boolean(campaign.IsActive);

  return {
    Name: campaign.Name || campaign.name || 'Untitled Campaign',
    Status: status,
    Type: sfType,
    Channel_Type__c: channelType,
    IsActive: isActive,
  };
}

export function mapActivityChannelToTaskSubtype(channel?: ActivityChannel | string): TaskSubtype {
  switch (channel) {
    case 'Call':
      return 'Call';
    case 'Email':
      return 'Email';
    case 'WhatsApp':
      return 'ListEmail';
    case 'Meeting':
    case 'To-do':
    default:
      return 'Task';
  }
}

export function computeSalesforceTaskFields(
  task: Partial<Task> & Record<string, any>
): Partial<Task> {
  const status = (task.Status || task.status || 'Not Started') as TaskStatus;
  const priority = (task.Priority || task.priority || 'Normal') as TaskPriority;
  const channel = (task.Activity_Channel__c || task.type || 'Call') as ActivityChannel;
  const subtype = task.TaskSubtype || mapActivityChannelToTaskSubtype(channel);
  const relatedType = (task.Related_Object_Type__c || task.relatedObjectType || 'Lead') as Task['Related_Object_Type__c'];
  const relatedId = String(task.Related_Record_Id__c ?? task.relatedObjectId ?? task.WhoId ?? task.WhatId ?? '');
  const relatedName = String(task.Related_Record_Name__c ?? task.relatedObjectName ?? task.WhoName ?? task.WhatName ?? '');

  const isWhoObject = relatedType === 'Lead' || relatedType === 'Contact';

  return {
    Subject: task.Subject || task.subject || 'Follow-up Task',
    ActivityDate: task.ActivityDate || task.dueDate || new Date().toISOString().substring(0, 10),
    Status: status,
    Priority: priority,
    TaskSubtype: subtype,
    Activity_Channel__c: channel,
    IsClosed: status === 'Completed',
    IsHighPriority: priority === 'High',
    Related_Object_Type__c: relatedType,
    Related_Record_Id__c: relatedId,
    Related_Record_Name__c: relatedName,
    WhoId: task.WhoId ?? (isWhoObject ? relatedId : undefined),
    WhoName: task.WhoName ?? (isWhoObject ? relatedName : undefined),
    WhatId: task.WhatId ?? (!isWhoObject ? relatedId : undefined),
    WhatName: task.WhatName ?? (!isWhoObject ? relatedName : undefined),
  };
}

export function normalizeLegacyReferrer(raw: any): Referrer {
  return {
    id: raw.id,
    Name: raw.Name || raw.name || 'Unnamed Referrer',
    OwnerId: raw.OwnerId || raw.ownerId || 'usr-1',
    OwnerName: raw.OwnerName || raw.ownerName || 'Rajesh Sharma',
    Referrer_Type__c: raw.Referrer_Type__c || raw.type || 'Student',
    Phone__c: raw.Phone__c || raw.phone || '',
    Email__c: raw.Email__c || raw.email || '',
    Referral_Code__c: raw.Referral_Code__c || raw.code || '',
    Referral_Link__c: raw.Referral_Link__c || raw.referralLink || '',
    Bank_UPI_Details__c: raw.Bank_UPI_Details__c || raw.bankUpiDetails || '',
    Total_Referrals__c: Number(raw.Total_Referrals__c ?? raw.totalReferrals ?? 0),
    Total_Earned__c: Number(raw.Total_Earned__c ?? raw.totalEarned ?? 0),
    createdDate: raw.createdDate || new Date().toISOString().substring(0, 10),
    lastModifiedDate: raw.lastModifiedDate,
  };
}

export function normalizeLegacyCourse(raw: any): Course {
  return {
    id: raw.id,
    Name: raw.Name || raw.name || 'Untitled Course',
    OwnerId: raw.OwnerId || raw.ownerId || 'usr-1',
    OwnerName: raw.OwnerName || raw.ownerName || 'Rajesh Sharma',
    Category__c: raw.Category__c || raw.category || 'Data Analytics',
    Duration_Weeks__c: Number(raw.Duration_Weeks__c ?? raw.durationWeeks ?? 12),
    Training_Mode__c: raw.Training_Mode__c || raw.mode || 'Online',
    Course_Fee__c: Number(raw.Course_Fee__c ?? raw.fee ?? 0),
    Is_Active__c: raw.Is_Active__c ?? raw.active ?? true,
    Description__c: raw.Description__c ?? raw.description ?? '',
    createdDate: raw.createdDate,
    lastModifiedDate: raw.lastModifiedDate,
  };
}
