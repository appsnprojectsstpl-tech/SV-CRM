import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEAD_SOURCE_OPTIONS,
  LEAD_TRAINING_TYPES,
  SALESFORCE_LEAD_STATUSES,
  computeSalesforceAccountFields,
  computeSalesforceCampaignFields,
  computeSalesforceContactFields,
  computeSalesforceLeadFields,
  computeSalesforceTaskFields,
  normalizeLeadSource,
  normalizeLeadTrainingType,
  normalizeLegacyLeadStatusToSalesforce,
} from './salesforceMappings';
import { OBJECT_SCHEMAS } from './objectSchemas';

test('Lead mapping normalizes legacy statuses, maps institute Lead Sources, restricts Training Type, and computes IsConverted', () => {
  assert.deepEqual(SALESFORCE_LEAD_STATUSES, [
    'New Enquiry',
    'Counselling In Progress',
    'Demo Confirmed',
    'Converted',
    'Not Converted',
  ]);
  assert.equal(normalizeLegacyLeadStatusToSalesforce('New'), 'New Enquiry');
  assert.equal(normalizeLegacyLeadStatusToSalesforce('Open - Not Contacted'), 'New Enquiry');
  assert.equal(normalizeLegacyLeadStatusToSalesforce('Counselling Scheduled'), 'Counselling In Progress');
  assert.equal(normalizeLegacyLeadStatusToSalesforce('Working - Contacted'), 'Counselling In Progress');
  assert.equal(normalizeLegacyLeadStatusToSalesforce('Demo Confirmed'), 'Demo Confirmed');
  assert.equal(normalizeLegacyLeadStatusToSalesforce('Demo Scheduled'), 'Demo Confirmed');
  assert.equal(normalizeLegacyLeadStatusToSalesforce('Converted'), 'Converted');
  assert.equal(normalizeLegacyLeadStatusToSalesforce('Closed - Converted'), 'Converted');
  assert.equal(normalizeLegacyLeadStatusToSalesforce('Unqualified'), 'Not Converted');
  assert.equal(normalizeLegacyLeadStatusToSalesforce('Closed - Not Converted'), 'Not Converted');

  // Lead Source removes Purchased List and maps cleanly to institute channels
  assert.deepEqual(LEAD_SOURCE_OPTIONS, [
    'Website / Digital',
    'WhatsApp / Social',
    'Phone / Walk-in',
    'Referral',
    'Campus / Event',
    'Other',
  ]);
  assert.equal(LEAD_SOURCE_OPTIONS.includes('Purchased List' as any), false);
  assert.equal(normalizeLeadSource('Purchased List'), 'Other');
  assert.equal(normalizeLeadSource('Web'), 'Website / Digital');
  assert.equal(normalizeLeadSource('Partner Referral'), 'Referral');
  assert.equal(normalizeLeadSource('Phone Inquiry'), 'Phone / Walk-in');
  assert.equal(normalizeLeadSource(undefined, 'WhatsApp'), 'WhatsApp / Social');
  assert.equal(normalizeLeadSource('Campus / Event'), 'Campus / Event');

  // Training Type keeps ONLY Finance & Accounts and HR Management
  assert.deepEqual(LEAD_TRAINING_TYPES, ['Finance & Accounts', 'HR Management']);
  assert.equal(normalizeLeadTrainingType('Finance & Accounts'), 'Finance & Accounts');
  assert.equal(normalizeLeadTrainingType('HR Management'), 'HR Management');
  assert.equal(normalizeLeadTrainingType('Data Analytics'), undefined);
  assert.equal(normalizeLeadTrainingType('Digital Marketing'), undefined);
  assert.equal(normalizeLeadTrainingType('Software & Tech'), undefined);
  assert.equal(normalizeLeadTrainingType('Leadership'), undefined);

  const computed = computeSalesforceLeadFields({
    firstName: 'Rohan',
    lastName: 'Kapoor',
    status: 'Closed - Converted',
    source: 'Google Ads',
    Training_Type__c: 'Finance & Accounts',
  });
  assert.equal(computed.Name, 'Rohan Kapoor');
  assert.equal(computed.Status, 'Converted');
  assert.equal(computed.LeadSource, 'Website / Digital');
  assert.equal(computed.Channel_Source__c, 'Google Ads');
  assert.equal(computed.Training_Type__c, 'Finance & Accounts');
  assert.equal(computed.IsConverted, true);
  assert.ok(computed.ConvertedDate);
});

