import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateLeadFromQueue,
  computeLeadSlaDeadlines,
  createDefaultAllocationQueues,
  createDefaultSLAPolicy,
  evaluateLeadSlaStatus,
  evaluateQueueMemberEligibility,
  isMemberWithinShift,
  matchAllocationQueue,
  runSlaSchedulerSweep,
} from './allocationQueue';
import { SEED_LEADS, SEED_TASKS, SEED_USERS } from '../data/seedData';
import { AllocationQueue, Lead, QueueMemberConfig } from '../types/crm';

function makeLead(overrides: Partial<Lead>): Lead {
  return {
    id: 'ld-test-' + Math.random().toString(36).slice(2, 6),
    FirstName: 'Test',
    LastName: 'Learner',
    Name: 'Test Learner',
    Company: 'Individual Learner',
    Phone: '+91 98000 11111',
    Email: 'test@example.com',
    City: 'Bengaluru',
    LeadSource: 'WhatsApp / Social',
    Status: 'New Enquiry',
    Rating: 'Hot',
    Qualification__c: 'B.Tech',
    Years_of_Experience__c: 2,
    Preferred_Mode__c: 'Online',
    WhatsApp_Opt_In__c: true,
    Email_Opt_In__c: true,
    IsConverted: false,
    OwnerId: 'usr-3',
    OwnerName: 'Amitabh Verma',
    Channel_Source__c: 'Facebook',
    createdDate: '2026-11-12 06:00:00',
    createdBy: 'usr-1',
    lastModifiedBy: 'usr-1',
    lastModifiedDate: '2026-11-12 06:00:00',
    Last_Activity_Date__c: '2026-11-12 06:00:00',
    ...overrides,
  };
}

test('3 Allocation Queues match Analytics/Tech, Finance/Leadership, and HR/Marketing/Referral leads accurately', () => {
  const queues = createDefaultAllocationQueues();
  assert.equal(queues.length, 3);

  const q1Match = matchAllocationQueue(
    makeLead({ Campaign__c: 'cmp-1', Channel_Source__c: 'Facebook' }),
    queues
  );
  assert.equal(q1Match?.id, 'queue-1');

  const q2Match = matchAllocationQueue(
    makeLead({ Campaign__c: 'cmp-4', Training_Type__c: 'Finance & Accounts', Channel_Source__c: 'LinkedIn' }),
    queues
  );
  assert.equal(q2Match?.id, 'queue-2');

  const q3Match = matchAllocationQueue(
    makeLead({ Training_Type__c: 'HR Management', Channel_Source__c: 'WhatsApp' }),
    queues
  );
  assert.equal(q3Match?.id, 'queue-3');

  // Unspecified fallback lead routes to catch-all queue-3
  const fallbackMatch = matchAllocationQueue(
    makeLead({ Training_Type__c: undefined, Campaign__c: undefined, Channel_Source__c: 'Walk-in' }),
    queues
  );
  assert.equal(fallbackMatch?.id, 'queue-3');
});

test('LeastLoad, WeightedCapacity, RoundRobin, and QueueClaiming allocate deterministically', () => {
  const queues = createDefaultAllocationQueues();
  // Daytime IST: 2026-11-12T06:00:00Z => 11:30 AM IST (Thursday) -> all 3 counsellors are on shift
  const istNoon = new Date('2026-11-12T06:00:00Z');

  // LeastLoad on queue-1 picks counsellor with fewest active open leads
  const sampleLeads: Lead[] = [
    makeLead({ id: 'l1', OwnerId: 'usr-3', Status: 'Counselling In Progress' }),
    makeLead({ id: 'l2', OwnerId: 'usr-3', Status: 'New Enquiry' }),
    makeLead({ id: 'l3', OwnerId: 'usr-5', Status: 'New Enquiry' }),
    // usr-6 has 0 open leads
  ];
  const q1 = queues.find(q => q.id === 'queue-1')!;
  const leastDecision = allocateLeadFromQueue(q1, sampleLeads, SEED_USERS, { now: istNoon });
  assert.equal(leastDecision.ownerId, 'usr-6');
  assert.equal(leastDecision.modeUsed, 'LeastLoad');
});

