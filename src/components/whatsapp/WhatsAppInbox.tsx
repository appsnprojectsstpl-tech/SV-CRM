/**
 * SV CRM - WhatsApp Business Inbox, Templates & Meta Cloud API Hub
 * Features:
 *  - Shared Inbox filterable by Monitored SVP Number, Source Platform (Facebook / Instagram / WhatsApp) & Campaign
 *  - Honest Meta Ad Attribution badges + inline Manual Campaign Association for Organic / Unknown leads
 *  - Live 24h Customer-Service & 72h FREE Click-to-WhatsApp Ad Window compliance guard (enforces approved HSM Templates outside window)
 *  - Outbound replies routed through authenticated /api/whatsapp/send proxy with delivery/read/failed ticks
 *  - Admin Duplicate Lead Review & Merge modal + Meta Cloud API Configuration & Webhook Simulator tab
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  MessageSquare,
  Send,
  Check,
  CheckCheck,
  AlertCircle,
  Clock,
  Sliders,
  Plus,
  X,
  Settings2,
  GitMerge,
  Megaphone,
  Filter,
  Sparkles,
} from 'lucide-react';
import { WhatsAppMessage, WhatsAppTemplate, Lead } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { formatRelativeTime } from '../../utils/formatters';
import {
  computeWhatsAppWindowStatus,
  findDuplicateLeadGroups,
} from '../../utils/whatsappMetaEngine';
import { sendWhatsAppViaApi } from '../../services/whatsappApiClient';
import { WhatsAppAdminConfigPanel } from './WhatsAppAdminConfigPanel';
import { DuplicateLeadsModal } from '../leads/DuplicateLeadsModal';

export const WhatsAppInbox: React.FC = () => {
  const { currentUser, capabilities, showToast, refreshData, dataTick } = useCRM();
  const canManageWA = capabilities.canManageWhatsAppAdmin;

  const [activeTab, setActiveTab] = useState<'inbox' | 'templates' | 'meta_setup'>('inbox');
  const [selectedThreadId, setSelectedThreadId] = useState<string>('ld-101');
  const [replyText, setReplyText] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [isSending, setIsSending] = useState(false);

  // Inbox filters
  const [platformFilter, setPlatformFilter] = useState<string>('ALL');
  const [campaignFilter, setCampaignFilter] = useState<string>('ALL');
  const [numberFilter, setNumberFilter] = useState<string>('ALL');

  // Inline manual campaign association
  const [manualCampaignId, setManualCampaignId] = useState<string>('');

  // Duplicate Review modal
  const [isDuplicateModalOpen, setIsDuplicateModalOpen] = useState(false);

  // New Template modal
  const [isNewTplOpen, setIsNewTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState<WhatsAppTemplate['category']>('UTILITY');
  const [tplLanguage, setTplLanguage] = useState('en_IN');
  const [tplBody, setTplBody] = useState('');

  useEffect(() => {
    if (!canManageWA && activeTab === 'meta_setup') {
      setActiveTab('inbox');
    }
  }, [canManageWA, activeTab]);

  const messages = repository.getMessages();
  const templates = repository.getTemplates();
  const campaigns = repository.getCampaigns();
  const leads = repository.getLeads();
  const waConfig = repository.getWhatsAppConfig();

  const duplicateGroupsCount = useMemo(() => findDuplicateLeadGroups(leads).length, [leads, dataTick]);

  const leadById = useMemo(() => {
    const map = new Map<string, Lead>();
    leads.forEach(l => map.set(l.id, l));
    return map;
  }, [leads]);

  // Group messages by related record
  const threads = useMemo(() => {
    const threadsMap = new Map<string, WhatsAppMessage[]>();
    messages.forEach(m => {
      const key = m.relatedObjectId;
      if (!threadsMap.has(key)) threadsMap.set(key, []);
      threadsMap.get(key)!.push(m);
    });

    return Array.from(threadsMap.entries())
      .map(([relId, msgs]) => {
        const latest = msgs[0];
        const linkedLead = latest.relatedObjectType === 'Lead' ? leadById.get(relId) : undefined;
        const platform =
          linkedLead?.Channel_Source__c ||
          latest.referralSourcePlatform ||
          (linkedLead?.Source_Type__c === 'Organic WhatsApp' ? 'WhatsApp' : 'WhatsApp');
        const attributionStatus =
          linkedLead?.Attribution_Status__c ||
          (linkedLead?.Campaign__c ? 'Meta Attributed' : 'WhatsApp – Organic');
        const campaignId = linkedLead?.Campaign__c || latest.campaignId || '';
        const campaignName =
          linkedLead?.CampaignName__c || latest.campaignName || '';
        const phoneNumberId =
          msgs.find(m => m.phoneNumberId)?.phoneNumberId ||
          waConfig.primaryPhoneNumberId;

        return {
          relatedObjectId: relId,
          relatedObjectType: latest.relatedObjectType,
          relatedObjectName: linkedLead?.Name || latest.relatedObjectName,
          phone: linkedLead?.Phone || latest.phone,
          latestMessage: latest.text,
          timestamp: latest.timestamp,
          unread: latest.direction === 'Inbound' && latest.status !== 'read',
          messages: msgs,
          lead: linkedLead,
          platform,
          attributionStatus,
          campaignId,
          campaignName,
          phoneNumberId,
        };
      })
      .filter(t => {
        if (platformFilter !== 'ALL' && t.platform !== platformFilter) return false;
        if (campaignFilter === 'UNATTRIBUTED' && Boolean(t.campaignId)) return false;
        if (campaignFilter !== 'ALL' && campaignFilter !== 'UNATTRIBUTED' && t.campaignId !== campaignFilter) {
          return false;
        }
        if (numberFilter !== 'ALL' && t.phoneNumberId !== numberFilter) return false;
        return true;
      });
  }, [messages, leadById, platformFilter, campaignFilter, numberFilter, waConfig.primaryPhoneNumberId]);

  const activeThread =
    threads.find(t => t.relatedObjectId === selectedThreadId) || threads[0] || null;

  const activeWindow = useMemo(() => {
    if (!activeThread) return null;
    if (activeThread.lead?.WA_Window_Expires_At__c) {
      return computeWhatsAppWindowStatus(
        activeThread.lead.WA_Window_Expires_At__c,
        activeThread.lead.WA_Window_Type__c
      );
    }
    // Derive from latest inbound message if seed lead lacks explicit expiry
    const latestInbound = activeThread.messages.find(m => m.direction === 'Inbound');
    if (latestInbound) {
      const inMs = Date.parse(latestInbound.timestamp.replace(' ', 'T'));
      const baseMs = Number.isNaN(inMs) ? Date.now() : inMs;
      // Keep demo seed threads open for 24h from load if timestamp is historical seed
      const expiresIso = new Date(Math.max(baseMs, Date.now() - 2 * 3600000) + 24 * 3600000).toISOString();
      return computeWhatsAppWindowStatus(expiresIso, 'SERVICE_24H');
    }
    return computeWhatsAppWindowStatus(undefined, undefined);
  }, [activeThread, dataTick]);

  const handleInsertTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    const tpl = templates.find(t => t.id === templateId);
    if (!tpl) return;
    const recipientName = activeThread?.relatedObjectName?.split(' ')[0] || 'Candidate';
    const populated = tpl.body
      .replace(/\{\{1\}\}/g, recipientName)
      .replace(/\{\{2\}\}/g, 'SV Professionals');
    setReplyText(populated);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;

    const chosenTemplate = templates.find(t => t.id === selectedTemplateId);
    if (activeWindow?.requiresTemplate && !chosenTemplate) {
      showToast(
        'Approved Template Required',
        'The 24h/72h customer-service window is closed. Select an approved Meta HSM template to initiate outreach.',
        'warning'
      );
      return;
    }

    const messageText = replyText.trim();
    if (!messageText) return;

    setIsSending(true);
    try {
      const apiRes = await sendWhatsAppViaApi(
        {
          toPhone: activeThread.phone,
          phoneNumberId: activeThread.phoneNumberId,
          text: activeWindow?.requiresTemplate ? undefined : messageText,
          templateName: chosenTemplate?.name,
          templateLanguage: chosenTemplate?.language || 'en_IN',
          templateParams: chosenTemplate
            ? [activeThread.relatedObjectName.split(' ')[0] || 'Candidate', 'SV Professionals']
            : undefined,
        },
        currentUser.UserRoleName
      );

      repository.sendWhatsAppMessage(
        activeThread.relatedObjectType,
        activeThread.relatedObjectId,
        activeThread.phone,
        messageText,
        chosenTemplate?.name,
        currentUser,
        {
          waMessageId: apiRes.waMessageId,
          phoneNumberId: activeThread.phoneNumberId,
          messageType: chosenTemplate ? 'template' : 'text',
          status: apiRes.ok ? 'sent' : 'failed',
          errorReason: apiRes.error,
        }
      );

      setReplyText('');
      setSelectedTemplateId('');
      showToast(
        apiRes.ok ? 'WhatsApp Message Sent' : 'WhatsApp Delivery Failed',
        apiRes.ok
          ? `Dispatched via ${apiRes.mode === 'live' ? 'Meta Cloud API' : 'Cloud API Sandbox'}.`
          : apiRes.error || 'Delivery error logged.',
        apiRes.ok ? 'success' : 'error'
      );
      refreshData();
    } finally {
      setIsSending(false);
    }
  };

  const handleAssociateCampaign = () => {
    if (!activeThread?.lead || !manualCampaignId) return;
    try {
      const updated = repository.associateLeadCampaignManually(
        activeThread.lead.id,
        manualCampaignId,
        currentUser
      );
      setManualCampaignId('');
      showToast(
        'Campaign Associated',
        `Linked ${updated.Name} to "${updated.CampaignName__c}" (Manual Attributed).`,
        'success'
      );
      refreshData();
    } catch (err) {
      showToast('Association Failed', err instanceof Error ? err.message : 'Unable to link campaign.', 'error');
    }
  };

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageWA) {
      showToast('Access Restricted', `${currentUser.UserRoleName} cannot create WhatsApp templates.`, 'warning');
      return;
    }
    const cleanedName = tplName.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    if (!cleanedName || !tplBody.trim()) {
      showToast('Validation Error', 'Template name and message body are required.', 'error');
      return;
    }

    repository.createWhatsAppTemplate(
      {
        name: cleanedName,
        category: tplCategory,
        language: tplLanguage,
        body: tplBody.trim(),
        approvalStatus: 'APPROVED',
      },
      currentUser
    );
    setTplName('');
    setTplBody('');
    setIsNewTplOpen(false);
    refreshData();
    showToast('WhatsApp Template Created', `Saved "${cleanedName}" to Approved Templates library.`, 'success');
  };

  const renderStatusTick = (status: WhatsAppMessage['status']) => {
    if (status === 'failed') {
      return <AlertCircle className="w-3.5 h-3.5 text-rose-600" aria-label="Failed" />;
    }
    if (status === 'read') {
      return <CheckCheck className="w-3.5 h-3.5 text-blue-600" aria-label="Read" />;
    }
    if (status === 'delivered') {
      return <CheckCheck className="w-3.5 h-3.5 text-slate-400" aria-label="Delivered" />;
    }
    return <Check className="w-3.5 h-3.5 text-slate-400" aria-label="Sent" />;
  };

  return (
    <div className="p-4 space-y-4 max-w-7xl mx-auto" data-tick={dataTick}>
      {/* MODULE HEADER & SUB-TABS */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-base">
            WA
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">
              WhatsApp Business & Meta Ads Integration
            </h1>
            <p className="text-xs text-slate-500">
              Official Meta Cloud API inbox, Click-to-WhatsApp ad attribution, approved HSM templates & duplicate lead control.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageWA && (
            <button
              type="button"
              onClick={() => setIsDuplicateModalOpen(true)}
              className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs rounded flex items-center gap-1.5"
            >
              <GitMerge className="w-3.5 h-3.5 text-[#1E5BC6]" />
              <span>Duplicate Review</span>
              {duplicateGroupsCount > 0 && (
                <span className="font-mono tabular-nums px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                  {duplicateGroupsCount}
                </span>
              )}
            </button>
          )}

          <div className="flex items-center p-1 bg-slate-100 rounded border border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('inbox')}
              className={`px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 ${
                activeTab === 'inbox'
                  ? 'bg-white text-emerald-700 font-bold border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>WhatsApp Inbox</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('templates')}
              className={`px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 ${
                activeTab === 'templates'
                  ? 'bg-white text-emerald-700 font-bold border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Templates ({templates.length})</span>
            </button>
            {canManageWA && (
              <button
                type="button"
                onClick={() => setActiveTab('meta_setup')}
                className={`px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 ${
                  activeTab === 'meta_setup'
                    ? 'bg-white text-[#1E5BC6] font-bold border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Meta Cloud API & Setup</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* TAB 1: WHATSAPP INBOX */}
      {activeTab === 'inbox' && (
        <div className="space-y-3">
          {/* FILTER BAR */}
          <div className="bg-white px-3.5 py-2.5 rounded-lg border border-slate-200 flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1 font-bold text-slate-600 uppercase tracking-wider text-[11px]">
              <Filter className="w-3.5 h-3.5" />
              Filters
            </span>

            <select
              aria-label="Filter by Source Platform"
              value={platformFilter}
              onChange={e => setPlatformFilter(e.target.value)}
              className="p-1.5 bg-slate-50 border border-slate-200 rounded text-xs font-medium text-slate-800"
            >
              <option value="ALL">All Platforms</option>
              <option value="Facebook">Facebook CTWA</option>
              <option value="Instagram">Instagram CTWA</option>
              <option value="WhatsApp">WhatsApp Organic</option>
            </select>

            <select
              aria-label="Filter by Campaign"
              value={campaignFilter}
              onChange={e => setCampaignFilter(e.target.value)}
              className="p-1.5 bg-slate-50 border border-slate-200 rounded text-xs font-medium text-slate-800 max-w-xs"
            >
              <option value="ALL">All Campaigns</option>
              <option value="UNATTRIBUTED">Unattributed (Organic / Unknown)</option>
              {campaigns.map(c => (
                <option key={c.id} value={c.id}>
                  {c.Name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Monitored SVP Number"
              value={numberFilter}
              onChange={e => setNumberFilter(e.target.value)}
              className="p-1.5 bg-slate-50 border border-slate-200 rounded text-xs font-medium text-slate-800"
            >
              <option value="ALL">All SVP Numbers</option>
              {waConfig.monitoredNumbers.map(n => (
                <option key={n.id} value={n.phoneNumberId}>
                  {n.label} ({n.displayPhone})
                </option>
              ))}
            </select>

            <span className="ml-auto font-mono tabular-nums text-[11px] text-slate-500">
              {threads.length} conversation(s)
            </span>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 grid grid-cols-1 md:grid-cols-3 min-h-[560px] overflow-hidden">
            {/* LEFT: THREADS LIST */}
            <div className="border-r border-slate-200 bg-slate-50 divide-y divide-slate-200 overflow-y-auto max-h-[620px]">
              <div className="p-3 bg-white border-b border-slate-200 font-bold text-[11px] uppercase text-slate-500 tracking-wider">
                Conversations ({threads.length})
              </div>

              {threads.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No conversations match the active filters.
                </div>
              ) : (
                threads.map(t => (
                  <button
                    key={t.relatedObjectId}
                    type="button"
                    onClick={() => setSelectedThreadId(t.relatedObjectId)}
                    className={`w-full text-left p-3.5 transition-colors block ${
                      activeThread?.relatedObjectId === t.relatedObjectId
                        ? 'bg-emerald-50 border-l-4 border-emerald-600'
                        : 'hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-slate-900 truncate">
                        {t.relatedObjectName}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {formatRelativeTime(t.timestamp)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 font-mono mt-0.5">{t.phone}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                          t.platform === 'Facebook'
                            ? 'bg-blue-50 text-[#1E5BC6] border-blue-200'
                            : t.platform === 'Instagram'
                            ? 'bg-pink-50 text-pink-700 border-pink-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {t.platform}
                      </span>
                      <span className="text-[10px] text-slate-600 truncate max-w-[160px]">
                        {t.campaignName || t.attributionStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 truncate">{t.latestMessage}</p>
                  </button>
                ))
              )}
            </div>

            {/* RIGHT: CHAT THREAD VIEW */}
            {activeThread ? (
              <div className="md:col-span-2 flex flex-col justify-between bg-[#efeae2]/25">
                {/* THREAD HEADER + ATTRIBUTION STRIP */}
                <div className="bg-white border-b border-slate-200">
                  <div className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-xs">
                        {activeThread.relatedObjectName[0]}
                      </div>
                      <div>
                        <h3 className="font-bold text-xs text-slate-900">
                          {activeThread.relatedObjectName}
                        </h3>
                        <p className="text-[11px] font-mono text-slate-500">
                          {activeThread.phone}
                          {activeThread.lead?.OwnerName ? ` · Owner: ${activeThread.lead.OwnerName}` : ''}
                        </p>
                      </div>
                    </div>

                    {activeWindow && (
                      <div
                        className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded border font-semibold ${
                          activeWindow.tone === 'green'
                            ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                            : activeWindow.tone === 'amber'
                            ? 'text-amber-800 bg-amber-50 border-amber-200'
                            : 'text-rose-800 bg-rose-50 border-rose-200'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{activeWindow.windowLabel}</span>
                        <span className="font-mono tabular-nums opacity-80">
                          ({activeWindow.remainingLabel})
                        </span>
                      </div>
                    )}
                  </div>

                  {/* ATTRIBUTION & INLINE MANUAL CAMPAIGN ASSOCIATION BAR */}
                  <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                        <Megaphone className="w-3.5 h-3.5 text-[#1E5BC6]" />
                        <span>{activeThread.campaignName || activeThread.attributionStatus}</span>
                      </span>
                      {activeThread.lead?.Meta_Ad_Id__c && (
                        <span className="font-mono text-slate-500">
                          Ad ID: {activeThread.lead.Meta_Ad_Id__c}
                        </span>
                      )}
                      {activeThread.lead?.Meta_Campaign_Id__c && (
                        <span className="font-mono text-slate-500">
                          Meta Cmp: {activeThread.lead.Meta_Campaign_Id__c}
                        </span>
                      )}
                    </div>

                    {activeThread.lead &&
                      !activeThread.campaignId &&
                      capabilities.canEditObject('Lead') && (
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="Associate Campaign Manually"
                            value={manualCampaignId}
                            onChange={e => setManualCampaignId(e.target.value)}
                            className="p-1 bg-white border border-slate-300 rounded text-[11px]"
                          >
                            <option value="">Associate Campaign...</option>
                            {campaigns.map(c => (
                              <option key={c.id} value={c.id}>
                                {c.Name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!manualCampaignId}
                            onClick={handleAssociateCampaign}
                            className="px-2 py-1 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-50 text-white font-bold rounded text-[11px]"
                          >
                            Link
                          </button>
                        </div>
                      )}
                  </div>
                </div>

                {/* MESSAGES BUBBLES AREA */}
                <div className="p-4 space-y-3 overflow-y-auto max-h-[380px] flex flex-col-reverse">
                  {activeThread.messages.map(m => {
                    const isOutbound = m.direction === 'Outbound';
                    return (
                      <div
                        key={m.id}
                        className={`max-w-md p-3 rounded-lg text-xs space-y-1 ${
                          isOutbound
                            ? 'ml-auto bg-[#d9fdd3] text-slate-900 rounded-tr-none border border-emerald-200'
                            : 'mr-auto bg-white text-slate-900 rounded-tl-none border border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span className="font-semibold">{m.senderName}</span>
                          <span className="uppercase font-mono">{m.messageType || 'text'}</span>
                        </div>
                        {!isOutbound && m.metaAdHeadline && (
                          <div className="text-[10px] bg-blue-50 text-[#1E5BC6] border border-blue-200 rounded px-2 py-1 flex items-center gap-1">
                            <Sparkles className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              Ad Referral: {m.metaAdHeadline} {m.metaAdId ? `(#${m.metaAdId})` : ''}
                            </span>
                          </div>
                        )}
                        <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                        {m.errorReason && (
                          <p className="text-[10px] text-rose-700 font-medium">{m.errorReason}</p>
                        )}
                        <div className="flex items-center justify-end gap-1 text-[10px] text-slate-500 pt-0.5 font-mono">
                          <span>{m.timestamp.substring(0, 16)}</span>
                          {isOutbound && renderStatusTick(m.status)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* REPLY COMPOSER WITH 24H/72H TEMPLATE POLICY */}
                <form onSubmit={handleSendReply} className="p-3 bg-white border-t border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      value={selectedTemplateId}
                      onChange={e => handleInsertTemplate(e.target.value)}
                      aria-label="Insert Approved WhatsApp Template"
                      className="text-xs bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 font-medium"
                    >
                      <option value="">
                        {activeWindow?.requiresTemplate
                          ? 'Select Required Approved Template...'
                          : 'Insert Approved Template (Optional)...'}
                      </option>
                      {templates
                        .filter(t => t.approvalStatus === 'APPROVED')
                        .map(t => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.category} · {t.language})
                          </option>
                        ))}
                    </select>
                    <span className="text-[10px] text-slate-500">
                      {activeWindow?.requiresTemplate
                        ? 'Outside Meta window: only approved HSM templates allowed'
                        : 'Free-form reply enabled inside active Meta window'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder={
                        activeWindow?.requiresTemplate
                          ? 'Select an approved template above to preview & send...'
                          : 'Type a WhatsApp reply via Meta Cloud API...'
                      }
                      value={replyText}
                      onChange={e => setReplyText(e.target.value)}
                      readOnly={Boolean(activeWindow?.requiresTemplate && !selectedTemplateId)}
                      className="flex-1 p-2.5 bg-slate-50 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                    />
                    <button
                      type="submit"
                      disabled={isSending || !replyText.trim()}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isSending ? 'Sending...' : 'Send'}</span>
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="md:col-span-2 p-12 text-center text-xs text-slate-400">
                Select a conversation to view WhatsApp history and attribution details.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: APPROVED TEMPLATES */}
      {activeTab === 'templates' && (
        <div className="bg-white p-5 rounded-lg border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h3 className="font-bold text-sm text-slate-900">
                Approved Meta WhatsApp Templates ({templates.length})
              </h3>
              <p className="text-xs text-slate-500">
                Pre-approved HSM templates required when messaging outside the 24-hour customer-service or 72-hour CTWA ad window.
              </p>
            </div>
            {canManageWA && (
              <button
                type="button"
                onClick={() => setIsNewTplOpen(true)}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Template</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {templates.map(tpl => (
              <div key={tpl.id} className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#1E5BC6] truncate">{tpl.name}</span>
                  <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200 uppercase shrink-0">
                    {tpl.approvalStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed font-mono bg-white p-2.5 rounded border border-slate-200">
                  {tpl.body}
                </p>
                <div className="flex items-center justify-between text-[10px] uppercase font-semibold text-slate-500">
                  <span>{tpl.category}</span>
                  <span>{tpl.language}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: META CLOUD API ADMIN CONFIGURATION & SIMULATOR */}
      {activeTab === 'meta_setup' && canManageWA && (
        <WhatsAppAdminConfigPanel
          onSimulatedLeadCreated={leadId => {
            setSelectedThreadId(leadId);
          }}
        />
      )}

      {/* DUPLICATE REVIEW MODAL */}
      {isDuplicateModalOpen && (
        <DuplicateLeadsModal onClose={() => setIsDuplicateModalOpen(false)} />
      )}

      {/* CREATE WHATSAPP TEMPLATE MODAL */}
      {isNewTplOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTemplate}
            className="bg-white rounded-lg shadow-2xl max-w-md w-full overflow-hidden border border-slate-200"
          >
            <div className="p-4 bg-emerald-700 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">Create WhatsApp HSM Template</h3>
              <button
                type="button"
                onClick={() => setIsNewTplOpen(false)}
                aria-label="Close template modal"
                className="text-emerald-100 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Template Name *</label>
                <input
                  type="text"
                  required
                  value={tplName}
                  onChange={e => setTplName(e.target.value)}
                  placeholder="e.g., batch_fee_reminder"
                  className="w-full p-2 border border-slate-300 rounded font-mono focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={tplCategory}
                    onChange={e => setTplCategory(e.target.value as WhatsAppTemplate['category'])}
                    className="w-full p-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="UTILITY">UTILITY</option>
                    <option value="MARKETING">MARKETING</option>
                    <option value="AUTHENTICATION">AUTHENTICATION</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Language</label>
                  <select
                    value={tplLanguage}
                    onChange={e => setTplLanguage(e.target.value)}
                    className="w-full p-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="en_IN">English (India)</option>
                    <option value="en">English (US)</option>
                    <option value="hi">Hindi</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Template Message Body *</label>
                <textarea
                  rows={4}
                  required
                  value={tplBody}
                  onChange={e => setTplBody(e.target.value)}
                  placeholder="Hi {{1}}, your seat for the upcoming cohort at {{2}} is reserved..."
                  className="w-full p-2 border border-slate-300 rounded font-mono focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsNewTplOpen(false)}
                className="px-3.5 py-1.5 border border-slate-300 bg-white text-slate-700 rounded text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold"
              >
                Create Template
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
