import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInternalAssistantReply,
  buildInternalWhatsAppTriage,
  buildRoleScopedAssistantContext,
  buildWhatsAppMonitorThreads,
  detectDraftReplyPolicyError,
  formatWaitDuration,
  getRoleQuickPrompts,
} from './assistantEngine';
import {
  SEED_CAMPAIGNS,
  SEED_COURSES,
  SEED_LEADS,
  SEED_OPPORTUNITIES,
  SEED_TASKS,
  SEED_USERS,
  SEED_WHATSAPP_MESSAGES,
} from '../data/seedData';
import { getUserCapabilities } from '../metadata/accessControl';
import { DEFAULT_PERMISSION_SETS, DEFAULT_PROFILES } from '../metadata/userManagement';
import { createDefaultSLAPolicy } from '../metadata/allocationQueue';
import { WhatsAppIntegrationConfig } from '../types/crm';

const superAdmin = SEED_USERS.find(u => u.id === 'usr-1')!;
const admin = SEED_USERS.find(u => u.id === 'usr-2')!;
const counsellor = SEED_USERS.find(u => u.id === 'usr-3')!;
const salesExec = SEED_USERS.find(u => u.id === 'usr-4')!;

const defaultWaConfig: WhatsAppIntegrationConfig = {
  id: 'wa-config-primary',
  wabaId: 'WABA_SVP_INDIA_01',
  primaryPhoneNumberId: '10492837465',
  monitoredNumbers: [],
  defaultAssignmentMethod: 'RoundRobin',
  defaultLeadSource: 'WhatsApp – Organic',
  autoAcknowledgeEnabled: true,
  webhookStatus: 'Sandbox',
  connectionStatus: 'Sandbox Ready',
};

const defaultSlaPolicy = createDefaultSLAPolicy();

test('formatWaitDuration formats minutes, hours, and days cleanly', () => {
  assert.equal(formatWaitDuration(14), '14m');
  assert.equal(formatWaitDuration(90), '1h 30m');
  assert.equal(formatWaitDuration(120), '2h');
  assert.equal(formatWaitDuration(1500), '1d 1h');
});

