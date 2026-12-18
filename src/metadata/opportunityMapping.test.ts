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

test('Opportunity has 6 clear training-institute admissions stages in exact order', () => {
  assert.deepEqual(SALESFORCE_OPPORTUNITY_STAGES, [
    'Joined Demo',
    'Fee Quote Shared',
    'Fee Negotiation / EMI Review',
    'On Hold / Next Batch',
    'Closed Won',
    'Closed Lost',
  ]);
});

test('Stage metadata maps probabilities, forecast categories, and closed/won flags accurately', () => {
  assert.deepEqual(STAGE_METADATA_MAP['Joined Demo'], {
    probability: 20,
    forecastCategory: 'Pipeline',
    isClosed: false,
    isWon: false,
  });
  assert.deepEqual(STAGE_METADATA_MAP['Fee Quote Shared'], {
    probability: 50,
    forecastCategory: 'Best Case',
    isClosed: false,
    isWon: false,
  });
  assert.deepEqual(STAGE_METADATA_MAP['Fee Negotiation / EMI Review'], {
    probability: 80,
    forecastCategory: 'Commit',
    isClosed: false,
    isWon: false,
  });
  assert.deepEqual(STAGE_METADATA_MAP['On Hold / Next Batch'], {
    probability: 25,
    forecastCategory: 'Pipeline',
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
    { StageName: 'Fee Negotiation / EMI Review', Amount: 1200000, Probability: 50, ForecastCategoryName: 'Best Case' },
    true
  );

  assert.equal(result.StageName, 'Fee Negotiation / EMI Review');
  assert.equal(result.Probability, 80);
  assert.equal(result.ForecastCategoryName, 'Commit');
  assert.equal(result.ExpectedRevenue, 960000);
  assert.equal(result.IsClosed, false);
  assert.equal(result.IsWon, false);
});

test('computeSalesforceOpportunityFields preserves manual probability override when stage did not change', () => {
  const result = computeSalesforceOpportunityFields(
    { StageName: 'Fee Quote Shared', Amount: 200000, Probability: 65, ForecastCategoryName: 'Best Case' },
    false
  );

  assert.equal(result.Probability, 65);
  assert.equal(result.ExpectedRevenue, 130000);
});

test('Legacy B2B Opportunity stages and lead sources normalize cleanly to approved institute values', () => {
  assert.equal(normalizeLegacyStageToSalesforce('Prospecting'), 'Joined Demo');
  assert.equal(normalizeLegacyStageToSalesforce('Qualification'), 'Joined Demo');
  assert.equal(normalizeLegacyStageToSalesforce('Needs Analysis'), 'Joined Demo');
  assert.equal(normalizeLegacyStageToSalesforce('Value Proposition'), 'Joined Demo');
  assert.equal(normalizeLegacyStageToSalesforce('Proposal/Price Quote'), 'Fee Quote Shared');
  assert.equal(normalizeLegacyStageToSalesforce('Negotiation/Review'), 'Fee Negotiation / EMI Review');
  assert.equal(normalizeLegacyStageToSalesforce('On Hold'), 'On Hold / Next Batch');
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
