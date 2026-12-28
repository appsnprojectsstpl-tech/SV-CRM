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

test('2 Distributed Allocation Queues split 4 counsellors cleanly without overlap and route leads accurately', () => {
  const queues = createDefaultAllocationQueues();
  assert.equal(queues.length, 2);

  const q1Members = queues[0].members.map(m => m.userId);
  const q2Members = queues[1].members.map(m => m.userId);
  assert.deepEqual(q1Members, ['usr-3', 'usr-5']); // Amitabh Verma & Neha Kulkarni
  assert.deepEqual(q2Members, ['usr-6', 'usr-13']); // Rohan Deshmukh & Kavya Nair
  assert.equal(q1Members.some(id => q2Members.includes(id)), false);

  assert.equal(queues[0].assignmentMode, 'FirstAvailable');
  assert.equal(queues[1].assignmentMode, 'FirstAvailable');

  const q1Match = matchAllocationQueue(
    makeLead({ Campaign__c: 'cmp-1', CourseName__c: 'PG Program in Data Analytics & AI', Channel_Source__c: 'Facebook' }),
    queues
  );
  assert.equal(q1Match?.id, 'queue-1');

  const q2Match = matchAllocationQueue(
    makeLead({ Campaign__c: 'cmp-4', Training_Type__c: 'Finance & Accounts', Channel_Source__c: 'LinkedIn' }),
    queues
  );
  assert.equal(q2Match?.id, 'queue-2');

  const hrMatch = matchAllocationQueue(
    makeLead({ Training_Type__c: 'HR Management', Channel_Source__c: 'WhatsApp' }),
    queues
  );
  assert.equal(hrMatch?.id, 'queue-2');

  const fallbackMatch = matchAllocationQueue(
    makeLead({ Training_Type__c: undefined, Campaign__c: undefined, Channel_Source__c: 'Walk-in' }),
    queues
  );
  assert.equal(fallbackMatch?.id, 'queue-2');
});

test('FirstAvailable assigns to first available counsellor and moves to next available when primary is unavailable or excluded', () => {
  const queues = createDefaultAllocationQueues();
  const istNoon = new Date('2026-11-12T06:00:00Z');
  const q1 = queues.find(q => q.id === 'queue-1')!;
  const q2 = queues.find(q => q.id === 'queue-2')!;

  // First incoming Queue 1 lead goes to first available counsellor: Amitabh Verma (usr-3)
  const q1First = allocateLeadFromQueue(q1, [], SEED_USERS, { now: istNoon });
  assert.equal(q1First.ownerId, 'usr-3');
  assert.equal(q1First.modeUsed, 'FirstAvailable');
  assert.equal(q1First.queueStatus, 'Assigned');

  // If usr-3 is excluded (15m grace window timeout) or paused, assigns to next available: Neha Kulkarni (usr-5)
  const q1Next = allocateLeadFromQueue(q1, [], SEED_USERS, {
    now: istNoon,
    excludeUserIds: ['usr-3'],
    forceAutoAssign: true,
  });
  assert.equal(q1Next.ownerId, 'usr-5');

  const q1PausedPrimary: AllocationQueue = {
    ...q1,
    members: q1.members.map(m => (m.userId === 'usr-3' ? { ...m, isAvailable: false } : m)),
  };
  const q1Backup = allocateLeadFromQueue(q1PausedPrimary, [], SEED_USERS, { now: istNoon });
  assert.equal(q1Backup.ownerId, 'usr-5');

  // Queue 2 routes first to Rohan Deshmukh (usr-6), then to Kavya Nair (usr-13)
  const q2First = allocateLeadFromQueue(q2, [], SEED_USERS, { now: istNoon });
  assert.equal(q2First.ownerId, 'usr-6');
  const q2Next = allocateLeadFromQueue(q2, [], SEED_USERS, {
    now: istNoon,
    excludeUserIds: ['usr-6'],
    forceAutoAssign: true,
  });
  assert.equal(q2Next.ownerId, 'usr-13');
});

