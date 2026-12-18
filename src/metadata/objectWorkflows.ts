/**
 * SV CRM - Standard Salesforce Multi-Object Workflow & Lifecycle Blueprint Engine
 * Defines stage paths, SLAs, field requirements, next-step transitions, and automated actions
 * across all 8 CRM objects: Lead, Opportunity, Contact, Account, Campaign, Referrer, Course, and Task.
 */

import { DEFAULT_LEAD_STAGE_SPECS } from './leadFlow';
import { STAGE_METADATA_MAP } from './opportunityMapping';
import { OpportunityStage } from '../types/crm';

export interface ObjectStageSpec {
  stageValue: string;
  stepOrder: number;
  label: string;
  slaTarget: string;
  guidance: string;
  keyFields: string[];
  automatedActions: string[];
  isTerminal?: boolean;
  isLost?: boolean;
  isWon?: boolean;
}

export interface ObjectWorkflowBlueprint {
  objectKey: string;
  objectLabel: string;
  objectPluralLabel: string;
  stageField: string;
  summary: string;
  assignmentStrategy: string;
  entryTrigger: string;
  exitOutcome: string;
  stages: ObjectStageSpec[];
}

export const OPPORTUNITY_STAGE_SPECS: ObjectStageSpec[] = [
  {
    stageValue: 'Joined Demo',
    stepOrder: 1,
    label: 'Joined Demo (20%)',
    slaTarget: '24 hrs post-demo follow-up',
    guidance:
      'Candidate attended the live faculty demo session and converted from Lead. Confirm preferred batch timing, course track, and share program syllabus.',
    keyFields: ['AccountName', 'PrimaryContactName__c', 'CourseName__c', 'LeadSource'],
    automatedActions: [
      'Set Probability = 20% and Forecast Category = Pipeline',
      'Stamp NextStep = "Share Official Admission Offer & Fee Quote"',
    ],
  },
  {
    stageValue: 'Fee Quote Shared',
    stepOrder: 2,
    label: 'Fee Quote Shared (50%)',
    slaTarget: '48 hrs quote follow-up',
    guidance:
      'Official course fee breakdown, scholarship options, and EMI / instalment plans have been dispatched via Email and WhatsApp. Follow up with candidate or sponsor.',
    keyFields: ['Amount', 'ExpectedRevenue', 'CloseDate', 'NextStep'],
    automatedActions: [
      'Elevate Probability = 50% and Forecast Category = Best Case',
      'Auto-create Task: "Follow up on Admission Offer & Fee Quote" (+2 days)',
    ],
  },
  {
    stageValue: 'Fee Negotiation / EMI Review',
    stepOrder: 3,
    label: 'Fee Negotiation / EMI Review (80%)',
    slaTarget: '48 hrs closing window',
    guidance:
      'Finalize approved discount or EMI sanction, align with parent/corporate sponsor, confirm seat reservation, and collect registration fee payment link confirmation.',
    keyFields: ['Amount', 'CloseDate', 'Probability', 'NextStep'],
    automatedActions: [
      'Elevate Probability = 80% and Forecast Category = Commit',
      'Auto-create High-Priority Task: "Collect Registration Fee & Seat Confirmation" (+1 day)',
    ],
  },
  {
    stageValue: 'On Hold / Next Batch',
    stepOrder: 4,
    label: 'On Hold / Next Batch (25%)',
    slaTarget: 'Paused / Next Batch Follow-Up',
    guidance:
      'Student needs additional time (salary credit, semester exams, or relocation) before joining the batch. Keep Opportunity open for next batch intake follow-up.',
    keyFields: ['CloseDate', 'NextStep', 'Description', 'OwnerName'],
    automatedActions: [
      'Set Probability = 25%, Forecast Category = Pipeline, IsClosed = false',
      'Stamp NextStep = "Follow up for next batch intake & clear enrollment blocker"',
    ],
  },
  {
    stageValue: 'Closed Won',
    stepOrder: 5,
    label: 'Closed Won (100% — Enrolled)',
    slaTarget: 'Batch Fee Paid & Enrolled',
    guidance:
      'Student paid fee & joined batch! Admin/Super Admin verifies fee receipt, triggers LMS & batch onboarding task, updates Campaign ROI, and approves Referrer reward.',
    keyFields: ['Amount', 'CloseDate', 'CampaignName', 'ReferrerName__c'],
    automatedActions: [
      'Set Probability = 100%, Forecast Category = Closed, IsClosed = true, IsWon = true',
      'Create "Student Onboarding & Batch Allocation" Task & promote Account Type to Customer - Direct',
      'Increment Campaign Enrolments Count & auto-approve linked Referrer reward',
    ],
    isTerminal: true,
    isWon: true,
  },
  {
    stageValue: 'Closed Lost',
    stepOrder: 6,
    label: 'Closed Lost (0% — Dropped)',
    slaTarget: 'Dropped / Not Joined',
    guidance:
      'Student did not join the batch. Record mandatory Loss Reason (High Fee, Joined Competitor, Deferred to Next Batch, Unresponsive / No Show, etc.) for pipeline diagnostics.',
    keyFields: ['Loss_Reason__c', 'CloseDate', 'Description'],
    automatedActions: [
      'Set Probability = 0%, Forecast Category = Omitted, IsClosed = true, IsWon = false',
      'Require Loss_Reason__c and auto-close remaining open Opportunity Tasks',
    ],
    isTerminal: true,
    isLost: true,
  },
];

export const ACCOUNT_STAGE_SPECS: ObjectStageSpec[] = [
  {
    stageValue: 'Prospect',
    stepOrder: 1,
    label: 'Prospect',
    slaTarget: 'Initial Institution / Family Profile',
    guidance:
      'Capture corporate partner, college/university, or individual family details, primary billing city, and decision-maker contacts.',
    keyFields: ['Name', 'Account_Category__c', 'Industry', 'BillingCity', 'Phone'],
    automatedActions: [
      'Auto-derive Industry from Account Category (College/University -> Education, Corporate -> Technology)',
      'Create "Account Discovery & Stakeholder Mapping" Task on creation',
    ],
  },
  {
    stageValue: 'Customer - Direct',
    stepOrder: 2,
    label: 'Customer - Direct',
    slaTarget: 'Active Enrolled Customer',
    guidance:
      'Active paying learner family or corporate client with one or more enrolled Opportunities. Maintain ongoing retention & upsell check-ins.',
    keyFields: ['Name', 'Phone', 'Email__c', 'AnnualRevenue', 'OwnerName'],
    automatedActions: [
      'Auto-promoted when a child Opportunity reaches Closed Won',
      'Create "Customer Onboarding & Batch Welcome Check-In" Task',
    ],
  },
  {
    stageValue: 'Channel Partner / Reseller',
    stepOrder: 3,
    label: 'Channel Partner / Reseller',
    slaTarget: 'Academic / Placement Partner',
    guidance:
      'College MoU partner, campus placement cell, or referral partner feeding regular student cohorts into SV programs.',
    keyFields: ['Name', 'Account_Category__c', 'Website', 'Phone', 'OwnerName'],
    automatedActions: [
      'Create "Quarterly Campus / Partner MoU Review" Task (+7 days)',
      'Track partner-referred Contacts and Opportunities under Related Lists',
    ],
  },
  {
    stageValue: 'Technology Partner',
    stepOrder: 4,
    label: 'Technology Partner',
    slaTarget: 'Strategic Ecosystem Partner',
    guidance:
      'Hiring partner, certification body, or LMS/cloud ecosystem partner collaborating on capstones and hiring drives.',
    keyFields: ['Name', 'Industry', 'Website', 'OwnerName'],
    automatedActions: [
      'Log strategic partnership alignment in Audit Trail',
    ],
  },
];