test('Lead Object Schema enforces approved picklists and removes Industry column', () => {
  const leadSchema = OBJECT_SCHEMAS.Lead;
  assert.equal(
    leadSchema.fields.some(f => f.apiName === 'Industry'),
    false,
    'Industry field must be removed from Lead schema'
  );
  assert.equal(
    leadSchema.sections.some(sec => sec.fields.includes('Industry')),
    false,
    'Industry must not appear in any Lead page layout section'
  );
  assert.deepEqual(
    leadSchema.fields.find(f => f.apiName === 'Status')?.picklistOptions,
    ['New Enquiry', 'Counselling In Progress', 'Demo Confirmed', 'Converted', 'Not Converted']
  );
  assert.deepEqual(
    leadSchema.fields.find(f => f.apiName === 'LeadSource')?.picklistOptions,
    ['Website / Digital', 'WhatsApp / Social', 'Phone / Walk-in', 'Referral', 'Campus / Event', 'Other']
  );
  assert.deepEqual(
    leadSchema.fields.find(f => f.apiName === 'Training_Type__c')?.picklistOptions,
    ['Finance & Accounts', 'HR Management']
  );
});

test('Account mapping converts legacy education categories into Salesforce Account Type and Industry', () => {
  const college = computeSalesforceAccountFields({
    name: 'St. Xavier College',
    type: 'College/University',
  });
  assert.equal(college.Name, 'St. Xavier College');
  assert.equal(college.Account_Category__c, 'College/University');
  assert.equal(college.Type, 'Channel Partner / Reseller');
  assert.equal(college.Industry, 'Education');

  const corporate = computeSalesforceAccountFields({
    name: 'Infosys BPM',
    type: 'Corporate Partner',
  });
  assert.equal(corporate.Type, 'Customer - Direct');
  assert.equal(corporate.Industry, 'Technology');
});

test('Contact mapping computes full Name cleanly', () => {
  const contact = computeSalesforceContactFields({
    firstName: 'Kavya',
    lastName: 'Ramanathan',
  });
  assert.equal(contact.Name, 'Kavya Ramanathan');
});

test('Campaign mapping converts legacy status/type to standard Salesforce Status, Type, and IsActive', () => {
  const activeCamp = computeSalesforceCampaignFields(
    {
      name: 'Q4 Blitz',
      status: 'Active',
      type: 'Digital Ads',
    },
    true
  );
  assert.equal(activeCamp.Status, 'In Progress');
  assert.equal(activeCamp.Type, 'Advertisement');
  assert.equal(activeCamp.Channel_Type__c, 'Digital Ads');
  assert.equal(activeCamp.IsActive, true);

  const completedCamp = computeSalesforceCampaignFields(
    {
      name: 'HR Conclave',
      status: 'Completed',
      type: 'Education Fair',
    },
    true
  );
  assert.equal(completedCamp.Status, 'Completed');
  assert.equal(completedCamp.Type, 'Trade Show');
  assert.equal(completedCamp.IsActive, false);
});

test('Task mapping derives IsClosed, IsHighPriority, TaskSubtype, and WhoId/WhatId', () => {
  const leadTask = computeSalesforceTaskFields({
    subject: 'Call Rohan',
    type: 'Call',
    status: 'Completed',
    priority: 'High',
    relatedObjectType: 'Lead',
    relatedObjectId: 'ld-101',
    relatedObjectName: 'Rohan Kapoor',
  });
  assert.equal(leadTask.TaskSubtype, 'Call');
  assert.equal(leadTask.IsClosed, true);
  assert.equal(leadTask.IsHighPriority, true);
  assert.equal(leadTask.WhoId, 'ld-101');
  assert.equal(leadTask.WhatId, undefined);

  const oppTask = computeSalesforceTaskFields({
    subject: 'Send Proposal',
    type: 'Email',
    status: 'Not Started',
    priority: 'Normal',
    relatedObjectType: 'Opportunity',
    relatedObjectId: 'opp-1',
    relatedObjectName: 'Aarav Opp',
  });
  assert.equal(oppTask.TaskSubtype, 'Email');
  assert.equal(oppTask.IsClosed, false);
  assert.equal(oppTask.IsHighPriority, false);
  assert.equal(oppTask.WhatId, 'opp-1');
  assert.equal(oppTask.WhoId, undefined);
});