test('LeastLoad, WeightedCapacity, RoundRobin, and QueueClaiming still allocate deterministically when configured', () => {
  const queues = createDefaultAllocationQueues();
  const istNoon = new Date('2026-11-12T06:00:00Z');
  const sampleLeads: Lead[] = [
    makeLead({ id: 'l1', OwnerId: 'usr-3', Status: 'Counselling In Progress' }),
    makeLead({ id: 'l2', OwnerId: 'usr-3', Status: 'New Enquiry' }),
  ];

  const leastQueue: AllocationQueue = { ...queues[0], assignmentMode: 'LeastLoad' };
  const leastDecision = allocateLeadFromQueue(leastQueue, sampleLeads, SEED_USERS, { now: istNoon });
  assert.equal(leastDecision.ownerId, 'usr-5');
  assert.equal(leastDecision.modeUsed, 'LeastLoad');

  const weightedQueue: AllocationQueue = { ...queues[1], assignmentMode: 'WeightedCapacity' };
  const evenLeads = [
    makeLead({ id: 'w1', OwnerId: 'usr-6' }), // weight 3, cap 15
    makeLead({ id: 'w2', OwnerId: 'usr-13' }), // weight 2, cap 15
  ];
  const wRes = allocateLeadFromQueue(weightedQueue, evenLeads, SEED_USERS, { now: istNoon });
  assert.equal(wRes.ownerId, 'usr-6');
  assert.equal(wRes.modeUsed, 'WeightedCapacity');

  const rrQueue: AllocationQueue = {
    ...queues[0],
    assignmentMode: 'RoundRobin',
    roundRobinCursor: 0,
  };
  const r1 = allocateLeadFromQueue(rrQueue, [], SEED_USERS, { now: istNoon });
  const r2 = allocateLeadFromQueue({ ...rrQueue, roundRobinCursor: r1.nextCursor }, [], SEED_USERS, {
    now: istNoon,
  });
  assert.deepEqual([r1.ownerId, r2.ownerId], ['usr-3', 'usr-5']);

  const claimQueue: AllocationQueue = { ...queues[1], assignmentMode: 'QueueClaiming' };
  const poolRes = allocateLeadFromQueue(claimQueue, [], SEED_USERS, { now: istNoon });
  assert.equal(poolRes.queueStatus, 'Queued - Unclaimed');
  assert.equal(poolRes.ownerId, 'queue-2');

  const forcedRes = allocateLeadFromQueue(claimQueue, [], SEED_USERS, { now: istNoon, forceAutoAssign: true });
  assert.equal(forcedRes.queueStatus, 'Assigned');
  assert.ok(['usr-6', 'usr-13'].includes(forcedRes.ownerId));
});

test('Capacity limit and IST shift window limits exclude full or off-shift counsellors', () => {
  const queues = createDefaultAllocationQueues();
  const q1: AllocationQueue = {
    ...queues[0],
    enforceShiftLimits: true,
    members: queues[0].members.map(m =>
      m.userId === 'usr-3'
        ? { ...m, maxActiveLeads: 1, shiftStartHour: 8, shiftEndHour: 21, shiftDays: 'Mon-Sat' }
        : { ...m, shiftStartHour: 0, shiftEndHour: 24, shiftDays: 'All Days' }
    ),
  };

  // Sunday 03:00 AM IST -> 2026-11-14T21:30:00Z
  const istNightSunday = new Date('2026-11-14T21:30:00Z');
  const nightMember: QueueMemberConfig = q1.members[0];
  assert.equal(isMemberWithinShift(nightMember, istNightSunday), false);

  const nightEligibility = evaluateQueueMemberEligibility(q1, [], SEED_USERS, istNightSunday);
  const eligibleIds = nightEligibility.filter(e => e.eligible).map(e => e.member.userId);
  assert.deepEqual(eligibleIds, ['usr-5']);

  const istNoon = new Date('2026-11-12T06:00:00Z');
  const leadsAtCap = [makeLead({ id: 'cap-1', OwnerId: 'usr-3', Status: 'Counselling In Progress' })];
  const dayEligibility = evaluateQueueMemberEligibility(q1, leadsAtCap, SEED_USERS, istNoon);
  const usr3State = dayEligibility.find(e => e.member.userId === 'usr-3')!;
  assert.equal(usr3State.eligible, false);
  assert.ok(usr3State.ineligibleReason?.includes('At Capacity'));
});