export const CONTACT_STAGE_SPECS: ObjectStageSpec[] = [
  {
    stageValue: 'Student',
    stepOrder: 1,
    label: 'Student / Learner',
    slaTarget: '24 hrs welcome & orientation',
    guidance:
      'Primary learner profile created via Lead Conversion or direct intake. Confirm WhatsApp number, email, and enrolled course batch.',
    keyFields: ['Name', 'AccountName', 'Phone', 'Email', 'Course_Interested__c'],
    automatedActions: [
      'Auto-compute full Name (FirstName + LastName) and link to parent Account',
      'Create "Learner Orientation & LMS Portal Verification" Task',
    ],
  },
  {
    stageValue: 'Parent',
    stepOrder: 2,
    label: 'Parent / Sponsor',
    slaTarget: 'Fee & scholarship alignment',
    guidance:
      'Financial sponsor or parent co-decision maker linked to the learner’s Family Account.',
    keyFields: ['Name', 'AccountName', 'Phone', 'Email'],
    automatedActions: [
      'Link to Family Account for consolidated fee & installment communication',
    ],
  },
  {
    stageValue: 'Corporate HR',
    stepOrder: 3,
    label: 'Corporate HR / L&D',
    slaTarget: 'B2B training & placement point of contact',
    guidance:
      'HR manager or L&D leader sponsoring corporate upskilling batches or hiring SV graduates.',
    keyFields: ['Name', 'AccountName', 'Title', 'Department', 'Email'],
    automatedActions: [
      'Create "Corporate L&D / Hiring Requirement Sync" follow-up Task',
    ],
  },
  {
    stageValue: 'College Representative',
    stepOrder: 4,
    label: 'College Representative',
    slaTarget: 'Campus seminar & MoU coordinator',
    guidance:
      'Dean, HOD, or Training & Placement Officer coordinating campus seminars and student workshops.',
    keyFields: ['Name', 'AccountName', 'Title', 'Phone', 'MailingCity'],
    automatedActions: [
      'Create "Campus Seminar & Batch Coordination" Task',
    ],
  },
];

export const CAMPAIGN_STAGE_SPECS: ObjectStageSpec[] = [
  {
    stageValue: 'Planned',
    stepOrder: 1,
    label: 'Planned',
    slaTarget: 'Pre-launch setup',
    guidance:
      'Define campaign budget (INR), target channel (Digital Ads, Webinar, College Seminar, Referral Drive), UTM parameters, and launch dates.',
    keyFields: ['Name', 'Type', 'Channel_Type__c', 'BudgetedCost', 'StartDate', 'EndDate'],
    automatedActions: [
      'Set IsActive = false until campaign moves to In Progress',
      'Map Channel_Type__c to standard Salesforce Campaign Type',
    ],
  },
  {
    stageValue: 'In Progress',
    stepOrder: 2,
    label: 'In Progress (Active)',
    slaTarget: 'Live lead capture & attribution',
    guidance:
      'Campaign is live! Incoming Leads with matching Campaign__c automatically increment Leads in Campaign and track cost-per-lead.',
    keyFields: ['IsActive', 'ActualCost', 'NumberOfLeads', 'NumberOfConvertedLeads', 'Enrolments_Count__c'],
    automatedActions: [
      'Automatically set IsActive = true',
      'Create "Campaign Launch QA & UTM Tracking Verification" Task',
    ],
  },
  {
    stageValue: 'Completed',
    stepOrder: 3,
    label: 'Completed',
    slaTarget: 'Final ROI & cost-per-enrolment review',
    guidance:
      'Campaign concluded. Review total Leads generated, Converted Leads, Enrolments Count, and Actual Cost vs. Budgeted Cost.',
    keyFields: ['BudgetedCost', 'ActualCost', 'NumberOfLeads', 'NumberOfConvertedLeads', 'Enrolments_Count__c'],
    automatedActions: [
      'Automatically set IsActive = false',
      'Create "Campaign Post-Mortem & Marketing ROI Audit" Task',
    ],
    isTerminal: true,
    isWon: true,
  },
  {
    stageValue: 'Aborted',
    stepOrder: 4,
    label: 'Aborted',
    slaTarget: 'Paused / Cancelled',
    guidance:
      'Campaign halted prior to completion. Document reason in Description and reallocate remaining budget.',
    keyFields: ['ActualCost', 'Description'],
    automatedActions: [
      'Automatically set IsActive = false and close open Campaign Tasks',
    ],
    isTerminal: true,
    isLost: true,
  },
];

export const REFERRER_STAGE_SPECS: ObjectStageSpec[] = [
  {
    stageValue: 'Student',
    stepOrder: 1,
    label: 'Student Referrer',
    slaTarget: '₹5,000 – ₹8,000 per enrolled referral',
    guidance:
      'Current SV learner referring classmates or peers using their unique Referral_Code__c.',
    keyFields: ['Name', 'Referral_Code__c', 'Phone__c', 'Total_Referrals__c', 'Total_Earned__c'],
    automatedActions: [
      'Auto-generate unique Referral_Code__c and shareable Referral_Link__c on creation',
      'Track pending & approved payouts in Referrals related list',
    ],
  },
  {
    stageValue: 'Alumni',
    stepOrder: 2,
    label: 'Alumni Ambassador',
    slaTarget: '₹8,000 – ₹10,000 per enrolled referral',
    guidance:
      'Graduated SV alumni referring colleagues from their workplace or professional network.',
    keyFields: ['Name', 'Referral_Code__c', 'Bank_UPI_Details__c', 'Total_Referrals__c', 'Total_Earned__c'],
    automatedActions: [
      'Auto-approve Referral reward when referred Opportunity reaches Closed Won',
      'Update Total_Referrals__c and Total_Earned__c (INR)',
    ],
  },
  {
    stageValue: 'Staff',
    stepOrder: 3,
    label: 'Staff / Faculty',
    slaTarget: 'Internal referral attribution',
    guidance:
      'Faculty member or internal staff referring prospective learners to SV programs.',
    keyFields: ['Name', 'Referral_Code__c', 'Email__c', 'Total_Referrals__c'],
    automatedActions: [
      'Attribute Lead & Opportunity source to Partner Referral',
    ],
  },
  {
    stageValue: 'Partner',
    stepOrder: 4,
    label: 'External Channel Partner',
    slaTarget: 'Partner commission payout',
    guidance:
      'External educational consultant, career coach, or training partner referring candidates under revenue-share terms.',
    keyFields: ['Name', 'Referral_Code__c', 'Bank_UPI_Details__c', 'Total_Referrals__c', 'Total_Earned__c'],
    automatedActions: [
      'Generate partner payout audit log on reward approval',
    ],
  },
];

