/**
 * SV CRM - Embedded WhatsApp Conversation Tab for Lead / Contact / Opportunity Record Page
 * Displays:
 *  - Incoming & outgoing WhatsApp messages with timestamps, message type & delivery/read/failed ticks
 *  - Originating Meta Campaign & Ad details + Multi-Campaign Touchpoints history
 *  - Inline Manual Campaign Association for Organic / Unknown Campaign leads
 *  - Live 24h Service / 72h Free CTWA Ad window compliance & approved Template sender
 */

import React, { useMemo, useState } from 'react';
import {
  MessageSquare,
  Send,
  Check,
  CheckCheck,
  AlertCircle,
  Clock,
  Megaphone,
  Sparkles,
  ExternalLink,
  Layers,
  Lock,
} from 'lucide-react';
import { WhatsAppMessage, CampaignTouchpoint } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { computeWhatsAppWindowStatus } from '../../utils/whatsappMetaEngine';
import { sendWhatsAppViaApi } from '../../services/whatsappApiClient';
import { formatDateTime } from '../../utils/formatters';

interface RecordWhatsAppTabProps {
  objectType: 'Lead' | 'Contact' | 'Opportunity';
  record: Record<string, any>;
  readOnly?: boolean;
  onNavigate?: (tab: string, recordId?: string) => void;
}

