/**
 * SV CRM - Client API Client for Role-Aware AI Assistant & WhatsApp Monitor
 */

import { auth } from '../firebase/firebase';
import type { RoleScopedAssistantContext } from '../utils/assistantEngine';

export interface AssistantActionProposalDto {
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

export type AssistantSourceMode = 'gemini-ai' | 'internal-firestore-engine';

export interface AssistantChatResponseDto {
  ok: boolean;
  sourceMode?: AssistantSourceMode;
  fallbackNotice?: string;
  replyMarkdown: string;
  suggestedActions: AssistantActionProposalDto[];
  model?: string;
  error?: string;
}

export interface WhatsAppTriageResponseDto {
  ok: boolean;
  sourceMode?: AssistantSourceMode;
  fallbackNotice?: string;
  summary: string;
  sentiment: 'Positive' | 'Neutral' | 'Concerned' | 'Urgent Risk';
  urgencyLevel: 'High' | 'Medium' | 'Low';
  keyTopics: string[];
  draftReply: string;
  recommendedCrmNextStep: string;
  model?: string;
  error?: string;
}

async function buildAssistantHeaders(userRole?: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-SV-CRM-Client': 'sv-crm-web',
  };
  if (userRole) {
    headers['X-SV-CRM-Role'] = userRole;
  }
  try {
    const fbUser = auth.currentUser;
    if (fbUser) {
      const token = await fbUser.getIdToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
    }
  } catch {
    // Non-blocking in UAT bypass mode
  }
  return headers;
}

export async function askRoleAssistantApi(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  context: RoleScopedAssistantContext;
}): Promise<AssistantChatResponseDto> {
  const res = await fetch('/api/assistant/chat', {
    method: 'POST',
    headers: await buildAssistantHeaders(params.context.user.role),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as AssistantChatResponseDto;
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Assistant service returned HTTP ${res.status}`);
  }
  return data;
}

export async function analyzeWhatsAppThreadApi(params: {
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
}): Promise<WhatsAppTriageResponseDto> {
  const res = await fetch('/api/assistant/whatsapp-triage', {
    method: 'POST',
    headers: await buildAssistantHeaders(params.role),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as WhatsAppTriageResponseDto;
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `WhatsApp triage service returned HTTP ${res.status}`);
  }
  return data;
}
