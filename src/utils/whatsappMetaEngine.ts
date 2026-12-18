/**
 * SV CRM - Pure Meta Ads & WhatsApp Business Attribution, Deduplication & Analytics Engine
 * Decoupled pure logic so every rule is deterministically unit-tested via node:test.
 */

import {
  Campaign,
  CampaignTouchpoint,
  Lead,
  Opportunity,
  User,
  WhatsAppMessage,
} from '../types/crm';

export interface IncomingReferralInput {
  sourceUrl?: string;
  sourceType?: string;
  sourceId?: string; // Meta Ad ID
  campaignId?: string; // Meta Campaign ID
  headline?: string;
  body?: string;
  ctwaClid?: string;
  sourcePlatform?: 'Facebook' | 'Instagram' | 'WhatsApp';
}

export interface AttributionResolution {
  channelSource: 'Facebook' | 'Instagram' | 'WhatsApp';
  sourceType: 'Click-to-WhatsApp' | 'Organic WhatsApp';
  attributionStatus:
    | 'Meta Attributed'
    | 'WhatsApp – Organic'
    | 'WhatsApp – Unknown Campaign';
  matchedCampaign?: Campaign;
  metaCampaignId?: string;
  metaAdId?: string;
  metaAdHeadline?: string;
  metaReferralUrl?: string;
  metaCtwaClid?: string;
  reason: string;
}

/**
 * Normalizes any mobile phone string (including Indian 10-digit, 0-prefixed, 91-prefixed,
 * or international numbers with spaces/dashes/parens) into a canonical E.164 key (e.g. "+919876543210").
 */
export function normalizeMobileE164(rawPhone: string | undefined | null): string {
  const raw = String(rawPhone || '').trim();
  if (!raw) return '';

  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';

  // 10-digit Indian mobile (starts with 6-9)
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  // 11-digit Indian mobile with leading 0 (e.g. 09876543210)
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`;
  }
  // 12-digit Indian mobile starting with 91
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+${digits}`;
  }
  // Already has explicit international + or country code length (11-15 digits)
  if (hasPlus || digits.length >= 11) {
    return `+${digits.slice(0, 15)}`;
  }
  return `+${digits}`;
}

/**
 * Parses comma/whitespace-separated Meta Ad IDs stored on a Campaign.
 */
export function parseCampaignMetaAdIds(rawAdIds: string | undefined): string[] {
  if (!rawAdIds) return [];
  return rawAdIds
    .split(/[,\s;]+/)
    .map(v => v.trim())
    .filter(Boolean);
}

/**
 * Honest Meta Ad & Campaign Attribution Engine.
 * Rules:
 *  1. If no referral metadata is present -> classify strictly as "WhatsApp – Organic".
 *  2. If referral is present, attempt exact match against CRM Campaigns via:
 *     (a) Meta Ad ID (`referral.sourceId` in `campaign.Meta_Ad_Ids__c`)
 *     (b) Meta Campaign ID (`referral.campaignId` === `campaign.Meta_Campaign_Id__c`)
 *  3. If referral is present but no CRM Campaign matches -> classify honestly as
 *     "WhatsApp – Unknown Campaign" (NEVER invent or guess a campaign!).
 */
