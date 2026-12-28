/**
 * SV CRM - Server-Side Gemini AI Assistant & WhatsApp Triage Service
 * Uses @google/genai Interactions API (ai.interactions.create) exclusively on the server
 * with strict role-scoped system instructions and structured JSON action proposals.
 */

import { GoogleGenAI } from '@google/genai';
import {
  buildInternalAssistantReply,
  buildInternalWhatsAppTriage,
  type RoleScopedAssistantContext,
} from '../src/utils/assistantEngine.ts';

export type AssistantSourceMode = 'gemini-ai' | 'internal-firestore-engine';

export type AssistantActionType =
  | 'SEND_WHATSAPP_REPLY'
  | 'CREATE_FOLLOWUP_TASK'
  | 'UPDATE_LEAD_STATUS';

export interface AssistantActionProposalInput {
  actionType: AssistantActionType;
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

export interface AssistantChatRequestBody {
  question: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  context: RoleScopedAssistantContext;
}

export interface AssistantChatResponseBody {
  ok: boolean;
  sourceMode: AssistantSourceMode;
  fallbackNotice?: string;
  replyMarkdown: string;
  suggestedActions: AssistantActionProposalInput[];
  model: string;
  error?: string;
}

export interface WhatsAppTriageRequestBody {
  role: string;
  userName: string;
  canSendWhatsApp: boolean;
  thread: {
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
  };
}

export interface WhatsAppTriageResponseBody {
  ok: boolean;
  sourceMode: AssistantSourceMode;
  fallbackNotice?: string;
  summary: string;
  sentiment: 'Positive' | 'Neutral' | 'Concerned' | 'Urgent Risk';
  urgencyLevel: 'High' | 'Medium' | 'Low';
  keyTopics: string[];
  draftReply: string;
  recommendedCrmNextStep: string;
  model: string;
  error?: string;
}

const ASSISTANT_MODEL = 'gemini-helium';

function createGeminiClient(env: NodeJS.ProcessEnv = process.env): GoogleGenAI {
  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      'AI Assistant service is not configured on the server right now.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

class GeminiConfigError extends Error {
  statusCode = 503;
  constructor(message: string) {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

function buildRoleSystemInstruction(ctx: AssistantChatRequestBody['context']): string {
  const allowedActions: string[] = [];
  if (ctx.permissions.canSendWhatsApp) allowedActions.push('SEND_WHATSAPP_REPLY');
  if (ctx.permissions.canCreateTask) allowedActions.push('CREATE_FOLLOWUP_TASK');
  if (ctx.permissions.canEditLead) allowedActions.push('UPDATE_LEAD_STATUS');

  return [
    `You are the SV CRM Work Copilot for SV Professionals Training Institute (India).`,
    `Active staff member: ${ctx.user.name} | Role: ${ctx.user.role} | Profile: ${ctx.user.profile}.`,
    `Accessible CRM modules for this role: ${ctx.permissions.readableModules.join(', ')}.`,
    ``,
    `STRICT GOVERNANCE & DATA BOUNDARIES:`,
    `1. Answer ONLY using the provided role-scoped CRM snapshot, WhatsApp monitor summary, and SV Professionals operational SOPs below.`,
    `2. NEVER fabricate records, phone numbers, fees, or approval statuses not present in the context.`,
    `3. If the user asks for data from a module outside their readableModules list (for example Sales Executive asking for Opportunities, Discount Approvals, Campaigns, Setup, or WhatsApp Inbox if restricted), clearly state that their ${ctx.user.role} role does not have access to that module and guide them to what they CAN do.`,
    `4. NEVER tell the user that you executed an external message or CRM edit automatically. All suggested actions are DRAFTS awaiting human click confirmation.`,
    `5. Permitted draft action types for this role: ${allowedActions.length > 0 ? allowedActions.join(', ') : 'NONE (return empty suggestedActions)'}. Do NOT suggest an actionType outside that list.`,
    `6. If a WhatsApp thread has requiresTemplate=true (24h/72h Meta window closed), remind staff to pick an approved Meta HSM template when sending.`,
    ``,
    `SV PROFESSIONALS CORE SOPs (Quick Reference):`,
    `- Lead Statuses: New Enquiry -> Counselling In Progress -> Demo Confirmed -> Converted / Not Converted.`,
    `- SLA Policy: 15-minute First Response SLA (auto-reassigns on breach in Allocation Queues) + 48-hour Counselling Follow-up SLA.`,
    `- Discount Approvals: 1-level parallel approval panel (4 Management approvers, ANY 1 approves). Lead conversion is blocked while a discount approval is Pending Approval.`,
    `- Opportunity Pipeline (4 stages): Joined Demo (40%) -> Fee Quote & EMI (70%) -> Closed Won (100%) / Closed Lost (0%). Counsellors convert Leads after Demo Confirmed; Operations Admin / Super Admin manage Opportunity closures & batches.`,
    `- Sales Executive Scope: Lead creation, intake verification, rating/status updates, and handing off qualified Leads to Counsellors.`,
    ``,
    `OUTPUT FORMAT:`,
    `Return valid JSON matching the schema with clear, crisp Markdown in "replyMarkdown" (use short bullet lists, INR amounts, and concrete record IDs/names) and 0 to 3 highly relevant "suggestedActions" ONLY when actionable.`,
  ].join('\n');
}

function safeParseJson<T>(rawText: string | undefined, fallback: T): T {
  if (!rawText) return fallback;
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

function sanitizeSuggestedActions(
  actions: unknown,
  permissions: AssistantChatRequestBody['context']['permissions']
): AssistantActionProposalInput[] {
  if (!Array.isArray(actions)) return [];
  const valid: AssistantActionProposalInput[] = [];
  for (const item of actions.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const actionType = String(raw.actionType || '') as AssistantActionType;
    if (actionType === 'SEND_WHATSAPP_REPLY' && !permissions.canSendWhatsApp) continue;
    if (actionType === 'CREATE_FOLLOWUP_TASK' && !permissions.canCreateTask) continue;
    if (actionType === 'UPDATE_LEAD_STATUS' && !permissions.canEditLead) continue;
    if (
      actionType !== 'SEND_WHATSAPP_REPLY' &&
      actionType !== 'CREATE_FOLLOWUP_TASK' &&
      actionType !== 'UPDATE_LEAD_STATUS'
    ) {
      continue;
    }

    const targetRecordId = String(raw.targetRecordId || '').trim();
    const targetRecordName = String(raw.targetRecordName || '').trim();
    const title = String(raw.title || '').trim();
    const rationale = String(raw.rationale || '').trim();
    if (!targetRecordId || !targetRecordName || !title) continue;

    valid.push({
      actionType,
      title: title.slice(0, 120),
      rationale: rationale.slice(0, 280),
      targetObjectType:
        raw.targetObjectType === 'Contact' || raw.targetObjectType === 'Opportunity'
          ? raw.targetObjectType
          : 'Lead',
      targetRecordId: targetRecordId.slice(0, 128),
      targetRecordName: targetRecordName.slice(0, 160),
      phone: typeof raw.phone === 'string' ? raw.phone.slice(0, 40) : undefined,
      messageText: typeof raw.messageText === 'string' ? raw.messageText.slice(0, 1000) : undefined,
      taskSubject: typeof raw.taskSubject === 'string' ? raw.taskSubject.slice(0, 180) : undefined,
      taskPriority:
        raw.taskPriority === 'High' || raw.taskPriority === 'Low' ? raw.taskPriority : 'Normal',
      dueDate: typeof raw.dueDate === 'string' ? raw.dueDate.slice(0, 20) : undefined,
      leadStatus: typeof raw.leadStatus === 'string' ? raw.leadStatus.slice(0, 50) : undefined,
      leadRating: typeof raw.leadRating === 'string' ? raw.leadRating.slice(0, 30) : undefined,
      discussionComment:
        typeof raw.discussionComment === 'string' ? raw.discussionComment.slice(0, 400) : undefined,
    });
  }
  return valid;
}

export function extractGeminiHttpError(err: unknown): { status: number; message: string } {
  if (err instanceof GeminiConfigError) {
    return { status: err.statusCode, message: err.message };
  }
  const msg = err instanceof Error ? err.message : String(err || 'Gemini request failed.');
  const lower = msg.toLowerCase();
  if (lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'AI Assistant could not complete the request because the configured Gemini project returned HTTP 403 (billing or access verification required).',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please retry shortly.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `Gemini model "${ASSISTANT_MODEL}" unavailable: ${msg}`,
    };
  }
  return { status: 502, message: msg };
}

const INTERNAL_FALLBACK_NOTICE =
  'External Gemini AI billing/access is paused right now. Answered directly from live Firestore & internal CRM records.';

export async function runRoleAssistantChat(
  body: AssistantChatRequestBody,
  env: NodeJS.ProcessEnv = process.env
): Promise<AssistantChatResponseBody> {
  const question = String(body.question || '').trim();
  if (!question) {
    throw new Error('Question text is required.');
  }

  try {
    const ai = createGeminiClient(env);
    const systemInstruction = buildRoleSystemInstruction(body.context);
    const priorTurns = (body.history || [])
      .slice(-8)
      .map(m => `${m.role === 'user' ? 'Staff' : 'Assistant'}: ${m.content.slice(0, 1000)}`)
      .join('\n');

    const promptInput = [
      `LIVE ROLE-SCOPED CRM SNAPSHOT:`,
      JSON.stringify(body.context),
      priorTurns ? `\nRECENT CONVERSATION:\n${priorTurns}` : '',
      `\nCURRENT STAFF QUESTION:\n${question}`,
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: ASSISTANT_MODEL,
      input: promptInput,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            replyMarkdown: {
              type: 'string',
              description: 'Clear, helpful markdown response tailored to the user role.',
            },
            suggestedActions: {
              type: 'array',
              description: 'Up to 3 optional draft CRM/WhatsApp actions awaiting user confirmation.',
              items: {
                type: 'object',
                properties: {
                  actionType: {
                    type: 'string',
                    enum: ['SEND_WHATSAPP_REPLY', 'CREATE_FOLLOWUP_TASK', 'UPDATE_LEAD_STATUS'],
                  },
                  title: { type: 'string' },
                  rationale: { type: 'string' },
                  targetObjectType: {
                    type: 'string',
                    enum: ['Lead', 'Contact', 'Opportunity'],
                  },
                  targetRecordId: { type: 'string' },
                  targetRecordName: { type: 'string' },
                  phone: { type: 'string' },
                  messageText: { type: 'string' },
                  taskSubject: { type: 'string' },
                  taskPriority: { type: 'string', enum: ['High', 'Normal', 'Low'] },
                  dueDate: { type: 'string' },
                  leadStatus: { type: 'string' },
                  leadRating: { type: 'string' },
                  discussionComment: { type: 'string' },
                },
                required: ['actionType', 'title', 'rationale', 'targetRecordId', 'targetRecordName'],
              },
            },
          },
          required: ['replyMarkdown', 'suggestedActions'],
        },
      },
    });

    const parsed = safeParseJson<{ replyMarkdown?: string; suggestedActions?: unknown }>(
      interaction.output_text,
      { replyMarkdown: interaction.output_text || 'No response received.', suggestedActions: [] }
    );

    return {
      ok: true,
      sourceMode: 'gemini-ai',
      replyMarkdown: String(parsed.replyMarkdown || interaction.output_text || '').trim(),
      suggestedActions: sanitizeSuggestedActions(parsed.suggestedActions, body.context.permissions),
      model: ASSISTANT_MODEL,
    };
  } catch (err) {
    const httpErr = extractGeminiHttpError(err);
    console.warn(
      `[AssistantService] Gemini chat fallback (${httpErr.status}): ${httpErr.message}`
    );
    const internalReply = buildInternalAssistantReply(question, body.context);
    return {
      ok: true,
      sourceMode: 'internal-firestore-engine',
      fallbackNotice: INTERNAL_FALLBACK_NOTICE,
      replyMarkdown: internalReply.replyMarkdown,
      suggestedActions: sanitizeSuggestedActions(
        internalReply.suggestedActions,
        body.context.permissions
      ),
      model: 'sv-crm-internal-firestore-v1',
    };
  }
}

