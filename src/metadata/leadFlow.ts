/**
 * SV CRM - Standard Salesforce Default Lead Flow & Assignment Rules Engine
 * Handles status lifecycle guidance, criteria-based Lead Assignment Rules,
 * active Counsellor round-robin routing, and automated follow-up task generation.
 */

import {
  AllocationQueue,
  Lead,
  LeadAssignmentMatch,
  LeadAssignmentRuleEntry,
  LeadFlowConfig,
  LeadRating,
  LeadStageFlowSpec,
  LeadStatus,
  TaskPriority,
  User,
} from '../types/crm';
import {
  allocateLeadFromQueue,
  createDefaultAllocationQueues,
} from './allocationQueue';

export const DEFAULT_LEAD_STAGE_SPECS: LeadStageFlowSpec[] = [
  {
    status: 'New Enquiry',
    stepOrder: 1,
    label: 'New Enquiry',
    slaTarget: '15 mins (Hot) / 4 hrs',
    guidance:
      'Verify candidate +91 mobile & email, check tagged Social Media Campaign & Training Type, and make first Phone Call / WhatsApp outreach.',
    keyFields: ['Phone', 'Email', 'CourseName__c', 'Training_Type__c', 'CampaignName__c', 'OwnerName'],
    automatedActions: [
      'Route via 3 Dynamic Counsellor Allocation Queues (capacity, shift & load-balancing)',
      'Send real-time Lead Assigned Alert & Bell Notification to assigned Counsellor',
      'Auto-reassign or escalate if configurable First-Response SLA (15m / 4h) is missed',
    ],
  },
  {
    status: 'Counselling In Progress',
    stepOrder: 2,
    label: 'Counselling In Progress',
    slaTarget: '48 hrs counselling SLA',
    guidance:
      'Counsellor connects via Phone Call & WhatsApp, completes Basic Verification, updates CRM Discussion Comments, and schedules follow-up / next-reach Tasks.',
    keyFields: ['Basic_Verified__c', 'Discussion_Comments__c', 'Training_Type__c', 'Preferred_Mode__c'],
    automatedActions: [
      'Record Basic Verification check & append Counsellor Discussion Comments in CRM',
      'Create Counselling & Fee Walkthrough follow-up Task (+2 days)',
      'Auto-escalate to Admin if configurable Counselling SLA (48h) breaches',
    ],
  },
  {
    status: 'Demo Confirmed',
    stepOrder: 3,
    label: 'Demo Confirmed',
    slaTarget: 'Demo batch scheduled',
    guidance:
      'Student confirmed joining the Demo! Update CRM Discussion Comments with batch/slot details. Once the student actually joins the Demo, convert Lead to Opportunity.',
    keyFields: ['Basic_Verified__c', 'Discussion_Comments__c', 'CourseName__c', 'OwnerName'],
    automatedActions: [
      'Create "Confirm Demo Attendance & Convert Lead" follow-up Task (+1 day)',
      'When student joins Demo, click Convert Lead -> hands off Opportunity to Admin / Super Admin',
    ],
  },
  {
    status: 'Converted',
    stepOrder: 4,
    label: 'Converted',
    slaTarget: 'Converted to Opp',
    guidance:
      'Student joined the Demo! Lead converted into Account, Contact, and Opportunity routed to Admin / Super Admin for batch closing (Closed Won / Closed Lost / On Hold).',
    keyFields: ['ConvertedDate', 'ConvertedContactId', 'ConvertedOpportunityId'],
    automatedActions: [
      'Launch Lead Conversion Wizard automatically',
      'Hand off converted Opportunity ownership to Admin / Super Admin & notify them',
      'Set IsConverted = true and stamp ConvertedDate',
    ],
    isTerminal: true,
  },
  {
    status: 'Not Converted',
    stepOrder: 5,
    label: 'Not Converted',
    slaTarget: 'Closed',
    guidance:
      'Record the exact Unqualified / Lost Reason (High Fee, Joined Competitor, Not Reachable) for Campaign ROI attribution.',
    keyFields: ['Unqualified_Reason__c', 'Description'],
    automatedActions: [
      'Require Unqualified Reason on Path completion',
      'Auto-close remaining open follow-up Tasks for this Lead',
    ],
    isTerminal: true,
  },
];