export const RecordWhatsAppTab: React.FC<RecordWhatsAppTabProps> = ({
  objectType,
  record,
  readOnly = false,
  onNavigate,
}) => {
  const { currentUser, capabilities, showToast, refreshData, dataTick } = useCRM();

  const [replyText, setReplyText] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [manualCampaignId, setManualCampaignId] = useState('');
  const [isSending, setIsSending] = useState(false);

  const templates = repository.getTemplates();
  const campaigns = repository.getCampaigns();
  const waConfig = repository.getWhatsAppConfig();

  // Gather messages for this record (and if viewing a converted Contact/Opp, include messages from source Lead)
  const messages = useMemo(() => {
    const all = repository.getMessages();
    const relatedIds = new Set<string>([record.id]);
    if (objectType === 'Contact' || objectType === 'Opportunity') {
      const sourceLeads = repository.getLeads().filter(
        l =>
          (objectType === 'Contact' && l.ConvertedContactId === record.id) ||
          (objectType === 'Opportunity' && l.ConvertedOpportunityId === record.id)
      );
      sourceLeads.forEach(l => relatedIds.add(l.id));
    }
    return all.filter(m => relatedIds.has(m.relatedObjectId));
  }, [record.id, objectType, dataTick]);

  const phone = record.Phone || record.Phone__c || record.MobilePhone || '';
  const recordName =
    record.Name ||
    record.Subject ||
    `${record.FirstName || ''} ${record.LastName || ''}`.trim() ||
    'Prospect';

  const windowStatus = useMemo(() => {
    if (record.WA_Window_Expires_At__c) {
      return computeWhatsAppWindowStatus(
        record.WA_Window_Expires_At__c,
        record.WA_Window_Type__c
      );
    }
    const latestInbound = messages.find(m => m.direction === 'Inbound');
    if (latestInbound) {
      const inMs = Date.parse(latestInbound.timestamp.replace(' ', 'T'));
      const baseMs = Number.isNaN(inMs) ? Date.now() : inMs;
      const expiresIso = new Date(Math.max(baseMs, Date.now() - 2 * 3600000) + 24 * 3600000).toISOString();
      return computeWhatsAppWindowStatus(expiresIso, 'SERVICE_24H');
    }
    return computeWhatsAppWindowStatus(undefined, undefined);
  }, [record.WA_Window_Expires_At__c, record.WA_Window_Type__c, messages, dataTick]);

  const touchpoints: CampaignTouchpoint[] = Array.isArray(record.Campaign_Touchpoints__c)
    ? record.Campaign_Touchpoints__c
    : [];

  const canReply = !readOnly && capabilities.canSendWhatsApp && Boolean(phone);
  const campaignId = record.Campaign__c || record.CampaignId;
  const campaignName = record.CampaignName__c || record.CampaignName;
  const attributionStatus =
    record.Attribution_Status__c ||
    (campaignId ? 'Meta Attributed' : 'WhatsApp – Organic');

  const handleTemplateSelect = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    const tpl = templates.find(t => t.id === templateId);
    if (!tpl) return;
    const firstName = recordName.split(' ')[0] || 'Candidate';
    setReplyText(
      tpl.body.replace(/\{\{1\}\}/g, firstName).replace(/\{\{2\}\}/g, 'SV Professionals')
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canReply) return;

    const chosenTpl = templates.find(t => t.id === selectedTemplateId);
    if (windowStatus.requiresTemplate && !chosenTpl) {
      showToast(
        'Approved Template Required',
        'Meta messaging window is closed. Select an approved HSM template before sending.',
        'warning'
      );
      return;
    }

    const trimmed = replyText.trim();
    if (!trimmed) return;

    setIsSending(true);
    try {
      const phoneNumberId =
        record.WhatsApp_Business_Phone_Id__c || waConfig.primaryPhoneNumberId;
      const apiRes = await sendWhatsAppViaApi(
        {
          toPhone: phone,
          phoneNumberId,
          text: windowStatus.requiresTemplate ? undefined : trimmed,
          templateName: chosenTpl?.name,
          templateLanguage: chosenTpl?.language || 'en_IN',
          templateParams: chosenTpl
            ? [recordName.split(' ')[0] || 'Candidate', 'SV Professionals']
            : undefined,
        },
        currentUser.UserRoleName
      );

      repository.sendWhatsAppMessage(
        objectType,
        record.id,
        phone,
        trimmed,
        chosenTpl?.name,
        currentUser,
        {
          waMessageId: apiRes.waMessageId,
          phoneNumberId,
          messageType: chosenTpl ? 'template' : 'text',
          status: apiRes.ok ? 'sent' : 'failed',
          errorReason: apiRes.error,
        }
      );

      setReplyText('');
      setSelectedTemplateId('');
      showToast(
        apiRes.ok ? 'WhatsApp Reply Sent' : 'WhatsApp Send Failed',
        apiRes.ok
          ? `Sent to ${phone} via ${apiRes.mode === 'live' ? 'Meta Cloud API' : 'Cloud API Sandbox'}.`
          : apiRes.error || 'Delivery error recorded.',
        apiRes.ok ? 'success' : 'error'
      );
      refreshData();
    } finally {
      setIsSending(false);
    }
  };

  const handleManualCampaignLink = () => {
    if (objectType !== 'Lead' || !manualCampaignId) return;
    try {
      const updated = repository.associateLeadCampaignManually(
        record.id,
        manualCampaignId,
        currentUser
      );
      setManualCampaignId('');
      showToast(
        'Campaign Associated',
        `Manually attributed ${updated.Name} to "${updated.CampaignName__c}".`,
        'success'
      );
      refreshData();
    } catch (err) {
      showToast('Association Failed', err instanceof Error ? err.message : 'Unable to link campaign.', 'error');
    }
  };

  const renderStatusTick = (status: WhatsAppMessage['status']) => {
    if (status === 'failed') return <AlertCircle className="w-3.5 h-3.5 text-rose-600" />;
    if (status === 'read') return <CheckCheck className="w-3.5 h-3.5 text-blue-600" />;
    if (status === 'delivered') return <CheckCheck className="w-3.5 h-3.5 text-slate-400" />;
    return <Check className="w-3.5 h-3.5 text-slate-400" />;
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden text-xs">
      {/* ATTRIBUTION & META POLICY HEADER */}
      <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <MessageSquare className="w-4 h-4 text-emerald-600" />
            <span>WhatsApp Business Conversation</span>
            <span className="font-mono text-[11px] font-medium text-slate-500">
              {phone || 'No phone number'}
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold ${
              windowStatus.tone === 'green'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : windowStatus.tone === 'amber'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{windowStatus.windowLabel}</span>
            <span className="font-mono tabular-nums opacity-80">
              ({windowStatus.remainingLabel})
            </span>
          </div>
        </div>

        {/* META AD & CAMPAIGN ATTRIBUTION DETAILS */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-white p-3 rounded border border-slate-200">
          <div>
            <p className="text-[10px] uppercase font-semibold text-slate-400">
              Attribution & Source
            </p>
            <p className="font-bold text-slate-900 mt-0.5">
              {attributionStatus}
            </p>
            <p className="text-[11px] text-slate-500">
              {record.Channel_Source__c || record.LeadSource || 'WhatsApp'} ·{' '}
              {record.Source_Type__c || 'Standard'}
            </p>
          </div>

          <div>
            <p className="text-[10px] uppercase font-semibold text-slate-400">
              Originating Campaign
            </p>
            {campaignName ? (
              <div className="mt-0.5">
                {onNavigate && campaignId && capabilities.canViewModule('Campaigns') ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('Campaigns', campaignId)}
                    className="font-bold text-[#1E5BC6] hover:underline inline-flex items-center gap-1 text-left"
                  >
                    <Megaphone className="w-3 h-3 shrink-0" />
                    <span className="truncate">{campaignName}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </button>
                ) : (
                  <p className="font-bold text-slate-900">{campaignName}</p>
                )}
                {record.Meta_Campaign_Id__c && (
                  <p className="text-[11px] font-mono text-slate-500">
                    Meta Cmp ID: {record.Meta_Campaign_Id__c}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-slate-500 mt-0.5">Not linked to a CRM campaign</p>
            )}
          </div>

          <div>
            <p className="text-[10px] uppercase font-semibold text-slate-400">
              Meta Advertisement Metadata
            </p>
            {record.Meta_Ad_Id__c ? (
              <div className="mt-0.5">
                <p className="font-mono font-semibold text-slate-800">
                  Ad #{record.Meta_Ad_Id__c}
                </p>
                {record.Meta_Ad_Headline__c && (
                  <p className="text-[11px] text-slate-500 truncate" title={record.Meta_Ad_Headline__c}>
                    {record.Meta_Ad_Headline__c}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-slate-500 mt-0.5">No Meta Ad referral metadata</p>
            )}
          </div>
        </div>

        {/* INLINE MANUAL CAMPAIGN ASSOCIATION (ONLY WHEN UNATTRIBUTED ON LEAD) */}
        {objectType === 'Lead' && !campaignId && !readOnly && capabilities.canEditObject('Lead') && (
          <div className="p-2.5 bg-amber-50/70 border border-amber-200 rounded flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-amber-900">
              This enquiry arrived without a mapped CRM campaign ({attributionStatus}). Manually associate it below if verified:
            </span>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Associate CRM Campaign"
                value={manualCampaignId}
                onChange={e => setManualCampaignId(e.target.value)}
                className="p-1.5 bg-white border border-slate-300 rounded text-xs"
              >
                <option value="">Select CRM Campaign...</option>
                {campaigns.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.Name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!manualCampaignId}
                onClick={handleManualCampaignLink}
                className="px-3 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-50 text-white font-bold rounded text-xs"
              >
                Associate Campaign
              </button>
            </div>
          </div>
        )}

        {/* MULTI-CAMPAIGN TOUCHPOINTS HISTORY */}
        {touchpoints.length > 0 && (
          <div className="bg-white border border-slate-200 rounded p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-[11px] text-slate-700">
              <Layers className="w-3.5 h-3.5 text-[#1E5BC6]" />
              <span>Campaign Interaction Touchpoints ({touchpoints.length})</span>
              {Number(record.Duplicate_Enquiry_Count__c || 0) > 0 && (
                <span className="font-mono text-[10px] text-slate-500">
                  · {record.Duplicate_Enquiry_Count__c} repeat enquiry(ies) consolidated
                </span>
              )}
            </div>
            <div className="divide-y divide-slate-100">
              {touchpoints.map((tp, idx) => (
                <div key={tp.id || idx} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[10px] text-slate-400">#{idx + 1}</span>
                    <span className="font-semibold text-slate-800 truncate">{tp.campaignName}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {tp.sourcePlatform} · {tp.attributionStatus}
                    </span>
                    {tp.metaAdId && (
                      <span className="font-mono text-[10px] text-slate-500">Ad #{tp.metaAdId}</span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {formatDateTime(tp.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* MESSAGE THREAD */}
      <div className="p-4 bg-[#efeae2]/25 min-h-[240px] max-h-[420px] overflow-y-auto flex flex-col-reverse gap-3">
        {messages.length === 0 ? (
          <div className="py-10 text-center text-slate-400 space-y-1">
            <MessageSquare className="w-6 h-6 mx-auto opacity-50" />
            <p className="font-semibold text-slate-600">No WhatsApp messages recorded yet</p>
            <p className="text-[11px]">
              Send an approved Meta template below or wait for the prospect&apos;s inbound WhatsApp message.
            </p>
          </div>
        ) : (
          messages.map(m => {
            const isOutbound = m.direction === 'Outbound';
            return (
              <div
                key={m.id}
                className={`max-w-lg p-3 rounded-lg space-y-1 ${
                  isOutbound
                    ? 'ml-auto bg-[#d9fdd3] text-slate-900 border border-emerald-200 rounded-tr-none'
                    : 'mr-auto bg-white text-slate-900 border border-slate-200 rounded-tl-none'
                }`}
              >
                <div className="flex items-center justify-between gap-3 text-[10px] text-slate-500">
                  <span className="font-semibold">{m.senderName}</span>
                  <span className="font-mono uppercase">
                    {m.templateName ? `template: ${m.templateName}` : m.messageType || 'text'}
                  </span>
                </div>
                {!isOutbound && m.metaAdHeadline && (
                  <div className="text-[10px] bg-blue-50 text-[#1E5BC6] border border-blue-200 rounded px-2 py-1 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {m.metaAdHeadline} {m.metaAdId ? `(Ad #${m.metaAdId})` : ''}
                    </span>
                  </div>
                )}
                <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                {m.errorReason && (
                  <p className="text-[10px] text-rose-700 font-medium">{m.errorReason}</p>
                )}
                <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-500 font-mono pt-0.5">
                  <span>{m.timestamp.substring(0, 16)}</span>
                  {isOutbound && (
                    <span className="inline-flex items-center gap-0.5 capitalize">
                      {renderStatusTick(m.status)}
                      <span>{m.status}</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* COMPOSER */}
      {canReply ? (
        <form onSubmit={handleSend} className="p-3 bg-white border-t border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              aria-label="Select Approved Meta WhatsApp Template"
              value={selectedTemplateId}
              onChange={e => handleTemplateSelect(e.target.value)}
              className="p-1.5 bg-slate-50 border border-slate-300 rounded text-xs font-medium text-slate-800"
            >
              <option value="">
                {windowStatus.requiresTemplate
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
              {windowStatus.requiresTemplate
                ? 'Window closed: Meta requires an approved template to re-engage.'
                : 'Active window: free-form reply enabled via Official Cloud API.'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={replyText}
              onChange={e => setReplyText(e.target.value)}
              readOnly={Boolean(windowStatus.requiresTemplate && !selectedTemplateId)}
              placeholder={
                windowStatus.requiresTemplate
                  ? 'Choose an approved HSM template above to preview & send...'
                  : `Reply to ${recordName} via WhatsApp Business Cloud API...`
              }
              className="flex-1 p-2 bg-slate-50 border border-slate-300 rounded text-xs focus:ring-2 focus:ring-emerald-600 focus:bg-white"
            />
            <button
              type="submit"
              disabled={isSending || !replyText.trim()}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSending ? 'Sending...' : 'Send WhatsApp'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="p-3 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          <span>
            {!phone
              ? 'Add a mobile number to this record to enable WhatsApp replies.'
              : 'WhatsApp replies are disabled in read-only mode.'}
          </span>
        </div>
      )}
    </div>
  );
};