test('buildWhatsAppMonitorThreads ranks unanswered urgent risk threads before replied threads and blocks Sales Executive', () => {
  const adminCaps = getUserCapabilities(admin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  const threads = buildWhatsAppMonitorThreads({
    messages: SEED_WHATSAPP_MESSAGES,
    leads: SEED_LEADS,
    waConfig: defaultWaConfig,
    slaPolicy: defaultSlaPolicy,
    user: admin,
    capabilities: adminCaps,
  });

  assert.ok(threads.length >= 4);
  const unansweredThreads = threads.filter(t => t.isUnanswered);
  assert.equal(unansweredThreads.length, 3);
  assert.equal(threads[threads.length - 1].isUnanswered, false);

  const meenakshi = threads.find(t => t.leadId === 'ld-102')!;
  assert.equal(meenakshi.preliminarySentiment, 'Urgent Risk');
  assert.ok(meenakshi.riskFlags.some(f => f.includes('Unanswered') || f.includes('Escalation')));

  const tushar = threads.find(t => t.leadId === 'ld-103')!;
  assert.ok(tushar.riskFlags.includes('Fee / EMI Question'));

  const salesCaps = getUserCapabilities(salesExec, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  const salesThreads = buildWhatsAppMonitorThreads({
    messages: SEED_WHATSAPP_MESSAGES,
    leads: SEED_LEADS,
    waConfig: defaultWaConfig,
    slaPolicy: defaultSlaPolicy,
    user: salesExec,
    capabilities: salesCaps,
  });
  assert.equal(salesThreads.length, 0);
});

test('buildRoleScopedAssistantContext isolates restricted modules for Sales Executive and Counsellor while preserving Super Admin visibility', () => {
  const salesCaps = getUserCapabilities(salesExec, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  const salesCtx = buildRoleScopedAssistantContext({
    user: salesExec,
    capabilities: salesCaps,
    leads: SEED_LEADS,
    tasks: SEED_TASKS,
    opportunities: SEED_OPPORTUNITIES,
    campaigns: SEED_CAMPAIGNS,
    courses: SEED_COURSES,
    approvals: [],
    messages: SEED_WHATSAPP_MESSAGES,
    slaEvents: [],
    waConfig: defaultWaConfig,
    slaPolicy: defaultSlaPolicy,
  });

  assert.equal(salesCtx.permissions.canSendWhatsApp, false);
  assert.equal(salesCtx.permissions.canCreateTask, false);
  assert.equal(salesCtx.permissions.canEditLead, true);
  assert.equal(salesCtx.whatsappAlertSummary, undefined);
  assert.equal(salesCtx.scopedRecords.opportunities, undefined);
  assert.equal(salesCtx.scopedRecords.campaigns, undefined);
  assert.equal(salesCtx.scopedRecords.tasks, undefined);
  assert.ok(salesCtx.scopedRecords.leads.length > 0);

  const counsellorCaps = getUserCapabilities(counsellor, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  const counsellorCtx = buildRoleScopedAssistantContext({
    user: counsellor,
    capabilities: counsellorCaps,
    leads: SEED_LEADS,
    tasks: SEED_TASKS,
    opportunities: SEED_OPPORTUNITIES,
    campaigns: SEED_CAMPAIGNS,
    courses: SEED_COURSES,
    approvals: [],
    messages: SEED_WHATSAPP_MESSAGES,
    slaEvents: [],
    waConfig: defaultWaConfig,
    slaPolicy: defaultSlaPolicy,
  });

  assert.equal(counsellorCtx.permissions.canSendWhatsApp, true);
  assert.equal(counsellorCtx.permissions.canCreateTask, true);
  assert.equal(counsellorCtx.permissions.canApproveLeadDiscounts, false);
  assert.equal(counsellorCtx.scopedRecords.campaigns, undefined);
  assert.ok(counsellorCtx.whatsappAlertSummary);
  assert.ok((counsellorCtx.whatsappAlertSummary?.unansweredCount || 0) >= 3);

  const saCaps = getUserCapabilities(superAdmin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  const saCtx = buildRoleScopedAssistantContext({
    user: superAdmin,
    capabilities: saCaps,
    leads: SEED_LEADS,
    tasks: SEED_TASKS,
    opportunities: SEED_OPPORTUNITIES,
    campaigns: SEED_CAMPAIGNS,
    courses: SEED_COURSES,
    approvals: [],
    messages: SEED_WHATSAPP_MESSAGES,
    slaEvents: [],
    waConfig: defaultWaConfig,
    slaPolicy: defaultSlaPolicy,
  });

  assert.equal(saCtx.permissions.canManageQueuesSLA, true);
  assert.equal(saCtx.permissions.canApproveLeadDiscounts, true);
  assert.ok((saCtx.scopedRecords.campaigns?.length || 0) > 0);
  assert.ok((saCtx.scopedRecords.opportunities?.length || 0) > 0);
});

test('detectDraftReplyPolicyError enforces Meta 24h/72h template rules when window is closed', () => {
  assert.equal(
    detectDraftReplyPolicyError({ requiresTemplate: true, phone: '+91 98403 66554' }, 'Hi there', ''),
    'The 24h/72h customer-service window has closed. Select an approved Meta WhatsApp template to send.'
  );
  assert.equal(
    detectDraftReplyPolicyError(
      { requiresTemplate: true, phone: '+91 98403 66554' },
      'Hi Meenakshi',
      'sv_counselling_reminder_v1'
    ),
    null
  );
  assert.equal(
    detectDraftReplyPolicyError({ requiresTemplate: false, phone: '+91 98403 66554' }, 'Hi Meenakshi'),
    null
  );
});

test('getRoleQuickPrompts provides tailored starter prompts for each of the 4 CRM roles', () => {
  assert.equal(getRoleQuickPrompts('Super Admin').length, 4);
  assert.equal(getRoleQuickPrompts('Admin').length, 4);
  assert.equal(getRoleQuickPrompts('Counsellor').length, 4);
  assert.equal(getRoleQuickPrompts('Sales Executive').length, 4);
  assert.ok(
    getRoleQuickPrompts('Sales Executive').every(p => !p.prompt.toLowerCase().includes('whatsapp inbox'))
  );
});

test('buildInternalAssistantReply answers WhatsApp missing alert questions for Admin/Counsellor and strictly scopes Sales Executive', () => {
  const adminCaps = getUserCapabilities(admin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  const adminCtx = buildRoleScopedAssistantContext({
    user: admin,
    capabilities: adminCaps,
    leads: SEED_LEADS,
    tasks: SEED_TASKS,
    opportunities: SEED_OPPORTUNITIES,
    campaigns: SEED_CAMPAIGNS,
    courses: SEED_COURSES,
    approvals: [],
    messages: SEED_WHATSAPP_MESSAGES,
    slaEvents: [],
    waConfig: defaultWaConfig,
    slaPolicy: defaultSlaPolicy,
  });

  const waReply = buildInternalAssistantReply(
    'Which WhatsApp student conversations are unanswered or high risk right now?',
    adminCtx
  );
  assert.ok(waReply.replyMarkdown.includes('Meenakshi Sundaram'));
  assert.ok(waReply.suggestedActions.some(a => a.actionType === 'SEND_WHATSAPP_REPLY'));

  const leadLookup = buildInternalAssistantReply('Check Meenakshi ld-102 status', adminCtx);
  assert.ok(leadLookup.replyMarkdown.includes('Meenakshi Sundaram'));
  assert.ok(leadLookup.suggestedActions.some(a => a.targetRecordId === 'ld-102'));

  const salesCaps = getUserCapabilities(salesExec, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  const salesCtx = buildRoleScopedAssistantContext({
    user: salesExec,
    capabilities: salesCaps,
    leads: SEED_LEADS,
    tasks: SEED_TASKS,
    opportunities: SEED_OPPORTUNITIES,
    campaigns: SEED_CAMPAIGNS,
    courses: SEED_COURSES,
    approvals: [],
    messages: SEED_WHATSAPP_MESSAGES,
    slaEvents: [],
    waConfig: defaultWaConfig,
    slaPolicy: defaultSlaPolicy,
  });

  const salesBlockedWa = buildInternalAssistantReply('Show me unanswered WhatsApp alerts', salesCtx);
  assert.ok(salesBlockedWa.replyMarkdown.includes('Access Scope Notice'));
  assert.ok(salesBlockedWa.suggestedActions.every(a => a.actionType === 'UPDATE_LEAD_STATUS'));

  const salesBlockedOpp = buildInternalAssistantReply('What is our Opportunity pipeline revenue?', salesCtx);
  assert.ok(salesBlockedOpp.replyMarkdown.includes('Access Scope Notice'));
  assert.equal(salesBlockedOpp.suggestedActions.length, 0);
});

test('buildInternalWhatsAppTriage detects urgent escalation and template requirements cleanly', () => {
  const adminCaps = getUserCapabilities(admin, DEFAULT_PROFILES, DEFAULT_PERMISSION_SETS);
  const threads = buildWhatsAppMonitorThreads({
    messages: SEED_WHATSAPP_MESSAGES,
    leads: SEED_LEADS,
    waConfig: defaultWaConfig,
    slaPolicy: defaultSlaPolicy,
    user: admin,
    capabilities: adminCaps,
  });
  const meenakshi = threads.find(t => t.leadId === 'ld-102')!;

  const triageOpen = buildInternalWhatsAppTriage(
    {
      leadId: meenakshi.leadId,
      leadName: meenakshi.leadName,
      phone: meenakshi.phone,
      courseName: meenakshi.courseName,
      leadStatus: meenakshi.leadStatus,
      leadRating: meenakshi.leadRating,
      slaStatus: meenakshi.slaStatus,
      unansweredMinutes: meenakshi.unansweredMinutes,
      isUnanswered: meenakshi.isUnanswered,
      windowMode: meenakshi.windowMode,
      requiresTemplate: false,
      riskFlags: meenakshi.riskFlags,
      messages: meenakshi.messages,
    },
    'Deepak Menon'
  );
  assert.equal(triageOpen.sentiment, 'Urgent Risk');
  assert.equal(triageOpen.urgencyLevel, 'High');
  assert.ok(triageOpen.draftReply.includes('Meenakshi'));

  const triageClosed = buildInternalWhatsAppTriage(
    {
      leadId: meenakshi.leadId,
      leadName: meenakshi.leadName,
      phone: meenakshi.phone,
      courseName: meenakshi.courseName,
      unansweredMinutes: 60,
      isUnanswered: true,
      windowMode: 'EXPIRED',
      requiresTemplate: true,
      riskFlags: ['Template Required (Window Closed)'],
      messages: meenakshi.messages,
    },
    'Deepak Menon'
  );
  assert.ok(triageClosed.recommendedCrmNextStep.toLowerCase().includes('template'));
});

