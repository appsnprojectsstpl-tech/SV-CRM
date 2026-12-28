import test from 'node:test';
import assert from 'node:assert/strict';
import { repository } from './dataLayer';
import { SALESFORCE_OPPORTUNITY_STAGES } from '../metadata/opportunityMapping';

test('Opportunity 4-stage workflow updates probability, tasks, Account promotion, and Campaign ROI', () => {
  repository.resetToSeedData();

  const admin = repository.getUsers().find(u => u.UserRoleName === 'Super Admin')!;
  assert.ok(admin, 'Super Admin user must exist');

  // 1. Seeded Opportunities strictly use the 4 SVP stages
  const opps = repository.getOpportunities();
  assert.ok(opps.length >= 4);
  for (const opp of opps) {
    assert.ok(
      SALESFORCE_OPPORTUNITY_STAGES.includes(opp.StageName),
      `Unexpected Opportunity stage: ${opp.StageName}`
    );
  }

  // 2. Advancing Joined Demo (25%) -> Fee Quote & EMI (60%) auto-creates High-Priority Fee & Seat Task
  const updatedToQuote = repository.updateRecord(
    'Opportunity',
    'opp-2',
    { StageName: 'Fee Quote & EMI' },
    admin
  );
  assert.equal(updatedToQuote.StageName, 'Fee Quote & EMI');
  assert.equal(updatedToQuote.Probability, 60);
  assert.equal(updatedToQuote.ForecastCategoryName, 'Commit');
  assert.equal(updatedToQuote.ExpectedRevenue, Math.round(185000 * 0.6));
  assert.equal(updatedToQuote.NextStep, 'Finalize Scholarship / EMI & Collect Registration Fee');

  const feeTask = repository
    .getTasks()
    .find(t => t.Related_Record_Id__c === 'opp-2' && t.Subject.startsWith('Collect Registration Fee'));
  assert.ok(feeTask, 'Expected auto-created High-Priority Fee & Seat Confirmation Task');
  assert.equal(feeTask.Priority, 'High');

  // 3. Advancing Fee Quote & EMI -> Closed Won (100%) creates Onboarding Task, promotes Account & updates Campaign ROI
  const accBefore = repository.getAccounts().find(a => a.id === 'acc-3');
  const cmpBefore = repository.getCampaigns().find(c => c.id === 'cmp-2');
  const prevEnrolments = Number(cmpBefore?.Enrolments_Count__c ?? 0);

  const wonOpp = repository.updateRecord(
    'Opportunity',
    'opp-2',
    { StageName: 'Closed Won' },
    admin
  );
  assert.equal(wonOpp.StageName, 'Closed Won');
  assert.equal(wonOpp.Probability, 100);
  assert.equal(wonOpp.ForecastCategoryName, 'Closed');
  assert.equal(wonOpp.IsClosed, true);
  assert.equal(wonOpp.IsWon, true);
  assert.equal(wonOpp.ExpectedRevenue, 185000);

  const onboardingTask = repository
    .getTasks()
    .find(t => t.Related_Record_Id__c === 'opp-2' && t.Subject.startsWith('Student Onboarding'));
  assert.ok(onboardingTask, 'Expected Student Onboarding & Batch Allocation Task');

  if (accBefore?.Type === 'Prospect') {
    const accAfter = repository.getAccounts().find(a => a.id === 'acc-3');
    assert.equal(accAfter?.Type, 'Customer - Direct');
  }
  const cmpAfter = repository.getCampaigns().find(c => c.id === 'cmp-2');
  assert.equal(Number(cmpAfter?.Enrolments_Count__c ?? 0), prevEnrolments + 1);

  // 4. Transitioning to Closed Lost closes open tasks & zeroes ExpectedRevenue
  const lostOpp = repository.updateRecord(
    'Opportunity',
    'opp-4',
    { StageName: 'Closed Lost', Loss_Reason__c: 'Deferred to Next Batch' },
    admin
  );
  assert.equal(lostOpp.StageName, 'Closed Lost');
  assert.equal(lostOpp.Probability, 0);
  assert.equal(lostOpp.ForecastCategoryName, 'Omitted');
  assert.equal(lostOpp.ExpectedRevenue, 0);
  assert.equal(lostOpp.IsClosed, true);
  assert.equal(lostOpp.IsWon, false);
  assert.equal(lostOpp.Loss_Reason__c, 'Deferred to Next Batch');
});
