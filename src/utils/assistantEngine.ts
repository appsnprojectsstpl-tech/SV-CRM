/**
 * SV CRM - Role-Scoped AI Assistant Context & Live WhatsApp Monitor Engine
 * Pure, decoupled logic unit-tested via node:test.
 */

import {
  Campaign,
  Course,
  DiscountApprovalRequest,
  Lead,
  Opportunity,
  SLAEventLog,
  SLAPolicyConfig,
  Task,
  User,
  WhatsAppIntegrationConfig,
  WhatsAppMessage,
} from '../types/crm';
import { RoleCategory, UserCapabilities } from '../metadata/accessControl';
import { computeWhatsAppWindowStatus } from './whatsappMetaEngine';

export type WhatsAppSentiment = 'Urgent Risk' | 'Concerned' | 'Positive' | 'Neutral';

export interface WhatsAppMonitorThread {
  leadId: string;
  leadName: string;
  phone: string;
  courseName: string;
  ownerId: string;
  ownerName: string;
  leadStatus: string;
  leadRating: string;
  slaStatus: string;
  attributionStatus: string;
  campaignName: string;
  platform: string;
  phoneNumberId: string;
  latestDirection: 'Inbound' | 'Outbound';
  latestMessageText: string;
  latestTimestamp: string;
  isUnanswered: boolean;
  unansweredMinutes: number;
  waitTimeLabel: string;
  windowMode: 'CTWA_72H' | 'SERVICE_24H' | 'EXPIRED';
  windowRemainingMinutes: number;
  windowRemainingLabel: string;
  requiresTemplate: boolean;
  preliminarySentiment: WhatsAppSentiment;
  riskFlags: string[];
  severityScore: number;
  messages: WhatsAppMessage[];
}

export interface RoleScopedAssistantContext {
  user: {
    id: string;
    name: string;
    role: string;
    profile: string;
    department?: string;
  };
  permissions: {
    canSendWhatsApp: boolean;
    canCreateTask: boolean;
    canEditLead: boolean;
    canConvertLead: boolean;
    canApproveLeadDiscounts: boolean;
    canManageQueuesSLA: boolean;
    canManageUsers: boolean;
    readableModules: string[];
  };
  summaryMetrics: Record<string, string | number>;
  whatsappAlertSummary?: {
    totalThreads: number;
    unansweredCount: number;
    highRiskCount: number;
    windowExpiringCount: number;
    topAlerts: Array<{
      leadId: string;
      leadName: string;
      phone: string;
      unansweredMinutes: number;
      windowMode: string;
      requiresTemplate: boolean;
      riskFlags: string[];
      lastMessageText: string;
      ownerName: string;
    }>;
  };
  scopedRecords: {
    leads: Array<Record<string, unknown>>;
    tasks?: Array<Record<string, unknown>>;
    approvals?: Array<Record<string, unknown>>;
    opportunities?: Array<Record<string, unknown>>;
    campaigns?: Array<Record<string, unknown>>;
    courses?: Array<Record<string, unknown>>;
    slaEvents?: Array<Record<string, unknown>>;
  };
}

export interface AssistantActionDraft {
  id: string;
  actionType: 'SEND_WHATSAPP_REPLY' | 'CREATE_FOLLOWUP_TASK' | 'UPDATE_LEAD_STATUS';
  title: string;
  rationale: string;
  targetObjectType: 'Lead' | 'Contact' | 'Opportunity';
  targetRecordId: string;
  targetRecordName: string;
  phone?: string;
  messageText?: string;
  taskSubject?: string;
  taskPriority?: 'High' | 'Normal' | 'Low';
  dueDate?: string;
  leadStatus?: string;
  leadRating?: string;
  discussionComment?: string;
  applied?: boolean;
  appliedSummary?: string;
}

export interface RoleQuickPrompt {
  id: string;
  label: string;
  prompt: string;
}