test('WeightedCapacity, RoundRobin cursor rotation, and QueueClaiming pool behave properly', () => {
  const queues = createDefaultAllocationQueues();
  const istNoon = new Date('2026-11-12T06:00:00Z'); // 11:30 AM IST Thursday

  const q2 = { ...queues.find(q => q.id === 'queue-2')! };
  const evenLeads = [
    makeLead({ id: 'w1', OwnerId: 'usr-6' }), // weight 3, cap 10 => load score 1/30
    makeLead({ id: 'w2', OwnerId: 'usr-3' }), // weight 2, cap 12 => load score 1/24
    makeLead({ id: 'w3', OwnerId: 'usr-5' }), // weight 1, cap 12 => load score 1/12
  ];
  const wRes = allocateLeadFromQueue(q2, evenLeads, SEED_USERS, { now: istNoon });
  assert.equal(wRes.ownerId, 'usr-6');
  assert.equal(wRes.modeUsed, 'WeightedCapacity');

  // RoundRobin rotates across eligible members cleanly
  const rrQueue: AllocationQueue = {
    ...q2,
    assignmentMode: 'RoundRobin',
    roundRobinCursor: 0,
  };
  const r1 = allocateLeadFromQueue(rrQueue, [], SEED_USERS, { now: istNoon });
  const r2 = allocateLeadFromQueue({ ...rrQueue, roundRobinCursor: r1.nextCursor }, [], SEED_USERS, {
    now: istNoon,
  });
  const r3 = allocateLeadFromQueue({ ...rrQueue, roundRobinCursor: r2.nextCursor }, [], SEED_USERS, {
    now: istNoon,
  });
  assert.deepEqual([r1.ownerId, r2.ownerId, r3.ownerId], ['usr-6', 'usr-3', 'usr-5']);

  // QueueClaiming holds lead in unclaimed pool until claimed or claimTimeout triggers forceAutoAssign
  const q3 = queues.find(q => q.id === 'queue-3')!;
  const poolRes = allocateLeadFromQueue(q3, [], SEED_USERS, { now: istNoon });
  assert.equal(poolRes.queueStatus, 'Queued - Unclaimed');
  assert.equal(poolRes.ownerId, 'queue-3');

  const forcedRes = allocateLeadFromQueue(q3, [], SEED_USERS, { now: istNoon, forceAutoAssign: true });
  assert.equal(forcedRes.queueStatus, 'Assigned');
  assert.ok(['usr-5', 'usr-3', 'usr-6'].includes(forcedRes.ownerId));
});

test('Capacity limit and IST shift window limits exclude full or off-shift counsellors', () => {
  const queues = createDefaultAllocationQueues();
  const q1 = {
    ...queues[0],
    members: queues[0].members.map(m => ({ ...m, maxActiveLeads: m.userId === 'usr-3' ? 1 : m.maxActiveLeads })),
  };

  // During 03:00 AM IST (Sunday/Night): 2026-11-15 (Sunday) 03:00 IST => 2026-11-14T21:30:00Z
  const istNightSunday = new Date('2026-11-14T21:30:00Z');
  const nightMember: QueueMemberConfig = {
    userId: 'usr-3',
    weight: 2,
    maxActiveLeads: 10,
    shiftStartHour: 8,
    shiftEndHour: 21,
    shiftDays: 'Mon-Sat',
    isAvailable: true,
  };
  assert.equal(isMemberWithinShift(nightMember, istNightSunday), false);

  // usr-5 has All Days 00:00-24:00 so only usr-5 is eligible on Sunday night
  const nightEligibility = evaluateQueueMemberEligibility(q1, [], SEED_USERS, istNightSunday);
  const eligibleIds = nightEligibility.filter(e => e.eligible).map(e => e.member.userId);
  assert.deepEqual(eligibleIds, ['usr-5']);

  // Capacity limit test during Thursday Noon IST
  const istNoon = new Date('2026-11-12T06:00:00Z');
  const leadsAtCap = [makeLead({ id: 'cap-1', OwnerId: 'usr-3', Status: 'Counselling In Progress' })];
  const dayEligibility = evaluateQueueMemberEligibility(q1, leadsAtCap, SEED_USERS, istNoon);
  const usr3State = dayEligibility.find(e => e.member.userId === 'usr-3')!;
  assert.equal(usr3State.eligible, false);
  assert.ok(usr3State.ineligibleReason?.includes('At Capacity'));
});