export function resolveMetaCampaignAttribution(
  referral: IncomingReferralInput | undefined,
  campaigns: Campaign[]
): AttributionResolution {
  const hasReferral = Boolean(
    referral &&
      (referral.sourceId ||
        referral.campaignId ||
        referral.ctwaClid ||
        referral.headline ||
        referral.sourceUrl)
  );

  if (!hasReferral || !referral) {
    return {
      channelSource: 'WhatsApp',
      sourceType: 'Organic WhatsApp',
      attributionStatus: 'WhatsApp – Organic',
      reason: 'No Meta advertisement referral metadata in webhook payload.',
    };
  }

  const platform: 'Facebook' | 'Instagram' | 'WhatsApp' =
    referral.sourcePlatform === 'Instagram'
      ? 'Instagram'
      : referral.sourcePlatform === 'Facebook'
      ? 'Facebook'
      : String(referral.sourceUrl || '').toLowerCase().includes('instagram')
      ? 'Instagram'
      : 'Facebook';

  const adId = referral.sourceId?.trim();
  const campId = referral.campaignId?.trim();

  // Priority 1: Exact Meta Ad ID match
  if (adId) {
    const matchedByAd = campaigns.find(c => parseCampaignMetaAdIds(c.Meta_Ad_Ids__c).includes(adId));
    if (matchedByAd) {
      return {
        channelSource: platform,
        sourceType: 'Click-to-WhatsApp',
        attributionStatus: 'Meta Attributed',
        matchedCampaign: matchedByAd,
        metaCampaignId: campId || matchedByAd.Meta_Campaign_Id__c,
        metaAdId: adId,
        metaAdHeadline: referral.headline,
        metaReferralUrl: referral.sourceUrl,
        metaCtwaClid: referral.ctwaClid,
        reason: `Matched Meta Ad ID ${adId} to CRM Campaign "${matchedByAd.Name}".`,
      };
    }
  }

  // Priority 2: Exact Meta Campaign ID match
  if (campId) {
    const matchedByCamp = campaigns.find(
      c => c.Meta_Campaign_Id__c && c.Meta_Campaign_Id__c.trim() === campId
    );
    if (matchedByCamp) {
      return {
        channelSource: platform,
        sourceType: 'Click-to-WhatsApp',
        attributionStatus: 'Meta Attributed',
        matchedCampaign: matchedByCamp,
        metaCampaignId: campId,
        metaAdId: adId,
        metaAdHeadline: referral.headline,
        metaReferralUrl: referral.sourceUrl,
        metaCtwaClid: referral.ctwaClid,
        reason: `Matched Meta Campaign ID ${campId} to CRM Campaign "${matchedByCamp.Name}".`,
      };
    }
  }

  // Honest fallback: referral exists, but no CRM campaign is mapped yet
  return {
    channelSource: platform,
    sourceType: 'Click-to-WhatsApp',
    attributionStatus: 'WhatsApp – Unknown Campaign',
    metaCampaignId: campId,
    metaAdId: adId,
    metaAdHeadline: referral.headline,
    metaReferralUrl: referral.sourceUrl,
    metaCtwaClid: referral.ctwaClid,
    reason: adId
      ? `Meta Ad ID ${adId} is not yet mapped to any SVP CRM Campaign; marked as WhatsApp – Unknown Campaign.`
      : 'Meta referral received without a mapped Campaign ID; marked as WhatsApp – Unknown Campaign.',
  };
}

/**
 * Evaluates Meta's messaging policy window for a Lead/conversation:
 * - Click-to-WhatsApp Ad entry point grants a FREE 72-hour reply window.
 * - Standard inbound WhatsApp message grants a 24-hour customer-service window.
 * - Outside the window, Meta requires an APPROVED WhatsApp Message Template.
 */
