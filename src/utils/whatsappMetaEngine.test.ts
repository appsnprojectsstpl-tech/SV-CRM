import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMobileE164,
  resolveMetaCampaignAttribution,
  computeWhatsAppWindowStatus,
  findDuplicateLeadGroups,
  computeCampaignWhatsAppFunnel,
  computeMetaWhatsAppDashboardMetrics,
} from './whatsappMetaEngine';
import { Campaign, Lead, Opportunity, User, WhatsAppMessage } from '../types/crm';

const SAMPLE_CAMPAIGNS: Campaign[] = [
  {
    id: 'cmp-fb',
    Name: 'Q4 Facebook CTWA — SAP FICO',
    IsActive: true,
    Type: 'Advertisement',
    Status: 'In Progress',
    StartDate: '2026-10-01',
    EndDate: '2026-12-31',
    BudgetedCost: 150000,
    ActualCost: 40000,
    NumberOfLeads: 0,
    NumberOfConvertedLeads: 0,
    Enrolments_Count__c: 0,
    Channel_Type__c: 'Digital Ads',
    OwnerId: 'usr-2',
    createdDate: '2026-10-01T00:00:00Z',
    Meta_Campaign_Id__c: '120214590001',
    Meta_Ad_Ids__c: '2385910001001, 2385910001099',
    Source_Platform__c: 'Facebook',
    Meta_Ad_Spend__c: 40000,
  },
  {
    id: 'cmp-ig',
    Name: 'Q4 Instagram CTWA — Data Analytics',
    IsActive: true,
    Type: 'Advertisement',
    Status: 'In Progress',
    StartDate: '2026-10-01',
    EndDate: '2026-12-31',
    BudgetedCost: 100000,
    ActualCost: 0,
    NumberOfLeads: 0,
    NumberOfConvertedLeads: 0,
    Enrolments_Count__c: 0,
    Channel_Type__c: 'Social Media',
    OwnerId: 'usr-2',
    createdDate: '2026-10-01T00:00:00Z',
    Meta_Campaign_Id__c: '120214590002',
    Meta_Ad_Ids__c: '2385910002002',
    Source_Platform__c: 'Instagram',
  },
];

test('normalizeMobileE164 canonicalizes Indian and international phone formats identically', () => {
  assert.equal(normalizeMobileE164('9876543210'), '+919876543210');
  assert.equal(normalizeMobileE164('09876543210'), '+919876543210');
  assert.equal(normalizeMobileE164('+91 98765-43210'), '+919876543210');
  assert.equal(normalizeMobileE164('919876543210'), '+919876543210');
  assert.equal(normalizeMobileE164('+1 (415) 555-0199'), '+14155550199');
});

test('resolveMetaCampaignAttribution matches exact Meta Ad/Campaign IDs and never fabricates unknown attribution', () => {
  const fbMatch = resolveMetaCampaignAttribution(
    { sourceId: '2385910001001', sourcePlatform: 'Facebook', headline: 'SAP FICO Live' },
    SAMPLE_CAMPAIGNS
  );
  assert.equal(fbMatch.attributionStatus, 'Meta Attributed');
  assert.equal(fbMatch.matchedCampaign?.id, 'cmp-fb');
  assert.equal(fbMatch.channelSource, 'Facebook');

  const organic = resolveMetaCampaignAttribution(undefined, SAMPLE_CAMPAIGNS);
  assert.equal(organic.attributionStatus, 'WhatsApp – Organic');
  assert.equal(organic.matchedCampaign, undefined);
  assert.equal(organic.sourceType, 'Organic WhatsApp');

  const unknown = resolveMetaCampaignAttribution(
    { sourceId: '77777777777', sourcePlatform: 'Instagram', headline: 'Unmapped Reel' },
    SAMPLE_CAMPAIGNS
  );
  assert.equal(unknown.attributionStatus, 'WhatsApp – Unknown Campaign');
  assert.equal(unknown.matchedCampaign, undefined);
  assert.equal(unknown.channelSource, 'Instagram');
});