test('Background SLA Scheduler auto-reassigns 15m first-response breach, escalates 48h breach & max-reassigns, and flags overdue tasks', () => {
  const now = new Date('2026-11-12T10:00:00Z'); // 15:30 IST Thursday
  const policy = createDefaultSLAPolicy();
  const queues = createDefaultAllocationQueues();

  const breached15mLead = makeLead({
    id: 'ld-b15',
    Name: 'Meenakshi Sundaram',
    Status: 'New Enquiry',
    Rating: 'Hot',
    OwnerId: 'usr-6',
    OwnerName: 'Rohan Deshmukh',
    Allocation_Queue_Id__c: 'queue-2',
    Allocation_Queue_Name__c: 'Finance & Leadership Queue',
    Queue_Status__c: 'Assigned',
    Assigned_At__c: '2026-11-12 09:35:00', // 25 mins ago (>15m)
    Last_Activity_Date__c: '2026-11-12 09:35:00',
    SLA_Reassign_Count__c: 0,
  });

  const breachedMaxReassignLead = makeLead({
    id: 'ld-bmax',
    Name: 'Siddharth Nair',
    Status: 'New Enquiry',
    Rating: 'Hot',
    OwnerId: 'usr-3',
    OwnerName: 'Amitabh Verma',
    Allocation_Queue_Id__c: 'queue-1',
    Allocation_Queue_Name__c: 'Analytics & Tech Social Queue',
    Queue_Status__c: 'Reassigned (SLA)',
    Assigned_At__c: '2026-11-12 09:30:00', // 30 mins ago (>15m)
    Last_Activity_Date__c: '2026-11-12 09:30:00',
    SLA_Reassign_Count__c: 2, // already hit maxReassignmentsPerLead=2 -> escalate!
  });

  const breached48hLead = makeLead({
    id: 'ld-b48',
    Name: 'Tushar Bhalla',
    Status: 'Counselling In Progress',
    Rating: 'Warm',
    OwnerId: 'usr-5',
    OwnerName: 'Neha Kulkarni',
    Allocation_Queue_Id__c: 'queue-3',
    Allocation_Queue_Name__c: 'HR, Marketing & Referral Pool',
    Queue_Status__c: 'Assigned',
    Assigned_At__c: '2026-11-10 04:00:00',
    Last_Activity_Date__c: '2026-11-10 07:00:00', // 51 hours ago (>48h)
    SLA_Reassign_Count__c: 0,
  });

  const sweep = runSlaSchedulerSweep({
    leads: [breached15mLead, breachedMaxReassignLead, breached48hLead],
    tasks: SEED_TASKS,
    queues,
    users: SEED_USERS,
    policy,
    now,
    notifiedOverdueTaskIds: [],
  });

  assert.equal(sweep.reassignedCount, 1);
  assert.equal(sweep.escalatedCount, 2);
  assert.ok(sweep.overdueTasksFlaggedCount >= 1);

  const after15 = sweep.updatedLeads.find(l => l.id === 'ld-b15')!;
  assert.notEqual(after15.OwnerId, 'usr-6');
  assert.equal(after15.Queue_Status__c, 'Reassigned (SLA)');
  assert.equal(after15.SLA_Reassign_Count__c, 1);
  assert.equal(after15.SLA_Status__c, 'On Track');

  const afterMax = sweep.updatedLeads.find(l => l.id === 'ld-bmax')!;
  assert.equal(afterMax.Queue_Status__c, 'Escalated (SLA)');
  assert.equal(afterMax.SLA_Status__c, 'Escalated');
  assert.equal(afterMax.Escalated_To_Id__c, 'usr-2');

  const after48 = sweep.updatedLeads.find(l => l.id === 'ld-b48')!;
  assert.equal(after48.Queue_Status__c, 'Escalated (SLA)');
  assert.equal(after48.SLA_Status__c, 'Escalated');
  assert.equal(after48.Escalated_To_Id__c, 'usr-2');

  // Re-running immediately should not double-flag overdue tasks or re-escalate already-escalated leads
  const secondSweep = runSlaSchedulerSweep({
    leads: sweep.updatedLeads,
    tasks: [...sweep.newTasks, ...SEED_TASKS],
    queues: sweep.updatedQueues,
    users: SEED_USERS,
    policy,
    now,
    notifiedOverdueTaskIds: sweep.escalatedTaskIds,
  });
  assert.equal(secondSweep.reassignedCount, 0);
  assert.equal(secondSweep.escalatedCount, 0);
  assert.equal(secondSweep.overdueTasksFlaggedCount, 0);
});

test('Admin-configurable SLA policy thresholds dynamically alter breach evaluation', () => {
  const now = new Date('2026-11-12T10:00:00Z');
  const strictPolicy = {
    ...createDefaultSLAPolicy(),
    firstResponseSlaMinutes: 10,
    counsellingSlaHours: 24,
  };
  const recentHotLead = makeLead({
    Status: 'New Enquiry',
    Rating: 'Hot',
    Assigned_At__c: '2026-11-12 09:48:00', // 12 mins ago: On Track under 15m default, Breached under 10m Admin rule
  });

  const defaultEval = evaluateLeadSlaStatus(recentHotLead, createDefaultSLAPolicy(), [], now);
  assert.equal(defaultEval.breached, false);

  const strictEval = evaluateLeadSlaStatus(recentHotLead, strictPolicy, [], now);
  assert.equal(strictEval.breached, true);
  assert.equal(strictEval.status, 'Breached - 15m');

  const deadlines = computeLeadSlaDeadlines(recentHotLead, strictPolicy, now);
  assert.ok(deadlines.firstResponseDueAt > '');
  assert.ok(deadlines.counsellingDueAt > '');
  void SEED_LEADS;
});
