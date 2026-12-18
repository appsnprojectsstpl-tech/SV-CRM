/**
 * SV CRM - Activity Timeline & Composer Component
 */

import React, { useState } from 'react';
import {
  PhoneCall,
  CheckSquare,
  Calendar,
  Mail,
  Send,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Filter,
  Plus
} from 'lucide-react';
import { Task, WhatsAppMessage } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { formatDate, formatRelativeTime } from '../../utils/formatters';
import { TaskBulkActionBar } from './TaskBulkActionBar';
import { buildTaskActionPatch, TaskActionId } from '../../utils/taskActions';
import { sendDirectActivityEmailWorkflow } from '../../services/discountEmailWorkflow';

interface ActivityTabProps {
  relatedObjectType: 'Lead' | 'Contact' | 'Opportunity' | 'Account';
  relatedObjectId: string;
  relatedObjectName: string;
  readOnly?: boolean;
}

export const ActivityTab: React.FC<ActivityTabProps> = ({
  relatedObjectType,
  relatedObjectId,
  relatedObjectName,
  readOnly = false,
}) => {
  const { currentUser, capabilities, showToast, refreshData } = useCRM();

  const canCreateTask = !readOnly && capabilities.canCreateObject('Task');
  const canEditTask = !readOnly && capabilities.canEditObject('Task');
  const canDeleteTask = !readOnly && capabilities.canDeleteObject('Task');
  const canSendWA =
    !readOnly &&
    capabilities.canSendWhatsApp &&
    (relatedObjectType === 'Lead' || relatedObjectType === 'Contact' || relatedObjectType === 'Opportunity');

  const canSendEmail = !readOnly && repository.getEmailServiceConfig().isEnabled;

  const [composerMode, setComposerMode] = useState<'call' | 'task' | 'whatsapp' | 'email'>(
    canCreateTask ? 'call' : canSendWA ? 'whatsapp' : canSendEmail ? 'email' : 'call'
  );
  const [filterType, setFilterType] = useState<string>('All');
  const [isExpandedAll, setIsExpandedAll] = useState(true);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);

  const relatedRecord = repository.getRecordById(relatedObjectType, relatedObjectId);
  const defaultRecipientEmail = String(relatedRecord?.Email || relatedRecord?.Email__c || '');

  // Composer States
  const [subject, setSubject] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().substring(0, 10));
  const [outcome, setOutcome] = useState('Interested');
  const [notes, setNotes] = useState('');
  const [waText, setWaText] = useState('');
  const [emailTo, setEmailTo] = useState(defaultRecipientEmail);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  // Fetch activities
  const allTasks = repository
    .getTasks()
    .filter(t => t.Related_Record_Id__c === relatedObjectId || t.WhoId === relatedObjectId || t.WhatId === relatedObjectId);
  const allMessages = repository.getMessages().filter(m => m.relatedObjectId === relatedObjectId);
  const allEmails = repository.getEmailLogsForRecord(relatedObjectType, relatedObjectId);

  const todayStr = new Date().toISOString().substring(0, 10);

  // Categorize Tasks into Upcoming/Overdue vs Past
  const upcomingOverdueTasks = allTasks.filter(t => !t.IsClosed && t.Status !== 'Completed');
  const pastTasks = allTasks.filter(t => t.IsClosed || t.Status === 'Completed');

  const handleCreateActivity = (e: React.FormEvent) => {
    e.preventDefault();

    if (composerMode === 'call' || composerMode === 'task') {
      if (!subject.trim()) {
        showToast('Validation Error', 'Activity subject is required.', 'error');
        return;
      }

      repository.createRecord('Task', {
        Subject: composerMode === 'call' ? `Call: ${subject}` : subject,
        Activity_Channel__c: composerMode === 'call' ? 'Call' : 'To-do',
        ActivityDate: dueDate,
        Status: composerMode === 'call' ? 'Completed' : 'Not Started',
        Priority: 'Normal',
        Related_Object_Type__c: relatedObjectType,
        Related_Record_Id__c: relatedObjectId,
        Related_Record_Name__c: relatedObjectName,
        OwnerId: currentUser.id,
        OwnerName: currentUser.name,
        CallDisposition: composerMode === 'call' ? outcome : undefined,
        Description: notes,
      }, currentUser);

      let autoAdvanceMsg = '';
      if (relatedObjectType === 'Lead' && composerMode === 'call') {
        const flowRes = repository.logLeadEngagementAndAutoAdvance(relatedObjectId, 'Call', currentUser);
        if (flowRes.advanced) {
          autoAdvanceMsg = ` Lead Flow auto-advanced status to "${flowRes.newStatus}".`;
        }
      }

      showToast('Activity Logged', `Activity "${subject}" added to timeline.${autoAdvanceMsg}`, 'success');
    } else if (composerMode === 'whatsapp') {
      if (!waText.trim()) {
        showToast('Validation Error', 'WhatsApp message body is required.', 'error');
        return;
      }

      const rec = repository.getRecordById(relatedObjectType, relatedObjectId);
      const phone = rec?.Phone || rec?.Phone__c || '+91 98765 43210';

      if (relatedObjectType === 'Lead' || relatedObjectType === 'Contact' || relatedObjectType === 'Opportunity') {
        repository.sendWhatsAppMessage(relatedObjectType, relatedObjectId, phone, waText, 'sv_lead_welcome_v1', currentUser);
      } else {
        repository.sendWhatsAppMessage('Contact', relatedObjectId, phone, waText, 'sv_lead_welcome_v1', currentUser);
      }

      let autoAdvanceMsg = '';
      if (relatedObjectType === 'Lead') {
        const flowRes = repository.logLeadEngagementAndAutoAdvance(relatedObjectId, 'WhatsApp', currentUser);
        if (flowRes.advanced) {
          autoAdvanceMsg = ` Lead Flow auto-advanced status to "${flowRes.newStatus}".`;
        }
      }

      showToast('WhatsApp Sent', `WhatsApp message queued & sent to ${phone}.${autoAdvanceMsg}`, 'success');
    } else if (composerMode === 'email') {
      const targetEmail = (emailTo || defaultRecipientEmail).trim();
      if (!targetEmail) {
        showToast('Validation Error', 'Recipient email address is required.', 'error');
        return;
      }
      if (!emailSubject.trim() || !emailBody.trim()) {
        showToast('Validation Error', 'Email subject and message body are required.', 'error');
        return;
      }

      setIsSendingEmail(true);
      void sendDirectActivityEmailWorkflow(
        {
          toEmail: targetEmail,
          subject: emailSubject.trim(),
          body: emailBody.trim(),
          relatedObjectType,
          relatedRecordId: relatedObjectId,
          relatedRecordName: relatedObjectName,
        },
        currentUser
      )
        .then(res => {
          showToast(
            res.ok ? 'Email Dispatched' : 'Email Delivery Failed',
            res.message,
            res.ok ? 'success' : 'error'
          );
          if (res.ok) {
            setEmailSubject('');
            setEmailBody('');
          }
          refreshData();
        })
        .finally(() => {
          setIsSendingEmail(false);
        });
      return;
    }

    setSubject('');
    setNotes('');
    setWaText('');
    refreshData();
  };

  const visibleUpcomingIds = new Set(upcomingOverdueTasks.map(t => t.id));
  const activeSelectedTaskIds = selectedTaskIds.filter(id => visibleUpcomingIds.has(id));
  const allUpcomingSelected =
    upcomingOverdueTasks.length > 0 && activeSelectedTaskIds.length === upcomingOverdueTasks.length;

  const handleToggleSelectTask = (taskId: string) => {
    setSelectedTaskIds(prev =>
      prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
    );
  };

  const handleToggleSelectAllUpcoming = () => {
    if (allUpcomingSelected) {
      setSelectedTaskIds([]);
    } else {
      setSelectedTaskIds(upcomingOverdueTasks.map(t => t.id));
    }
  };

  const handleApplyTaskAction = (actionId: TaskActionId) => {
    if (activeSelectedTaskIds.length === 0) return;
    const result = buildTaskActionPatch(actionId);
    if (result.kind === 'delete') {
      if (!canDeleteTask) return;
      activeSelectedTaskIds.forEach(id => repository.deleteRecord('Task', id, currentUser));
    } else {
      if (!canEditTask) return;
      activeSelectedTaskIds.forEach(id =>
        repository.updateRecord('Task', id, result.patch, currentUser)
      );
    }
    showToast(
      'Task Action Applied',
      `${result.summaryLabel} for ${activeSelectedTaskIds.length} task${activeSelectedTaskIds.length === 1 ? '' : 's'}.`,
      result.kind === 'delete' ? 'info' : 'success'
    );
    setSelectedTaskIds([]);
    refreshData();
  };

  return (
    <div className="space-y-6">
      {/* ACTIVITY COMPOSER TABS (hidden when read-only or role lacks Task/WhatsApp/Email access) */}
      {(canCreateTask || canSendWA || canSendEmail) && (
      <div className="bg-white rounded-lg border border-[#D8DDE6] p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-200">
          {canCreateTask && (
            <>
              <button
                type="button"
                onClick={() => setComposerMode('call')}
                className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  composerMode === 'call' ? 'bg-[#1E5BC6] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Log a Call</span>
              </button>
              <button
                type="button"
                onClick={() => setComposerMode('task')}
                className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  composerMode === 'task' ? 'bg-[#1E5BC6] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>New Task</span>
              </button>
            </>
          )}
          {canSendWA && (
            <button
              type="button"
              onClick={() => setComposerMode('whatsapp')}
              className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                composerMode === 'whatsapp' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>
          )}
          {canSendEmail && (
            <button
              type="button"
              onClick={() => {
                setComposerMode('email');
                if (!emailTo && defaultRecipientEmail) setEmailTo(defaultRecipientEmail);
              }}
              className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                composerMode === 'email' ? 'bg-[#0B2545] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Email (Gmail)</span>
            </button>
          )}
        </div>

        {/* COMPOSER FORM */}
        <form onSubmit={handleCreateActivity} className="pt-3 space-y-3 text-xs">
          {composerMode === 'email' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">To Email *</label>
                  <input
                    type="email"
                    value={emailTo}
                    onChange={e => setEmailTo(e.target.value)}
                    placeholder="student@gmail.com"
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Subject *</label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={e => setEmailSubject(e.target.value)}
                    placeholder="e.g. Course brochure & batch timings — SV Professionals"
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Message Body *</label>
                <textarea
                  value={emailBody}
                  onChange={e => setEmailBody(e.target.value)}
                  placeholder="Write your email message..."
                  rows={3}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                  required
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEmailSubject(`Course Details & Demo Session — ${relatedObjectName}`);
                    setEmailBody(
                      `Hello ${relatedObjectName},\n\nThank you for connecting with SV Professionals. We have reserved a slot for your live counselling & demo walkthrough.\n\nPlease reply with your preferred time slot.\n\nWarm regards,\n${currentUser.Name || currentUser.name}\nSV Professionals Admissions`
                    );
                  }}
                  className="px-2.5 py-1 bg-blue-50 text-[#1E5BC6] border border-blue-200 rounded text-[11px] font-semibold hover:bg-blue-100 cursor-pointer"
                >
                  Insert Course Follow-Up Template
                </button>
              </div>
            </div>
          ) : composerMode === 'whatsapp' ? (
            <div className="space-y-2">
              <label className="block font-semibold text-slate-700">WhatsApp Message Text</label>
              <textarea
                value={waText}
                onChange={e => setWaText(e.target.value)}
                placeholder="Type WhatsApp text or select template..."
                rows={3}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-emerald-500"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setWaText(`Hi ${relatedObjectName}, thank you for inquiring at SV Professionals! Here is your course details link: https://svprofessionals.in/courses`)}
                  className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[11px] font-semibold hover:bg-emerald-100"
                >
                  Insert Welcome Template
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Subject *</label>
                  <input
                    type="text"
                    placeholder={composerMode === 'call' ? 'Call summary (e.g. Discussed fee structure)' : 'Task title...'}
                    value={subject}
                    onChange={e => setSubject(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Due / Call Date</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={e => setDueDate(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                  />
                </div>
              </div>

              {composerMode === 'call' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Call Outcome</label>
                  <select
                    value={outcome}
                    onChange={e => setOutcome(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                  >
                    <option value="Interested">Interested - Next Counselling Scheduled</option>
                    <option value="Call Back Later">Busy - Call Back Later</option>
                    <option value="Left Voice Message">Left Voice Message / WhatsApp</option>
                    <option value="Not Interested">Not Interested</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes / Description</label>
                <textarea
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Additional activity details..."
                  rows={2}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="submit"
              disabled={isSendingEmail}
              className={`px-4 py-1.5 font-semibold text-white rounded shadow-xs disabled:opacity-50 cursor-pointer ${
                composerMode === 'whatsapp'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : composerMode === 'email'
                  ? 'bg-[#0B2545] hover:bg-[#133866]'
                  : 'bg-[#1E5BC6] hover:bg-[#1849a3]'
              }`}
            >
              {composerMode === 'whatsapp'
                ? 'Send WhatsApp'
                : composerMode === 'email'
                ? isSendingEmail
                  ? 'Sending Email...'
                  : 'Send Email via Gmail'
                : 'Save Activity'}
            </button>
          </div>
        </form>
      </div>
      )}

      {/* ACTIVITY TIMELINE SECTION */}
      <div className="bg-white rounded-lg border border-[#D8DDE6] p-4 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h3 className="font-bold text-xs uppercase text-slate-700 tracking-wider flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#1E5BC6]" />
            <span>Activity Timeline</span>
          </h3>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsExpandedAll(!isExpandedAll)}
              className="text-xs font-semibold text-[#1E5BC6] hover:underline"
            >
              {isExpandedAll ? 'Collapse All' : 'Expand All'}
            </button>
          </div>
        </div>

        {/* UPCOMING & OVERDUE ACTIVITIES */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {canEditTask && upcomingOverdueTasks.length > 0 && (
                <input
                  type="checkbox"
                  checked={allUpcomingSelected}
                  onChange={handleToggleSelectAllUpcoming}
                  aria-label="Select all upcoming and overdue tasks"
                  className="rounded border-slate-300 text-[#1E5BC6] focus:ring-[#1E5BC6] cursor-pointer"
                />
              )}
              <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Upcoming & Overdue ({upcomingOverdueTasks.length})
              </h4>
            </div>
          </div>

          {canEditTask && (
            <TaskBulkActionBar
              selectedCount={activeSelectedTaskIds.length}
              canDelete={canDeleteTask}
              onApply={handleApplyTaskAction}
              onClear={() => setSelectedTaskIds([])}
              compact
            />
          )}

          {upcomingOverdueTasks.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-2">No upcoming or overdue tasks.</p>
          ) : (
            <div className="space-y-2">
              {upcomingOverdueTasks.map(t => {
                const isOverdue = t.ActivityDate < todayStr;
                const isSelected = activeSelectedTaskIds.includes(t.id);

                return (
                  <div
                    key={t.id}
                    className={`p-3 rounded border text-xs flex items-start gap-3 transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 border-[#1E5BC6]'
                        : isOverdue
                        ? 'bg-rose-50/50 border-rose-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={!canEditTask}
                      onChange={() => {
                        if (canEditTask) handleToggleSelectTask(t.id);
                      }}
                      aria-label={`Select task: ${t.Subject}`}
                      className="mt-0.5 rounded border-slate-300 text-[#1E5BC6] focus:ring-[#1E5BC6] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{t.Subject}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                            {t.Status}
                          </span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${isOverdue ? 'bg-rose-100 text-rose-700' : 'bg-slate-200 text-slate-700'}`}>
                            Due: {formatDate(t.ActivityDate)}
                          </span>
                        </div>
                      </div>
                      <p className="text-slate-500 text-[11px] mt-0.5">Assigned to: {t.OwnerName || 'Unassigned'}</p>
                      {t.Description && <p className="text-slate-600 mt-1">{t.Description}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* PAST ACTIVITIES, EMAILS & WHATSAPP LOGS */}
        <div className="space-y-2 pt-3 border-t border-slate-100">
          <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Past Activity Logs ({pastTasks.length + allMessages.length + allEmails.length})
          </h4>

          <div className="space-y-2">
            {allEmails.map(em => (
              <div key={em.id} className="p-3 bg-blue-50/50 border border-blue-200 rounded text-xs flex items-start gap-3">
                <Mail className="w-4 h-4 text-[#1E5BC6] mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">{em.subject}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                          em.status === 'Sent'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : em.status === 'Failed'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {em.status} · {em.providerMode}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">{em.sentAt}</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    To: {em.toEmails.join(', ')}
                    {em.sentByName ? ` · By ${em.sentByName}` : ''}
                  </p>
                  {em.bodyPreview && <p className="text-slate-700 text-[11px] mt-1">{em.bodyPreview}</p>}
                  {em.errorMessage && <p className="text-rose-700 text-[11px] mt-0.5">Error: {em.errorMessage}</p>}
                </div>
              </div>
            ))}

            {pastTasks.map(t => (
              <div key={t.id} className="p-3 bg-slate-50 border border-slate-200 rounded text-xs flex items-start gap-3">
                <Check className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">{t.Subject}</span>
                    <span className="text-[10px] text-slate-400">{formatDate(t.ActivityDate)}</span>
                  </div>
                  {t.CallDisposition && <p className="text-[11px] text-emerald-700 font-medium">Outcome: {t.CallDisposition}</p>}
                  {t.Description && <p className="text-slate-600 text-[11px] mt-0.5">{t.Description}</p>}
                </div>
              </div>
            ))}

            {allMessages.map(m => (
              <div key={m.id} className="p-3 bg-emerald-50/60 border border-emerald-200 rounded text-xs flex items-start gap-3">
                <Send className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-900">WhatsApp ({m.direction})</span>
                    <span className="text-[10px] text-emerald-700">{formatRelativeTime(m.timestamp)}</span>
                  </div>
                  <p className="text-slate-800 mt-1">{m.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