export const COURSE_STAGE_SPECS: ObjectStageSpec[] = [
  {
    stageValue: 'Online',
    stepOrder: 1,
    label: 'Online Live Cohort',
    slaTarget: 'National live virtual batches',
    guidance:
      'Live instructor-led online delivery accessible pan-India with weekend and weekday evening batch slots.',
    keyFields: ['Name', 'Category__c', 'Duration_Weeks__c', 'Course_Fee__c', 'Is_Active__c'],
    automatedActions: [
      'Available in Lead & Opportunity Course lookup when Is_Active__c = true',
    ],
  },
  {
    stageValue: 'Classroom',
    stepOrder: 2,
    label: 'Classroom Intensive',
    slaTarget: 'In-person metro center batches',
    guidance:
      'Hands-on classroom instruction at SV training centers (Mumbai, Bengaluru, Pune, Delhi NCR).',
    keyFields: ['Name', 'Category__c', 'Duration_Weeks__c', 'Course_Fee__c', 'Is_Active__c'],
    automatedActions: [
      'Matches Classroom-preferred Leads during counselling',
    ],
  },
  {
    stageValue: 'Hybrid',
    stepOrder: 3,
    label: 'Hybrid (Online + Capstone Lab)',
    slaTarget: 'Blended online + weekend immersion',
    guidance:
      'Combines live online weekday sessions with in-person weekend capstone labs and placement bootcamps.',
    keyFields: ['Name', 'Category__c', 'Duration_Weeks__c', 'Course_Fee__c', 'Is_Active__c'],
    automatedActions: [
      'Syncs standard Course_Fee__c as default Opportunity Amount suggestion',
    ],
  },
];

export const TASK_STAGE_SPECS: ObjectStageSpec[] = [
  {
    stageValue: 'Not Started',
    stepOrder: 1,
    label: 'Not Started',
    slaTarget: 'Due on ActivityDate',
    guidance:
      'Task is queued for the assigned counsellor or manager. Prioritize High-priority and Today/Overdue items first.',
    keyFields: ['Subject', 'ActivityDate', 'Priority', 'Activity_Channel__c', 'Related_Record_Name__c'],
    automatedActions: [
      'Set IsClosed = false; derive IsHighPriority = true when Priority = High',
      'Map Activity_Channel__c to standard Salesforce TaskSubtype (Call, Email, Task, ListEmail)',
    ],
  },
  {
    stageValue: 'In Progress',
    stepOrder: 2,
    label: 'In Progress',
    slaTarget: 'Active outreach underway',
    guidance:
      'Counsellor has initiated contact or started preparing the deliverable (e.g., custom fee quote or syllabus deck).',
    keyFields: ['Subject', 'ActivityDate', 'Priority', 'Description'],
    automatedActions: [
      'Touch parent record Last_Activity_Date__c timestamp',
    ],
  },
  {
    stageValue: 'Waiting on someone else',
    stepOrder: 3,
    label: 'Waiting on Someone Else',
    slaTarget: 'Blocked on candidate / finance',
    guidance:
      'Awaiting candidate documents, parent confirmation, or loan/scholarship approval.',
    keyFields: ['Subject', 'ActivityDate', 'Description'],
    automatedActions: [
      'Keep task open in Upcoming & Overdue queue with clear blocker notes',
    ],
  },
  {
    stageValue: 'Deferred',
    stepOrder: 4,
    label: 'Deferred',
    slaTarget: 'Rescheduled for future batch',
    guidance:
      'Candidate requested follow-up for next month or upcoming intake cycle. Update ActivityDate accordingly.',
    keyFields: ['Subject', 'ActivityDate', 'Description'],
    automatedActions: [
      'Retain attribution link to WhoId (Lead/Contact) or WhatId (Account/Opportunity)',
    ],
  },
  {
    stageValue: 'Completed',
    stepOrder: 5,
    label: 'Completed',
    slaTarget: 'Closed',
    guidance:
      'Activity finished! Record CallDisposition / outcome notes so the timeline reflects the interaction.',
    keyFields: ['Subject', 'CallDisposition', 'Description', 'IsClosed'],
    automatedActions: [
      'Automatically set IsClosed = true and move to Past Activity Logs',
      'If Call/WhatsApp on a New Enquiry Lead, auto-advance Lead to Counselling In Progress',
    ],
    isTerminal: true,
    isWon: true,
  },
];

