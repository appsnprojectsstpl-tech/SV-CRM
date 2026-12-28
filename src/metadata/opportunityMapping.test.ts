import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SALESFORCE_OPPORTUNITY_STAGES,
  OPPORTUNITY_LOSS_REASONS,
  STAGE_METADATA_MAP,
  mapLeadSourceToSalesforceOpportunity,
  normalizeLegacyStageToSalesforce,
  computeSalesforceOpportunityFields,
} from './opportunityMapping';
import { OBJECT_SCHEMAS } from './objectSchemas';

test('Opportunity has 4 streamlined training-institute admissions stages in exact order', () => {
  assert.deepEqual(SALESFORCE_OPPORTUNITY_STAGES, [
    'Joined Demo',
    'Fee Quote & EMI',
    'Closed Won',
    'Closed Lost',
  ]);
});

test('Stage metadata maps probabilities, forecast categories, and closed/won flags accurately', () => {
  assert.deepEqual(STAGE_METADATA_MAP['Joined Demo'], {
    probability: 25,
    forecastCategory: 'Pipeline',
    isClosed: false,
    isWon: false,
  });
  assert.deepEqual(STAGE_METADATA_MAP['Fee Quote & EMI'], {
    probability: 60,
    forecastCategory: 'Commit',
    isClosed: false,
    isWon: false,
  });
  assert.deepEqual(STAGE_METADATA_MAP['Closed Won'], {
    probability: 100,
    forecastCategory: 'Closed',
    isClosed: true,
    isWon: true,
  });
  assert.deepEqual(STAGE_METADATA_MAP['Closed Lost'], {
    probability: 0,
    forecastCategory: 'Omitted',
    isClosed: true,
    isWon: false,
  });
});

test('Opportunity schema deactivates Type, syncs LeadSource with Lead, and includes all 8 Loss Reasons', () => {
  const oppSchema = OBJECT_SCHEMAS.Opportunity;
  assert.equal(oppSchema.fields.some(f => f.apiName === 'Type'), false);
  assert.equal(oppSchema.sections.some(s => s.fields.includes('Type')), false);

  const leadSourceField = oppSchema.fields.find(f => f.apiName === 'LeadSource');
  assert.deepEqual(leadSourceField?.picklistOptions, [
    'Website / Digital',
    'WhatsApp / Social',
    'Phone / Walk-in',
    'Referral',
    'Campus / Event',
    'Other',
  ]);

  const lossReasonField = oppSchema.fields.find(f => f.apiName === 'Loss_Reason__c');
  assert.deepEqual(lossReasonField?.picklistOptions, OPPORTUNITY_LOSS_REASONS);
  assert.ok(lossReasonField?.picklistOptions?.includes('Deferred to Next Batch'));
  assert.ok(lossReasonField?.picklistOptions?.includes('Unresponsive / No Show'));
});

test('computeSalesforceOpportunityFields calculates ExpectedRevenue and updates stage-derived fields on stage change', () => {
  const result = computeSalesforceOpportunityFields(
    { StageName: 'Fee Quote & EMI', Amount: 1200000, Probability: 25, ForecastCategoryName: 'Pipeline' },
    true
  );

  assert.equal(result.StageName, 'Fee Quote & EMI');
  assert.equal(result.Probability, 60);
  assert.equal(result.ForecastCategoryName, 'Commit');
  assert.equal(result.ExpectedRevenue, 720000);
  assert.equal(result.IsClosed, false);
  assert.equal(result.IsWon, false);
});

test('computeSalesforceOpportunityFields preserves manual probability override when stage did not change', () => {
  const result = computeSalesforceOpportunityFields(
    { StageName: 'Fee Quote & EMI', Amount: 200000, Probability: 75, ForecastCategoryName: 'Commit' },
    false
  );

  assert.equal(result.Probability, 75);
  assert.equal(result.ExpectedRevenue, 150000);
});

test('Legacy B2B and 6-stage Opportunity stages normalize cleanly to the 4 approved SVP stages', () => {
  assert.equal(normalizeLegacyStageToSalesforce('Prospecting'), 'Joined Demo');
  assert.equal(normalizeLegacyStageToSalesforce('Qualification'), 'Joined Demo');
  assert.equal(normalizeLegacyStageToSalesforce('Needs Analysis'), 'Joined Demo');
  assert.equal(normalizeLegacyStageToSalesforce('Value Proposition'), 'Joined Demo');
  assert.equal(normalizeLegacyStageToSalesforce('Proposal/Price Quote'), 'Fee Quote & EMI');
  assert.equal(normalizeLegacyStageToSalesforce('Negotiation/Review'), 'Fee Quote & EMI');
  assert.equal(normalizeLegacyStageToSalesforce('Fee Quote Shared'), 'Fee Quote & EMI');
  assert.equal(normalizeLegacyStageToSalesforce('Fee Negotiation / EMI Review'), 'Fee Quote & EMI');
  assert.equal(normalizeLegacyStageToSalesforce('On Hold / Next Batch'), 'Fee Quote & EMI');
  assert.equal(normalizeLegacyStageToSalesforce('On Hold'), 'Fee Quote & EMI');
  assert.equal(normalizeLegacyStageToSalesforce('Enrolled'), 'Closed Won');
  assert.equal(normalizeLegacyStageToSalesforce('Lost'), 'Closed Lost');

  assert.equal(mapLeadSourceToSalesforceOpportunity('LinkedIn'), 'Website / Digital');
  assert.equal(mapLeadSourceToSalesforceOpportunity('Web'), 'Website / Digital');
  assert.equal(mapLeadSourceToSalesforceOpportunity('WhatsApp'), 'WhatsApp / Social');
  assert.equal(mapLeadSourceToSalesforceOpportunity('Walk-in'), 'Phone / Walk-in');
  assert.equal(mapLeadSourceToSalesforceOpportunity('Partner Referral'), 'Referral');
  assert.equal(mapLeadSourceToSalesforceOpportunity('Purchased List'), 'Other');
  assert.equal(mapLeadSourceToSalesforceOpportunity('Unknown'), 'Other');
});