export const DEFAULT_LEAD_ASSIGNMENT_RULES: LeadAssignmentRuleEntry[] = [
  {
    id: 'lar-1',
    sortOrder: 1,
    name: 'Analytics & Tech Social Campaigns → Queue 1',
    isActive: true,
    criteriaSummary:
      'Training Type in [Data Analytics, Software & Tech] OR Meta/Google Analytics Campaigns -> Analytics & Tech Social Queue (Least-Load)',
    campaignIds: ['cmp-1', 'cmp-2'],
    trainingTypes: ['Data Analytics', 'Software & Tech'],
    channelSources: ['Facebook', 'Instagram', 'Google Ads'],
    courseKeywords: ['Analytics', 'Data', 'Tech', 'AI', 'Cloud', 'Full Stack'],
    strategy: 'AllocationQueue',
    queueId: 'queue-1',
    taskPriority: 'High',
  },
  {
    id: 'lar-2',
    sortOrder: 2,
    name: 'Finance & Executive Leadership Campaigns → Queue 2',
    isActive: true,
    criteriaSummary:
      'Training Type in [Finance & Accounts, Leadership] OR LinkedIn/Finance Campaigns -> Finance & Leadership Queue (Weighted Capacity)',
    campaignIds: ['cmp-4', 'cmp-5'],
    trainingTypes: ['Finance & Accounts', 'Leadership'],
    channelSources: ['LinkedIn'],
    courseKeywords: ['Financial', 'Finance', 'Leadership', 'GST', 'Fintech', 'Product'],
    strategy: 'AllocationQueue',
    queueId: 'queue-2',
    taskPriority: 'High',
  },
  {
    id: 'lar-3',
    sortOrder: 3,
    name: 'HR, Digital Marketing & Referrals → Queue 3',
    isActive: true,
    criteriaSummary:
      'Training Type in [HR Management, Digital Marketing] OR WhatsApp/Referral/Website -> HR, Marketing & Referral Pool (Queue-Claiming)',
    campaignIds: ['cmp-3', 'cmp-6'],
    trainingTypes: ['HR Management', 'Digital Marketing'],
    channelSources: ['Referral', 'WhatsApp', 'Website'],
    leadSources: ['Referral'],
    cities: ['Mumbai', 'Pune', 'Bengaluru', 'Delhi NCR'],
    strategy: 'AllocationQueue',
    queueId: 'queue-3',
    taskPriority: 'Normal',
  },
  {
    id: 'lar-4',
    sortOrder: 4,
    name: 'Overflow Pool → Queue 3 (Catch-All)',
    isActive: true,
    criteriaSummary:
      'Routes any remaining Leads into HR, Marketing & Referral Pool or active Counsellors evenly',
    matchAll: true,
    strategy: 'AllocationQueue',
    queueId: 'queue-3',
    taskPriority: 'Normal',
  },
  {
    id: 'lar-5',
    sortOrder: 5,
    name: 'Default Operations Admin Fallback',
    isActive: true,
    criteriaSummary: 'Fallback if no Counsellor is active across all queues',
    matchAll: true,
    strategy: 'SpecificUser',
    assignToUserId: 'usr-2', // Priya Sundaram (Admin)
    taskPriority: 'Normal',
  },
];

export function createDefaultLeadFlowConfig(): LeadFlowConfig {
  return {
    id: 'flow-lead-default',
    name: 'Dynamic 3-Queue Campaign & Training-Type Lead Flow',
    isActive: true,
    autoAssignOnCreate: true,
    autoCreateInitialTask: true,
    autoAdvanceOnActivity: true,
    autoCreateCounsellingTaskOnWorking: true,
    autoCloseOpenTasksOnClosedNotConverted: true,
    launchConvertModalOnClosedConverted: true,
    roundRobinCursor: 0,
    assignmentRules: DEFAULT_LEAD_ASSIGNMENT_RULES.map(r => ({ ...r })),
  };
}

export function getLeadStageSpec(status?: string): LeadStageFlowSpec {
  return (
    DEFAULT_LEAD_STAGE_SPECS.find(s => s.status === status) ||
    DEFAULT_LEAD_STAGE_SPECS[0]
  );
}

export function getNextRecommendedLeadStatus(currentStatus?: LeadStatus | string): LeadStatus | null {
  switch (currentStatus) {
    case 'New Enquiry':
      return 'Counselling In Progress';
    case 'Counselling In Progress':
      return 'Demo Confirmed';
    case 'Demo Confirmed':
      return 'Converted';
    default:
      return null;
  }
}

function isUserEligibleForAssignment(u: User): boolean {
  const active = u.IsActive ?? u.active ?? true;
  const frozen = Boolean(u.IsFrozen ?? false);
  return Boolean(active) && !frozen;
}