export const OBJECT_WORKFLOW_BLUEPRINTS: Record<string, ObjectWorkflowBlueprint> = {
  Lead: {
    objectKey: 'Lead',
    objectLabel: 'Lead',
    objectPluralLabel: 'Leads',
    stageField: 'Status',
    summary:
      '5-stage Salesforce Lead qualification & demo conversion funnel from Campaign / Social Media intake through Dynamic Queue & 15m SLA routing, Counsellor WhatsApp outreach, Basic Verification, discussion notes, and Demo Confirmed conversion into Account + Contact + Opportunity.',
    assignmentStrategy:
      'Live 3-Queue Dynamic Allocation Engine (Analytics & Tech Social Queue [LeastLoad], Finance & Leadership Queue [WeightedCapacity], HR/Marketing & Referral Pool [QueueClaiming]) with IST shift & capacity checks, 15m first-touch / 48h stale SLA escalation, and Queue Claim Pool.',
    entryTrigger: 'Campaign-tagged Meta/LinkedIn/Google Ads Lead Automation Hub, Quick Create (+ New Lead), CSV Import Wizard, or Web-to-Lead Form.',
    exitOutcome:
      'After student confirms and joins Demo (Demo Confirmed), Converted (Counsellor/Admin/Super Admin only; blocked for Sales Executive) creates Account, Contact, and Opportunity with automatic Counsellor → Admin handoff to Priya Sundaram; Not Converted captures mandatory Unqualified Reason.',
    stages: DEFAULT_LEAD_STAGE_SPECS.map(s => ({
      stageValue: s.status,
      stepOrder: s.stepOrder,
      label: s.label,
      slaTarget: s.slaTarget,
      guidance: s.guidance,
      keyFields: s.keyFields,
      automatedActions: s.automatedActions,
      isTerminal: s.isTerminal,
      isWon: s.status === 'Converted',
      isLost: s.status === 'Not Converted',
    })),
  },
  Opportunity: {
    objectKey: 'Opportunity',
    objectLabel: 'Opportunity',
    objectPluralLabel: 'Opportunities',
    stageField: 'StageName',
    summary:
      '6-stage Admissions & Batch Enrolment Pipeline (Joined Demo -> Fee Quote Shared -> Fee Negotiation / EMI Review -> On Hold / Next Batch -> Closed Won / Closed Lost) managed by Admin and Super Admin.',
    assignmentStrategy:
      'Routed automatically upon Counsellor Lead Conversion to Admin (Priya Sundaram / Deepak Menon) or Super Admin (Rajesh Sharma / Vikram Malhotra) for batch onboarding and closing. Counsellors retain strict Read-Only visibility; Sales Executives have zero access.',
    entryTrigger: 'Created automatically when Counsellor/Admin converts a Demo-joined Lead, or directly by Admin/Super Admin via + New Opportunity.',
    exitOutcome:
      'Closed Won (100% — Enrolled) triggers Student Onboarding Task, promotes Account to Customer - Direct, updates live Campaign Attribution ROI & approves Referrer reward; On Hold / Next Batch keeps deal open; Closed Lost captures mandatory Loss Reason.',
    stages: OPPORTUNITY_STAGE_SPECS,
  },
  Account: {
    objectKey: 'Account',
    objectLabel: 'Account',
    objectPluralLabel: 'Accounts',
    stageField: 'Type',
    summary:
      'Standard Salesforce Account lifecycle tracking Learner Families, Colleges/Universities, and Corporate Hiring/Training Partners.',
    assignmentStrategy:
      'Assigned to Account Owner (Admin, Super Admin, or Counsellor managing the institution/family). Hidden from Sales Executive.',
    entryTrigger: 'Created automatically during Lead Conversion or directly via + New Account.',
    exitOutcome:
      'Automatically transitions from Prospect to Customer - Direct when a linked Opportunity is marked Closed Won.',
    stages: ACCOUNT_STAGE_SPECS,
  },
  Contact: {
    objectKey: 'Contact',
    objectLabel: 'Contact',
    objectPluralLabel: 'Contacts',
    stageField: 'Contact_Type__c',
    summary:
      '360° stakeholder lifecycle covering enrolled Students, Parents/Sponsors, Corporate HR leaders, and College Representatives.',
    assignmentStrategy:
      'Inherits Lead Owner upon conversion or matches parent Account Owner. Hidden from Sales Executive.',
    entryTrigger: 'Created via Lead Conversion Wizard or directly via + New Contact.',
    exitOutcome:
      'Creates role-specific onboarding or stakeholder coordination Task and links all Opportunities & WhatsApp logs.',
    stages: CONTACT_STAGE_SPECS,
  },
  Campaign: {
    objectKey: 'Campaign',
    objectLabel: 'Campaign',
    objectPluralLabel: 'Campaigns',
    stageField: 'Status',
    summary:
      '4-stage Salesforce Marketing Campaign lifecycle tracking Planned -> In Progress -> Completed / Aborted with automated IsActive derivation and live Lead/Opportunity/Won Revenue Attribution.',
    assignmentStrategy:
      'Owned and managed by Admin (Priya Sundaram / Deepak Menon) or Super Admin (Rajesh Sharma / Vikram Malhotra).',
    entryTrigger: 'Created via + New Campaign for Digital Ads, Webinars, College Seminars, or Referral Drives.',
    exitOutcome:
      'In Progress sets IsActive = true and tracks live Campaign Attribution (Leads, Converted Leads, Opportunities & Won Revenue); Completed/Aborted sets IsActive = false and triggers ROI review.',
    stages: CAMPAIGN_STAGE_SPECS,
  },
  Referrer: {
    objectKey: 'Referrer',
    objectLabel: 'Referrer',
    objectPluralLabel: 'Referrers',
    stageField: 'Referrer_Type__c',
    summary:
      'Ambassador & Partner Referral workflow with automatic Referral Code generation, Lead attribution, and automated reward approval upon Opportunity Closed Won.',
    assignmentStrategy:
      'Managed exclusively by Super Admin (Rajesh Sharma / Vikram Malhotra) overseeing ambassador rewards & payouts.',
    entryTrigger: 'Created via + New Referrer for Students, Alumni, Staff, or Channel Partners.',
    exitOutcome:
      'When a referred Lead converts and its Opportunity reaches Closed Won, the Referral status advances to Approved and increments Total_Earned__c.',
    stages: REFERRER_STAGE_SPECS,
  },
  Course: {
    objectKey: 'Course',
    objectLabel: 'Course',
    objectPluralLabel: 'Courses',
    stageField: 'Training_Mode__c',
    summary:
      'Academic catalog workflow managing Online, Classroom, and Hybrid certification programs, fee structures (INR), and active intake availability.',
    assignmentStrategy:
      'Managed by Super Admin & Operations Admin (12 seeded courses across Data Analytics, Finance, Digital Marketing, HR, Software & Tech, and Leadership).',
    entryTrigger: 'Created via Courses & Batches module or + New Course.',
    exitOutcome:
      'Active courses populate Lead & Opportunity lookups and default expected course fees (INR).',
    stages: COURSE_STAGE_SPECS,
  },
  Task: {
    objectKey: 'Task',
    objectLabel: 'Task',
    objectPluralLabel: 'Tasks',
    stageField: 'Status',
    summary:
      '5-stage Salesforce Activity & Task execution workflow (Not Started -> In Progress -> Waiting -> Deferred -> Completed) driving SLA compliance and Lead/Opportunity progression.',
    assignmentStrategy:
      'Assigned to Record Owner automatically by Lead Queue/SLA/Opportunity/Campaign workflow rules or manually via Activity Composer.',
    entryTrigger: 'Auto-created by Lead/Opportunity/Campaign/Account workflows or logged manually in Activity Tab.',
    exitOutcome:
      'Completed sets IsClosed = true, stamps parent Last_Activity_Date__c, and auto-advances New Enquiry Leads to Counselling In Progress.',
    stages: TASK_STAGE_SPECS,
  },
};

export function getObjectWorkflowBlueprint(objectType: string): ObjectWorkflowBlueprint | null {
  return OBJECT_WORKFLOW_BLUEPRINTS[objectType] || null;
}

export function getObjectStageSpec(objectType: string, stageValue?: string): ObjectStageSpec | null {
  const blueprint = getObjectWorkflowBlueprint(objectType);
  if (!blueprint) return null;
  return (
    blueprint.stages.find(s => s.stageValue === stageValue) ||
    blueprint.stages[0] ||
    null
  );
}

export function getNextRecommendedObjectStage(objectType: string, currentStage?: string): string | null {
  const blueprint = getObjectWorkflowBlueprint(objectType);
  if (!blueprint) return null;

  if (objectType === 'Lead') {
    if (currentStage === 'New Enquiry') return 'Counselling In Progress';
    if (currentStage === 'Counselling In Progress') return 'Demo Confirmed';
    if (currentStage === 'Demo Confirmed') return 'Converted';
    return null;
  }

  if (objectType === 'Opportunity') {
    if (currentStage === 'On Hold / Next Batch') return 'Fee Negotiation / EMI Review';
    const ordered: OpportunityStage[] = [
      'Joined Demo',
      'Fee Quote Shared',
      'Fee Negotiation / EMI Review',
      'Closed Won',
    ];
    const idx = ordered.indexOf(currentStage as OpportunityStage);
    if (idx !== -1 && idx < ordered.length - 1) {
      return ordered[idx + 1];
    }
    return null;
  }

  if (objectType === 'Campaign') {
    if (currentStage === 'Planned') return 'In Progress';
    if (currentStage === 'In Progress') return 'Completed';
    return null;
  }

  if (objectType === 'Task') {
    if (currentStage === 'Not Started') return 'In Progress';
    if (
      currentStage === 'In Progress' ||
      currentStage === 'Waiting on someone else' ||
      currentStage === 'Deferred'
    ) {
      return 'Completed';
    }
    return null;
  }

  if (objectType === 'Account') {
    if (currentStage === 'Prospect') return 'Customer - Direct';
    return null;
  }

  return null;
}

