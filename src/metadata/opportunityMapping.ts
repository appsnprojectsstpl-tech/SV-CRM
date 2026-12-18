/**
 * SV CRM - Admissions Opportunity Stage & Picklist Mapping
 * Maps StageName -> Probability, ForecastCategoryName, IsClosed, IsWon
 */

import {
  ForecastCategoryName,
  Opportunity,
  OpportunityLeadSource,
  OpportunityStage,
  SalesforceLeadSource,
} from '../types/crm';
import { normalizeLeadSource } from './salesforceMappings';

export const SALESFORCE_OPPORTUNITY_STAGES: OpportunityStage[] = [
  'Joined Demo',
  'Fee Quote Shared',
  'Fee Negotiation / EMI Review',
  'On Hold / Next Batch',
  'Closed Won',
  'Closed Lost',
];

export const OPPORTUNITY_LOSS_REASONS: string[] = [
  'High Fee',
  'Joined Competitor',
  'Location Preference',
  'Course Schedule Clash',
  'Financial Constraint',
  'Not Interested',
  'Deferred to Next Batch',
  'Unresponsive / No Show',
];

export const STAGE_METADATA_MAP: Record<
  OpportunityStage,
  { probability: number; forecastCategory: ForecastCategoryName; isClosed: boolean; isWon: boolean }
> = {
  'Joined Demo': { probability: 20, forecastCategory: 'Pipeline', isClosed: false, isWon: false },
  'Fee Quote Shared': { probability: 50, forecastCategory: 'Best Case', isClosed: false, isWon: false },
  'Fee Negotiation / EMI Review': { probability: 80, forecastCategory: 'Commit', isClosed: false, isWon: false },
  'On Hold / Next Batch': { probability: 25, forecastCategory: 'Pipeline', isClosed: false, isWon: false },
  'Closed Won': { probability: 100, forecastCategory: 'Closed', isClosed: true, isWon: true },
  'Closed Lost': { probability: 0, forecastCategory: 'Omitted', isClosed: true, isWon: false },
};

export function mapLeadSourceToSalesforceOpportunity(leadSource?: string): OpportunityLeadSource {
  return normalizeLeadSource(leadSource);
}

/** Preserves Contact.LeadSource standard values until Contact picklists are reviewed */
export function mapLeadSourceToContactSource(leadSource?: string): SalesforceLeadSource {
  switch (leadSource) {
    case 'Website':
    case 'Website / Digital':
    case 'WhatsApp / Social':
    case 'Facebook':
    case 'Instagram':
    case 'Google Ads':
    case 'LinkedIn':
    case 'WhatsApp':
    case 'Web':
      return 'Web';
    case 'Walk-in':
    case 'Phone / Walk-in':
    case 'Phone Inquiry':
      return 'Phone Inquiry';
    case 'Referral':
    case 'Partner Referral':
      return 'Partner Referral';
    case 'Campus / Event':
    default:
      return 'Other';
  }
}

export function normalizeLegacyStageToSalesforce(stage?: string): OpportunityStage {
  if (!stage) return 'Joined Demo';
  if (stage in STAGE_METADATA_MAP) return stage as OpportunityStage;
  switch (stage) {
    case 'Prospecting':
    case 'Qualification':
    case 'Needs Analysis':
    case 'Value Proposition':
    case 'New':
    case 'Contacted':
    case 'Counselling Done':
    case 'Demo Attended':
      return 'Joined Demo';
    case 'Id. Decision Makers':
    case 'Perception Analysis':
    case 'Proposal/Price Quote':
      return 'Fee Quote Shared';
    case 'Negotiation/Review':
    case 'Negotiation':
      return 'Fee Negotiation / EMI Review';
    case 'On Hold':
      return 'On Hold / Next Batch';
    case 'Enrolled':
      return 'Closed Won';
    case 'Lost':
      return 'Closed Lost';
    default:
      return 'Joined Demo';
  }
}

export function computeSalesforceOpportunityFields(
  opp: Partial<Opportunity> & Record<string, any>,
  stageChanged = false
): Partial<Opportunity> {
  const rawStage = opp.StageName || opp.stage;
  const stageName = normalizeLegacyStageToSalesforce(rawStage);
  const stageMeta = STAGE_METADATA_MAP[stageName];
  const wasLegacyStageMigrated = Boolean(rawStage && rawStage !== stageName);

  const amount = opp.Amount !== undefined ? Number(opp.Amount) : opp.expectedFee !== undefined ? Number(opp.expectedFee) : 0;
  const probability =
    stageChanged || wasLegacyStageMigrated || opp.Probability === undefined
      ? stageMeta.probability
      : Number(opp.Probability);
  const forecastCategory =
    stageChanged || wasLegacyStageMigrated || !opp.ForecastCategoryName
      ? stageMeta.forecastCategory
      : opp.ForecastCategoryName;
  const expectedRevenue = Math.round((amount * probability) / 100);

  return {
    StageName: stageName,
    Probability: probability,
    ForecastCategoryName: forecastCategory,
    Amount: amount,
    ExpectedRevenue: expectedRevenue,
    IsClosed: stageMeta.isClosed,
    IsWon: stageMeta.isWon,
  };
}