export function computeWhatsAppWindowStatus(
  windowExpiresAt: string | undefined,
  windowType: 'CTWA_72H' | 'SERVICE_24H' | undefined,
  nowMs: number = Date.now()
): {
  isOpen: boolean;
  requiresTemplate: boolean;
  windowLabel: string;
  remainingLabel: string;
  tone: 'green' | 'amber' | 'crimson';
} {
  if (!windowExpiresAt) {
    return {
      isOpen: false,
      requiresTemplate: true,
      windowLabel: 'No Active Inbound Window',
      remainingLabel: 'Approved Template Required',
      tone: 'amber',
    };
  }
  const expMs = Date.parse(windowExpiresAt);
  if (Number.isNaN(expMs) || expMs <= nowMs) {
    return {
      isOpen: false,
      requiresTemplate: true,
      windowLabel: '24h/72h Window Expired',
      remainingLabel: 'Approved Template Required',
      tone: 'crimson',
    };
  }

  const diffMin = Math.max(1, Math.round((expMs - nowMs) / 60000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  const remainingLabel = hrs > 0 ? `${hrs}h ${mins}m left` : `${mins}m left`;
  const isCtwa = windowType === 'CTWA_72H';

  return {
    isOpen: true,
    requiresTemplate: false,
    windowLabel: isCtwa ? '72h FREE CTWA Ad Window Open' : '24h Customer-Service Window Open',
    remainingLabel,
    tone: diffMin <= 180 ? 'amber' : 'green',
  };
}

export interface DuplicateLeadGroup {
  normalizedKey: string;
  matchType: 'Phone' | 'Email';
  leads: Lead[];
}

/**
 * Identifies duplicate Lead groups using canonical E.164 normalized mobile numbers
 * (plus exact non-placeholder emails) for Admin Duplicate Review & Merge.
 */
export function findDuplicateLeadGroups(leads: Lead[]): DuplicateLeadGroup[] {
  const byPhone = new Map<string, Lead[]>();
  const byEmail = new Map<string, Lead[]>();

  for (const lead of leads) {
    const normPhone = lead.Normalized_Phone__c || normalizeMobileE164(lead.Phone);
    if (normPhone) {
      const list = byPhone.get(normPhone) || [];
      list.push(lead);
      byPhone.set(normPhone, list);
    }

    const normEmail = String(lead.Email || '').trim().toLowerCase();
    if (normEmail && !normEmail.endsWith('@whatsapp.pending') && normEmail.includes('@')) {
      const list = byEmail.get(normEmail) || [];
      list.push(lead);
      byEmail.set(normEmail, list);
    }
  }

  const groups: DuplicateLeadGroup[] = [];
  const seenPairs = new Set<string>();

  for (const [phone, list] of byPhone.entries()) {
    if (list.length > 1) {
      const sorted = [...list].sort((a, b) => (a.createdDate || '').localeCompare(b.createdDate || ''));
      const sig = sorted.map(l => l.id).join('|');
      seenPairs.add(sig);
      groups.push({ normalizedKey: phone, matchType: 'Phone', leads: sorted });
    }
  }

  for (const [email, list] of byEmail.entries()) {
    if (list.length > 1) {
      const sorted = [...list].sort((a, b) => (a.createdDate || '').localeCompare(b.createdDate || ''));
      const sig = sorted.map(l => l.id).join('|');
      if (!seenPairs.has(sig)) {
        groups.push({ normalizedKey: email, matchType: 'Email', leads: sorted });
      }
    }
  }

  return groups;
}

export interface CampaignWhatsAppFunnelMetrics {
  campaignId: string;
  campaignName: string;
  metaCampaignId?: string;
  sourcePlatform: string;
  totalWhatsAppEnquiries: number;
  totalUniqueLeads: number;
  duplicateEnquiries: number;
  leadsAssigned: number;
  leadsContacted: number;
  qualifiedLeads: number;
  opportunitiesCreated: number;
  businessWonCount: number;
  businessWonRevenueINR: number;
  conversionRatePct: number;
  reliableSpendINR: number | null;
  costPerLeadINR: number | null;
}

export function isWhatsAppLead(lead: Lead, waLeadIds: Set<string>): boolean {
  return Boolean(
    lead.Source_Type__c === 'Click-to-WhatsApp' ||
      lead.Source_Type__c === 'Organic WhatsApp' ||
      lead.WhatsApp_Contact_Id__c ||
      lead.Attribution_Status__c ||
      lead.Channel_Source__c === 'WhatsApp' ||
      waLeadIds.has(lead.id)
  );
}

/**
 * Computes all 9 required Campaign-level WhatsApp metrics (strictly separating actual
 * WhatsApp enquiries from ad clicks, and computing CPL only when reliable spend & leads exist).
 */
export function computeCampaignWhatsAppFunnel(
  campaign: Campaign,
  allLeads: Lead[],
  allOpportunities: Opportunity[],
  allMessages: WhatsAppMessage[]
): CampaignWhatsAppFunnelMetrics {
  const waLeadIds = new Set(
    allMessages.filter(m => m.relatedObjectType === 'Lead').map(m => m.relatedObjectId)
  );

  // Leads whose primary campaign is this campaign
  const primaryLeads = allLeads.filter(l => l.Campaign__c === campaign.id);
  const waPrimaryLeads = primaryLeads.filter(l => isWhatsAppLead(l, waLeadIds));

  // Repeat/secondary touchpoints on OTHER leads that also touched this campaign
  let secondaryTouchpoints = 0;
  for (const lead of allLeads) {
    if (lead.Campaign__c === campaign.id) continue;
    const touches = (lead.Campaign_Touchpoints__c || []).filter(tp => tp.campaignId === campaign.id);
    secondaryTouchpoints += touches.length;
  }

  // Inbound messages specifically attributed to this campaign or primary WA leads
  const primaryLeadIdSet = new Set(waPrimaryLeads.map(l => l.id));
  const inboundCount = allMessages.filter(
    m =>
      m.direction === 'Inbound' &&
      (m.campaignId === campaign.id || (m.relatedObjectType === 'Lead' && primaryLeadIdSet.has(m.relatedObjectId)))
  ).length;

  const duplicateOnPrimary = waPrimaryLeads.reduce(
    (sum, l) => sum + Math.max(0, Number(l.Duplicate_Enquiry_Count__c || 0)),
    0
  );

  const totalUniqueLeads = waPrimaryLeads.length;
  const duplicateEnquiries = duplicateOnPrimary + secondaryTouchpoints;
  const totalWhatsAppEnquiries = Math.max(
    totalUniqueLeads + duplicateEnquiries,
    inboundCount,
    Number(campaign.Total_WA_Enquiries__c || 0)
  );

  const leadsAssigned = waPrimaryLeads.filter(l => Boolean(l.OwnerId)).length;
  const leadsContacted = waPrimaryLeads.filter(
    l =>
      l.Status !== 'New Enquiry' ||
      Boolean(l.First_Response_At__c) ||
      allMessages.some(m => m.direction === 'Outbound' && m.relatedObjectId === l.id)
  ).length;
  const qualifiedLeads = waPrimaryLeads.filter(
    l => l.Status === 'Demo Confirmed' || l.Status === 'Converted' || Boolean(l.IsConverted)
  ).length;

  const convertedOppIds = new Set(
    waPrimaryLeads.map(l => l.ConvertedOpportunityId).filter(Boolean) as string[]
  );
  const linkedOpps = allOpportunities.filter(
    o => o.CampaignId === campaign.id || convertedOppIds.has(o.id)
  );
  const wonOpps = linkedOpps.filter(o => o.StageName === 'Closed Won' || o.IsWon);
  const businessWonRevenueINR = wonOpps.reduce((sum, o) => sum + Number(o.Amount || 0), 0);

  const conversionRatePct =
    totalUniqueLeads > 0 ? Math.round((wonOpps.length / totalUniqueLeads) * 1000) / 10 : 0;

  const spendCandidate = Number(campaign.Meta_Ad_Spend__c || campaign.ActualCost || 0);
  const hasReliableSpend = spendCandidate > 0 && totalUniqueLeads > 0;

  return {
    campaignId: campaign.id,
    campaignName: campaign.Name,
    metaCampaignId: campaign.Meta_Campaign_Id__c,
    sourcePlatform: campaign.Source_Platform__c || campaign.Channel_Type__c || 'Digital Ads',
    totalWhatsAppEnquiries,
    totalUniqueLeads,
    duplicateEnquiries,
    leadsAssigned,
    leadsContacted,
    qualifiedLeads,
    opportunitiesCreated: linkedOpps.length,
    businessWonCount: wonOpps.length,
    businessWonRevenueINR,
    conversionRatePct,
    reliableSpendINR: hasReliableSpend ? spendCandidate : null,
    costPerLeadINR: hasReliableSpend ? Math.round(spendCandidate / totalUniqueLeads) : null,
  };
}

export interface MetaWhatsAppDashboardMetrics {
  totalWhatsAppEnquiries: number;
  totalUniqueWhatsAppLeads: number;
  facebookEnquiries: number;
  instagramEnquiries: number;
  organicWhatsAppEnquiries: number;
  unknownCampaignEnquiries: number;
  avgResponseTimeMinutes: number | null;
  leadQualificationRatePct: number;
  leadToOpportunityRatePct: number;
  opportunityToBusinessRatePct: number;
  totalRevenueINR: number;
  reliableTotalSpendINR: number | null;
  blendedCplINR: number | null;
  campaignBreakdown: CampaignWhatsAppFunnelMetrics[];
  adBreakdown: Array<{
    metaAdId: string;
    headline: string;
    platform: string;
    campaignName: string;
    uniqueLeads: number;
    enquiries: number;
    converted: number;
  }>;
  repBreakdown: Array<{
    userId: string;
    repName: string;
    role: string;
    assignedLeads: number;
    contactedLeads: number;
    convertedLeads: number;
    avgResponseMinutes: number | null;
  }>;
}

/**
 * Computes all 12 required Meta & WhatsApp Lead Performance Dashboard metrics cleanly.
 */
export function computeMetaWhatsAppDashboardMetrics(
  leads: Lead[],
  campaigns: Campaign[],
  opportunities: Opportunity[],
  messages: WhatsAppMessage[],
  users: User[]
): MetaWhatsAppDashboardMetrics {
  const waLeadIds = new Set(
    messages.filter(m => m.relatedObjectType === 'Lead').map(m => m.relatedObjectId)
  );
  const waLeads = leads.filter(l => isWhatsAppLead(l, waLeadIds));
  const waLeadIdSet = new Set(waLeads.map(l => l.id));

  let facebookEnquiries = 0;
  let instagramEnquiries = 0;
  let organicWhatsAppEnquiries = 0;
  let unknownCampaignEnquiries = 0;

  for (const lead of waLeads) {
    const enquiryWeight = 1 + Math.max(0, Number(lead.Duplicate_Enquiry_Count__c || 0));
    if (lead.Attribution_Status__c === 'WhatsApp – Organic' || lead.Source_Type__c === 'Organic WhatsApp') {
      organicWhatsAppEnquiries += enquiryWeight;
    } else if (lead.Channel_Source__c === 'Facebook') {
      facebookEnquiries += enquiryWeight;
    } else if (lead.Channel_Source__c === 'Instagram') {
      instagramEnquiries += enquiryWeight;
    } else {
      organicWhatsAppEnquiries += enquiryWeight;
    }

    if (lead.Attribution_Status__c === 'WhatsApp – Unknown Campaign') {
      unknownCampaignEnquiries += enquiryWeight;
    }
  }

  const totalWhatsAppEnquiries = facebookEnquiries + instagramEnquiries + organicWhatsAppEnquiries;

  // Response time (minutes between createdDate / first inbound and First_Response_At__c or first outbound)
  const responseMinutesList: number[] = [];
  for (const lead of waLeads) {
    const startMs = Date.parse(lead.Assigned_At__c || lead.createdDate || '');
    let endMs = lead.First_Response_At__c ? Date.parse(lead.First_Response_At__c) : NaN;
    if (Number.isNaN(endMs)) {
      const outboundForLead = messages
        .filter(m => m.direction === 'Outbound' && m.relatedObjectId === lead.id && m.timestamp)
        .map(m => Date.parse(m.timestamp))
        .filter(t => !Number.isNaN(t))
        .sort((a, b) => a - b);
      if (outboundForLead.length > 0) endMs = outboundForLead[0];
    }
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
      responseMinutesList.push(Math.round((endMs - startMs) / 60000));
    }
  }

  const avgResponseTimeMinutes =
    responseMinutesList.length > 0
      ? Math.round(responseMinutesList.reduce((a, b) => a + b, 0) / responseMinutesList.length)
      : null;

  const qualifiedCount = waLeads.filter(
    l => l.Status === 'Demo Confirmed' || l.Status === 'Converted' || Boolean(l.IsConverted)
  ).length;

  const waConvertedOppIds = new Set(
    waLeads.map(l => l.ConvertedOpportunityId).filter(Boolean) as string[]
  );
  const waCampaignIds = new Set(waLeads.map(l => l.Campaign__c).filter(Boolean) as string[]);
  const waOpps = opportunities.filter(
    o => waConvertedOppIds.has(o.id) || (o.CampaignId && waCampaignIds.has(o.CampaignId))
  );
  const wonOpps = waOpps.filter(o => o.StageName === 'Closed Won' || o.IsWon);
  const totalRevenueINR = wonOpps.reduce((sum, o) => sum + Number(o.Amount || 0), 0);

  const leadQualificationRatePct =
    waLeads.length > 0 ? Math.round((qualifiedCount / waLeads.length) * 1000) / 10 : 0;
  const leadToOpportunityRatePct =
    waLeads.length > 0 ? Math.round((waOpps.length / waLeads.length) * 1000) / 10 : 0;
  const opportunityToBusinessRatePct =
    waOpps.length > 0 ? Math.round((wonOpps.length / waOpps.length) * 1000) / 10 : 0;

  const campaignBreakdown = campaigns
    .map(c => computeCampaignWhatsAppFunnel(c, leads, opportunities, messages))
    .sort((a, b) => b.totalWhatsAppEnquiries - a.totalWhatsAppEnquiries);

  // Ad-wise breakdown
  const adMap = new Map<
    string,
    { metaAdId: string; headline: string; platform: string; campaignName: string; uniqueLeads: number; enquiries: number; converted: number }
  >();
  for (const lead of waLeads) {
    if (!lead.Meta_Ad_Id__c) continue;
    const key = lead.Meta_Ad_Id__c;
    const curr = adMap.get(key) || {
      metaAdId: key,
      headline: lead.Meta_Ad_Headline__c || 'Meta Click-to-WhatsApp Ad',
      platform: lead.Channel_Source__c || 'Facebook',
      campaignName: lead.CampaignName__c || lead.Attribution_Status__c || 'WhatsApp – Unknown Campaign',
      uniqueLeads: 0,
      enquiries: 0,
      converted: 0,
    };
    curr.uniqueLeads += 1;
    curr.enquiries += 1 + Math.max(0, Number(lead.Duplicate_Enquiry_Count__c || 0));
    if (lead.IsConverted || lead.Status === 'Converted') curr.converted += 1;
    adMap.set(key, curr);
  }
  const adBreakdown = Array.from(adMap.values()).sort((a, b) => b.enquiries - a.enquiries);

  // Rep-wise breakdown
  const repMap = new Map<string, Lead[]>();
  for (const lead of waLeads) {
    if (!lead.OwnerId) continue;
    const arr = repMap.get(lead.OwnerId) || [];
    arr.push(lead);
    repMap.set(lead.OwnerId, arr);
  }

  const repBreakdown = Array.from(repMap.entries())
    .map(([userId, repLeads]) => {
      const userObj = users.find(u => u.id === userId);
      const repResponses: number[] = [];
      for (const l of repLeads) {
        const s = Date.parse(l.Assigned_At__c || l.createdDate || '');
        const e = l.First_Response_At__c ? Date.parse(l.First_Response_At__c) : NaN;
        if (!Number.isNaN(s) && !Number.isNaN(e) && e >= s) {
          repResponses.push(Math.round((e - s) / 60000));
        }
      }
      return {
        userId,
        repName: userObj?.Name || repLeads[0]?.OwnerName || userId,
        role: userObj?.UserRoleName || 'Counsellor',
        assignedLeads: repLeads.length,
        contactedLeads: repLeads.filter(l => l.Status !== 'New Enquiry' || Boolean(l.First_Response_At__c)).length,
        convertedLeads: repLeads.filter(l => l.IsConverted || l.Status === 'Converted').length,
        avgResponseMinutes:
          repResponses.length > 0
            ? Math.round(repResponses.reduce((a, b) => a + b, 0) / repResponses.length)
            : null,
      };
    })
    .sort((a, b) => b.assignedLeads - a.assignedLeads);

  // Blended CPL only over campaigns that have reliable spend & attributed WA leads
  const spendCampaigns = campaignBreakdown.filter(c => c.reliableSpendINR !== null && c.totalUniqueLeads > 0);
  const reliableTotalSpendINR =
    spendCampaigns.length > 0
      ? spendCampaigns.reduce((sum, c) => sum + (c.reliableSpendINR || 0), 0)
      : null;
  const attributedLeadsWithSpend = spendCampaigns.reduce((sum, c) => sum + c.totalUniqueLeads, 0);
  const blendedCplINR =
    reliableTotalSpendINR !== null && attributedLeadsWithSpend > 0
      ? Math.round(reliableTotalSpendINR / attributedLeadsWithSpend)
      : null;

  return {
    totalWhatsAppEnquiries,
    totalUniqueWhatsAppLeads: waLeadIdSet.size,
    facebookEnquiries,
    instagramEnquiries,
    organicWhatsAppEnquiries,
    unknownCampaignEnquiries,
    avgResponseTimeMinutes,
    leadQualificationRatePct,
    leadToOpportunityRatePct,
    opportunityToBusinessRatePct,
    totalRevenueINR,
    reliableTotalSpendINR,
    blendedCplINR,
    campaignBreakdown,
    adBreakdown,
    repBreakdown,
  };
}

/**
 * Builds an official Meta Cloud API v21.0 webhook payload for QA simulation & testing.
 */
export function buildSimulatedMetaWebhookPayload(options: {
  waMessageId?: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  fromPhone: string;
  profileName: string;
  text: string;
  scenario: 'facebook_ctwa' | 'instagram_ctwa' | 'organic' | 'unknown_campaign';
  metaAdId?: string;
  metaCampaignId?: string;
  headline?: string;
}): Record<string, any> {
  const digits = normalizeMobileE164(options.fromPhone).replace(/^\+/, '');
  const wamid = options.waMessageId || `wamid.sim.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
  const tsSec = String(Math.floor(Date.now() / 1000));

  const msg: Record<string, any> = {
    from: digits,
    id: wamid,
    timestamp: tsSec,
    type: 'text',
    text: { body: options.text },
  };

  if (options.scenario === 'facebook_ctwa') {
    msg.referral = {
      source_url: 'https://fb.me/svp_admissions_ad',
      source_type: 'ad',
      source_id: options.metaAdId || '2385910001001',
      campaign_id: options.metaCampaignId || '120214590001',
      headline: options.headline || 'SV Professionals — Career-Ready Certification Batch',
      body: 'Live mentor-led training with placement support. Message us on WhatsApp.',
      ctwa_clid: `ctwa_fb_${Date.now().toString(36)}`,
      source_platform: 'Facebook',
    };
  } else if (options.scenario === 'instagram_ctwa') {
    msg.referral = {
      source_url: 'https://www.instagram.com/p/svp_ig_reel_2026/',
      source_type: 'ad',
      source_id: options.metaAdId || '2385910002002',
      campaign_id: options.metaCampaignId || '120214590002',
      headline: options.headline || 'SVP Data & Analytics Weekend Cohort — Enrol Now',
      body: 'Chat directly with SVP Admissions Counsellors on WhatsApp.',
      ctwa_clid: `ctwa_ig_${Date.now().toString(36)}`,
      source_platform: 'Instagram',
    };
  } else if (options.scenario === 'unknown_campaign') {
    msg.referral = {
      source_url: 'https://fb.me/unmapped_boosted_post',
      source_type: 'ad',
      source_id: '9999888877776',
      headline: 'Unmapped Boosted Social Post',
      ctwa_clid: `ctwa_unk_${Date.now().toString(36)}`,
      source_platform: 'Facebook',
    };
  }

  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA_SVP_INDIA_01',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: options.displayPhoneNumber,
                phone_number_id: options.phoneNumberId,
              },
              contacts: [
                {
                  profile: { name: options.profileName },
                  wa_id: digits,
                },
              ],
              messages: [msg],
            },
          },
        ],
      },
    ],
  };
}

/**
 * Helper to create a structured CampaignTouchpoint record cleanly.
 */
export function buildCampaignTouchpoint(params: {
  campaignId?: string;
  campaignName: string;
  metaCampaignId?: string;
  metaAdId?: string;
  metaAdHeadline?: string;
  sourcePlatform: 'Facebook' | 'Instagram' | 'WhatsApp' | 'Other';
  attributionStatus:
    | 'Meta Attributed'
    | 'Manual Attributed'
    | 'WhatsApp – Organic'
    | 'WhatsApp – Unknown Campaign';
  messageSnippet: string;
  waMessageId?: string;
  timestamp?: string;
}): CampaignTouchpoint {
  return {
    id: `tp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: params.timestamp || new Date().toISOString(),
    campaignId: params.campaignId,
    campaignName: params.campaignName,
    metaCampaignId: params.metaCampaignId,
    metaAdId: params.metaAdId,
    metaAdHeadline: params.metaAdHeadline,
    sourcePlatform: params.sourcePlatform,
    attributionStatus: params.attributionStatus,
    messageSnippet: params.messageSnippet.slice(0, 240),
    waMessageId: params.waMessageId,
  };
}