export function getOpportunityStageDefaultNextStep(stage: OpportunityStage): string {
  switch (stage) {
    case 'Joined Demo':
      return 'Share Official Admission Offer & Fee Quote';
    case 'Fee Quote Shared':
      return 'Finalize Scholarship / EMI & Seat Reservation';
    case 'Fee Negotiation / EMI Review':
      return 'Collect Registration Fee & Complete Batch Enrolment';
    case 'On Hold / Next Batch':
      return 'Follow up for next batch intake & clear enrollment blocker';
    case 'Closed Won':
      return 'Complete Student LMS Onboarding & Batch Allocation';
    case 'Closed Lost':
      return 'Closed - Add to Future Batch Re-Nurture List';
    default:
      return 'Follow up with candidate';
  }
}

export interface PlatformRoleSpec {
  role: string;
  profile: string;
  visibleTabs: string;
  keyCapabilities: string;
  enforcedGuardrails: string;
  qaAccounts: string;
}

export interface PlatformQueueSpec {
  name: string;
  mode: string;
  criteria: string;
  membersAndShifts: string;
  slaAndOverflow: string;
}

export interface IntegrationBoundarySpec {
  integration: string;
  currentMode: string;
  productionRequirement: string;
}

export const PLATFORM_RBAC_MATRIX: PlatformRoleSpec[] = [
  {
    role: 'Super Admin',
    profile: 'System Administrator',
    visibleTabs: 'All 15 Tabs (Home, Leads, Contacts, Accounts, Opportunities, Campaigns, Referrals, Tasks, WhatsApp & Leads, Courses, Reports, Dashboards, Queues & SLA, Users, Setup + Firestore)',
    keyCapabilities: 'Full CRUD across all 8 objects, Lead Conversion, Opportunity Closing, Referral Payout Approvals, User Provisioning (all 4 roles), Setup Console (11 modules), Cloud Firestore Seeding & Live Schema Explorer.',
    enforcedGuardrails: 'Unrestricted governance; owns Firestore admin bootstrap & terminal-state override authority.',
    qaAccounts: 'Set 1: Rajesh Sharma (rajesh.sharma@svprofessionals.in) · Set 2: Vikram Malhotra (vikram.malhotra@svprofessionals.in)',
  },
  {
    role: 'Admin',
    profile: 'Operations Admin',
    visibleTabs: '14 Operational Tabs (All modules except Setup Gear & Referrals)',
    keyCapabilities: 'Full CRUD on Leads, Contacts, Accounts, Opportunities (6-stage Kanban & Closed Won/Lost), Campaigns, Tasks, Courses, Reports, Dashboards, WhatsApp Lead Automation Hub, Dynamic Queues & SLA Sweep, User Provisioning (non-Super Admin).',
    enforcedGuardrails: 'Referrals & Payouts hidden; Setup Console blocked; cannot create, edit, or assign Super Admin role.',
    qaAccounts: 'Set 1: Priya Sundaram (priya.s@svprofessionals.in) · Set 2: Deepak Menon (deepak.menon@svprofessionals.in)',
  },
  {
    role: 'Counsellor',
    profile: 'Admissions Counsellor',
    visibleTabs: '7 Counselling Tabs (Home, Leads, Contacts, Accounts, Opportunities [Read-Only], Tasks, WhatsApp Inbox)',
    keyCapabilities: 'Claim & counsel assigned Leads, send WhatsApp templates, check Basic Verification, log Discussion Notes, Confirm Demo, and Convert Leads into Account + Contact + Opportunity.',
    enforcedGuardrails: 'Strict Read-Only Opportunity Lock (cannot edit or close deals); Lead Conversion automatically hands Opportunity ownership to Admin (Priya Sundaram); WhatsApp Lead Automation Hub, Campaigns, Reports, Queues, Users & Setup hidden.',
    qaAccounts: 'Set 1: Amitabh Verma (amitabh.v@svprofessionals.in) · Set 2: Neha Kulkarni (neha.k@svprofessionals.in) + Rohan Deshmukh (rohan.d@svprofessionals.in)',
  },
  {
    role: 'Sales Executive',
    profile: 'Sales Executive',
    visibleTabs: '2 Isolated Tabs (Home & Leads only)',
    keyCapabilities: 'Create, view, and update Leads; log calls/notes; qualify Leads from New Enquiry through Counselling In Progress and Demo Confirmed; Leads-only Global Search & Quick Create.',
    enforcedGuardrails: 'Strict Leads-only isolation (all other modules hidden); blocked from Converted across Path, Guidance Bar, Kanban, and Bulk Stage (Access Restricted guard); zero access to Opportunities, Contacts, Accounts, Campaigns, WhatsApp, or Reports.',
    qaAccounts: 'Set 1: Ananya Iyer (ananya.i@svprofessionals.in) · Set 2: Siddharth Nair (siddharth.nair@svprofessionals.in)',
  },
];

export const PLATFORM_QUEUE_SPECS: PlatformQueueSpec[] = [
  {
    name: 'Analytics & Tech Social Queue (Priority 1)',
    mode: 'LeastLoad Balancing',
    criteria: 'Campaigns cmp-1/cmp-2 · Data Analytics & Software/Tech · Facebook, Instagram, Google Ads',
    membersAndShifts: 'Amitabh Verma (08:00–21:00 Mon-Sat, Cap 12), Neha Kulkarni (24x7 All Days, Cap 12), Rohan Deshmukh (10:00–22:00 Mon-Sat, Cap 10)',
    slaAndOverflow: '15m First-Touch SLA · 48h Stale Escalation · Overflow: Reassign Next Available Counsellor (Fallback Admin: Priya Sundaram)',
  },
  {
    name: 'Finance & Leadership Queue (Priority 2)',
    mode: 'WeightedCapacity Balancing',
    criteria: 'Campaigns cmp-4/cmp-5 · Finance & Accounts, Leadership · LinkedIn Lead Gen',
    membersAndShifts: 'Rohan Deshmukh (Weight 3, Cap 10), Amitabh Verma (Weight 2, Cap 12), Neha Kulkarni (Weight 1, 24x7, Cap 12)',
    slaAndOverflow: '15m First-Touch SLA · 48h Stale Escalation · Overflow: Reassign Next Available Counsellor (Fallback Admin: Priya Sundaram)',
  },
  {
    name: 'HR, Marketing & Referral Pool (Priority 3)',
    mode: 'QueueClaiming Pool + Round-Robin Fallback',
    criteria: 'Campaigns cmp-3/cmp-6 · HR Management, Digital Marketing · Referral, WhatsApp, Website, Walk-in (Catch-all)',
    membersAndShifts: 'Neha Kulkarni (Cap 12), Amitabh Verma (Cap 12), Rohan Deshmukh (Cap 10)',
    slaAndOverflow: '15m Claim Timeout · Unclaimed leads visible in Queue Claim Pool banner on Leads list & auto-escalate on SLA Sweep',
  },
];

