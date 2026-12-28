/**
 * SV CRM - Dedicated Role-Aware Work Assistant & Live WhatsApp Monitor Workspace
 * Surfaces unanswered WhatsApp student enquiries, SLA risks, AI sentiment triage, reply drafts,
 * and role-scoped conversational Q&A across Super Admin, Admin, Counsellor, and Sales Executive.
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  Bot,
  MessageSquare,
  AlertTriangle,
  Clock,
  Send,
  Search,
  RefreshCw,
  Loader2,
  CheckCheck,
  ExternalLink,
  ShieldAlert,
  Database,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { sendWhatsAppViaApi } from '../../services/whatsappApiClient';
import {
  analyzeWhatsAppThreadApi,
  WhatsAppTriageResponseDto,
} from '../../services/assistantApiClient';
import {
  buildWhatsAppMonitorThreads,
  detectDraftReplyPolicyError,
  WhatsAppMonitorThread,
} from '../../utils/assistantEngine';
import { AssistantChatThread } from './AssistantChatThread';

interface AssistantWorkspacePageProps {
  onNavigate: (tab: string, recordId?: string) => void;
}

type MonitorFilter = 'all' | 'unanswered' | 'high_risk' | 'window_lock';

export const AssistantWorkspacePage: React.FC<AssistantWorkspacePageProps> = ({
  onNavigate,
}) => {
  const {
    currentUser,
    capabilities,
    showToast,
    refreshData,
    dataTick,
    firebaseUser,
    firestoreLoading,
    firestoreSnapshots,
    connectAnonymousSync,
    refreshFirestoreData,
  } = useCRM();
  const hasLiveFirestore = Boolean(firebaseUser);

  const [filterMode, setFilterMode] = useState<MonitorFilter>('all');
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | 'mine'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState<string>('');
  const [replyDraft, setReplyDraft] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);

  const [triageByLead, setTriageByLead] = useState<Record<string, WhatsAppTriageResponseDto>>({});
  const [triagingLeadId, setTriagingLeadId] = useState<string | null>(null);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [prefilledPrompt, setPrefilledPrompt] = useState<string>('');

  const canMonitorWhatsApp = capabilities.canSendWhatsApp;
  const leads = repository.getLeads();
  const templates = repository.getTemplates();

  const allThreads = useMemo(() => {
    void dataTick;
    return buildWhatsAppMonitorThreads({
      messages: repository.getMessages(),
      leads: repository.getLeads(),
      waConfig: repository.getWhatsAppConfig(),
      slaPolicy: repository.getSLAPolicy(),
      user: currentUser,
      capabilities,
    });
  }, [currentUser, capabilities, dataTick]);

  const filteredThreads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allThreads.filter(t => {
      if (ownershipFilter === 'mine' && t.ownerId && t.ownerId !== currentUser.id) return false;
      if (filterMode === 'unanswered' && !t.isUnanswered) return false;
      if (
        filterMode === 'high_risk' &&
        t.preliminarySentiment !== 'Urgent Risk' &&
        t.severityScore < 50
      ) {
        return false;
      }
      if (
        filterMode === 'window_lock' &&
        !t.requiresTemplate &&
        t.windowRemainingMinutes > 240
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${t.leadName} ${t.phone} ${t.courseName} ${t.ownerName} ${t.latestMessageText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allThreads, filterMode, ownershipFilter, searchTerm, currentUser.id]);

  const selectedThread: WhatsAppMonitorThread | null = useMemo(() => {
    if (filteredThreads.length === 0) return null;
    return filteredThreads.find(t => t.leadId === selectedLeadId) || filteredThreads[0];
  }, [filteredThreads, selectedLeadId]);

  useEffect(() => {
    if (selectedThread && selectedThread.leadId !== selectedLeadId) {
      setSelectedLeadId(selectedThread.leadId);
    }
  }, [selectedThread, selectedLeadId]);

  // Reset reply draft when switching selected thread (populate from cached triage if available)
  useEffect(() => {
    if (!selectedThread) {
      setReplyDraft('');
      setSelectedTemplateId('');
      setTriageError(null);
      return;
    }
    const cachedTriage = triageByLead[selectedThread.leadId];
    setReplyDraft(cachedTriage?.draftReply || '');
    setSelectedTemplateId('');
    setTriageError(null);
  }, [selectedThread?.leadId, triageByLead]);

  const activeTriage = selectedThread ? triageByLead[selectedThread.leadId] : undefined;

  // Sales Executive Priority Leads (Leads-only RBAC view)
  const priorityLeadsForSales = useMemo(() => {
    void dataTick;
    return leads
      .filter(l => !l.IsConverted)
      .filter(l => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return true;
        return `${l.Name} ${l.Phone} ${l.CourseName__c || ''} ${l.City || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const score = (x: typeof a) =>
          (x.SLA_Status__c && x.SLA_Status__c !== 'On Track' ? 3 : 0) +
          (x.Rating === 'Hot' ? 2 : x.Rating === 'Warm' ? 1 : 0);
        return score(b) - score(a);
      })
      .slice(0, 12);
  }, [leads, searchTerm, dataTick]);

  const stats = useMemo(() => {
    if (!canMonitorWhatsApp) {
      const open = leads.filter(l => !l.IsConverted);
      return [
        { label: 'Accessible Leads', value: leads.length, tone: 'neutral' as const },
        {
          label: 'Hot Enquiries',
          value: open.filter(l => l.Rating === 'Hot').length,
          tone: 'warn' as const,
        },
        {
          label: 'SLA Alerts',
          value: open.filter(l => l.SLA_Status__c && l.SLA_Status__c !== 'On Track').length,
          tone: 'danger' as const,
        },
        {
          label: 'New Enquiries',
          value: open.filter(l => l.Status === 'New Enquiry').length,
          tone: 'good' as const,
        },
      ];
    }

    return [
      {
        label: 'Unanswered Threads',
        value: allThreads.filter(t => t.isUnanswered).length,
        tone: 'warn' as const,
      },
      {
        label: 'High Risk / SLA Breached',
        value: allThreads.filter(
          t => t.preliminarySentiment === 'Urgent Risk' || t.severityScore >= 50
        ).length,
        tone: 'danger' as const,
      },
      {
        label: 'Window Closing / Locked',
        value: allThreads.filter(t => t.requiresTemplate || t.windowRemainingMinutes <= 240).length,
        tone: 'neutral' as const,
      },
      {
        label: 'Monitored Conversations',
        value: allThreads.length,
        tone: 'good' as const,
      },
    ];
  }, [canMonitorWhatsApp, allThreads, leads]);

  const handleRunTriage = async (thread: WhatsAppMonitorThread) => {
    setTriagingLeadId(thread.leadId);
    setTriageError(null);
    try {
      const result = await analyzeWhatsAppThreadApi({
        role: currentUser.UserRoleName || currentUser.role,
        userName: currentUser.name,
        canSendWhatsApp: canMonitorWhatsApp,
        thread: {
          leadId: thread.leadId,
          leadName: thread.leadName,
          phone: thread.phone,
          courseName: thread.courseName,
          leadStatus: thread.leadStatus,
          leadRating: thread.leadRating,
          slaStatus: thread.slaStatus,
          unansweredMinutes: thread.unansweredMinutes,
          isUnanswered: thread.isUnanswered,
          windowMode: thread.windowMode,
          requiresTemplate: thread.requiresTemplate,
          riskFlags: thread.riskFlags,
          attributionStatus: thread.attributionStatus,
          campaignName: thread.campaignName,
          messages: thread.messages.slice(0, 8).map(m => ({
            direction: m.direction,
            senderName: m.senderName,
            text: m.text,
            timestamp: m.timestamp,
            status: m.status,
          })),
        },
      });
      setTriageByLead(prev => ({ ...prev, [thread.leadId]: result }));
      if (result.draftReply) {
        setReplyDraft(result.draftReply);
      }
      if (thread.requiresTemplate && !selectedTemplateId && templates.length > 0) {
        setSelectedTemplateId(templates[0].id);
      }
      showToast('AI Triage Complete', `Generated sentiment analysis and reply draft for ${thread.leadName}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to analyze WhatsApp conversation.';
      setTriageError(msg);
      showToast('AI Triage Failed', msg, 'error');
    } finally {
      setTriagingLeadId(null);
    }
  };

  const handleInsertTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    if (!tplId || !selectedThread) return;
    const tpl = templates.find(t => t.id === tplId);
    if (!tpl) return;
    const firstName = selectedThread.leadName.split(' ')[0] || 'Student';
    setReplyDraft(
      tpl.body
        .replace(/\{\{1\}\}/g, firstName)
        .replace(/\{\{2\}\}/g, selectedThread.courseName || 'SV Professionals Program')
        .replace(/\{\{3\}\}/g, currentUser.name)
    );
  };

  const handleSendWhatsAppReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedThread) return;
    const chosenTpl = templates.find(t => t.id === selectedTemplateId);
    const policyErr = detectDraftReplyPolicyError(selectedThread, replyDraft, chosenTpl?.name);
    if (policyErr) {
      showToast('Validation Error', policyErr, 'warning');
      return;
    }

    setIsSendingReply(true);
    try {
      const apiRes = await sendWhatsAppViaApi(
        {
          toPhone: selectedThread.phone,
          phoneNumberId: selectedThread.phoneNumberId,
          text: selectedThread.requiresTemplate ? undefined : replyDraft.trim(),
          templateName: chosenTpl?.name,
          templateLanguage: chosenTpl?.language || 'en_IN',
        },
        currentUser.UserRoleName || currentUser.role
      );

      repository.sendWhatsAppMessage(
        'Lead',
        selectedThread.leadId,
        selectedThread.phone,
        replyDraft.trim(),
        chosenTpl?.name,
        currentUser,
        {
          waMessageId: apiRes.waMessageId,
          phoneNumberId: selectedThread.phoneNumberId,
          messageType: chosenTpl ? 'template' : 'text',
          status: apiRes.ok ? 'sent' : 'failed',
          errorReason: apiRes.error,
        }
      );

      refreshData();
      if (!apiRes.ok) {
        showToast('Delivery Failed', apiRes.error || 'Unable to dispatch message.', 'error');
        return;
      }
      setReplyDraft('');
      setSelectedTemplateId('');
      showToast(
        'WhatsApp Reply Sent',
        `Sent reply to ${selectedThread.leadName} via ${apiRes.mode === 'live' ? 'Meta Cloud API' : 'Sandbox'}.`,
        'success'
      );
    } finally {
      setIsSendingReply(false);
    }
  };

  const handleFetchFirestore = async () => {
    if (firestoreLoading) return;
    if (firebaseUser) {
      await refreshFirestoreData();
      showToast(
        'Firestore Synced',
        'Fetched latest Cloud Firestore CRM leads and WhatsApp threads.',
        'success'
      );
    } else {
      const connected = await connectAnonymousSync();
      if (!connected) {
        showToast(
          'Firestore Offline',
          'Continuing with internal CRM records; Cloud Firestore unavailable.',
          'warning'
        );
      }
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-5 space-y-5">
      {/* WORKSPACE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white border border-slate-200 rounded-lg px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-[#1E5BC6] shrink-0" />
            <h1 className="text-lg font-bold text-slate-900 truncate">
              Work Assistant &amp; WhatsApp Monitor
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Signed in as {currentUser.name} · {currentUser.UserRoleName || currentUser.role} ·{' '}
            {canMonitorWhatsApp
              ? 'Live WhatsApp alerts, SLA risk checks & confirmation-gated reply drafts'
              : 'Lead-scoped work copilot & priority intake queue'}{' '}
            ·{' '}
            <span className={hasLiveFirestore ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
              {hasLiveFirestore
                ? `Firestore Live (${firestoreSnapshots.crm_leads?.count ?? leads.length} Leads)`
                : 'Local CRM Cache'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleFetchFirestore()}
            disabled={firestoreLoading}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-[#1E5BC6]/40 text-[#1E5BC6] text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {firestoreLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Database className="w-3.5 h-3.5" />
            )}
            <span>{hasLiveFirestore ? 'Sync Firestore' : 'Fetch Firestore'}</span>
          </button>
          <button
            type="button"
            onClick={() => refreshData()}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Feed</span>
          </button>
          {canMonitorWhatsApp && (
            <button
              type="button"
              onClick={() => onNavigate('Messages')}
              className="px-3.5 py-1.5 bg-[#0B2545] hover:bg-[#143763] text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#00A38C]" />
              <span>Full Inbox</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-COLUMN KPI SUMMARY STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map(stat => (
          <div
            key={stat.label}
            className="bg-white border border-slate-200 rounded-lg px-4 py-3.5"
          >
            <p className="text-xs font-medium text-slate-500">{stat.label}</p>
            <p
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                stat.tone === 'danger'
                  ? 'text-rose-700'
                  : stat.tone === 'warn'
                  ? 'text-amber-700'
                  : stat.tone === 'good'
                  ? 'text-emerald-700'
                  : 'text-slate-900'
              }`}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* TWO-PANE WORKBENCH */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT PANE: WHATSAPP MONITOR (OR LEAD PRIORITY QUEUE FOR SALES EXEC) */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden min-h-[560px]">
          {canMonitorWhatsApp ? (
            <>
              {/* MONITOR TOOLBAR */}
              <div className="p-4 border-b border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      WhatsApp Watchdog Queue
                    </h2>
                    <p className="text-xs text-slate-500">
                      Ordered by unanswered SLA risk and student sentiment signals
                    </p>
                  </div>

                  {/* Ownership Filter */}
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                    <button
                      type="button"
                      onClick={() => setOwnershipFilter('all')}
                      className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                        ownershipFilter === 'all'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      All Accessible
                    </button>
                    <button
                      type="button"
                      onClick={() => setOwnershipFilter('mine')}
                      className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                        ownershipFilter === 'mine'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      My Assigned
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'unanswered', label: 'Unanswered' },
                      { id: 'high_risk', label: 'High Risk' },
                      { id: 'window_lock', label: 'Window Risk' },
                    ].map(tab => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilterMode(tab.id as MonitorFilter)}
                        className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                          filterMode === tab.id
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      placeholder="Filter by student, phone, or message..."
                      aria-label="Search monitored WhatsApp threads"
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                    />
                  </div>
                </div>
              </div>

              {/* WATCHDOG THREAD LIST */}
              <div className="divide-y divide-slate-200 max-h-64 overflow-y-auto">
                {filteredThreads.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No WhatsApp threads match this filter right now.
                  </div>
                ) : (
                  filteredThreads.map(thread => {
                    const isSelected = selectedThread?.leadId === thread.leadId;
                    return (
                      <button
                        key={thread.leadId}
                        type="button"
                        onClick={() => setSelectedLeadId(thread.leadId)}
                        className={`w-full text-left px-4 py-3 transition-colors cursor-pointer block ${
                          isSelected ? 'bg-[#1E5BC6]/5' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {thread.leadName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {thread.courseName} · {thread.ownerName} · {thread.platform}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span
                              className={`text-xs font-mono tabular-nums font-semibold ${
                                thread.isUnanswered ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {thread.waitTimeLabel}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {thread.preliminarySentiment}
                            </p>
                          </div>
                        </div>

                        <p className="text-xs text-slate-700 mt-1.5 line-clamp-1">
                          {thread.latestDirection === 'Inbound' ? 'Student: ' : 'Staff: '}
                          {thread.latestMessageText}
                        </p>

                        {thread.riskFlags.length > 0 && (
                          <p className="text-[11px] font-medium text-amber-800 mt-1 truncate">
                            {thread.riskFlags.join(' · ')}
                          </p>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {/* SELECTED THREAD DETAIL + AI TRIAGE + REPLY COMPOSER */}
              {selectedThread && (
                <div className="flex-1 border-t border-slate-200 p-4 bg-slate-50/70 space-y-3 overflow-y-auto">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900 truncate">
                          {selectedThread.leadName}
                        </h3>
                        <button
                          type="button"
                          onClick={() => onNavigate('Leads', selectedThread.leadId)}
                          className="text-[11px] font-semibold text-[#1E5BC6] hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <span>Open Lead</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {selectedThread.phone} · {selectedThread.windowRemainingLabel}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setPrefilledPrompt(
                            `Analyze ${selectedThread.leadName}'s situation (Lead ID ${selectedThread.leadId}), summarize SLA urgency, and suggest next CRM steps.`
                          )
                        }
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer"
                      >
                        Ask Copilot
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRunTriage(selectedThread)}
                        disabled={triagingLeadId === selectedThread.leadId}
                        className="px-3.5 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-60 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        {triagingLeadId === selectedThread.leadId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        <span>Analyze &amp; Draft Reply</span>
                      </button>
                    </div>
                  </div>

                  {/* RECENT MESSAGES TIMELINE */}
                  <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2 max-h-40 overflow-y-auto">
                    {selectedThread.messages
                      .slice()
                      .reverse()
                      .map(m => (
                        <div key={m.id} className="text-xs">
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span className="font-semibold text-slate-700">
                              {m.direction === 'Inbound' ? m.senderName : `Staff (${m.senderName})`}
                            </span>
                            <span className="font-mono tabular-nums">{m.timestamp}</span>
                          </div>
                          <p className="text-slate-700 mt-0.5">{m.text}</p>
                        </div>
                      ))}
                  </div>

                  {triageError && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded text-xs text-rose-700">
                      {triageError}
                    </div>
                  )}

                  {activeTriage && (
                    <div className="p-3 bg-white border border-slate-200 rounded-md space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {activeTriage.sourceMode === 'internal-firestore-engine'
                            ? 'Internal Firestore Analysis'
                            : 'Gemini AI Triage Insight'}
                        </span>
                        <span
                          className={`font-semibold ${
                            activeTriage.urgencyLevel === 'High'
                              ? 'text-rose-700'
                              : activeTriage.urgencyLevel === 'Medium'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {activeTriage.sentiment} · {activeTriage.urgencyLevel} Urgency
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed">{activeTriage.summary}</p>
                      {activeTriage.keyTopics.length > 0 && (
                        <p className="text-[11px] text-slate-500">
                          Topics: {activeTriage.keyTopics.join(' · ')}
                        </p>
                      )}
                      {activeTriage.recommendedCrmNextStep && (
                        <p className="text-[11px] font-medium text-[#1E5BC6]">
                          Recommended next step: {activeTriage.recommendedCrmNextStep}
                        </p>
                      )}
                      {activeTriage.fallbackNotice && (
                        <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-100">
                          {activeTriage.fallbackNotice}
                        </p>
                      )}
                    </div>
                  )}

                  {/* EDITABLE CONFIRMATION REPLY COMPOSER */}
                  <form onSubmit={handleSendWhatsAppReply} className="space-y-2">
                    {selectedThread.requiresTemplate && (
                      <div>
                        <label className="block text-[11px] font-semibold text-amber-800 mb-1">
                          Window expired · Select approved Meta template before sending
                        </label>
                        <select
                          value={selectedTemplateId}
                          onChange={e => handleInsertTemplate(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded text-xs text-slate-800"
                        >
                          <option value="">-- Choose Approved Meta Template --</option>
                          {templates.map(t => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.category})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-2">
                      <textarea
                        value={replyDraft}
                        onChange={e => setReplyDraft(e.target.value)}
                        rows={2}
                        aria-label="WhatsApp reply confirmation draft"
                        placeholder="Review or edit your WhatsApp reply before sending..."
                        className="flex-1 p-2.5 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                      />
                      <button
                        type="submit"
                        disabled={isSendingReply || !replyDraft.trim()}
                        className="px-4 py-2 bg-[#00A38C] hover:bg-[#008975] disabled:opacity-50 text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isSendingReply ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>Send Reply</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </>
          ) : (
            /* SALES EXECUTIVE ROLE-SCOPED WORK QUEUE */
            <div className="flex flex-col h-full">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Lead Priority Intake Queue
                  </h2>
                  <p className="text-xs text-slate-500">
                    Sales Executive scope · Leads access only
                  </p>
                </div>
                <div className="relative min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="Search leads..."
                    aria-label="Search Sales Executive leads"
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-start gap-2.5 text-xs text-slate-600">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>
                  Live WhatsApp Inbox Monitoring is restricted to Counselling, Operations Admin, and
                  Super Admin roles. Use the Copilot to review your Lead callbacks, SOPs, and draft Lead updates.
                </p>
              </div>

              <div className="divide-y divide-slate-200 overflow-y-auto flex-1">
                {priorityLeadsForSales.map(lead => (
                  <div
                    key={lead.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{lead.Name}</p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {lead.CourseName__c || 'General'} · {lead.Status} · {lead.Rating} ·{' '}
                        <span
                          className={
                            lead.SLA_Status__c && lead.SLA_Status__c !== 'On Track'
                              ? 'font-semibold text-rose-700'
                              : 'font-medium text-emerald-700'
                          }
                        >
                          {lead.SLA_Status__c || 'On Track'}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setPrefilledPrompt(
                            `Review Lead ${lead.Name} (${lead.id}) and draft an appropriate status/qualification comment update.`
                          )
                        }
                        className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-semibold rounded whitespace-nowrap cursor-pointer"
                      >
                        Draft Update
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('Leads', lead.id)}
                        className="px-2.5 py-1 bg-[#1E5BC6] hover:bg-[#1849a3] text-white text-[11px] font-semibold rounded whitespace-nowrap cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* RIGHT PANE: EMBEDDED ROLE-AWARE WORK COPILOT */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col min-h-[560px]">
          <div className="px-4 py-3 bg-[#0B2545] text-white border-b border-[#1E3A5F] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <CheckCheck className="w-4 h-4 text-[#00A38C]" />
              <h2 className="text-xs font-bold text-white">Role-Scoped Work Copilot</h2>
            </div>
            <span className="text-[11px] text-slate-300">Confirmation-Gated</span>
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            <AssistantChatThread
              prefilledPrompt={prefilledPrompt}
              onPrefilledPromptConsumed={() => setPrefilledPrompt('')}
              onOpenRecord={(objType, recId) => {
                const map: Record<string, string> = {
                  Lead: 'Leads',
                  Contact: 'Contacts',
                  Opportunity: 'Opportunities',
                };
                onNavigate(map[objType] || 'Leads', recId);
              }}
            />
          </div>
        </section>
      </div>
    </div>
  );
};