function ruleMatchesLead(
  rule: LeadAssignmentRuleEntry,
  lead: Partial<Lead> & Record<string, any>
): boolean {
  if (!rule.isActive) return false;
  if (rule.matchAll) return true;

  const campaignId = String(lead.Campaign__c || '').trim();
  const trainingType = String(lead.Training_Type__c || lead.trainingType || '').trim();
  const channel = String(lead.Channel_Source__c || lead.source || '').trim();
  const leadSource = String(lead.LeadSource || '').trim();
  const city = String(lead.City || lead.city || '').trim();
  const courseName = String(lead.CourseName__c || lead.courseName || '').trim();
  const rating = String(lead.Rating || lead.rating || '').trim() as LeadRating;

  // Topic/Training Type & Campaign checks take precedence when present
  if (rule.trainingTypes && rule.trainingTypes.length > 0 && trainingType) {
    if (rule.trainingTypes.some(t => t.toLowerCase() === trainingType.toLowerCase())) {
      return true;
    }
    // If lead explicitly specifies a trainingType that belongs to another track, don't let generic channel steal it
    if (!rule.campaignIds?.includes(campaignId)) {
      return false;
    }
  }
  if (rule.campaignIds && rule.campaignIds.length > 0 && campaignId) {
    if (rule.campaignIds.includes(campaignId)) return true;
  }
  if (rule.courseKeywords && rule.courseKeywords.length > 0 && courseName) {
    if (rule.courseKeywords.some(kw => courseName.toLowerCase().includes(kw.toLowerCase()))) {
      return true;
    }
  }
  if (rule.channelSources && rule.channelSources.length > 0 && channel) {
    if (rule.channelSources.some(s => s.toLowerCase() === channel.toLowerCase())) return true;
  }
  if (rule.leadSources && rule.leadSources.length > 0 && leadSource) {
    if (rule.leadSources.some(s => s.toLowerCase() === leadSource.toLowerCase())) return true;
  }
  if (rule.cities && rule.cities.length > 0 && city) {
    if (rule.cities.some(c => c.toLowerCase() === city.toLowerCase())) return true;
  }
  if (rule.ratings && rule.ratings.length > 0 && rating) {
    if (rule.ratings.includes(rating)) return true;
  }

  return false;
}

export function evaluateLeadAssignmentRule(
  lead: Partial<Lead> & Record<string, any>,
  config: LeadFlowConfig,
  users: User[],
  queues: AllocationQueue[] = createDefaultAllocationQueues(),
  allLeads: Lead[] = [],
  now: Date = new Date()
): LeadAssignmentMatch {
  const activeUsers = users.filter(isUserEligibleForAssignment);
  const counsellors = activeUsers.filter(u =>
    (u.UserRoleName || u.role || '').toLowerCase().includes('counsellor')
  );
  const fallbackUser =
    activeUsers.find(u => (u.UserRoleName || u.role) === 'Admin') ||
    activeUsers[0] ||
    users[0];

  const sortedRules = [...config.assignmentRules].sort((a, b) => a.sortOrder - b.sortOrder);
  const rating = (lead.Rating || lead.rating || 'Warm') as LeadRating;

  for (const rule of sortedRules) {
    if (!ruleMatchesLead(rule, lead)) continue;

    if (rule.strategy === 'AllocationQueue' && rule.queueId) {
      const targetQueue = queues.find(q => q.id === rule.queueId && q.isActive);
      if (targetQueue) {
        const decision = allocateLeadFromQueue(targetQueue, allLeads, users, { now });
        const priority: TaskPriority = rating === 'Hot' ? 'High' : rule.taskPriority;
        return {
          ownerId: decision.ownerId,
          ownerName: decision.ownerName,
          matchedRuleId: rule.id,
          matchedRuleName: `${targetQueue.name} (${decision.modeUsed})`,
          taskPriority: priority,
          nextCursor: decision.nextCursor,
          queueId: targetQueue.id,
          queueName: targetQueue.name,
          queueStatus: decision.queueStatus,
        };
      }
      continue;
    }

    if (rule.strategy === 'SpecificUser' && rule.assignToUserId) {
      const target = activeUsers.find(u => u.id === rule.assignToUserId);
      if (target) {
        const priority: TaskPriority =
          rating === 'Hot' ? 'High' : rule.taskPriority;
        return {
          ownerId: target.id,
          ownerName: target.Name || target.name,
          matchedRuleId: rule.id,
          matchedRuleName: rule.name,
          taskPriority: priority,
          nextCursor: config.roundRobinCursor,
        };
      }
      continue;
    }

    if (rule.strategy === 'RoundRobinCounsellors' && counsellors.length > 0) {
      const idx = config.roundRobinCursor % counsellors.length;
      const chosen = counsellors[idx];
      const priority: TaskPriority =
        rating === 'Hot' ? 'High' : rule.taskPriority;
      return {
        ownerId: chosen.id,
        ownerName: chosen.Name || chosen.name,
        matchedRuleId: rule.id,
        matchedRuleName: rule.name,
        taskPriority: priority,
        nextCursor: (config.roundRobinCursor + 1) % counsellors.length,
      };
    }
  }

  return {
    ownerId: fallbackUser?.id || 'usr-1',
    ownerName: fallbackUser?.Name || fallbackUser?.name || 'Rajesh Sharma',
    matchedRuleId: 'fallback',
    matchedRuleName: 'Default Fallback Owner',
    taskPriority: rating === 'Hot' ? 'High' : 'Normal',
    nextCursor: config.roundRobinCursor,
  };
}
