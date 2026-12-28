import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runRoleAssistantChat,
  runWhatsAppThreadTriage,
  type AssistantChatRequestBody,
  type WhatsAppTriageRequestBody,
} from './assistantService.ts';

function createBaseChatRequest(overrides?: Partial<AssistantChatRequestBody>): AssistantChatRequestBody {
  return {
    question: 'Which unanswered WhatsApp chats are at risk right now?',
    context: {
      user: {
        id: 'usr-admin-1',
        name: 'Vikram Deshmukh',
        role: 'Admin',
        profile: 'Operations Admin',
        department: 'Operations',
      },
      permissions: {
        canSendWhatsApp: true,
        canCreateTask: true,
        canEditLead: true,
        canConvertLead: true,
        canApproveLeadDiscounts: true,
        canManageQueuesSLA: true,
        canManageUsers: false,
        readableModules: ['Home', 'Leads', 'Contacts', 'Opportunities', 'Tasks', 'Messages', 'Approvals', 'Reports'],
      },
      summaryMetrics: {
        accessibleLeadsCount: 5,
        openLeadsCount: 4,
        slaBreachedLeadsCount: 2,
        openTasksCount: 3,
        pendingDiscountApprovals: 1,
        openOpportunitiesCount: 2,
        openPipelineInr: 120000,
      },
      whatsappAlertSummary: {
        totalThreads: 4,
        unansweredCount: 2,
        highRiskCount: 1,
        windowExpiringCount: 0,
        topAlerts: [
          {
            leadId: 'ld-102',
            leadName: 'Meenakshi Sundaram',
            phone: '+919944112233',
            unansweredMinutes: 52,
            windowMode: 'CTWA_72H',
            requiresTemplate: false,
            riskFlags: ['SLA Breached', 'Escalation Risk'],
            lastMessageText: 'Nobody called back since morning, please reply urgently.',
            ownerName: 'Vikram Deshmukh',
          },
        ],
      },
      scopedRecords: {
        leads: [
          {
            id: 'ld-102',
            name: 'Meenakshi Sundaram',
            phone: '+919944112233',
            status: 'Counselling In Progress',
            rating: 'Hot',
            slaStatus: '15m SLA Breached',
            course: 'CA Final Mastery Batch',
            owner: 'Vikram Deshmukh',
            isConverted: false,
          },
        ],
        tasks: [],
        approvals: [],
        opportunities: [],
        campaigns: [],
        courses: [],
        slaEvents: [],
      },
    },
    ...overrides,
  };
}

test('runRoleAssistantChat transparently switches to internal-firestore-engine when Gemini key is unavailable', async () => {
  const result = await runRoleAssistantChat(createBaseChatRequest(), {} as NodeJS.ProcessEnv);

  assert.equal(result.ok, true);
  assert.equal(result.sourceMode, 'internal-firestore-engine');
  assert.match(result.fallbackNotice || '', /Firestore/i);
  assert.match(result.replyMarkdown, /Meenakshi Sundaram/);
  assert.ok(result.suggestedActions.some(a => a.actionType === 'SEND_WHATSAPP_REPLY'));
});

test('runRoleAssistantChat enforces Sales Executive permission boundaries even on internal engine', async () => {
  const salesRequest = createBaseChatRequest({
    question: 'Check unanswered WhatsApp messages and pending discount approvals',
    context: {
      user: {
        id: 'usr-sales-1',
        name: 'Ananya Iyer',
        role: 'Sales Executive',
        profile: 'Sales Intake Profile',
      },
      permissions: {
        canSendWhatsApp: false,
        canCreateTask: false,
        canEditLead: true,
        canConvertLead: false,
        canApproveLeadDiscounts: false,
        canManageQueuesSLA: false,
        canManageUsers: false,
        readableModules: ['Home', 'Leads', 'Setup'],
      },
      summaryMetrics: {
        accessibleLeadsCount: 2,
        openLeadsCount: 2,
        slaBreachedLeadsCount: 0,
        openTasksCount: 0,
      },
      scopedRecords: {
        leads: [
          {
            id: 'ld-205',
            name: 'Karthik Rao',
            phone: '+919800001111',
            status: 'New Enquiry',
            rating: 'Warm',
            slaStatus: 'On Track',
            course: 'CMA Foundation',
            owner: 'Ananya Iyer',
            isConverted: false,
          },
        ],
      },
    },
  });

  const result = await runRoleAssistantChat(salesRequest, {} as NodeJS.ProcessEnv);

  assert.equal(result.ok, true);
  assert.equal(result.sourceMode, 'internal-firestore-engine');
  assert.match(result.replyMarkdown, /does not include access/i);
  assert.equal(result.replyMarkdown.includes('undefined'), false);
  assert.equal(
    result.suggestedActions.some(a => a.actionType === 'SEND_WHATSAPP_REPLY'),
    false
  );
  assert.equal(
    result.suggestedActions.some(a => a.actionType === 'CREATE_FOLLOWUP_TASK'),
    false
  );
});

test('runWhatsAppThreadTriage produces internal-firestore-engine summary, sentiment, and reply draft', async () => {
  const triageReq: WhatsAppTriageRequestBody = {
    role: 'Admin',
    userName: 'Vikram Deshmukh',
    canSendWhatsApp: true,
    thread: {
      leadId: 'ld-102',
      leadName: 'Meenakshi Sundaram',
      phone: '+919944112233',
      courseName: 'CA Final Mastery Batch',
      leadStatus: 'Counselling In Progress',
      leadRating: 'Hot',
      slaStatus: '15m SLA Breached',
      unansweredMinutes: 52,
      isUnanswered: true,
      windowMode: 'CTWA_72H',
      requiresTemplate: false,
      riskFlags: ['SLA Breached', 'Escalation Risk'],
      messages: [
        {
          direction: 'Inbound',
          senderName: 'Meenakshi Sundaram',
          text: 'Nobody called me back yet about CA Final fee EMI options.',
          timestamp: '2026-12-27T10:15:00Z',
          status: 'received',
        },
      ],
    },
  };

  const triage = await runWhatsAppThreadTriage(triageReq, {} as NodeJS.ProcessEnv);

  assert.equal(triage.ok, true);
  assert.equal(triage.sourceMode, 'internal-firestore-engine');
  assert.equal(triage.sentiment, 'Urgent Risk');
  assert.equal(triage.urgencyLevel, 'High');
  assert.match(triage.draftReply, /Meenakshi/);
  assert.match(triage.summary, /52m/);
});

test('runWhatsAppThreadTriage rejects restricted roles before running engine', async () => {
  await assert.rejects(
    runWhatsAppThreadTriage(
      {
        role: 'Sales Executive',
        userName: 'Ananya Iyer',
        canSendWhatsApp: false,
        thread: {
          leadId: 'ld-102',
          leadName: 'Meenakshi Sundaram',
          phone: '+919944112233',
          unansweredMinutes: 10,
          isUnanswered: true,
          windowMode: 'CTWA_72H',
          requiresTemplate: false,
          riskFlags: [],
          messages: [],
        },
      },
      {} as NodeJS.ProcessEnv
    ),
    /restricted/i
  );
});