function parseTimestampMs(raw: string | undefined): number {
  if (!raw) return 0;
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function formatWaitDuration(minutes: number): string {
  const safeMins = Math.max(0, Math.round(minutes));
  if (safeMins < 60) return `${safeMins}m`;
  const hrs = Math.floor(safeMins / 60);
  const rem = safeMins % 60;
  if (hrs < 24) return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h`;
}

function classifyInboundSignal(text: string): {
  sentiment: WhatsAppSentiment;
  flags: string[];
  scoreBoost: number;
} {
  const lower = text.toLowerCase();
  const flags: string[] = [];
  let sentiment: WhatsAppSentiment = 'Neutral';
  let scoreBoost = 0;

  if (/(still waiting|nobody|urgent|refund|cancel|complaint|frustrated|delay|unprofessional)/.test(lower)) {
    flags.push('Escalation Risk');
    sentiment = 'Urgent Risk';
    scoreBoost += 45;
  }

  if (/(fee|cost|expensive|high|discount|emi|installment|scholarship|budget)/.test(lower)) {
    flags.push('Fee / EMI Question');
    if (sentiment === 'Neutral') sentiment = 'Concerned';
    scoreBoost += 20;
  }

  if (/(demo|join|enrol|enroll|syllabus|batch|timing|venue|address|register|interested)/.test(lower)) {
    flags.push('Hot Admission Intent');
    if (sentiment === 'Neutral') sentiment = 'Positive';
    scoreBoost += 15;
  }

  return { sentiment, flags, scoreBoost };
}

export function isRecordOwnedOrAccessibleByUser(
  ownerId: string | undefined,
  queueStatus: string | undefined,
  user: User,
  capabilities: UserCapabilities,
  objectKey: string = 'Lead'
): boolean {
  if (
    capabilities.roleCategory === 'Super Admin' ||
    capabilities.roleCategory === 'Admin' ||
    capabilities.canManageUsers ||
    capabilities.canManageQueuesSLA ||
    capabilities.objectPermissions[objectKey]?.viewAll
  ) {
    return true;
  }
  if (!ownerId) return true;
  if (ownerId === user.id) return true;
  if (queueStatus === 'Queued - Unclaimed') return true;
  return false;
}

/**
 * Builds role-scoped, prioritized WhatsApp monitoring threads with unanswered timers,
 * 24h/72h Meta window locks, risk flags, and preliminary sentiment.
 */
export function buildWhatsAppMonitorThreads(params: {
  messages: WhatsAppMessage[];
  leads: Lead[];
  waConfig: WhatsAppIntegrationConfig;
  slaPolicy: SLAPolicyConfig;
  user: User;
  capabilities: UserCapabilities;
  nowMs?: number;
}): WhatsAppMonitorThread[] {
  const { messages, leads, waConfig, slaPolicy, user, capabilities } = params;
  const nowMs = params.nowMs ?? Date.now();

  if (!capabilities.canSendWhatsApp) {
    return [];
  }

  const leadMap = new Map<string, Lead>();
  leads.forEach(l => leadMap.set(l.id, l));

  const grouped = new Map<string, WhatsAppMessage[]>();
  messages.forEach(msg => {
    const key = msg.relatedObjectId;
    if (!key) return;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(msg);
  });

  const threads: WhatsAppMonitorThread[] = [];

  for (const [relId, rawMsgs] of grouped.entries()) {
    const sortedMsgs = [...rawMsgs].sort(
      (a, b) => parseTimestampMs(b.timestamp) - parseTimestampMs(a.timestamp)
    );
    const latest = sortedMsgs[0];
    if (!latest) continue;

    const linkedLead = latest.relatedObjectType === 'Lead' ? leadMap.get(relId) : undefined;
    if (
      linkedLead &&
      !isRecordOwnedOrAccessibleByUser(linkedLead.OwnerId, linkedLead.Queue_Status__c, user, capabilities)
    ) {
      continue;
    }

    const latestInbound = sortedMsgs.find(m => m.direction === 'Inbound');
    const latestMs = parseTimestampMs(latest.timestamp);
    const isUnanswered = latest.direction === 'Inbound';
    const unansweredMinutes =
      isUnanswered && latestMs > 0 ? Math.max(0, Math.round((nowMs - latestMs) / 60_000)) : 0;

    let windowExpiryIso = linkedLead?.WA_Window_Expires_At__c;
    let windowType = linkedLead?.WA_Window_Type__c;
    if (!windowExpiryIso && latestInbound) {
      const inMs = parseTimestampMs(latestInbound.timestamp);
      const baseMs = inMs > 0 ? inMs : nowMs;
      windowExpiryIso = new Date(baseMs + 24 * 3600_000).toISOString();
      windowType = 'SERVICE_24H';
    }

    const winStatus = computeWhatsAppWindowStatus(windowExpiryIso, windowType, nowMs);
    const expMs = windowExpiryIso ? Date.parse(windowExpiryIso) : NaN;
    const windowRemainingMinutes =
      winStatus.isOpen && !Number.isNaN(expMs) && expMs > nowMs
        ? Math.max(0, Math.round((expMs - nowMs) / 60_000))
        : 0;
    const windowMode: 'CTWA_72H' | 'SERVICE_24H' | 'EXPIRED' = !winStatus.isOpen
      ? 'EXPIRED'
      : windowType === 'CTWA_72H'
      ? 'CTWA_72H'
      : 'SERVICE_24H';
    const windowRemainingLabel = winStatus.isOpen ? winStatus.remainingLabel : winStatus.windowLabel;

    const textToAnalyze = latestInbound?.text || latest.text;
    const signal = classifyInboundSignal(textToAnalyze);
    const riskFlags: string[] = [...signal.flags];

    let severityScore = signal.scoreBoost;

    if (isUnanswered) {
      const slaThreshold = slaPolicy?.firstResponseSlaMinutes || 15;
      if (unansweredMinutes >= slaThreshold) {
        riskFlags.unshift(`Unanswered > ${slaThreshold}m`);
        severityScore += 50;
      } else {
        riskFlags.unshift('Awaiting Reply');
        severityScore += 25;
      }
    }

    if (linkedLead?.SLA_Status__c && linkedLead.SLA_Status__c !== 'On Track') {
      riskFlags.push(`Lead ${linkedLead.SLA_Status__c}`);
      severityScore += 20;
    }

    if (winStatus.requiresTemplate) {
      riskFlags.push('Template Required (Window Closed)');
    } else if (winStatus.isOpen && windowRemainingMinutes <= 240) {
      riskFlags.push('24h Window Closing Soon');
      severityScore += 15;
    }

    if (linkedLead?.Attribution_Status__c === 'WhatsApp – Unknown Campaign') {
      riskFlags.push('Unattributed Ad');
      severityScore += 5;
    }

    let preliminarySentiment = signal.sentiment;
    if (isUnanswered && unansweredMinutes >= 20 && preliminarySentiment === 'Neutral') {
      preliminarySentiment = 'Concerned';
    }

    threads.push({
      leadId: relId,
      leadName: linkedLead?.Name || latest.relatedObjectName || 'Student Enquiry',
      phone: linkedLead?.Phone || latest.phone || '',
      courseName: linkedLead?.CourseName__c || 'General Enquiry',
      ownerId: linkedLead?.OwnerId || '',
      ownerName: linkedLead?.OwnerName || 'Unassigned',
      leadStatus: linkedLead?.Status || 'New Enquiry',
      leadRating: linkedLead?.Rating || 'Warm',
      slaStatus: linkedLead?.SLA_Status__c || 'On Track',
      attributionStatus:
        linkedLead?.Attribution_Status__c ||
        (linkedLead?.Campaign__c ? 'Meta Attributed' : 'WhatsApp – Organic'),
      campaignName: linkedLead?.CampaignName__c || latest.campaignName || '',
      platform: linkedLead?.Channel_Source__c || latest.referralSourcePlatform || 'WhatsApp',
      phoneNumberId:
        sortedMsgs.find(m => m.phoneNumberId)?.phoneNumberId || waConfig.primaryPhoneNumberId,
      latestDirection: latest.direction,
      latestMessageText: latest.text,
      latestTimestamp: latest.timestamp,
      isUnanswered,
      unansweredMinutes,
      waitTimeLabel: isUnanswered ? formatWaitDuration(unansweredMinutes) : 'Replied',
      windowMode,
      windowRemainingMinutes,
      windowRemainingLabel,
      requiresTemplate: winStatus.requiresTemplate,
      preliminarySentiment,
      riskFlags: Array.from(new Set(riskFlags)),
      severityScore,
      messages: sortedMsgs,
    });
  }

  return threads.sort((a, b) => {
    if (a.isUnanswered !== b.isUnanswered) return a.isUnanswered ? -1 : 1;
    if (b.severityScore !== a.severityScore) return b.severityScore - a.severityScore;
    return b.unansweredMinutes - a.unansweredMinutes;
  });
}

/**
 * Packages strictly role-scoped live CRM + WhatsApp context for server-side Gemini inference.
 * Guarantees restricted objects/records never enter the payload for unauthorized roles.
 */
export function buildRoleScopedAssistantContext(params: {
  user: User;
  capabilities: UserCapabilities;
  leads: Lead[];
  tasks: Task[];
  opportunities: Opportunity[];
  campaigns: Campaign[];
  courses: Course[];
  approvals: DiscountApprovalRequest[];
  messages: WhatsAppMessage[];
  slaEvents: SLAEventLog[];
  waConfig: WhatsAppIntegrationConfig;
  slaPolicy: SLAPolicyConfig;
  nowMs?: number;
}): RoleScopedAssistantContext {
  const {
    user,
    capabilities,
    leads,
    tasks,
    opportunities,
    campaigns,
    courses,
    approvals,
    messages,
    slaEvents,
    waConfig,
    slaPolicy,
    nowMs = Date.now(),
  } = params;

  const isManagerOrAdmin =
    capabilities.roleCategory === 'Super Admin' ||
    capabilities.roleCategory === 'Admin' ||
    capabilities.canManageUsers ||
    capabilities.canManageQueuesSLA;

  const accessibleLeads = capabilities.canReadObject('Lead')
    ? leads
        .filter(l => isRecordOwnedOrAccessibleByUser(l.OwnerId, l.Queue_Status__c, user, capabilities, 'Lead'))
        .sort((a, b) => {
          const aOwned = a.OwnerId === user.id ? 1 : 0;
          const bOwned = b.OwnerId === user.id ? 1 : 0;
          return bOwned - aOwned;
        })
    : [];

  const compactLeads = accessibleLeads.slice(0, 18).map(l => ({
    id: l.id,
    name: l.Name,
    phone: l.Phone,
    status: l.Status,
    rating: l.Rating,
    course: l.CourseName__c || '',
    ownerId: l.OwnerId,
    ownerName: l.OwnerName || '',
    slaStatus: l.SLA_Status__c || 'On Track',
    queueStatus: l.Queue_Status__c || 'Assigned',
    basicVerified: Boolean(l.Basic_Verified__c),
    discountStatus: l.Discount_Approval_Status__c || 'None',
    discussionComments: (l.Discussion_Comments__c || '').slice(0, 180),
  }));

  const readableModules = [...capabilities.allowedTabs];
  const summaryMetrics: Record<string, string | number> = {
    accessibleLeadsCount: accessibleLeads.length,
    hotLeadsCount: accessibleLeads.filter(l => l.Rating === 'Hot' && !l.IsConverted).length,
    slaAtRiskOrBreachedLeads: accessibleLeads.filter(
      l => l.SLA_Status__c && l.SLA_Status__c !== 'On Track'
    ).length,
  };

  const scopedRecords: RoleScopedAssistantContext['scopedRecords'] = {
    leads: compactLeads,
  };

  if (capabilities.canReadObject('Task')) {
    const canViewAllTasks = isManagerOrAdmin || Boolean(capabilities.objectPermissions['Task']?.viewAll);
    const accessibleTasks = tasks.filter(t => (canViewAllTasks ? true : t.OwnerId === user.id));
    const openTasks = accessibleTasks.filter(t => !t.IsClosed);
    summaryMetrics.openTasksCount = openTasks.length;
    scopedRecords.tasks = openTasks.slice(0, 12).map(t => ({
      id: t.id,
      subject: t.Subject,
      priority: t.Priority,
      status: t.Status,
      dueDate: t.ActivityDate,
      relatedRecordName: t.Related_Record_Name__c || t.WhoName || '',
      ownerName: t.OwnerName,
    }));
  }

  if (capabilities.canViewModule('Approvals')) {
    const relevantApprovals = approvals.filter(a =>
      capabilities.canApproveLeadDiscounts ? true : a.requestedByUserId === user.id
    );
    const pendingApprovals = relevantApprovals.filter(a => a.status === 'Pending Approval');
    summaryMetrics.pendingDiscountApprovals = pendingApprovals.length;
    scopedRecords.approvals = relevantApprovals.slice(0, 10).map(a => ({
      id: a.id,
      requestCode: a.requestCode,
      leadName: a.leadName,
      courseName: a.courseName,
      standardFee: a.standardFee,
      discountAmountINR: a.discountAmountINR,
      netPayableFee: a.netPayableFee,
      status: a.status,
      requestedByName: a.requestedByName,
    }));
  }

  if (capabilities.canReadObject('Opportunity')) {
    const canViewAllOpps =
      isManagerOrAdmin || Boolean(capabilities.objectPermissions['Opportunity']?.viewAll);
    const accessibleOpps = opportunities.filter(o => (canViewAllOpps ? true : o.OwnerId === user.id));
    summaryMetrics.openOpportunitiesCount = accessibleOpps.filter(o => !o.IsClosed).length;
    summaryMetrics.pipelineValueINR = accessibleOpps
      .filter(o => !o.IsClosed)
      .reduce((sum, o) => sum + (Number(o.Amount) || 0), 0);
    scopedRecords.opportunities = accessibleOpps.slice(0, 12).map(o => ({
      id: o.id,
      name: o.Name,
      stage: o.StageName,
      amountINR: o.Amount,
      closeDate: o.CloseDate,
      ownerName: o.OwnerName,
      nextStep: o.NextStep || '',
    }));
  }

  if (capabilities.canReadObject('Course')) {
    scopedRecords.courses = courses
      .filter(c => c.Is_Active__c)
      .slice(0, 12)
      .map(c => ({
        id: c.id,
        name: c.Name,
        feeINR: c.Course_Fee__c,
        mode: c.Training_Mode__c,
        durationWeeks: c.Duration_Weeks__c,
      }));
  }

  if (capabilities.canReadObject('Campaign')) {
    scopedRecords.campaigns = campaigns.slice(0, 10).map(c => ({
      id: c.id,
      name: c.Name,
      type: c.Type,
      status: c.Status,
      leadsCount: c.NumberOfLeads,
      enrolments: c.Enrolments_Count__c || 0,
    }));
  }

  if (capabilities.canManageQueuesSLA) {
    scopedRecords.slaEvents = slaEvents.slice(0, 8).map(ev => ({
      id: ev.id,
      leadName: ev.leadName,
      breachType: ev.breachType,
      actionTaken: ev.actionTaken,
      elapsed: ev.elapsedLabel,
    }));
  }

  let whatsappAlertSummary: RoleScopedAssistantContext['whatsappAlertSummary'];
  if (capabilities.canSendWhatsApp) {
    const waThreads = buildWhatsAppMonitorThreads({
      messages,
      leads,
      waConfig,
      slaPolicy,
      user,
      capabilities,
      nowMs,
    });
    const unanswered = waThreads.filter(t => t.isUnanswered);
    const highRisk = waThreads.filter(
      t => t.preliminarySentiment === 'Urgent Risk' || t.severityScore >= 50
    );
    const expiring = waThreads.filter(
      t => !t.requiresTemplate && t.windowRemainingMinutes <= 240
    );

    summaryMetrics.whatsappUnansweredCount = unanswered.length;
    summaryMetrics.whatsappHighRiskCount = highRisk.length;

    whatsappAlertSummary = {
      totalThreads: waThreads.length,
      unansweredCount: unanswered.length,
      highRiskCount: highRisk.length,
      windowExpiringCount: expiring.length,
      topAlerts: waThreads.slice(0, 8).map(t => ({
        leadId: t.leadId,
        leadName: t.leadName,
        phone: t.phone,
        unansweredMinutes: t.unansweredMinutes,
        windowMode: t.windowMode,
        requiresTemplate: t.requiresTemplate,
        riskFlags: t.riskFlags,
        lastMessageText: t.latestMessageText.slice(0, 220),
        ownerName: t.ownerName,
      })),
    };
  }

  return {
    user: {
      id: user.id,
      name: user.Name || user.name,
      role: user.UserRoleName || user.role,
      profile: user.ProfileName || user.profile,
      department: user.Department,
    },
    permissions: {
      canSendWhatsApp: capabilities.canSendWhatsApp,
      canCreateTask: capabilities.canCreateObject('Task'),
      canEditLead: capabilities.canEditObject('Lead'),
      canConvertLead: capabilities.canConvertLead,
      canApproveLeadDiscounts: capabilities.canApproveLeadDiscounts,
      canManageQueuesSLA: capabilities.canManageQueuesSLA,
      canManageUsers: capabilities.canManageUsers,
      readableModules,
    },
    summaryMetrics,
    whatsappAlertSummary,
    scopedRecords,
  };
}

export function getRoleQuickPrompts(roleCategory: RoleCategory): RoleQuickPrompt[] {
  switch (roleCategory) {
    case 'Super Admin':
      return [
        {
          id: 'sa-wa-alerts',
          label: 'Unanswered WhatsApp risks',
          prompt: 'Which WhatsApp student conversations are unanswered or high risk right now, and who owns them?',
        },
        {
          id: 'sa-sla-approvals',
          label: 'SLA breaches & approvals',
          prompt: 'Summarize active SLA breaches and pending Lead discount approvals across the institute.',
        },
        {
          id: 'sa-pipeline',
          label: 'Pipeline & campaign pulse',
          prompt: 'Give me an executive snapshot of our open Opportunities, pipeline value, and active campaigns.',
        },
        {
          id: 'sa-draft-followup',
          label: 'Draft urgent WhatsApp reply',
          prompt: 'Draft a polite WhatsApp reply for the longest-waiting student thread for my review.',
        },
      ];
    case 'Admin':
      return [
        {
          id: 'adm-wa-queue',
          label: 'Monitor WhatsApp SLA',
          prompt: 'Which incoming WhatsApp student messages need immediate response to prevent an SLA breach?',
        },
        {
          id: 'adm-opps',
          label: 'Opportunities to close',
          prompt: 'Which Opportunities in Joined Demo or Fee Quote & EMI need batch closure follow-up today?',
        },
        {
          id: 'adm-approvals',
          label: 'Pending fee discounts',
          prompt: 'List pending Lead discount approval requests waiting for my review.',
        },
        {
          id: 'adm-followup',
          label: 'Draft team follow-up task',
          prompt: 'Prepare a high-priority follow-up Task for the most urgent breached Lead.',
        },
      ];
    case 'Counsellor':
      return [
        {
          id: 'cns-wa-draft',
          label: 'Reply to my WhatsApp alerts',
          prompt: 'Which student WhatsApp messages need my reply right now? Draft a warm reply for the top priority lead.',
        },
        {
          id: 'cns-tasks',
          label: 'My today callbacks & demos',
          prompt: 'What are my highest-priority Leads, upcoming Demos, and open Tasks for today?',
        },
        {
          id: 'cns-discount-sop',
          label: 'Fee discount & EMI rules',
          prompt: 'How do I submit a student fee discount approval request before converting a Lead to an Opportunity?',
        },
        {
          id: 'cns-convert',
          label: 'Leads ready to convert',
          prompt: 'Which of my Leads are verified and ready for Demo confirmation or Opportunity conversion?',
        },
      ];
    case 'Sales Executive':
    default:
      return [
        {
          id: 'se-callbacks',
          label: 'My priority Lead callbacks',
          prompt: 'Which of my assigned Leads are Hot or need an immediate qualification callback right now?',
        },
        {
          id: 'se-qualify',
          label: 'Lead qualification checklist',
          prompt: 'What details must I verify on a New Enquiry Lead before passing it for counselling?',
        },
        {
          id: 'se-update',
          label: 'Draft a Lead status update',
          prompt: 'Suggest a qualification status and discussion comment update for my top open Lead.',
        },
        {
          id: 'se-sla',
          label: 'Avoid 15m SLA breach',
          prompt: 'How does the 15-minute First Response SLA work for Leads in my queue?',
        },
      ];
  }
}

export function detectDraftReplyPolicyError(
  thread: Pick<WhatsAppMonitorThread, 'requiresTemplate' | 'phone'>,
  messageText: string,
  selectedTemplateName?: string
): string | null {
  if (!thread.phone || !thread.phone.trim()) {
    return 'Recipient mobile number is missing on this record.';
  }
  if (!messageText || !messageText.trim()) {
    return 'Reply text cannot be empty.';
  }
  if (thread.requiresTemplate && !selectedTemplateName?.trim()) {
    return 'The 24h/72h customer-service window has closed. Select an approved Meta WhatsApp template to send.';
  }
  return null;
}

export interface AssistantActionProposalInput {
  actionType: 'SEND_WHATSAPP_REPLY' | 'CREATE_FOLLOWUP_TASK' | 'UPDATE_LEAD_STATUS';
  title: string;
  rationale: string;
  targetObjectType?: 'Lead' | 'Contact' | 'Opportunity';
  targetRecordId: string;
  targetRecordName: string;
  phone?: string;
  messageText?: string;
  taskSubject?: string;
  taskPriority?: 'High' | 'Normal' | 'Low';
  dueDate?: string;
  leadStatus?: string;
  leadRating?: string;
  discussionComment?: string;
}

export interface InternalWhatsAppTriageInput {
  leadId: string;
  leadName: string;
  phone: string;
  courseName?: string;
  leadStatus?: string;
  leadRating?: string;
  slaStatus?: string;
  unansweredMinutes: number;
  isUnanswered: boolean;
  windowMode: string;
  requiresTemplate: boolean;
  riskFlags: string[];
  attributionStatus?: string;
  campaignName?: string;
  messages: Array<{
    direction: 'Inbound' | 'Outbound';
    senderName: string;
    text: string;
    timestamp: string;
    status: string;
  }>;
}

export interface InternalWhatsAppTriageOutput {
  summary: string;
  sentiment: WhatsAppSentiment;
  urgencyLevel: 'High' | 'Medium' | 'Low';
  keyTopics: string[];
  draftReply: string;
  recommendedCrmNextStep: string;
}

function formatInrCompact(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function buildTailoredReplyText(params: {
  studentName: string;
  courseName?: string;
  lastMessageText: string;
  senderName: string;
  requiresTemplate: boolean;
}): string {
  const firstName = (params.studentName || 'there').trim().split(/\s+/)[0];
  const course = params.courseName || 'our SV Professionals program';
  const msgLower = (params.lastMessageText || '').toLowerCase();

  if (params.requiresTemplate) {
    return `Hi ${firstName}, this is ${params.senderName} from SV Professionals Admissions following up on your ${course} enquiry. Would you like me to share the fee & batch schedule or book a quick counselling call?`;
  }

  if (/(still waiting|nobody|delay|urgent|refund|complaint|frustrated)/.test(msgLower)) {
    return `Hi ${firstName}, thank you for your patience and apologies for the wait. I am ${params.senderName} from SV Professionals — I have prioritized your ${course} enquiry and can share the fee breakdown & zero-cost EMI options right now. May I call you in 5 minutes?`;
  }

  if (/(fee|cost|expensive|discount|emi|installment|scholarship)/.test(msgLower)) {
    return `Hi ${firstName}, thanks for reaching out about ${course}! We offer flexible 6-month zero-cost EMI plans along with early-bird/alumni scholarship eligibility (subject to Management approval). Would you like me to send the exact INR fee breakup and book a live demo?`;
  }

  if (/(demo|batch|timing|address|venue|enroll|enrol|syllabus)/.test(msgLower)) {
    return `Hi ${firstName}, happy to help with ${course}! Our upcoming weekend demo & classroom session is open — let me know if you prefer Saturday 11:00 AM or an online walkthrough and I will confirm your seat right away.`;
  }

  return `Hi ${firstName}, thank you for contacting SV Professionals regarding ${course}. I am ${params.senderName} and will assist you with syllabus details, demo timings, and EMI options. What time works best for a quick 5-minute call today?`;
}

/**
 * Deterministic, strictly role-scoped WhatsApp thread triage & draft generator
 * built directly over live CRM / Firestore thread data.
 */
export function buildInternalWhatsAppTriage(
  thread: InternalWhatsAppTriageInput,
  staffUserName: string
): InternalWhatsAppTriageOutput {
  const inboundMsgs = thread.messages.filter(m => m.direction === 'Inbound');
  const latestInbound = inboundMsgs[0] || thread.messages[0];
  const textToInspect = latestInbound?.text || '';
  const signal = classifyInboundSignal(textToInspect);

  let sentiment: WhatsAppSentiment = signal.sentiment;
  if (thread.isUnanswered && thread.unansweredMinutes >= 20 && sentiment === 'Neutral') {
    sentiment = 'Concerned';
  }

  const isBreached = Boolean(thread.slaStatus && thread.slaStatus !== 'On Track');
  const urgencyLevel: 'High' | 'Medium' | 'Low' =
    sentiment === 'Urgent Risk' || (thread.isUnanswered && thread.unansweredMinutes >= 15) || isBreached
      ? 'High'
      : thread.isUnanswered || signal.flags.length > 0
      ? 'Medium'
      : 'Low';

  const keyTopics = Array.from(
    new Set([
      ...signal.flags,
      ...(thread.requiresTemplate ? ['Meta 24h/72h Template Required'] : []),
      ...(isBreached ? [`SLA ${thread.slaStatus}`] : []),
      ...(thread.campaignName ? [`Campaign: ${thread.campaignName}`] : []),
    ])
  ).slice(0, 5);

  const waitPart = thread.isUnanswered
    ? `Student has been waiting ${formatWaitDuration(thread.unansweredMinutes)} without a staff reply`
    : 'Staff has already responded to the latest message';
  const summary = `${thread.leadName} (${thread.courseName || 'General Enquiry'}, Status: ${
    thread.leadStatus || 'New Enquiry'
  }) sent: "${textToInspect.slice(0, 140)}". ${waitPart}${
    isBreached ? ` and SLA is currently ${thread.slaStatus}` : ''
  }.`;

  const draftReply = buildTailoredReplyText({
    studentName: thread.leadName,
    courseName: thread.courseName,
    lastMessageText: textToInspect,
    senderName: staffUserName,
    requiresTemplate: thread.requiresTemplate,
  });

  const recommendedCrmNextStep = thread.requiresTemplate
    ? 'Select an approved Meta WhatsApp HSM template in the composer, dispatch the reply, and schedule a follow-up call Task.'
    : sentiment === 'Urgent Risk'
    ? 'Send the priority WhatsApp reply immediately, update Lead Status to Counselling In Progress, and call within 5 minutes to resolve escalation.'
    : signal.flags.includes('Fee / EMI Question')
    ? 'Send fee/EMI summary via WhatsApp; if scholarship is requested, submit a 1-level Discount Approval before Opportunity conversion.'
    : 'Confirm demo attendance slot on WhatsApp and advance Lead Status to Demo Confirmed once confirmed.';

  return {
    summary,
    sentiment,
    urgencyLevel,
    keyTopics,
    draftReply,
    recommendedCrmNextStep,
  };
}

/**
 * Deterministic, role-scoped internal assistant engine answering work questions,
 * surfacing missing WhatsApp alerts, and assembling confirmation-gated action drafts
 * directly from live CRM / Firestore snapshot context.
 */
export function buildInternalAssistantReply(
  rawQuestion: string,
  context: RoleScopedAssistantContext
): {
  replyMarkdown: string;
  suggestedActions: AssistantActionProposalInput[];
} {
  const q = rawQuestion.trim();
  const lower = q.toLowerCase();
  const leads = context.scopedRecords.leads as Array<{
    id: string;
    name: string;
    phone: string;
    status: string;
    rating: string;
    course: string;
    ownerId: string;
    ownerName: string;
    slaStatus: string;
    queueStatus: string;
    basicVerified: boolean;
    discountStatus: string;
    discussionComments: string;
  }>;
  const tasks = (context.scopedRecords.tasks || []) as Array<{
    id: string;
    subject: string;
    priority: string;
    status: string;
    dueDate: string;
    relatedRecordName: string;
    ownerName: string;
  }>;
  const approvals = (context.scopedRecords.approvals || []) as Array<{
    id: string;
    requestCode: string;
    leadName: string;
    courseName: string;
    standardFee: number;
    discountAmountINR: number;
    netPayableFee: number;
    status: string;
    requestedByName: string;
  }>;
  const opportunities = (context.scopedRecords.opportunities || []) as Array<{
    id: string;
    name: string;
    stage: string;
    amountINR: number;
    closeDate: string;
    ownerName: string;
    nextStep: string;
  }>;
  const campaigns = (context.scopedRecords.campaigns || []) as Array<{
    id: string;
    name: string;
    type: string;
    status: string;
    leadsCount: number;
    enrolments: number;
  }>;
  const courses = (context.scopedRecords.courses || []) as Array<{
    id: string;
    name: string;
    feeINR: number;
    mode: string;
    durationWeeks: number;
  }>;
  const slaEvents = (context.scopedRecords.slaEvents || []) as Array<{
    id: string;
    leadName: string;
    breachType: string;
    actionTaken: string;
    elapsed: string;
  }>;
  const waSummary = context.whatsappAlertSummary;
  const todayIso = new Date().toISOString().slice(0, 10);

  const actions: AssistantActionProposalInput[] = [];

  const hotCount = Number(
    context.summaryMetrics.hotLeadsCount ?? leads.filter(l => l.rating === 'Hot').length
  );
  const slaFlaggedCount = Number(
    context.summaryMetrics.slaAtRiskOrBreachedLeads ??
      leads.filter(l => l.slaStatus && l.slaStatus !== 'On Track').length
  );

  // 1. Strict RBAC boundary enforcement for restricted modules
  if (
    !context.permissions.canSendWhatsApp &&
    /\b(whatsapp|wa|inbox|unanswered|chat thread)\b/.test(lower)
  ) {
    const topLead = leads.find(l => l.slaStatus !== 'On Track') || leads[0];
    if (topLead && context.permissions.canEditLead) {
      actions.push({
        actionType: 'UPDATE_LEAD_STATUS',
        title: `Update ${topLead.name} Qualification`,
        rationale: `Assigned Lead in ${topLead.slaStatus} SLA state (${topLead.course || 'Course enquiry'}).`,
        targetObjectType: 'Lead',
        targetRecordId: topLead.id,
        targetRecordName: topLead.name,
        leadStatus: topLead.status === 'New Enquiry' ? 'Counselling In Progress' : topLead.status,
        leadRating: topLead.rating || 'Hot',
        discussionComment: 'Completed initial qualification callback check.',
      });
    }
    return {
      replyMarkdown: [
        `**Access Scope Notice (${context.user.role})**`,
        `Your **${context.user.role}** role is restricted to **Leads intake & qualification** (${context.summaryMetrics.accessibleLeadsCount ?? leads.length} accessible Leads) and does not include access to the WhatsApp Inbox.`,
        `- What you can review right now: **${hotCount} Hot Leads** and **${slaFlaggedCount} SLA-flagged Leads**.`,
        topLead
          ? `- Highest-priority Lead to qualify next: **${topLead.name}** (${topLead.id}) — **${topLead.slaStatus}** · Owner: ${topLead.ownerName || 'Queue'}.`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      suggestedActions: actions,
    };
  }

  if (
    !context.scopedRecords.opportunities &&
    /\b(opportunit|pipeline|revenue|closed won|fee quote)\b/.test(lower)
  ) {
    return {
      replyMarkdown: `**Access Scope Notice (${context.user.role})**\n\nYour **${context.user.role}** role does not have permission to view **Opportunities** or revenue pipeline totals. You currently have access to **${context.summaryMetrics.accessibleLeadsCount} Leads** for qualification and handover to Counsellors.`,
      suggestedActions: [],
    };
  }

  if (
    !context.scopedRecords.campaigns &&
    /\b(campaign|meta ad|ad spend|cpl|roas)\b/.test(lower)
  ) {
    return {
      replyMarkdown: `**Access Scope Notice (${context.user.role})**\n\nCampaign budgets, Meta ad spend, and CPL analytics are restricted to **Admin** and **Super Admin** roles. Use your accessible **Leads** and **${context.permissions.canSendWhatsApp ? 'WhatsApp Monitor' : 'Lead Intake Queue'}** to follow up on incoming enquiries.`,
      suggestedActions: [],
    };
  }

  if (
    !context.scopedRecords.approvals &&
    /\b(pending.*approval|list.*approval|review.*discount|approve.*discount)\b/.test(lower)
  ) {
    return {
      replyMarkdown: `**Access Scope Notice (${context.user.role})**\n\nThe Management **Discount Approvals** review queue is visible to **Admin** and **Super Admin** approvers. If you are preparing a Lead discount exception, open the Lead record and submit a **1-level Discount Approval request** (any 1 of 4 Management approvers can approve before Opportunity conversion).`,
      suggestedActions: [],
    };
  }

  // 2. Specific Lead / WhatsApp Thread lookup by name, phone, or ID
  const matchedLead = leads.find(l => {
    const first = l.name.toLowerCase().split(' ')[0];
    return (
      lower.includes(l.id.toLowerCase()) ||
      lower.includes(l.name.toLowerCase()) ||
      (first.length >= 4 && lower.includes(first))
    );
  });

  if (matchedLead) {
    const matchedAlert = waSummary?.topAlerts.find(a => a.leadId === matchedLead.id);
    const lines = [
      `**Lead Snapshot: ${matchedLead.name}** (${matchedLead.id})`,
      `- **Course**: ${matchedLead.course || 'General Enquiry'} | **Status**: ${matchedLead.status} | **Rating**: ${matchedLead.rating}`,
      `- **Owner**: ${matchedLead.ownerName || 'Queue'} | **SLA**: ${matchedLead.slaStatus} | **Verified**: ${
        matchedLead.basicVerified ? 'Yes' : 'Pending'
      }`,
    ];
    if (matchedLead.discussionComments) {
      lines.push(`- **Notes**: ${matchedLead.discussionComments}`);
    }
    if (matchedAlert && context.permissions.canSendWhatsApp) {
      lines.push(
        `- **WhatsApp Status**: ${
          matchedAlert.unansweredMinutes > 0
            ? `Unanswered for **${formatWaitDuration(matchedAlert.unansweredMinutes)}**`
            : 'Latest message replied'
        } | Flags: ${matchedAlert.riskFlags.join(', ') || 'None'}`,
        `- **Last Student Message**: "${matchedAlert.lastMessageText}"`
      );
      actions.push({
        actionType: 'SEND_WHATSAPP_REPLY',
        title: `Reply to ${matchedLead.name} on WhatsApp`,
        rationale: `${matchedAlert.riskFlags.join(' · ') || 'Active WhatsApp thread'} (${
          matchedAlert.requiresTemplate ? 'Template required' : matchedAlert.windowMode
        }).`,
        targetObjectType: 'Lead',
        targetRecordId: matchedLead.id,
        targetRecordName: matchedLead.name,
        phone: matchedAlert.phone || matchedLead.phone,
        messageText: buildTailoredReplyText({
          studentName: matchedLead.name,
          courseName: matchedLead.course,
          lastMessageText: matchedAlert.lastMessageText,
          senderName: context.user.name,
          requiresTemplate: matchedAlert.requiresTemplate,
        }),
      });
    } else if (context.permissions.canEditLead) {
      actions.push({
        actionType: 'UPDATE_LEAD_STATUS',
        title: `Update ${matchedLead.name} Status`,
        rationale: `Current status: ${matchedLead.status} · SLA: ${matchedLead.slaStatus}.`,
        targetObjectType: 'Lead',
        targetRecordId: matchedLead.id,
        targetRecordName: matchedLead.name,
        leadStatus:
          matchedLead.status === 'New Enquiry' ? 'Counselling In Progress' : matchedLead.status,
        leadRating: matchedLead.rating || 'Hot',
        discussionComment: `Reviewed by ${context.user.name} (${context.user.role}).`,
      });
    }
    if (context.permissions.canCreateTask) {
      actions.push({
        actionType: 'CREATE_FOLLOWUP_TASK',
        title: `Schedule Callback for ${matchedLead.name}`,
        rationale: `Ensure SLA compliance (${matchedLead.slaStatus}) on ${matchedLead.course || 'enquiry'}.`,
        targetObjectType: 'Lead',
        targetRecordId: matchedLead.id,
        targetRecordName: matchedLead.name,
        taskSubject: `Priority callback with ${matchedLead.name} (${matchedLead.course || 'SVP'})`,
        taskPriority: 'High',
        dueDate: todayIso,
      });
    }
    return {
      replyMarkdown: lines.join('\n'),
      suggestedActions: actions.slice(0, 3),
    };
  }

  // 3. WhatsApp Unanswered Alerts & Missing Responses (Super Admin / Admin / Counsellor)
  if (
    context.permissions.canSendWhatsApp &&
    waSummary &&
    /\b(whatsapp|unanswered|missing|alert|sentiment|reply|waiting|draft)\b/.test(lower)
  ) {
    const unansweredAlerts = waSummary.topAlerts.filter(a => a.unansweredMinutes > 0);
    const listToShow = unansweredAlerts.length > 0 ? unansweredAlerts : waSummary.topAlerts;

    const lines = [
      `**WhatsApp Watchdog Summary (${context.user.role})**`,
      `- **${waSummary.unansweredCount} unanswered conversation(s)** | **${waSummary.highRiskCount} high-risk / SLA alert(s)** | **${waSummary.windowExpiringCount} window closing/locked**.`,
      ...listToShow.map(
        a =>
          `- **${a.leadName}** (${a.leadId}) — ${
            a.unansweredMinutes > 0
              ? `waiting **${formatWaitDuration(a.unansweredMinutes)}**`
              : '**Replied**'
          } · Owner: **${a.ownerName}** · ${a.riskFlags.join(' · ') || 'Active'} — "${a.lastMessageText.slice(0, 110)}"`
      ),
    ];

    const topAlert = listToShow[0];
    if (topAlert) {
      const leadMeta = leads.find(l => l.id === topAlert.leadId);
      actions.push({
        actionType: 'SEND_WHATSAPP_REPLY',
        title: `Send WhatsApp Reply to ${topAlert.leadName}`,
        rationale:
          topAlert.unansweredMinutes > 0
            ? `Longest-waiting student thread (${formatWaitDuration(topAlert.unansweredMinutes)} · ${topAlert.riskFlags.join(', ')}).`
            : `Follow up with ${topAlert.leadName} on active thread.`,
        targetObjectType: 'Lead',
        targetRecordId: topAlert.leadId,
        targetRecordName: topAlert.leadName,
        phone: topAlert.phone,
        messageText: buildTailoredReplyText({
          studentName: topAlert.leadName,
          courseName: leadMeta?.course,
          lastMessageText: topAlert.lastMessageText,
          senderName: context.user.name,
          requiresTemplate: topAlert.requiresTemplate,
        }),
      });
    }

    return {
      replyMarkdown: lines.join('\n'),
      suggestedActions: actions,
    };
  }

  // 4. SLA Breaches, Discount Approvals, Tasks & SOP Guidance
  if (/\b(sla|breach|approval|discount|emi|sop|rule|verify|checklist|task|callback|overdue)\b/.test(lower)) {
    const breachedLeads = leads.filter(l => l.slaStatus && l.slaStatus !== 'On Track');
    const pendingApprovals = approvals.filter(a => a.status === 'Pending Approval');
    const lines: string[] = [`**SLA, Approvals & Operations Summary (${context.user.role})**`];

    if (/\b(checklist|verify|qualify|15-minute|15m|how does|how do i submit)\b/.test(lower)) {
      lines.push(
        `- **First Response SLA**: New Hot/Warm enquiries must receive a first touch within **15 minutes** (and counselling follow-up within **48 hours**), or Allocation Queues auto-reassign/escalate.`,
        `- **Qualification Checklist**: Verify mobile E.164 & email, confirm preferred **Course** + **Training Mode** (Online / Classroom / Hybrid), capture prior qualification/experience, mark **Basic Verified**, and add concise **Discussion Comments**.`,
        `- **Discount Approval SOP**: Submit any fee discount exception from the Lead detail page; **any 1 of 4 Management approvers** (Super Admin / Admin) approves in 1 level. Conversion stays blocked while **Pending Approval**.`
      );
    }

    if (breachedLeads.length > 0) {
      lines.push(
        `- **Active SLA Alerts (${breachedLeads.length})**: ${breachedLeads
          .map(l => `**${l.name}** (${l.id} · ${l.slaStatus} · Owner: ${l.ownerName || 'Queue'})`)
          .join('; ')}`
      );
    } else {
      lines.push(`- **SLA Status**: All ${leads.length} accessible Leads are currently On Track.`);
    }

    if (slaEvents.length > 0) {
      lines.push(
        `- **Recent SLA Escalation Log**: ${slaEvents
          .slice(0, 3)
          .map(ev => `${ev.leadName} (${ev.breachType} -> ${ev.actionTaken})`)
          .join('; ')}`
      );
    }

    if (context.scopedRecords.approvals) {
      lines.push(
        pendingApprovals.length > 0
          ? `- **Pending Discount Approvals (${pendingApprovals.length})**: ${pendingApprovals
              .map(
                a =>
                  `**${a.requestCode}** for ${a.leadName} (${a.courseName}, Net ${formatInrCompact(
                    a.netPayableFee
                  )}, Discount ${formatInrCompact(a.discountAmountINR)})`
              )
              .join('; ')}`
          : `- **Discount Approvals**: No Pending Approval requests right now (${approvals.length} total).`
      );
    }

    if (context.scopedRecords.tasks) {
      lines.push(
        tasks.length > 0
          ? `- **Open Follow-Up Tasks (${tasks.length})**: ${tasks
              .slice(0, 4)
              .map(t => `**${t.subject}** (${t.priority} · Due ${t.dueDate})`)
              .join('; ')}`
          : `- **Open Tasks**: Zero open tasks pending.`
      );
    }

    const focusLead = breachedLeads[0] || leads[0];
    if (focusLead && context.permissions.canCreateTask) {
      actions.push({
        actionType: 'CREATE_FOLLOWUP_TASK',
        title: `Create Urgent Follow-Up for ${focusLead.name}`,
        rationale: `Address ${focusLead.slaStatus} on ${focusLead.course || 'student enquiry'}.`,
        targetObjectType: 'Lead',
        targetRecordId: focusLead.id,
        targetRecordName: focusLead.name,
        taskSubject: `Follow up with ${focusLead.name} (${focusLead.slaStatus})`,
        taskPriority: 'High',
        dueDate: todayIso,
      });
    } else if (focusLead && context.permissions.canEditLead) {
      actions.push({
        actionType: 'UPDATE_LEAD_STATUS',
        title: `Update ${focusLead.name} Qualification`,
        rationale: `Current status: ${focusLead.status} · ${focusLead.slaStatus}.`,
        targetObjectType: 'Lead',
        targetRecordId: focusLead.id,
        targetRecordName: focusLead.name,
        leadStatus:
          focusLead.status === 'New Enquiry' ? 'Counselling In Progress' : focusLead.status,
        leadRating: focusLead.rating || 'Hot',
        discussionComment: 'Reviewed SLA priority & verified intake details.',
      });
    }

    return {
      replyMarkdown: lines.join('\n'),
      suggestedActions: actions,
    };
  }

  // 5. Pipeline, Opportunities, Campaigns & Course Catalog
  if (/\b(pipeline|opportunit|campaign|course|cohort|closure|demo|convert)\b/.test(lower)) {
    const lines: string[] = [`**Pipeline, Courses & Demo Readiness (${context.user.role})**`];

    if (opportunities.length > 0) {
      const openOpps = opportunities.filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost');
      const totalInr = Number(context.summaryMetrics.pipelineValueINR || 0);
      lines.push(
        `- **Open Pipeline**: **${openOpps.length} open Opportunities** totaling **${formatInrCompact(totalInr)}**.`,
        ...openOpps.slice(0, 5).map(
          o =>
            `- **${o.name}** — Stage: **${o.stage}** · ${formatInrCompact(o.amountINR)} · Close ${o.closeDate} · Owner: ${o.ownerName}`
        )
      );
    }

    if (campaigns.length > 0) {
      lines.push(
        `- **Active Campaigns (${campaigns.length})**: ${campaigns
          .slice(0, 4)
          .map(c => `**${c.name}** (${c.status} · ${c.leadsCount} leads · ${c.enrolments} enrolments)`)
          .join('; ')}`
      );
    }

    const readyLeads = leads.filter(
      l => l.basicVerified && (l.status === 'Demo Confirmed' || l.status === 'Counselling In Progress')
    );
    if (readyLeads.length > 0) {
      lines.push(
        `- **Verified Leads Ready for Demo / Conversion (${readyLeads.length})**: ${readyLeads
          .slice(0, 4)
          .map(l => `**${l.name}** (${l.status}, Discount: ${l.discountStatus})`)
          .join('; ')}`
      );
    }

    if (courses.length > 0 && lower.includes('course')) {
      lines.push(
        `- **Active Courses**: ${courses
          .slice(0, 5)
          .map(c => `${c.name} (${formatInrCompact(c.feeINR)}, ${c.mode})`)
          .join('; ')}`
      );
    }

    const nextLead = readyLeads[0] || leads[0];
    if (nextLead && context.permissions.canEditLead) {
      actions.push({
        actionType: 'UPDATE_LEAD_STATUS',
        title: `Advance ${nextLead.name} Status`,
        rationale: `${nextLead.status} · ${nextLead.course || 'Program enquiry'}.`,
        targetObjectType: 'Lead',
        targetRecordId: nextLead.id,
        targetRecordName: nextLead.name,
        leadStatus: nextLead.status === 'New Enquiry' ? 'Counselling In Progress' : 'Demo Confirmed',
        leadRating: 'Hot',
        discussionComment: 'Confirmed course & demo readiness with student.',
      });
    }

    return {
      replyMarkdown: lines.join('\n'),
      suggestedActions: actions,
    };
  }

  // 6. Default Role-Scoped Workspace Snapshot & Top Priority Recommendation
  const topHotLeads = leads.filter(l => l.rating === 'Hot' || l.slaStatus !== 'On Track').slice(0, 4);
  const lines: string[] = [
    `**${context.user.role} Workspace Briefing (${context.user.name})**`,
    `- **Leads**: **${context.summaryMetrics.accessibleLeadsCount ?? leads.length}** accessible (**${hotCount} Hot**, **${slaFlaggedCount} SLA alerts**).`,
  ];

  if (context.permissions.canSendWhatsApp && waSummary) {
    lines.push(
      `- **WhatsApp Alerts**: **${waSummary.unansweredCount} unanswered thread(s)** and **${waSummary.highRiskCount} high-risk thread(s)** needing response.`
    );
  }
  if (context.scopedRecords.tasks) {
    lines.push(`- **Open Tasks**: **${tasks.length}** active follow-up(s).`);
  }
  if (context.scopedRecords.opportunities) {
    lines.push(
      `- **Open Pipeline**: **${context.summaryMetrics.openOpportunitiesCount || 0} Opportunities** (${formatInrCompact(
        Number(context.summaryMetrics.pipelineValueINR || 0)
      )}).`
    );
  }
  if (topHotLeads.length > 0) {
    lines.push(
      `- **Top Priorities**: ${topHotLeads
        .map(l => `**${l.name}** (${l.id} · ${l.status} · ${l.slaStatus})`)
        .join('; ')}`
    );
  }

  if (context.permissions.canSendWhatsApp && waSummary && waSummary.topAlerts.length > 0) {
    const topWa = waSummary.topAlerts[0];
    const leadMeta = leads.find(l => l.id === topWa.leadId);
    actions.push({
      actionType: 'SEND_WHATSAPP_REPLY',
      title: `Draft Reply for ${topWa.leadName}`,
      rationale: `${topWa.riskFlags.join(' · ') || 'Priority WhatsApp thread'}.`,
      targetObjectType: 'Lead',
      targetRecordId: topWa.leadId,
      targetRecordName: topWa.leadName,
      phone: topWa.phone,
      messageText: buildTailoredReplyText({
        studentName: topWa.leadName,
        courseName: leadMeta?.course,
        lastMessageText: topWa.lastMessageText,
        senderName: context.user.name,
        requiresTemplate: topWa.requiresTemplate,
      }),
    });
  } else if (topHotLeads[0] && context.permissions.canEditLead) {
    actions.push({
      actionType: 'UPDATE_LEAD_STATUS',
      title: `Update ${topHotLeads[0].name} Qualification`,
      rationale: `Priority ${topHotLeads[0].rating} Lead (${topHotLeads[0].slaStatus}).`,
      targetObjectType: 'Lead',
      targetRecordId: topHotLeads[0].id,
      targetRecordName: topHotLeads[0].name,
      leadStatus:
        topHotLeads[0].status === 'New Enquiry' ? 'Counselling In Progress' : topHotLeads[0].status,
      leadRating: topHotLeads[0].rating || 'Hot',
      discussionComment: `Qualification check completed by ${context.user.name}.`,
    });
  }

  return {
    replyMarkdown: lines.join('\n'),
    suggestedActions: actions,
  };
}