export async function runWhatsAppThreadTriage(
  body: WhatsAppTriageRequestBody,
  env: NodeJS.ProcessEnv = process.env
): Promise<WhatsAppTriageResponseBody> {
  if (!body.canSendWhatsApp) {
    throw new Error('WhatsApp thread monitoring is restricted for your current role.');
  }

  try {
    const ai = createGeminiClient(env);
    const systemInstruction = [
      `You are the SV CRM WhatsApp Monitoring & Counsellor Triage Copilot for SV Professionals (India).`,
      `Review the student's WhatsApp conversation thread and Lead profile for staff member ${body.userName} (${body.role}).`,
      `Produce: (1) a concise 2-sentence situational summary, (2) accurate sentiment, (3) urgency level, (4) key student topics/objections, (5) a warm, concise, ready-to-send WhatsApp reply draft in polite Indian English (referencing real course/context details without inventing discounts unless approved), and (6) the best next CRM step.`,
      body.thread.requiresTemplate
        ? `IMPORTANT: The 24h/72h free-form WhatsApp window is CLOSED. Craft draftReply so it clearly works as an approved template follow-up and note template requirement in recommendedCrmNextStep.`
        : `The 24h/72h free-form WhatsApp window is OPEN.`,
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: ASSISTANT_MODEL,
      input: JSON.stringify(body.thread),
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            sentiment: {
              type: 'string',
              enum: ['Positive', 'Neutral', 'Concerned', 'Urgent Risk'],
            },
            urgencyLevel: { type: 'string', enum: ['High', 'Medium', 'Low'] },
            keyTopics: { type: 'array', items: { type: 'string' } },
            draftReply: { type: 'string' },
            recommendedCrmNextStep: { type: 'string' },
          },
          required: [
            'summary',
            'sentiment',
            'urgencyLevel',
            'keyTopics',
            'draftReply',
            'recommendedCrmNextStep',
          ],
        },
      },
    });

    const parsed = safeParseJson<Partial<WhatsAppTriageResponseBody>>(interaction.output_text, {});
    const validSentiments = new Set(['Positive', 'Neutral', 'Concerned', 'Urgent Risk']);
    const validUrgency = new Set(['High', 'Medium', 'Low']);

    return {
      ok: true,
      sourceMode: 'gemini-ai',
      summary: String(parsed.summary || 'Analyzed WhatsApp conversation history.').trim(),
      sentiment: validSentiments.has(String(parsed.sentiment))
        ? (parsed.sentiment as WhatsAppTriageResponseBody['sentiment'])
        : 'Neutral',
      urgencyLevel: validUrgency.has(String(parsed.urgencyLevel))
        ? (parsed.urgencyLevel as WhatsAppTriageResponseBody['urgencyLevel'])
        : 'Medium',
      keyTopics: Array.isArray(parsed.keyTopics) ? parsed.keyTopics.map(String).slice(0, 5) : [],
      draftReply: String(parsed.draftReply || '').trim(),
      recommendedCrmNextStep: String(parsed.recommendedCrmNextStep || '').trim(),
      model: ASSISTANT_MODEL,
    };
  } catch (err) {
    const httpErr = extractGeminiHttpError(err);
    console.warn(
      `[AssistantService] Gemini triage fallback (${httpErr.status}): ${httpErr.message}`
    );
    const triage = buildInternalWhatsAppTriage(body.thread, body.userName);
    return {
      ok: true,
      sourceMode: 'internal-firestore-engine',
      fallbackNotice: INTERNAL_FALLBACK_NOTICE,
      ...triage,
      model: 'sv-crm-internal-firestore-v1',
    };
  }
}