export const PLATFORM_FIRESTORE_SUMMARY = {
  collectionsCount: 20,
  seedDocsCount: 82,
  authModel: 'Firebase Client SDK (v11 modular) with Google Sign-In (verified email) + in-app 4-role Profiles, Permission Sets & Role Switcher',
  securityModel: 'Hardened firestore.rules enforcing authenticated verified email, firebaseOwnerUid binding, serverTimestamp() createdAt/updatedAt invariants, schema hasOnly validation, and terminal-state locks',
  collectionsList: [
    'crm_roles',
    'crm_profiles',
    'crm_permission_sets',
    'crm_users',
    'crm_courses',
    'crm_campaigns',
    'crm_referrers',
    'crm_accounts',
    'crm_contacts',
    'crm_leads',
    'crm_opportunities',
    'crm_referrals',
    'crm_tasks',
    'crm_whatsapp_templates',
    'crm_whatsapp_messages',
    'crm_allocation_queues',
    'crm_sla_policies',
    'crm_sla_events',
    'crm_audit_logs',
    'crm_meta',
  ],
};

export const PLATFORM_INTEGRATION_BOUNDARIES: IntegrationBoundarySpec[] = [
  {
    integration: 'Google Sign-In & Cloud Firestore Live Seeding',
    currentMode: 'Live Firebase SDK connected; local preview & Load Dummy Data + Schema Explorer active once signed in with verified Google account.',
    productionRequirement: 'Interactive Google OAuth popup sign-in in browser (Starter Tier project pre-configured with deployed firestore.rules).',
  },
  {
    integration: 'Meta WhatsApp Business Cloud API',
    currentMode: 'In-app WhatsApp Inbox, HSM template insertion, Lead status auto-advance & live message persistence work end-to-end.',
    productionRequirement: 'Meta Business Phone Number ID, Permanent Access Token & verified Webhook callback for external carrier delivery.',
  },
  {
    integration: 'Meta / Google / LinkedIn Lead Ad Webhooks & Web-to-Lead',
    currentMode: 'Lead Automation Hub webhook simulator & hosted Web-to-Lead test form trigger real deduplication, Dynamic Queue routing & 15m SLA timers.',
    productionRequirement: 'Production HTTPS webhook endpoint & ad-account webhook subscriptions.',
  },
  {
    integration: 'SMTP Email, Payment Gateway (Razorpay), CTI Dialer & LMS Provisioning',
    currentMode: 'In-app Email/Call logging, fee amount tracking, Closed Won automation, and LMS Onboarding Task auto-creation work end-to-end.',
    productionRequirement: 'External SMTP/SendGrid API key, Razorpay webhook secret, telephony CTI credentials, and LMS enrollment API.',
  },
];