test('computeWhatsAppWindowStatus enforces 72h CTWA, 24h service, and template requirement when expired', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  const ctwaOpen = computeWhatsAppWindowStatus('2026-12-15T12:00:00Z', 'CTWA_72H', now);
  assert.equal(ctwaOpen.isOpen, true);
  assert.equal(ctwaOpen.requiresTemplate, false);
  assert.match(ctwaOpen.windowLabel, /72h/);

  const expired = computeWhatsAppWindowStatus('2026-12-12T10:00:00Z', 'SERVICE_24H', now);
  assert.equal(expired.isOpen, false);
  assert.equal(expired.requiresTemplate, true);
});

test('findDuplicateLeadGroups detects normalized mobile duplicates across varied formatting', () => {
  const baseLead: Lead = {
    id: 'ld-1',
    FirstName: 'Aarav',
    LastName: 'Mehta',
    Name: 'Aarav Mehta',
    Company: 'Individual Learner',
    Phone: '+91 98765 43210',
    Email: 'aarav@example.com',
    City: 'Mumbai',
    LeadSource: 'WhatsApp / Social',
    Status: 'New Enquiry',
    Rating: 'Hot',
    IsConverted: false,
    OwnerId: 'usr-3',
    Channel_Source__c: 'Facebook',
    Qualification__c: 'B.Com / M.Com',
    Years_of_Experience__c: 2,
    Preferred_Mode__c: 'Online',
    WhatsApp_Opt_In__c: true,
    Email_Opt_In__c: true,
    Last_Activity_Date__c: '2026-12-10',
    createdDate: '2026-12-10T10:00:00Z',
    createdBy: 'usr-1',
    lastModifiedBy: 'usr-1',
    lastModifiedDate: '2026-12-10T10:00:00Z',
  };

  const dupLead: Lead = {
    ...baseLead,
    id: 'ld-2',
    Phone: '9876543210',
    Email: 'aarav.alt@example.com',
    createdDate: '2026-12-11T10:00:00Z',
  };

  const groups = findDuplicateLeadGroups([baseLead, dupLead]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].normalizedKey, '+919876543210');
  assert.equal(groups[0].leads.length, 2);
});

