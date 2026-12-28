/**
 * SV CRM - Role-Aware AI Chat Thread Component
 * Shared by both the Floating Slide-Over Drawer and Dedicated AI Workspace Tab.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Send,
  RotateCcw,
  Loader2,
  AlertCircle,
  Bot,
  Database,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import {
  askRoleAssistantApi,
  type AssistantSourceMode,
} from '../../services/assistantApiClient';
import {
  AssistantActionDraft,
  buildRoleScopedAssistantContext,
  getRoleQuickPrompts,
} from '../../utils/assistantEngine';
import { AssistantDraftActionCard } from './AssistantDraftActionCard';

export interface AssistantChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  actions?: AssistantActionDraft[];
  sourceMode?: AssistantSourceMode;
  fallbackNotice?: string;
}

interface AssistantChatThreadProps {
  compact?: boolean;
  prefilledPrompt?: string;
  onPrefilledPromptConsumed?: () => void;
  onOpenRecord?: (objectType: 'Lead' | 'Contact' | 'Opportunity', recordId: string) => void;
}

function renderFormattedLine(line: string, idx: number): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return (
    <span key={idx}>
      {parts.map((part, pIdx) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <strong key={pIdx} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        ) : (
          part
        )
      )}
    </span>
  );
}

function MarkdownMessageText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-slate-700">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span aria-hidden="true" className="text-slate-400 mt-0.5">
                ·
              </span>
              <div className="flex-1 min-w-0">{renderFormattedLine(trimmed.slice(2), idx)}</div>
            </div>
          );
        }
        return <p key={idx}>{renderFormattedLine(trimmed, idx)}</p>;
      })}
    </div>
  );
}

export const AssistantChatThread: React.FC<AssistantChatThreadProps> = ({
  compact = false,
  prefilledPrompt,
  onPrefilledPromptConsumed,
  onOpenRecord,
}) => {
  const {
    currentUser,
    capabilities,
    dataTick,
    firebaseUser,
    firestoreLoading,
    firestoreSnapshots,
    connectAnonymousSync,
    refreshFirestoreData,
    showToast,
  } = useCRM();
  const [messagesByUser, setMessagesByUser] = useState<Record<string, AssistantChatMessage[]>>({});
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement>(null);

  const hasLiveFirestore = Boolean(firebaseUser);
  const activeMessages = messagesByUser[currentUser.id] || [];
  const quickPrompts = useMemo(
    () => getRoleQuickPrompts(capabilities.roleCategory),
    [capabilities.roleCategory]
  );

  // Sync optional prefilled prompt from Watchdog / Lead selection
  useEffect(() => {
    if (prefilledPrompt && prefilledPrompt.trim()) {
      setInputText(prefilledPrompt);
      onPrefilledPromptConsumed?.();
    }
  }, [prefilledPrompt, onPrefilledPromptConsumed]);

  useEffect(() => {
    bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, isLoading]);

  const contextPayload = useMemo(() => {
    void dataTick;
    return buildRoleScopedAssistantContext({
      user: currentUser,
      capabilities,
      leads: repository.getLeads(),
      tasks: repository.getTasks(),
      opportunities: repository.getOpportunities(),
      campaigns: repository.getCampaigns(),
      courses: repository.getCourses(),
      approvals: repository.getDiscountApprovals(),
      messages: repository.getMessages(),
      slaEvents: repository.getSLAEventLogs(),
      waConfig: repository.getWhatsAppConfig(),
      slaPolicy: repository.getSLAPolicy(),
    });
  }, [currentUser, capabilities, dataTick]);

  const handleSyncFirestore = async () => {
    if (firestoreLoading) return;
    if (firebaseUser) {
      await refreshFirestoreData();
      showToast(
        'Firestore Synced',
        'Fetched latest CRM and WhatsApp records from Cloud Firestore.',
        'success'
      );
    } else {
      const connected = await connectAnonymousSync();
      if (!connected) {
        showToast(
          'Firestore Offline',
          'Using internal CRM cache because anonymous Cloud Firestore sync could not connect.',
          'warning'
        );
      }
    }
  };

  const sendQuestion = async (rawPrompt: string) => {
    const trimmed = rawPrompt.trim();
    if (!trimmed || isLoading) return;

    setErrorBanner(null);
    const userMsg: AssistantChatMessage = {
      id: `usr-msg-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };

    const updatedHistory = [...activeMessages, userMsg];
    setMessagesByUser(prev => ({ ...prev, [currentUser.id]: updatedHistory }));
    setInputText('');
    setIsLoading(true);

    try {
      const response = await askRoleAssistantApi({
        question: trimmed,
        history: updatedHistory.slice(-8).map(m => ({ role: m.role, content: m.content })),
        context: contextPayload,
      });

      const drafts: AssistantActionDraft[] = (response.suggestedActions || []).map((act, idx) => ({
        id: `draft-${Date.now()}-${idx}`,
        actionType: act.actionType,
        title: act.title,
        rationale: act.rationale,
        targetObjectType: act.targetObjectType || 'Lead',
        targetRecordId: act.targetRecordId,
        targetRecordName: act.targetRecordName,
        phone: act.phone,
        messageText: act.messageText,
        taskSubject: act.taskSubject,
        taskPriority: act.taskPriority,
        dueDate: act.dueDate,
        leadStatus: act.leadStatus,
        leadRating: act.leadRating,
        discussionComment: act.discussionComment,
      }));

      const assistantMsg: AssistantChatMessage = {
        id: `ai-msg-${Date.now()}`,
        role: 'assistant',
        content: response.replyMarkdown,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        actions: drafts,
        sourceMode: response.sourceMode,
        fallbackNotice: response.fallbackNotice,
      };

      setMessagesByUser(prev => ({
        ...prev,
        [currentUser.id]: [...(prev[currentUser.id] || []), assistantMsg],
      }));
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to reach AI Assistant service right now.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleMarkActionApplied = (messageId: string, draftId: string, summary: string) => {
    setMessagesByUser(prev => ({
      ...prev,
      [currentUser.id]: (prev[currentUser.id] || []).map(msg =>
        msg.id !== messageId
          ? msg
          : {
              ...msg,
              actions: (msg.actions || []).map(act =>
                act.id === draftId ? { ...act, applied: true, appliedSummary: summary } : act
              ),
            }
      ),
    }));
  };

  const handleDiscardAction = (messageId: string, draftId: string) => {
    setMessagesByUser(prev => ({
      ...prev,
      [currentUser.id]: (prev[currentUser.id] || []).map(msg =>
        msg.id !== messageId
          ? msg
          : {
              ...msg,
              actions: (msg.actions || []).filter(act => act.id !== draftId),
            }
      ),
    }));
  };

  const handleClearChat = () => {
    setMessagesByUser(prev => ({ ...prev, [currentUser.id]: [] }));
    setErrorBanner(null);
  };

  const roleName = currentUser.UserRoleName || currentUser.role;
  const scopeLabel = capabilities.canSendWhatsApp
    ? `${roleName} · Scoped to ${capabilities.allowedTabs.length} CRM modules + WhatsApp`
    : `${roleName} · Leads-only scope`;
  const waSnapshotCount = firestoreSnapshots.crm_wa_messages?.count;

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* ROLE SCOPE BAR (Unboxed metadata per design system) */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-800 truncate">{scopeLabel}</p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
            {contextPayload.summaryMetrics.accessibleLeadsCount} Leads
            {capabilities.canSendWhatsApp &&
              ` · ${contextPayload.whatsappAlertSummary?.unansweredCount ?? 0} Unanswered WA`}
            {capabilities.canViewModule('Approvals') &&
              ` · ${contextPayload.summaryMetrics.pendingDiscountApprovals ?? 0} Pending Approvals`}
            {` · ${
              hasLiveFirestore
                ? `Firestore Live${
                    capabilities.canSendWhatsApp && waSnapshotCount !== undefined
                      ? ` (${waSnapshotCount} WA)`
                      : ''
                  }`
                : 'Local CRM Cache'
            }`}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleSyncFirestore()}
            disabled={firestoreLoading}
            title={
              hasLiveFirestore
                ? 'Refresh records from Cloud Firestore'
                : 'Connect anonymous auth & fetch records from Cloud Firestore'
            }
            className="px-2.5 py-1 text-[11px] font-semibold text-[#1E5BC6] bg-white hover:bg-slate-100 border border-slate-300 rounded inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {firestoreLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Database className="w-3 h-3" />
            )}
            <span>{hasLiveFirestore ? 'Sync Firestore' : 'Fetch Firestore'}</span>
          </button>
          {activeMessages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              title="Clear current role conversation"
              className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* CONVERSATION MESSAGES AREA */}
      <div
        className={`flex-1 overflow-y-auto px-4 py-4 space-y-4 ${
          compact ? 'min-h-[260px]' : 'min-h-[360px]'
        }`}
      >
        {activeMessages.length === 0 ? (
          <div className="space-y-4">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Bot className="w-4 h-4 text-[#1E5BC6] shrink-0" />
                <span>SV CRM Work Copilot for {currentUser.name}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Ask about your active Leads, SLA deadlines, fee &amp; EMI guidelines
                {capabilities.canSendWhatsApp
                  ? ', or unanswered student WhatsApp conversations'
                  : ' (Sales Executive Lead intake scope)'}
                . Use Fetch Firestore anytime to pull Cloud Firestore records, and review every
                action draft before saving.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-500">Suggested work questions</p>
              <div className="grid grid-cols-1 gap-2">
                {quickPrompts.map(qp => (
                  <button
                    key={qp.id}
                    type="button"
                    onClick={() => void sendQuestion(qp.prompt)}
                    className="w-full text-left px-3 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 hover:border-[#1E5BC6] rounded-md transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-slate-800">{qp.label}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{qp.prompt}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          activeMessages.map(msg => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
                <span>{msg.role === 'user' ? currentUser.name : 'SV CRM Copilot'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{msg.timestamp}</span>
              </div>

              <div
                className={`max-w-[92%] rounded-md px-3.5 py-2.5 border ${
                  msg.role === 'user'
                    ? 'bg-[#0B2545] text-white border-[#0B2545] text-[13px]'
                    : 'bg-white text-slate-800 border-slate-200 w-full'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                ) : (
                  <MarkdownMessageText text={msg.content} />
                )}

                {msg.role === 'assistant' && msg.sourceMode && (
                  <p className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                    {msg.sourceMode === 'internal-firestore-engine'
                      ? `Internal Firestore Rules Engine · ${
                          hasLiveFirestore ? 'Cloud Firestore Connected' : 'Local CRM Cache'
                        } (Gemini AI paused)`
                      : 'Gemini AI Copilot'}
                  </p>
                )}

                {msg.role === 'assistant' &&
                  msg.actions &&
                  msg.actions.length > 0 &&
                  msg.actions.map(draft => (
                    <AssistantDraftActionCard
                      key={draft.id}
                      draft={draft}
                      onMarkApplied={(draftId, summary) =>
                        handleMarkActionApplied(msg.id, draftId, summary)
                      }
                      onDiscard={draftId => handleDiscardAction(msg.id, draftId)}
                      onOpenRecord={onOpenRecord}
                    />
                  ))}
              </div>
            </div>
          ))
        )}

        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-slate-600 p-3 bg-slate-50 border border-slate-200 rounded-md">
            <Loader2 className="w-4 h-4 animate-spin text-[#1E5BC6]" />
            <span>Reviewing {roleName} records and preparing your answer...</span>
          </div>
        )}

        {errorBanner && (
          <div
            role="alert"
            className="flex items-start gap-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md p-3"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Assistant request failed</p>
              <p className="mt-0.5 text-rose-700">{errorBanner}</p>
            </div>
          </div>
        )}

        <div ref={bottomAnchorRef} />
      </div>

      {/* COMPOSER */}
      <form
        onSubmit={e => {
          e.preventDefault();
          void sendQuestion(inputText);
        }}
        className="p-3 border-t border-slate-200 bg-slate-50 shrink-0"
      >
        <div className="flex items-end gap-2">
          <textarea
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendQuestion(inputText);
              }
            }}
            rows={2}
            aria-label="Ask SV CRM Work Assistant"
            placeholder={`Ask a ${roleName} work question...`}
            className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-md text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E5BC6] resize-none"
          />
          <button
            type="submit"
            disabled={isLoading || !inputText.trim()}
            aria-label="Send question to Assistant"
            className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-50 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer h-[38px]"
          >
            {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>Ask</span>
          </button>
        </div>
      </form>
    </div>
  );
};