export function generateWorkflowDocumentationMarkdown(): string {
  const dateStr = new Date().toISOString().substring(0, 10);
  const lines: string[] = [
    '# SV CRM — Complete Platform, RBAC, Dynamic Queue & 8-Object Workflow Blueprint',
    '',
    `> **Updated:** ${dateStr} · **Scope:** 8 CRM Objects · 4-Role RBAC (9 QA Accounts across Set 1 & Set 2) · 3 Dynamic Allocation Queues & 15m/48h SLA Engine · Cloud Firestore (20 Collections, 82 Seed Docs)`,
    '',
    'This reference blueprint documents the live architecture, role permissions, allocation queues, end-to-end Campaign-to-Closed-Won lifecycle, Cloud Firestore schema, and all 8 Salesforce-standard CRM object workflows implemented in **SV CRM**.',
    '',
    '---',
    '',
    '## Part A — End-to-End Lifecycle (Campaign → Opportunity Closed Won)',
    '',
    '1. **Campaign Creation (Super Admin / Admin):** Create a Campaign (`Planned` → `In Progress`, `IsActive = true`, Budgeted Cost in INR).',
    '2. **Lead Capture & Auto-Queue (All Roles / Webhooks / CSV / Web-to-Lead):** Capture Lead tagged with `Campaign__c` and `Course__c`. The Dynamic Allocation Engine routes the Lead across 3 specialized Queues with IST shift/capacity balancing and starts a **15-minute First-Touch SLA**.',
    '3. **Counsellor Outreach & Demo Confirmation (Counsellor):** Send WhatsApp template (auto-moves Lead to `Counselling In Progress`), check `First-Interaction Basic Verification Completed`, save Discussion Comments, and click `Confirm Demo` (`Demo Confirmed`).',
    '4. **Lead Conversion & Automatic Admin Handoff (Counsellor / Admin / Super Admin):** Convert Lead into **Account + Contact + Opportunity** (blocked for `Sales Executive`). When converted by a Counsellor, Opportunity ownership is **automatically handed off to Admin (`Priya Sundaram`)** while Counsellor keeps Read-Only visibility.',
    '5. **Opportunity Pipeline & Closed Won (Admin / Super Admin):** Progress Opportunity across the 6-stage Kanban/Path to **`Closed Won` (100% Probability)** — auto-promoting Account to `Customer - Direct`, creating a `Student Onboarding & Batch Allocation` Task, and approving any linked Referrer reward.',
    '6. **Live Campaign ROI Attribution:** Opening the source Campaign displays live **`Campaign Attribution`** rollups linking the Converted Lead and Closed Won Opportunity revenue (INR).',
    '',
    '---',
    '',
    '## Part B — 4-Role Access Control (RBAC) Matrix & 2-Set QA Accounts',
    '',
    '| Role | Profile | Visible Modules | Core Capabilities | Enforced Guardrails | QA Tester Accounts (Set 1 & Set 2) |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...PLATFORM_RBAC_MATRIX.map(
      r => `| **${r.role}** | ${r.profile} | ${r.visibleTabs} | ${r.keyCapabilities} | ${r.enforcedGuardrails} | ${r.qaAccounts} |`
    ),
    '',
    '---',
    '',
    '## Part C — Dynamic Allocation Queues & 15m / 48h SLA Escalation Engine',
    '',
    '| Queue Name | Assignment Mode | Routing Criteria | Members, Weights & IST Shifts | SLA & Overflow Policy |',
    '| :--- | :--- | :--- | :--- | :--- |',
    ...PLATFORM_QUEUE_SPECS.map(
      q => `| **${q.name}** | ${q.mode} | ${q.criteria} | ${q.membersAndShifts} | ${q.slaAndOverflow} |`
    ),
    '',
    '---',
    '',
    '## Part D — Cloud Firestore Persistence & Security Architecture',
    '',
    `- **Storage Engine:** Cloud Firestore (**${PLATFORM_FIRESTORE_SUMMARY.collectionsCount} collections**, **${PLATFORM_FIRESTORE_SUMMARY.seedDocsCount} idempotent dummy records** via **Load Dummy Data to Firestore** & **Firestore Schema & Live Data Explorer**).`,
    `- **Authentication Model:** ${PLATFORM_FIRESTORE_SUMMARY.authModel}.`,
    `- **Security Rules:** ${PLATFORM_FIRESTORE_SUMMARY.securityModel}.`,
    `- **Provisioned Collections:** \`${PLATFORM_FIRESTORE_SUMMARY.collectionsList.join('`, `')}\`.`,
    '',
    '---',
    '',
    '## Part E — Standard Salesforce 8-Object Workflows & Automation Specs',
    '',
  ];

  Object.values(OBJECT_WORKFLOW_BLUEPRINTS).forEach((bp, index) => {
    lines.push(`### ${index + 1}. ${bp.objectLabel} (${bp.objectKey}) Workflow`);
    lines.push(`- **Lifecycle Path Field**: \`${bp.stageField}\` (${bp.stages.length} Stages)`);
    lines.push(`- **Summary**: ${bp.summary}`);
    lines.push(`- **Assignment Strategy**: ${bp.assignmentStrategy}`);
    lines.push(`- **Entry Trigger**: ${bp.entryTrigger}`);
    lines.push(`- **Exit / Terminal Outcome**: ${bp.exitOutcome}`);
    lines.push('');
    lines.push('| Step | Stage / Status | SLA / Target | Stage Guidance | Automated Actions |');
    lines.push('| :--- | :--- | :--- | :--- | :--- |');
    bp.stages.forEach(st => {
      const actions = st.automatedActions.join('; ');
      lines.push(
        `| ${st.stepOrder} | **${st.stageValue}** | ${st.slaTarget} | ${st.guidance} | ${actions} |`
      );
    });
    lines.push('');
  });

  lines.push('---', '', '## Part F — External Third-Party Integration Boundaries', '');
  lines.push('| Integration | Current In-App Behavior | Production Credential Requirement |');
  lines.push('| :--- | :--- | :--- |');
  PLATFORM_INTEGRATION_BOUNDARIES.forEach(b => {
    lines.push(`| **${b.integration}** | ${b.currentMode} | ${b.productionRequirement} |`);
  });
  lines.push('');

  return lines.join('\n');
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateWorkflowDocumentationWordDoc(): string {
  const dateStr = new Date().toISOString().substring(0, 10);

  const rbacRowsHtml = PLATFORM_RBAC_MATRIX.map(
    r => `
      <tr>
        <td style="width:105px;">
          <div style="font-weight:bold;color:#0B2545;">${escapeHtml(r.role)}</div>
          <div style="font-size:8.5pt;color:#475569;">${escapeHtml(r.profile)}</div>
        </td>
        <td style="width:140px;font-size:9pt;">${escapeHtml(r.visibleTabs)}</td>
        <td style="font-size:9pt;">${escapeHtml(r.keyCapabilities)}</td>
        <td style="font-size:9pt;color:#7c2d12;">${escapeHtml(r.enforcedGuardrails)}</td>
        <td style="width:155px;font-size:8.5pt;">${escapeHtml(r.qaAccounts)}</td>
      </tr>
    `
  ).join('');

  const queueRowsHtml = PLATFORM_QUEUE_SPECS.map(
    q => `
      <tr>
        <td style="width:160px;font-weight:bold;color:#0B2545;">${escapeHtml(q.name)}</td>
        <td style="width:110px;font-weight:bold;color:#1E5BC6;">${escapeHtml(q.mode)}</td>
        <td style="font-size:9pt;">${escapeHtml(q.criteria)}</td>
        <td style="font-size:9pt;">${escapeHtml(q.membersAndShifts)}</td>
        <td style="font-size:9pt;">${escapeHtml(q.slaAndOverflow)}</td>
      </tr>
    `
  ).join('');

  const integrationRowsHtml = PLATFORM_INTEGRATION_BOUNDARIES.map(
    b => `
      <tr>
        <td style="width:170px;font-weight:bold;color:#0B2545;">${escapeHtml(b.integration)}</td>
        <td style="font-size:9pt;">${escapeHtml(b.currentMode)}</td>
        <td style="font-size:9pt;">${escapeHtml(b.productionRequirement)}</td>
      </tr>
    `
  ).join('');

  const sectionsHtml = Object.values(OBJECT_WORKFLOW_BLUEPRINTS)
    .map((bp, index) => {
      const stageChain = bp.stages
        .map(s => `${s.stepOrder}. ${escapeHtml(s.stageValue)}`)
        .join(' &rarr; ');

      const rowsHtml = bp.stages
        .map(st => {
          const actionsList = st.automatedActions
            .map(act => `<li>${escapeHtml(act)}</li>`)
            .join('');
          const fieldsText = st.keyFields.map(f => escapeHtml(f)).join(', ');

          return `
            <tr>
              <td style="text-align:center;font-weight:bold;width:45px;">#${st.stepOrder}</td>
              <td style="width:160px;">
                <div style="font-weight:bold;color:#0B2545;">${escapeHtml(st.label)}</div>
                <div style="font-size:9pt;color:#475569;font-family:Consolas,monospace;">${escapeHtml(st.stageValue)}</div>
              </td>
              <td style="width:130px;font-weight:bold;color:#1E5BC6;">${escapeHtml(st.slaTarget)}</td>
              <td>
                <div style="margin-bottom:4pt;">${escapeHtml(st.guidance)}</div>
                <div style="font-size:9pt;color:#475569;"><strong>Key Fields:</strong> ${fieldsText}</div>
              </td>
              <td style="width:230px;">
                <ul style="margin:0;padding-left:14pt;">${actionsList}</ul>
              </td>
            </tr>
          `;
        })
        .join('');

      return `
        <div class="object-section">
          <h2>${index + 1}. ${escapeHtml(bp.objectLabel)} (${escapeHtml(bp.objectKey)}) Workflow</h2>
          <p class="summary">${escapeHtml(bp.summary)}</p>
          <table class="meta-table">
            <tr>
              <td><strong>Lifecycle Path Field:</strong> <code>${escapeHtml(bp.stageField)}</code> (${bp.stages.length} Stages)</td>
              <td><strong>Entry Trigger:</strong> ${escapeHtml(bp.entryTrigger)}</td>
            </tr>
            <tr>
              <td><strong>Assignment Rule / Strategy:</strong> ${escapeHtml(bp.assignmentStrategy)}</td>
              <td><strong>Terminal / Exit Outcome:</strong> ${escapeHtml(bp.exitOutcome)}</td>
            </tr>
            <tr>
              <td colspan="2"><strong>Stage Progression Path:</strong> <span style="color:#1E5BC6;font-weight:bold;">${stageChain}</span></td>
            </tr>
          </table>

          <table class="stage-table">
            <thead>
              <tr>
                <th>Step</th>
                <th>Stage / Status</th>
                <th>SLA / Target</th>
                <th>Operational Guidance &amp; Key Fields</th>
                <th>Automated Workflow Actions</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      `;
    })
    .join('<br clear="all" style="page-break-before:auto;" />');

  return `<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:w="urn:schemas-microsoft-com:office:word"
xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>SV CRM - Platform Architecture, RBAC &amp; 8-Object Workflows Blueprint</title>
<!--[if gte mso 9]>
<xml>
  <w:WordDocument>
    <w:View>Print</w:View>
    <w:Zoom>100</w:Zoom>
    <w:DoNotOptimizeForBrowser/>
  </w:WordDocument>
</xml>
<![endif]-->
<style>
  @page {
    size: 8.5in 11in;
    margin: 0.7in;
  }
  body {
    font-family: Calibri, Arial, sans-serif;
    font-size: 10pt;
    color: #1e293b;
    line-height: 1.4;
  }
  .doc-header {
    border-bottom: 3px solid #0B2545;
    padding-bottom: 10pt;
    margin-bottom: 14pt;
  }
  h1 {
    font-size: 19pt;
    color: #0B2545;
    margin: 0 0 4pt 0;
  }
  .doc-subtitle {
    font-size: 10pt;
    color: #475569;
    margin: 0;
  }
  h2 {
    font-size: 13.5pt;
    color: #0B2545;
    background-color: #f1f5f9;
    border-left: 4px solid #1E5BC6;
    padding: 6pt 10pt;
    margin: 16pt 0 6pt 0;
  }
  .section-banner {
    font-size: 13pt;
    font-weight: bold;
    color: #ffffff;
    background-color: #0B2545;
    border-left: 5px solid #00A38C;
    padding: 6pt 10pt;
    margin: 18pt 0 8pt 0;
  }
  .summary {
    margin: 4pt 0 8pt 0;
    color: #334155;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin-bottom: 12pt;
  }
  .meta-table td {
    border: 1px solid #cbd5e1;
    background-color: #f8fafc;
    padding: 6pt 8pt;
    font-size: 9pt;
    vertical-align: top;
    width: 50%;
  }
  .stage-table th {
    border: 1px solid #94a3b8;
    background-color: #0B2545;
    color: #ffffff;
    font-weight: bold;
    text-align: left;
    padding: 6pt 8pt;
    font-size: 9pt;
  }
  .stage-table td {
    border: 1px solid #cbd5e1;
    padding: 6pt 8pt;
    font-size: 9pt;
    vertical-align: top;
  }
  .lifecycle-box {
    border: 1px solid #cbd5e1;
    background-color: #f8fafc;
    padding: 8pt 12pt;
    margin-bottom: 12pt;
  }
  .lifecycle-box ol {
    margin: 4pt 0;
    padding-left: 16pt;
  }
  .lifecycle-box li {
    margin-bottom: 4pt;
    font-size: 9.5pt;
  }
  code {
    font-family: Consolas, monospace;
    color: #1E5BC6;
    font-weight: bold;
  }
</style>
</head>
<body>
  <div class="doc-header">
    <h1>SV CRM — Platform Architecture, RBAC &amp; 8-Object Workflows Blueprint</h1>
    <p class="doc-subtitle">
      Enterprise Reference Document · 8 CRM Objects · 4-Role RBAC (9 QA Accounts, Set 1 &amp; Set 2) · 3 Dynamic Queues &amp; 15m/48h SLA · Cloud Firestore (20 Collections, 82 Seed Docs) · Updated ${dateStr}
    </p>
  </div>

  <div class="section-banner">Part A — End-to-End Lifecycle (Campaign &rarr; Opportunity Closed Won)</div>
  <div class="lifecycle-box">
    <ol>
      <li><strong>Campaign Creation (Super Admin / Admin):</strong> Create Marketing Campaign (<code>Planned</code> &rarr; <code>In Progress</code>, <code>IsActive = true</code>, Budgeted Cost in INR).</li>
      <li><strong>Lead Capture &amp; Auto-Queue (All Roles / Webhooks / CSV / Web-to-Lead):</strong> Capture Lead linked to <code>Campaign__c</code> and <code>Course__c</code>; Dynamic Allocation Engine routes Lead across 3 specialized Queues with IST shift/capacity balancing and initiates a <strong>15-minute First-Touch SLA</strong>.</li>
      <li><strong>Counsellor Outreach &amp; Demo (Counsellor):</strong> Send WhatsApp template (auto-advances to <code>Counselling In Progress</code>), verify eligibility, log Discussion Comments, and click <code>Confirm Demo</code> (<code>Demo Confirmed</code>).</li>
      <li><strong>Lead Conversion &amp; Automatic Admin Handoff (Counsellor / Admin / Super Admin):</strong> Convert Lead into Account + Contact + Opportunity (blocked for <code>Sales Executive</code>). Counsellor conversions automatically hand Opportunity ownership to <strong>Admin (Priya Sundaram)</strong> while preserving Counsellor Read-Only visibility.</li>
      <li><strong>Opportunity Closing (Admin / Super Admin):</strong> Progress Opportunity across the 11-stage Kanban/Path to <strong><code>Closed Won</code> (100% Probability)</strong> — auto-promoting Account to <code>Customer - Direct</code>, creating an Onboarding Task, and approving Referrer rewards.</li>
      <li><strong>Live Campaign ROI Attribution:</strong> Source Campaign displays live <strong>Campaign Attribution</strong> counters linking Converted Leads and Closed Won Opportunity revenue (INR).</li>
    </ol>
  </div>

  <div class="section-banner">Part B — 4-Role Access Control (RBAC) Matrix &amp; 2-Set QA Accounts</div>
  <table class="stage-table">
    <thead>
      <tr>
        <th>Role &amp; Profile</th>
        <th>Visible Tabs</th>
        <th>Core Capabilities</th>
        <th>Enforced Guardrails</th>
        <th>QA Accounts (Set 1 &amp; Set 2)</th>
      </tr>
    </thead>
    <tbody>
      ${rbacRowsHtml}
    </tbody>
  </table>

  <div class="section-banner">Part C — Dynamic Allocation Queues &amp; 15m / 48h SLA Escalation Engine</div>
  <table class="stage-table">
    <thead>
      <tr>
        <th>Queue Name</th>
        <th>Mode</th>
        <th>Routing Criteria</th>
        <th>Members, Weights &amp; IST Shifts</th>
        <th>SLA &amp; Overflow Policy</th>
      </tr>
    </thead>
    <tbody>
      ${queueRowsHtml}
    </tbody>
  </table>

  <div class="section-banner">Part D — Cloud Firestore Persistence &amp; Security Architecture</div>
  <table class="meta-table">
    <tr>
      <td><strong>Provisioned Storage:</strong> Cloud Firestore — <code>${PLATFORM_FIRESTORE_SUMMARY.collectionsCount} collections</code>, <code>${PLATFORM_FIRESTORE_SUMMARY.seedDocsCount} seed records</code> (Idempotent <strong>Load Dummy Data</strong> + <strong>Live Schema Explorer</strong>)</td>
      <td><strong>Authentication Model:</strong> ${escapeHtml(PLATFORM_FIRESTORE_SUMMARY.authModel)}</td>
    </tr>
    <tr>
      <td colspan="2"><strong>Security Rules Enforcement:</strong> ${escapeHtml(PLATFORM_FIRESTORE_SUMMARY.securityModel)}</td>
    </tr>
    <tr>
      <td colspan="2"><strong>20 Firestore Collections:</strong> <code>${PLATFORM_FIRESTORE_SUMMARY.collectionsList.join(', ')}</code></td>
    </tr>
  </table>

  <div class="section-banner">Part E — Standard Salesforce 8-Object Workflows &amp; Automation Specifications</div>
  ${sectionsHtml}

  <div class="section-banner">Part F — External Third-Party Integration Boundaries</div>
  <table class="stage-table">
    <thead>
      <tr>
        <th>Integration</th>
        <th>Current In-App Behavior</th>
        <th>Production Credential Requirement</th>
      </tr>
    </thead>
    <tbody>
      ${integrationRowsHtml}
    </tbody>
  </table>
</body>
</html>`;
}

export function downloadWorkflowWordDoc(filename = 'SV_CRM_Object_Workflows_Blueprint.doc'): void {
  const wordHtml = generateWorkflowDocumentationWordDoc();
  const blob = new Blob(['\ufeff', wordHtml], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}


