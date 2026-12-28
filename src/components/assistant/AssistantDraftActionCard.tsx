/**
 * SV CRM - Interactive Confirmation Card for Assistant Action Drafts
 * Ensures WhatsApp replies, Tasks, and Lead updates are reviewed and confirmed by staff.
 */

import React, { useState } from 'react';
import {
  CheckCircle2,
  MessageSquare,
  CheckSquare,
  UserCheck,
  Send,
  X,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { sendWhatsAppViaApi } from '../../services/whatsappApiClient';
import {
  AssistantActionDraft,
  detectDraftReplyPolicyError,
} from '../../utils/assistantEngine';
import { computeWhatsAppWindowStatus } from '../../utils/whatsappMetaEngine';

interface AssistantDraftActionCardProps {
  draft: AssistantActionDraft;
  onMarkApplied: (draftId: string, summary: string) => void;
  onDiscard: (draftId: string) => void;
  onOpenRecord?: (objectType: 'Lead' | 'Contact' | 'Opportunity', recordId: string) => void;
}

export const AssistantDraftActionCard: React.FC<AssistantDraftActionCardProps> = ({
  draft,
  onMarkApplied,
  onDiscard,
  onOpenRecord,
}) => {
  const { currentUser, capabilities, showToast, refreshData } = useCRM();

  const [messageText, setMessageText] = useState(draft.messageText || '');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [taskSubject, setTaskSubject] = useState(draft.taskSubject || draft.title);
  const [taskPriority, setTaskPriority] = useState<'High' | 'Normal' | 'Low'>(
    draft.taskPriority || 'High'
  );
  const [dueDate, setDueDate] = useState(
    draft.dueDate || new Date().toISOString().slice(0, 10)
  );
  const [leadStatus, setLeadStatus] = useState(draft.leadStatus || 'Counselling In Progress');
  const [leadRating, setLeadRating] = useState(draft.leadRating || 'Hot');
  const [discussionComment, setDiscussionComment] = useState(draft.discussionComment || '');
  const [isExecuting, setIsExecuting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const templates = repository.getTemplates();
  const targetLead =
    draft.targetObjectType === 'Lead'
      ? repository.getRecordById('Lead', draft.targetRecordId)
      : undefined;

  const waWindow = targetLead?.WA_Window_Expires_At__c
    ? computeWhatsAppWindowStatus(
        targetLead.WA_Window_Expires_At__c,
        targetLead.WA_Window_Type__c
      )
    : null;
  const requiresTemplate = Boolean(waWindow?.requiresTemplate);

  if (draft.applied) {
    return (
      <div className="mt-2 p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Confirmed: {draft.title}</span>
          </div>
          {onOpenRecord && (
            <button
              type="button"
              onClick={() => onOpenRecord(draft.targetObjectType, draft.targetRecordId)}
              className="text-[11px] font-semibold text-[#1E5BC6] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Record
            </button>
          )}
        </div>
        {draft.appliedSummary && (
          <p className="text-emerald-700 mt-1">{draft.appliedSummary}</p>
        )}
      </div>
    );
  }

  const handleTemplateSelect = (tplId: string) => {
    setSelectedTemplateId(tplId);
    setLocalError(null);
    const tpl = templates.find(t => t.id === tplId);
    if (!tpl) return;
    const firstName = draft.targetRecordName.split(' ')[0] || 'Student';
    setMessageText(
      tpl.body
        .replace(/\{\{1\}\}/g, firstName)
        .replace(/\{\{2\}\}/g, targetLead?.CourseName__c || 'SV Professionals Program')
        .replace(/\{\{3\}\}/g, currentUser.name)
    );
  };

  const handleConfirm = async () => {
    setLocalError(null);

    if (draft.actionType === 'SEND_WHATSAPP_REPLY') {
      if (!capabilities.canSendWhatsApp) {
        setLocalError('Your current role cannot send WhatsApp replies.');
        return;
      }
      const recipientPhone = draft.phone || targetLead?.Phone || '';
      const chosenTpl = templates.find(t => t.id === selectedTemplateId);
      const policyErr = detectDraftReplyPolicyError(
        { requiresTemplate, phone: recipientPhone },
        messageText,
        chosenTpl?.name
      );
      if (policyErr) {
        setLocalError(policyErr);
        return;
      }

      setIsExecuting(true);
      try {
        const apiRes = await sendWhatsAppViaApi(
          {
            toPhone: recipientPhone,
            phoneNumberId: targetLead?.Receiving_Phone_Number_Id__c,
            text: requiresTemplate ? undefined : messageText.trim(),
            templateName: chosenTpl?.name,
            templateLanguage: chosenTpl?.language || 'en_IN',
          },
          currentUser.UserRoleName || currentUser.role
        );

        repository.sendWhatsAppMessage(
          draft.targetObjectType,
          draft.targetRecordId,
          recipientPhone,
          messageText.trim(),
          chosenTpl?.name,
          currentUser,
          {
            waMessageId: apiRes.waMessageId,
            phoneNumberId: targetLead?.Receiving_Phone_Number_Id__c,
            messageType: chosenTpl ? 'template' : 'text',
            status: apiRes.ok ? 'sent' : 'failed',
            errorReason: apiRes.error,
          }
        );

        refreshData();
        if (!apiRes.ok) {
          setLocalError(apiRes.error || 'WhatsApp dispatch failed.');
          showToast('WhatsApp Send Failed', apiRes.error || 'Delivery failed.', 'error');
          return;
        }
        const summary = `Sent WhatsApp reply to ${draft.targetRecordName} (${recipientPhone}).`;
        showToast('WhatsApp Reply Sent', summary, 'success');
        onMarkApplied(draft.id, summary);
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    if (draft.actionType === 'CREATE_FOLLOWUP_TASK') {
      if (!capabilities.canCreateObject('Task')) {
        setLocalError('Your current role cannot create Tasks.');
        return;
      }
      if (!taskSubject.trim()) {
        setLocalError('Task subject is required.');
        return;
      }
      setIsExecuting(true);
      try {
        repository.createRecord(
          'Task',
          {
            Subject: taskSubject.trim(),
            Priority: taskPriority,
            Status: 'Not Started',
            ActivityDate: dueDate,
            Activity_Channel__c: 'Phone Call',
            Related_Object_Type__c: draft.targetObjectType,
            Related_Record_Id__c: draft.targetRecordId,
            Related_Record_Name__c: draft.targetRecordName,
            WhoId: draft.targetRecordId,
            WhoName: draft.targetRecordName,
            OwnerId: currentUser.id,
            OwnerName: currentUser.name,
            Description: draft.rationale,
          },
          currentUser
        );
        refreshData();
        const summary = `Created "${taskSubject.trim()}" due ${dueDate}.`;
        showToast('Follow-Up Task Created', summary, 'success');
        onMarkApplied(draft.id, summary);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Unable to create Task.');
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    if (draft.actionType === 'UPDATE_LEAD_STATUS') {
      if (!capabilities.canEditObject('Lead')) {
        setLocalError('Your current role cannot update Leads.');
        return;
      }
      setIsExecuting(true);
      try {
        const updates: Record<string, unknown> = {
          Status: leadStatus,
          Rating: leadRating,
        };
        if (discussionComment.trim()) {
          updates.Discussion_Comments__c = discussionComment.trim();
        }
        repository.updateRecord('Lead', draft.targetRecordId, updates, currentUser);
        refreshData();
        const summary = `Updated ${draft.targetRecordName} to ${leadStatus} · ${leadRating}.`;
        showToast('Lead Updated', summary, 'success');
        onMarkApplied(draft.id, summary);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Unable to update Lead.');
      } finally {
        setIsExecuting(false);
      }
    }
  };

  const ActionIcon =
    draft.actionType === 'SEND_WHATSAPP_REPLY'
      ? MessageSquare
      : draft.actionType === 'CREATE_FOLLOWUP_TASK'
      ? CheckSquare
      : UserCheck;

  const confirmLabel =
    draft.actionType === 'SEND_WHATSAPP_REPLY'
      ? 'Send WhatsApp Reply'
      : draft.actionType === 'CREATE_FOLLOWUP_TASK'
      ? 'Create Follow-Up Task'
      : 'Apply Lead Update';

  return (
    <div
      data-testid={`assistant-draft-card-${draft.id}`}
      className="mt-2.5 bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2.5 text-xs"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
            <ActionIcon className="w-3.5 h-3.5 text-[#1E5BC6] shrink-0" />
            <span className="truncate">{draft.title}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Draft for confirmation · {draft.targetRecordName}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onDiscard(draft.id)}
          aria-label={`Discard ${draft.title}`}
          className="text-slate-400 hover:text-slate-700 p-1 rounded cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {draft.rationale && (
        <p className="text-[11px] text-slate-600 leading-relaxed">{draft.rationale}</p>
      )}

      {draft.actionType === 'SEND_WHATSAPP_REPLY' && (
        <div className="space-y-2">
          {requiresTemplate && (
            <div>
              <label className="block text-[11px] font-semibold text-amber-800 mb-1">
                24h/72h window closed · Select approved template
              </label>
              <select
                value={selectedTemplateId}
                onChange={e => handleTemplateSelect(e.target.value)}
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
          <textarea
            value={messageText}
            onChange={e => setMessageText(e.target.value)}
            rows={3}
            aria-label="WhatsApp draft reply message"
            className="w-full p-2 bg-white border border-slate-300 rounded text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
          />
        </div>
      )}

      {draft.actionType === 'CREATE_FOLLOWUP_TASK' && (
        <div className="space-y-2">
          <input
            type="text"
            value={taskSubject}
            onChange={e => setTaskSubject(e.target.value)}
            aria-label="Task subject"
            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-800"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={taskPriority}
              onChange={e => setTaskPriority(e.target.value as 'High' | 'Normal' | 'Low')}
              aria-label="Task priority"
              className="px-2 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-800"
            >
              <option value="High">High Priority</option>
              <option value="Normal">Normal Priority</option>
              <option value="Low">Low Priority</option>
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
              aria-label="Task due date"
              className="px-2 py-1.5 bg-white border border-slate-300 rounded text-xs font-mono tabular-nums text-slate-800"
            />
          </div>
        </div>
      )}

      {draft.actionType === 'UPDATE_LEAD_STATUS' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={leadStatus}
              onChange={e => setLeadStatus(e.target.value)}
              aria-label="Lead status"
              className="px-2 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-800"
            >
              <option value="New Enquiry">New Enquiry</option>
              <option value="Counselling In Progress">Counselling In Progress</option>
              <option value="Demo Confirmed">Demo Confirmed</option>
              <option value="Not Converted">Not Converted</option>
            </select>
            <select
              value={leadRating}
              onChange={e => setLeadRating(e.target.value)}
              aria-label="Lead rating"
              className="px-2 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-800"
            >
              <option value="Hot">Hot</option>
              <option value="Warm">Warm</option>
              <option value="Cold">Cold</option>
            </select>
          </div>
          <input
            type="text"
            value={discussionComment}
            onChange={e => setDiscussionComment(e.target.value)}
            placeholder="Discussion / qualification note..."
            aria-label="Lead discussion comment"
            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-800"
          />
        </div>
      )}

      {localError && (
        <div className="flex items-start gap-1.5 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{localError}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        {onOpenRecord ? (
          <button
            type="button"
            onClick={() => onOpenRecord(draft.targetObjectType, draft.targetRecordId)}
            className="text-[11px] font-semibold text-slate-600 hover:text-[#1E5BC6] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Inspect Lead
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onDiscard(draft.id)}
            disabled={isExecuting}
            className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold rounded whitespace-nowrap shrink-0 cursor-pointer"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isExecuting}
            className="px-3.5 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-60 text-white font-semibold rounded inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExecuting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