test('15-Minute Grace Window protects leads under 15m and auto-reassigns to next available counsellor at >=15m', () => {
  const now = new Date('2026-11-12T10:00:00Z'); // 15:30 IST Thursday
  const policy = createDefaultSLAPolicy();
  const queues = createDefaultAllocationQueues();

  assert.equal(policy.firstResponseSlaMinutes, 15);
  assert.equal(policy.warmResponseSlaMinutes, 15);

  // 14 minutes elapsed -> still inside 15-minute grace window -> NO reassignment
  const withinGraceLead = makeLead({
    id: 'ld-grace-ok',
    Name: 'Within Grace Learner',
    Status: 'New Enquiry',
    Rating: 'Warm',
    OwnerId: 'usr-3',
    OwnerName: 'Amitabh Verma',
    Allocation_Queue_Id__c: 'queue-1',
    Queue_Status__c: 'Assigned',
    Assigned_At__c: '2026-11-12 09:46:00',
    Last_Activity_Date__c: '2026-11-12 09:46:00',
    SLA_Reassign_Count__c: 0,
  });
  const graceCheck = evaluateLeadSlaStatus(withinGraceLead, policy, queues, now);
  assert.equal(graceCheck.breached, false);
  assert.equal(graceCheck.elapsedMinutes, 14);

  const graceSweep = runSlaSchedulerSweep({
    leads: [withinGraceLead],
    tasks: [],
    queues,
    users: SEED_USERS,
    policy,
    now,
  });
  assert.equal(graceSweep.reassignedCount, 0);
  assert.equal(graceSweep.updatedLeads[0].OwnerId, 'usr-3');

  // 16 minutes elapsed -> 15m grace expired -> reassigns to next available counsellor in same queue!
  const q1ExpiredLead = makeLead({
    id: 'ld-grace-q1',
    Name: 'Aarav Grace Test',
    Status: 'New Enquiry',
    Rating: 'Warm',
    OwnerId: 'usr-3',
    OwnerName: 'Amitabh Verma',
    Allocation_Queue_Id__c: 'queue-1',
    Allocation_Queue_Name__c: 'Queue 1 — Analytics, Tech & Marketing',
    Queue_Status__c: 'Assigned',
    Assigned_At__c: '2026-11-12 09:44:00',
    Last_Activity_Date__c: '2026-11-12 09:44:00',
    SLA_Reassign_Count__c: 0,
  });

  const q2ExpiredLead = makeLead({
    id: 'ld-grace-q2',
    Name: 'Meenakshi Sundaram',
    Status: 'New Enquiry',
    Rating: 'Hot',
    OwnerId: 'usr-6',
    OwnerName: 'Rohan Deshmukh',
    Allocation_Queue_Id__c: 'queue-2',
    Allocation_Queue_Name__c: 'Queue 2 — Finance, Leadership, HR & Referral',
    Queue_Status__c: 'Assigned',
    Assigned_At__c: '2026-11-12 09:35:00',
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
    Queue_Status__c: 'Reassigned (SLA)',
    Assigned_At__c: '2026-11-12 09:30:00',
    Last_Activity_Date__c: '2026-11-12 09:30:00',
    SLA_Reassign_Count__c: 2,
  });

  const breached48hLead = makeLead({
    id: 'ld-b48',
    Name: 'Tushar Bhalla',
    Status: 'Counselling In Progress',
    Rating: 'Warm',
    OwnerId: 'usr-5',
    OwnerName: 'Neha Kulkarni',
    Allocation_Queue_Id__c: 'queue-1',
    Queue_Status__c: 'Assigned',
    Assigned_At__c: '2026-11-10 04:00:00',
    Last_Activity_Date__c: '2026-11-10 07:00:00',
    SLA_Reassign_Count__c: 0,
  });

  const sweep = runSlaSchedulerSweep({
    leads: [q1ExpiredLead, q2ExpiredLead, breachedMaxReassignLead, breached48hLead],
    tasks: SEED_TASKS,
    queues,
    users: SEED_USERS,
    policy,
    now,
    notifiedOverdueTaskIds: [],
  });

  assert.equal(sweep.reassignedCount, 2);
  assert.equal(sweep.escalatedCount, 2);
  assert.ok(sweep.overdueTasksFlaggedCount >= 1);

  const afterQ1 = sweep.updatedLeads.find(l => l.id === 'ld-grace-q1')!;
  assert.equal(afterQ1.OwnerId, 'usr-5');
  assert.equal(afterQ1.OwnerName, 'Neha Kulkarni');
  assert.equal(afterQ1.Queue_Status__c, 'Reassigned (SLA)');
  assert.equal(afterQ1.SLA_Reassign_Count__c, 1);

  const afterQ2 = sweep.updatedLeads.find(l => l.id === 'ld-grace-q2')!;
  assert.equal(afterQ2.OwnerId, 'usr-13');
  assert.equal(afterQ2.OwnerName, 'Kavya Nair');
  assert.equal(afterQ2.Queue_Status__c, 'Reassigned (SLA)');

  const afterMax = sweep.updatedLeads.find(l => l.id === 'ld-bmax')!;
  assert.equal(afterMax.Queue_Status__c, 'Escalated (SLA)');
  assert.equal(afterMax.SLA_Status__c, 'Escalated');
  assert.equal(afterMax.Escalated_To_Id__c, 'usr-2');

  const after48 = sweep.updatedLeads.find(l => l.id === 'ld-b48')!;
  assert.equal(after48.Queue_Status__c, 'Escalated (SLA)');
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
    Assigned_At__c: '2026-11-12 09:48:00',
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
