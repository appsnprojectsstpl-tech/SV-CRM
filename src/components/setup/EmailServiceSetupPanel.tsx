/**
 * SV CRM - Setup Panel: Normal Gmail SMTP Email Service & Delivery Logs
 * Displays live Gmail SMTP connection status (secrets strictly stay in server process.env),
 * non-secret alert toggles, 1-click Send Test Email, and searchable Email Delivery Logs with retry.
 */

import React, { useEffect, useState } from 'react';
import {
  Mail,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Send,
  Save,
  Search,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { EmailLogRecord, EmailServiceConfig } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import {
  fetchGmailHealth,
  GmailHealthResponse,
  sendEmailViaGmailApi,
} from '../../services/emailApiClient';
import { sendAdminTestEmailWorkflow } from '../../services/discountEmailWorkflow';

export const EmailServiceSetupPanel: React.FC = () => {
  const { currentUser, showToast, refreshData, dataTick } = useCRM();

  const [configForm, setConfigForm] = useState<EmailServiceConfig>(() =>
    repository.getEmailServiceConfig()
  );
  const [health, setHealth] = useState<GmailHealthResponse | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  // Test email state
  const [testRecipient, setTestRecipient] = useState(
    () => currentUser.Email || 'admissions@svprofessionals.in'
  );
  const [isSendingTest, setIsSendingTest] = useState(false);

  // Logs filter & retry state
  const [logSearch, setLogSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Sent' | 'Sandbox Logged' | 'Failed'>('ALL');
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);

  useEffect(() => {
    setConfigForm(repository.getEmailServiceConfig());
  }, [dataTick]);

  const loadHealth = async () => {
    setLoadingHealth(true);
    try {
      const res = await fetchGmailHealth(currentUser.UserRoleName || currentUser.role);
      setHealth(res);
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    void loadHealth();
  }, []);

  const emailLogs = repository.getEmailLogs();
  const filteredLogs = emailLogs.filter(log => {
    if (statusFilter !== 'ALL' && log.status !== statusFilter) return false;
    if (!logSearch.trim()) return true;
    const q = logSearch.toLowerCase();
    return (
      log.subject.toLowerCase().includes(q) ||
      log.toEmails.join(', ').toLowerCase().includes(q) ||
      (log.relatedRecordName || '').toLowerCase().includes(q) ||
      log.triggerType.toLowerCase().includes(q)
    );
  });

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!configForm.senderDisplayName.trim()) {
      showToast('Validation Error', 'Sender Display Name is required.', 'error');
      return;
    }
    repository.updateEmailServiceConfig(configForm, currentUser);
    showToast('Email Preferences Saved', 'Updated Normal Gmail SMTP alert triggers and sender settings.', 'success');
    refreshData();
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testRecipient.trim()) {
      showToast('Validation Error', 'Enter a recipient email address for the test.', 'error');
      return;
    }
    setIsSendingTest(true);
    try {
      const res = await sendAdminTestEmailWorkflow(testRecipient.trim(), currentUser);
      showToast(
        res.ok ? 'Gmail Test Complete' : 'Gmail Test Failed',
        res.message,
        res.ok ? 'success' : 'error'
      );
      refreshData();
      void loadHealth();
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleRetryLog = async (log: EmailLogRecord) => {
    setRetryingLogId(log.id);
    try {
      const res = await sendEmailViaGmailApi(
        {
          to: log.toEmails,
          cc: log.ccEmails,
          subject: log.subject,
          text: log.bodyPreview || log.subject,
          replyTo: configForm.replyToEmail,
          fromName: configForm.senderDisplayName,
          triggerType: log.triggerType,
        },
        currentUser.UserRoleName || currentUser.role
      );
      repository.recordEmailLog({
        triggerType: log.triggerType,
        toEmails: log.toEmails,
        ccEmails: log.ccEmails,
        subject: `[Retry] ${log.subject}`,
        bodyPreview: log.bodyPreview,
        status: res.status,
        providerMode: res.providerMode,
        messageId: res.messageId,
        errorMessage: res.error,
        relatedObjectType: log.relatedObjectType,
        relatedRecordId: log.relatedRecordId,
        relatedRecordName: log.relatedRecordName,
        approvalRequestId: log.approvalRequestId,
        sentByUserId: currentUser.id,
        sentByName: currentUser.Name || currentUser.name,
      });
      showToast(
        res.status === 'Failed' ? 'Retry Failed' : 'Email Retried',
        res.status === 'Sent'
          ? `Delivered to ${log.toEmails.join(', ')}.`
          : res.status === 'Sandbox Logged'
          ? 'Logged in Sandbox Mode.'
          : res.error || 'SMTP error',
        res.status === 'Failed' ? 'error' : 'success'
      );
      refreshData();
    } finally {
      setRetryingLogId(null);
    }
  };

  const isLive = Boolean(health?.envStatus?.configured);

  return (
    <div className="space-y-5 text-xs">
      {/* TITLE */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#1E5BC6]" />
            <span>Normal Gmail SMTP Email Alert Service</span>
          </h3>
          <p className="text-slate-500 mt-0.5">
            Sends automated discount approval alerts and direct CRM emails using a regular Gmail account + Google App Password stored securely on the server.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadHealth()}
          disabled={loadingHealth}
          className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
          <span>Check SMTP Status</span>
        </button>
      </div>

      {/* SERVER CONNECTION STATUS CARD (ZERO SECRETS IN UI) */}
      <div
        data-testid="gmail-smtp-status-card"
        className={`rounded-lg border p-4 space-y-2 ${
          isLive
            ? 'bg-emerald-50/70 border-emerald-200'
            : 'bg-amber-50/60 border-amber-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            {isLive ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            )}
            <span>
              {isLive
                ? `Live Gmail SMTP Connected (${health?.envStatus?.gmailUserMasked || 'Configured'})`
                : 'Sandbox Logging Mode Active (Gmail Secrets Not Configured Yet)'}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-600">
            {health?.envStatus?.smtpHost || 'smtp.gmail.com'}:{health?.envStatus?.smtpPort || 465}
          </span>
        </div>

        <p className="text-slate-700">
          {isLive
            ? 'All automated Lead discount alerts and Activity emails are delivered directly to real inboxes via Gmail SMTP.'
            : 'All approval alerts and Activity emails are fully functional and recorded in Email Delivery Logs below. To deliver real emails to Gmail inboxes, add GMAIL_USER and GMAIL_APP_PASSWORD (16-character Google App Password) in AI Studio Settings → Secrets.'}
        </p>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 pt-1">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1E5BC6]" />
            <span>Credentials stay strictly on the Express server (never stored in browser or Firestore).</span>
          </span>
        </div>
      </div>

      {/* SETTINGS & TEST EMAIL GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-2 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4"
        >
          <div className="font-bold text-slate-900">Alert Triggers &amp; Sender Settings</div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Sender Display Name *</label>
              <input
                type="text"
                value={configForm.senderDisplayName}
                onChange={e =>
                  setConfigForm({ ...configForm, senderDisplayName: e.target.value })
                }
                className="w-full p-2 bg-white border border-slate-300 rounded text-xs"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reply-To Email</label>
              <input
                type="email"
                value={configForm.replyToEmail || ''}
                onChange={e =>
                  setConfigForm({ ...configForm, replyToEmail: e.target.value })
                }
                placeholder="admissions@svprofessionals.in"
                className="w-full p-2 bg-white border border-slate-300 rounded text-xs"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={configForm.isEnabled}
                onChange={e => setConfigForm({ ...configForm, isEnabled: e.target.checked })}
                className="mt-0.5 rounded text-[#1E5BC6]"
              />
              <div>
                <span className="font-semibold text-slate-900">Enable CRM Email Service</span>
                <p className="text-[11px] text-slate-500">
                  Enables automated Gmail alerts and the direct Email composer on CRM records.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={configForm.notifyManagersOnDiscountRequest}
                onChange={e =>
                  setConfigForm({
                    ...configForm,
                    notifyManagersOnDiscountRequest: e.target.checked,
                  })
                }
                className="mt-0.5 rounded text-[#1E5BC6]"
              />
              <div>
                <span className="font-semibold text-slate-900">
                  Discount Approval Requested → Email all 4 Management Approvers
                </span>
                <p className="text-[11px] text-slate-500">
                  Sends fee breakdown, justification, and 1-of-4 quorum notice as soon as a Counsellor requests a discount.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={configForm.notifyCounsellorOnDiscountDecision}
                onChange={e =>
                  setConfigForm({
                    ...configForm,
                    notifyCounsellorOnDiscountDecision: e.target.checked,
                  })
                }
                className="mt-0.5 rounded text-[#1E5BC6]"
              />
              <div>
                <span className="font-semibold text-slate-900">
                  Discount Approved or Rejected → Email Requesting Counsellor
                </span>
                <p className="text-[11px] text-slate-500">
                  Notifies the Counsellor immediately with Manager name, approved Net Fee, and remarks.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={configForm.notifyOtherManagersOnResolution}
                onChange={e =>
                  setConfigForm({
                    ...configForm,
                    notifyOtherManagersOnResolution: e.target.checked,
                  })
                }
                className="mt-0.5 rounded text-[#1E5BC6]"
              />
              <div>
                <span className="font-semibold text-slate-900">
                  CC Remaining 3 Management Approvers When Resolved
                </span>
                <p className="text-[11px] text-slate-500">
                  Informs the other 3 managers that 1 manager already finalized the request to avoid duplicate review.
                </p>
              </div>
            </label>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-200">
            <button
              type="submit"
              className="px-4 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-2xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Email Settings</span>
            </button>
          </div>
        </form>

        {/* SEND TEST EMAIL PANEL */}
        <form
          onSubmit={handleSendTest}
          className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
        >
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5 text-[#1E5BC6]" />
            <span>Send Test Email</span>
          </div>
          <p className="text-[11px] text-slate-500">
            Verifies your Gmail SMTP connection (or Sandbox fallback) and writes a live verification entry to Email Delivery Logs.
          </p>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Test Recipient Email *</label>
            <input
              type="email"
              value={testRecipient}
              onChange={e => setTestRecipient(e.target.value)}
              placeholder="manager@gmail.com"
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded text-xs"
              required
            />
          </div>
          <button
            type="submit"
            disabled={isSendingTest}
            className="w-full px-3 py-2 bg-[#0B2545] hover:bg-[#133866] text-white font-bold rounded shadow-2xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isSendingTest ? 'Sending Test...' : 'Send Test Email'}</span>
          </button>

          {configForm.lastTestSummary && (
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-600 space-y-0.5">
              <div className="font-semibold text-slate-800">
                Last Test: {configForm.lastTestStatus || 'Recorded'}
              </div>
              <div>{configForm.lastTestSummary}</div>
              {configForm.lastTestedAt && (
                <div className="font-mono text-[10px] text-slate-400">{configForm.lastTestedAt}</div>
              )}
            </div>
          )}
        </form>
      </div>

      {/* EMAIL DELIVERY LOGS TABLE */}
      <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
        <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-slate-900">
            Email Delivery Logs ({filteredLogs.length} / {emailLogs.length})
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={logSearch}
                onChange={e => setLogSearch(e.target.value)}
                placeholder="Search recipient or subject..."
                className="pl-8 pr-2.5 py-1 bg-white border border-slate-300 rounded text-xs w-52"
              />
            </div>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
              className="p-1 bg-white border border-slate-300 rounded text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="Sent">Sent (Live Gmail)</option>
              <option value="Sandbox Logged">Sandbox Logged</option>
              <option value="Failed">Failed</option>
            </select>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-6 text-center text-slate-500">
            No email logs match your filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[360px] overflow-y-auto">
            {filteredLogs.map(log => (
              <div key={log.id} className="p-3 hover:bg-slate-50 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{log.subject}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                        log.status === 'Sent'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : log.status === 'Failed'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {log.status} ({log.providerMode})
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {log.triggerType}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 truncate">
                    <strong>To:</strong> {log.toEmails.join(', ')}
                    {log.ccEmails && log.ccEmails.length > 0 ? ` · CC: ${log.ccEmails.join(', ')}` : ''}
                  </p>
                  {log.bodyPreview && (
                    <p className="text-[11px] text-slate-500 line-clamp-2">{log.bodyPreview}</p>
                  )}
                  {log.errorMessage && (
                    <p className="text-[11px] text-rose-700 font-medium">Error: {log.errorMessage}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] font-mono text-slate-400">{log.sentAt}</span>
                  {log.status === 'Failed' && (
                    <button
                      type="button"
                      disabled={retryingLogId === log.id}
                      onClick={() => void handleRetryLog(log)}
                      className="px-2 py-1 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold rounded text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
