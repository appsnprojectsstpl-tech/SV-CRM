import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LEAD_STAGE_SPECS,
  createDefaultLeadFlowConfig,
  evaluateLeadAssignmentRule,
  getLeadStageSpec,
  getNextRecommendedLeadStatus,
} from './leadFlow';
import { SEED_USERS } from '../data/seedData';

test('DEFAULT_LEAD_STAGE_SPECS covers all 5 institute Lead Statuses including Demo Confirmed in workflow order', () => {
  assert.deepEqual(
    DEFAULT_LEAD_STAGE_SPECS.map(s => s.status),
    [
      'New Enquiry',
      'Counselling In Progress',
      'Demo Confirmed',
      'Converted',
      'Not Converted',
    ]
  );
  assert.equal(getLeadStageSpec('Converted').isTerminal, true);
  assert.equal(getNextRecommendedLeadStatus('New Enquiry'), 'Counselling In Progress');
  assert.equal(getNextRecommendedLeadStatus('Counselling In Progress'), 'Demo Confirmed');
  assert.equal(getNextRecommendedLeadStatus('Demo Confirmed'), 'Converted');
  assert.equal(getNextRecommendedLeadStatus('Converted'), null);
});

test('evaluateLeadAssignmentRule routes Analytics/Social to Queue 1 and Finance/HR/Referral to Queue 2 using FirstAvailable', () => {
  const config = createDefaultLeadFlowConfig();

  const analyticsSocialMatch = evaluateLeadAssignmentRule(
    {
      Campaign__c: 'cmp-1',
      CourseName__c: 'PG Program in Data Analytics & AI',
      Channel_Source__c: 'Facebook',
      City: 'Bengaluru',
      Rating: 'Hot',
    },
    config,
    SEED_USERS
  );
  assert.equal(analyticsSocialMatch.queueId, 'queue-1');
  assert.equal(analyticsSocialMatch.matchedRuleId, 'lar-1');
  assert.equal(analyticsSocialMatch.taskPriority, 'High');
  assert.equal(analyticsSocialMatch.queueStatus, 'Assigned');
  assert.equal(analyticsSocialMatch.ownerId, 'usr-3'); // First available in Queue 1

  const financeMatch = evaluateLeadAssignmentRule(
    {
      Campaign__c: 'cmp-4',
      Training_Type__c: 'Finance & Accounts',
      Channel_Source__c: 'LinkedIn',
      City: 'Chennai',
      Rating: 'Warm',
    },
    config,
    SEED_USERS
  );
  assert.equal(financeMatch.queueId, 'queue-2');
  assert.equal(financeMatch.matchedRuleId, 'lar-2');
  assert.equal(financeMatch.taskPriority, 'High');
  assert.equal(financeMatch.queueStatus, 'Assigned');
  assert.equal(financeMatch.ownerId, 'usr-6'); // First available in Queue 2

  const referralMatch = evaluateLeadAssignmentRule(
    { Channel_Source__c: 'Referral', City: 'Jaipur', Rating: 'Warm' },
    config,
    SEED_USERS
  );
  assert.equal(referralMatch.queueId, 'queue-2');
  assert.equal(referralMatch.queueStatus, 'Assigned');
  assert.equal(referralMatch.ownerId, 'usr-6');
  assert.equal(referralMatch.matchedRuleId, 'lar-2');
});

test('evaluateLeadAssignmentRule elevates Hot priority even on Normal-priority rules', () => {
  const config = createDefaultLeadFlowConfig();
  const match = evaluateLeadAssignmentRule(
    { Channel_Source__c: 'Walk-in', City: 'Jaipur', Rating: 'Hot' },
    config,
    SEED_USERS
  );
  assert.equal(match.queueId, 'queue-2');
  assert.equal(match.matchedRuleId, 'lar-3');
  assert.equal(match.taskPriority, 'High');
});

test('evaluateLeadAssignmentRule falls back to Admin when all Counsellors are frozen or inactive', () => {
  const config = createDefaultLeadFlowConfig();
  const first = evaluateLeadAssignmentRule(
    { Channel_Source__c: 'Walk-in', City: 'Jaipur', Rating: 'Warm' },
    config,
    SEED_USERS
  );
  assert.equal(first.matchedRuleId, 'lar-3');
  assert.equal(first.queueId, 'queue-2');
  assert.equal(first.ownerId, 'usr-6');

  // Freeze all 4 Counsellors and verify escalation/fallback routes cleanly to Operations Admin (usr-2)
  const usersWithAllCounsellorsFrozen = SEED_USERS.map(u =>
    u.UserRoleName === 'Counsellor' ? { ...u, IsFrozen: true } : u
  );
  const afterFreeze = evaluateLeadAssignmentRule(
    { Campaign__c: 'cmp-1', Channel_Source__c: 'Facebook', City: 'Jaipur', Rating: 'Hot' },
    config,
    usersWithAllCounsellorsFrozen
  );
  assert.equal(afterFreeze.ownerId, 'usr-2');
  assert.equal(afterFreeze.queueStatus, 'Escalated (SLA)');
});