test('computeCampaignWhatsAppFunnel and DashboardMetrics compute accurate funnel and conditional CPL', () => {
  const leads: Lead[] = [
    {
      id: 'ld-wa-1',
      FirstName: 'Rohan',
      LastName: 'Desai',
      Name: 'Rohan Desai',
      Company: 'Individual Learner',
      Phone: '+91 98765 11111',
      Normalized_Phone__c: '+919876511111',
      Email: 'rohan@example.com',
      City: 'Pune',
      LeadSource: 'WhatsApp / Social',
      Status: 'Converted',
      Rating: 'Hot',
      IsConverted: true,
      ConvertedOpportunityId: 'opp-wa-1',
      OwnerId: 'usr-3',
      OwnerName: 'Neha Kulkarni',
      Campaign__c: 'cmp-fb',
      CampaignName__c: 'Q4 Facebook CTWA — SAP FICO',
      Channel_Source__c: 'Facebook',
      Source_Type__c: 'Click-to-WhatsApp',
      Attribution_Status__c: 'Meta Attributed',
      Meta_Ad_Id__c: '2385910001001',
      Meta_Ad_Headline__c: 'SAP FICO Live',
      Qualification__c: 'B.Com / M.Com',
      Years_of_Experience__c: 2,
      Preferred_Mode__c: 'Online',
      WhatsApp_Opt_In__c: true,
      Email_Opt_In__c: true,
      Duplicate_Enquiry_Count__c: 1,
      Assigned_At__c: '2026-12-10T10:00:00Z',
      First_Response_At__c: '2026-12-10T10:08:00Z',
      Last_Activity_Date__c: '2026-12-10',
      createdDate: '2026-12-10T10:00:00Z',
      createdBy: 'usr-1',
      lastModifiedBy: 'usr-1',
      lastModifiedDate: '2026-12-10T10:08:00Z',
    },
    {
      id: 'ld-wa-2',
      FirstName: 'Sonal',
      LastName: 'Patel',
      Name: 'Sonal Patel',
      Company: 'Individual Learner',
      Phone: '+91 98765 22222',
      Normalized_Phone__c: '+919876522222',
      Email: 'sonal@example.com',
      City: 'Mumbai',
      LeadSource: 'WhatsApp / Social',
      Status: 'Counselling In Progress',
      Rating: 'Warm',
      IsConverted: false,
      OwnerId: 'usr-3',
      OwnerName: 'Neha Kulkarni',
      Campaign__c: 'cmp-ig',
      CampaignName__c: 'Q4 Instagram CTWA — Data Analytics',
      Channel_Source__c: 'Instagram',
      Source_Type__c: 'Click-to-WhatsApp',
      Attribution_Status__c: 'Meta Attributed',
      Meta_Ad_Id__c: '2385910002002',
      Qualification__c: 'B.Tech / B.E',
      Years_of_Experience__c: 1,
      Preferred_Mode__c: 'Hybrid',
      WhatsApp_Opt_In__c: true,
      Email_Opt_In__c: true,
      Assigned_At__c: '2026-12-11T10:00:00Z',
      First_Response_At__c: '2026-12-11T10:12:00Z',
      Last_Activity_Date__c: '2026-12-11',
      createdDate: '2026-12-11T10:00:00Z',
      createdBy: 'usr-1',
      lastModifiedBy: 'usr-1',
      lastModifiedDate: '2026-12-11T10:12:00Z',
    },
  ];

  const opps: Opportunity[] = [
    {
      id: 'opp-wa-1',
      Name: 'Rohan Desai — SAP FICO',
      AccountId: 'acc-1',
      Amount: 85000,
      CloseDate: '2026-12-12',
      StageName: 'Closed Won',
      Probability: 100,
      ForecastCategoryName: 'Closed',
      CampaignId: 'cmp-fb',
      IsClosed: true,
      IsWon: true,
      OwnerId: 'usr-4',
      createdDate: '2026-12-10T12:00:00Z',
      lastModifiedDate: '2026-12-12T12:00:00Z',
    },
  ];

  const msgs: WhatsAppMessage[] = [];
  const users: User[] = [];

  const fbFunnel = computeCampaignWhatsAppFunnel(SAMPLE_CAMPAIGNS[0], leads, opps, msgs);
  assert.equal(fbFunnel.totalUniqueLeads, 1);
  assert.equal(fbFunnel.duplicateEnquiries, 1);
  assert.equal(fbFunnel.totalWhatsAppEnquiries, 2);
  assert.equal(fbFunnel.businessWonCount, 1);
  assert.equal(fbFunnel.businessWonRevenueINR, 85000);
  assert.equal(fbFunnel.costPerLeadINR, 40000);

  // Instagram campaign has 0 spend -> CPL must remain null (never invent ₹0 CPL!)
  const igFunnel = computeCampaignWhatsAppFunnel(SAMPLE_CAMPAIGNS[1], leads, opps, msgs);
  assert.equal(igFunnel.costPerLeadINR, null);

  const dash = computeMetaWhatsAppDashboardMetrics(leads, SAMPLE_CAMPAIGNS, opps, msgs, users);
  assert.equal(dash.facebookEnquiries, 2);
  assert.equal(dash.instagramEnquiries, 1);
  assert.equal(dash.totalWhatsAppEnquiries, 3);
  assert.equal(dash.avgResponseTimeMinutes, 10);
  assert.equal(dash.totalRevenueINR, 85000);
  assert.equal(dash.blendedCplINR, 40000);
});
