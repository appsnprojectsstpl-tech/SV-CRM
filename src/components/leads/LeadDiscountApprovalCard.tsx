/**
 * SV CRM - Lead Discount Approval Card
 * Embedded on Lead RecordPage so Counsellors can request student fee discounts
 * (automatically routing the Lead into 1-level 4-Management approval via Gmail SMTP),
 * and any 1 of the 4 Management approvers can approve/reject inline.
 */

import React, { useMemo, useState } from 'react';
import {
  BadgePercent,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldAlert,
  Users,
  Send,
  ArrowUpRight,
  RotateCcw,
} from 'lucide-react';
import { DiscountType, Lead } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import {
  canUserDecideDiscountApproval,
  computeDiscountBreakdown,
  getActiveApprovers,
  resolveLeadStandardCourseFee,
} from '../../utils/discountApprovalEngine';
import {
  decideLeadDiscountWorkflow,
  submitLeadDiscountRequestWorkflow,
} from '../../services/discountEmailWorkflow';
import { formatINR } from '../../utils/formatters';

interface LeadDiscountApprovalCardProps {
  lead: Lead;
  readOnly?: boolean;
  onOpenApprovalsHub?: () => void;
}

export const LeadDiscountApprovalCard: React.FC<LeadDiscountApprovalCardProps> = ({
  lead,
  readOnly = false,
  onOpenApprovalsHub,
}) => {
  const { currentUser, firebaseUser, showToast, refreshData } = useCRM();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [discountType, setDiscountType] = useState<DiscountType>('Fixed INR');
  const [requestedValue, setRequestedValue] = useState<string>('10000');
  const [justification, setJustification] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Management inline decision state
  const [decisionRemarks, setDecisionRemarks] = useState('');
  const [isDeciding, setIsDeciding] = useState(false);

  const courses = repository.getCourses();
  const config = repository.getDiscountApprovalConfig();
  const activePanel = getActiveApprovers(config);
  const requestsForLead = repository.getDiscountApprovalsForLead(lead.id);
  const pendingRequest = requestsForLead.find(r => r.status === 'Pending Approval');
  const latestRequest = pendingRequest || requestsForLead[0];

  const courseInfo = useMemo(
    () => resolveLeadStandardCourseFee(lead, courses),
    [lead, courses]
  );

  const previewBreakdown = useMemo(
    () =>
      computeDiscountBreakdown(
        courseInfo.standardFee,
        discountType,
        Number(requestedValue || 0)
      ),
    [courseInfo.standardFee, discountType, requestedValue]
  );

  const canDecidePending = Boolean(
    pendingRequest && canUserDecideDiscountApproval(currentUser, pendingRequest, config)
  );
  const canWithdrawPending = Boolean(
    pendingRequest &&
      (pendingRequest.requestedByUserId === currentUser.id ||
        currentUser.UserRoleName === 'Super Admin' ||
        currentUser.UserRoleName === 'Admin')
  );
  const canRequestNewDiscount =
    !readOnly && !lead.IsConverted && !pendingRequest && config.isEnabled;

  const status = pendingRequest
    ? 'Pending Approval'
    : lead.Discount_Approval_Status__c || latestRequest?.status || 'None';

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewBreakdown.valid) {
      showToast('Invalid Discount', previewBreakdown.error || 'Check discount amount.', 'error');
      return;
    }
    if (justification.trim().length < 5) {
      showToast('Justification Required', 'Please explain why this student qualifies for a fee discount.', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitLeadDiscountRequestWorkflow(
        lead.id,
        {
          discountType,
          requestedDiscountValue: Number(requestedValue),
          justification: justification.trim(),
        },
        currentUser
      );
      showToast(
        `Sent to Managers Approval Queue (${res.request.requestCode})`,
        `Discount request routed to the Managers Approval Queue (${res.request.approverNames.length} Managers). ${res.emailDeliverySummary}`,
        'success'
      );
      setIsFormOpen(false);
      setJustification('');
      refreshData();
    } catch (err: any) {
      showToast('Discount Request Error', err?.message || 'Unable to submit discount request.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDecision = async (decision: 'Approved' | 'Rejected') => {
    if (!pendingRequest) return;
    if (decision === 'Rejected' && decisionRemarks.trim().length < 3) {
      showToast('Remarks Required', 'Please enter a brief rejection reason for the Counsellor.', 'warning');
      return;
    }

    setIsDeciding(true);
    try {
      const res = await decideLeadDiscountWorkflow(
        pendingRequest.id,
        decision,
        decisionRemarks.trim(),
        currentUser,
        firebaseUser
      );
      if (!res.ok) {
        showToast(
          res.alreadyDecided ? 'Already Decided' : 'Action Blocked',
          res.error || 'Could not process decision.',
          'warning'
        );
        refreshData();
        return;
      }

      showToast(
        `Discount ${decision} (${pendingRequest.requestCode})`,
        `1-of-4 Management approval complete. ${res.emailDeliverySummary || ''}`,
        decision === 'Approved' ? 'success' : 'info'
      );
      setDecisionRemarks('');
      refreshData();
    } finally {
      setIsDeciding(false);
    }
  };

  const handleWithdraw = () => {
    if (!pendingRequest) return;
    try {
      repository.withdrawDiscountApproval(pendingRequest.id, currentUser);
      showToast(
        'Discount Request Withdrawn',
        `${pendingRequest.requestCode} withdrawn and Lead approval gate cleared.`,
        'info'
      );
      refreshData();
    } catch (err: any) {
      showToast('Withdraw Failed', err?.message || 'Could not withdraw request.', 'error');
    }
  };

  return (
    <div
      data-testid="lead-discount-approval-card"
      className="bg-white border border-[#D8DDE6] rounded-lg p-4 shadow-xs space-y-3 text-xs"
    >
      {/* HEADER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <BadgePercent className="w-4 h-4 text-[#1E5BC6] shrink-0" />
          <div>
            <h3 className="font-bold text-slate-900 leading-tight">
              Student Fee Discount — Managers Approval Queue
            </h3>
            <p className="text-[11px] text-slate-500">
              Standard Course Fee:{' '}
              <span className="font-mono font-semibold text-slate-800">
                {courseInfo.standardFee > 0 ? formatINR(courseInfo.standardFee) : 'Not set'}
              </span>{' '}
              · Routes directly to Managers Approval Queue ({activePanel.length} Managers)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
              status === 'Pending Approval'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : status === 'Approved'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : status === 'Rejected'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {status === 'None' ? 'No Discount Requested' : status}
          </span>

          {onOpenApprovalsHub && (
            <button
              type="button"
              onClick={onOpenApprovalsHub}
              className="text-[11px] font-semibold text-[#1E5BC6] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>Approvals Hub</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* PENDING APPROVAL VIEW */}
      {pendingRequest && (
        <div className="space-y-3">
          <div className="bg-amber-50/70 border border-amber-200 rounded-md p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-amber-900">
                <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>
                  {pendingRequest.requestCode} — Pending in Managers Approval Queue
                </span>
              </div>
              <span className="text-[11px] text-amber-800 font-medium">
                Requested by {pendingRequest.requestedByName} · {pendingRequest.requestedAt}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <div className="bg-white border border-amber-200/80 rounded p-2">
                <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Standard Fee</p>
                <p className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                  {formatINR(pendingRequest.standardFee)}
                </p>
              </div>
              <div className="bg-white border border-amber-200/80 rounded p-2">
                <p className="text-[10px] uppercase tracking-wider text-amber-700 font-semibold">Requested Discount</p>
                <p className="font-mono font-bold text-amber-800 text-sm tabular-nums">
                  −{formatINR(pendingRequest.discountAmountINR)} ({pendingRequest.discountPercent}%)
                </p>
              </div>
              <div className="bg-white border border-emerald-200 rounded p-2">
                <p className="text-[10px] uppercase tracking-wider text-emerald-700 font-semibold">Proposed Net Fee</p>
                <p className="font-mono font-bold text-emerald-700 text-sm tabular-nums">
                  {formatINR(pendingRequest.netPayableFee)}
                </p>
              </div>
            </div>

            <p className="text-slate-700">
              <strong className="text-slate-900">Justification:</strong> {pendingRequest.justification}
            </p>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 pt-1 border-t border-amber-200/70">
              <Users className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span className="font-semibold text-slate-700">Managers Queue Approvers:</span>
              <span>{pendingRequest.approverNames.join(' · ')}</span>
            </div>

            {config.blockLeadConversionWhilePending && (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 pt-0.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Lead conversion is paused until any 1 Management approver approves or rejects this request.</span>
              </div>
            )}
          </div>

          {/* INLINE MANAGEMENT APPROVAL CONTROLS */}
          {canDecidePending && (
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  Management Action ({currentUser.Name || currentUser.name})
                </span>
                <span className="text-[11px] text-slate-500">
                  First approval or rejection completes the workflow immediately
                </span>
              </div>
              <input
                type="text"
                value={decisionRemarks}
                onChange={e => setDecisionRemarks(e.target.value)}
                placeholder="Add approval note or rejection reason (required for Reject)..."
                className="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-2 focus:ring-[#1E5BC6]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {canWithdrawPending ? (
                  <button
                    type="button"
                    onClick={handleWithdraw}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Withdraw Request</span>
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isDeciding}
                    onClick={() => void handleDecision('Rejected')}
                    className="px-3 py-1.5 border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    disabled={isDeciding}
                    onClick={() => void handleDecision('Approved')}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded shadow-2xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve Discount</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* COUNSELLOR WITHDRAW BAR WHEN NOT A MANAGER */}
          {!canDecidePending && canWithdrawPending && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleWithdraw}
                className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Withdraw Discount Request</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* APPROVED SUMMARY */}
      {!pendingRequest && status === 'Approved' && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-md p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                Discount Approved ({latestRequest?.requestCode || 'Approved'}) — Lead Conversion Unlocked
              </span>
            </div>
            <span className="text-[11px] font-semibold text-emerald-800">
              Approved by {lead.Discount_Approved_By__c || latestRequest?.decidedByName || 'Management'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="bg-white border border-emerald-200/80 rounded p-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Standard Fee</p>
              <p className="font-mono font-bold text-slate-900 tabular-nums">
                {formatINR(lead.Standard_Course_Fee__c || latestRequest?.standardFee || courseInfo.standardFee)}
              </p>
            </div>
            <div className="bg-white border border-emerald-200/80 rounded p-2">
              <p className="text-[10px] uppercase tracking-wider text-emerald-700 font-semibold">Approved Discount</p>
              <p className="font-mono font-bold text-emerald-800 tabular-nums">
                −{formatINR(lead.Approved_Discount_Amount__c || latestRequest?.discountAmountINR || 0)}
                {latestRequest ? ` (${latestRequest.discountPercent}%)` : ''}
              </p>
            </div>
            <div className="bg-white border border-emerald-300 rounded p-2">
              <p className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">Approved Net Fee</p>
              <p className="font-mono font-bold text-emerald-900 tabular-nums">
                {formatINR(lead.Approved_Net_Fee__c || latestRequest?.netPayableFee || courseInfo.standardFee)}
              </p>
            </div>
          </div>
          {latestRequest?.decisionRemarks && (
            <p className="text-[11px] text-emerald-900">
              <strong>Management Remarks:</strong> {latestRequest.decisionRemarks}
            </p>
          )}
        </div>
      )}

      {/* REJECTED SUMMARY */}
      {!pendingRequest && status === 'Rejected' && latestRequest && (
        <div className="bg-rose-50/70 border border-rose-200 rounded-md p-3 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-rose-900">
              <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
              <span>Previous Request Rejected ({latestRequest.requestCode})</span>
            </div>
            <span className="text-[11px] font-semibold text-rose-800">
              Decided by {latestRequest.decidedByName} · {latestRequest.decidedAt}
            </span>
          </div>
          <p className="text-rose-900">
            <strong>Remarks:</strong> {latestRequest.decisionRemarks || 'No remarks recorded.'}
          </p>
        </div>
      )}

      {/* REQUEST DISCOUNT TRIGGER OR FORM */}
      {canRequestNewDiscount && !isFormOpen && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500">
            Need a student scholarship or fee concession? Submitting sends an instant Gmail alert to all {activePanel.length} Management approvers.
          </span>
          <button
            type="button"
            onClick={() => setIsFormOpen(true)}
            className="px-3 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-2xs inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <BadgePercent className="w-3.5 h-3.5" />
            <span>{status === 'Approved' || status === 'Rejected' ? 'Request Revised Discount' : 'Request Student Discount'}</span>
          </button>
        </div>
      )}

      {canRequestNewDiscount && isFormOpen && (
        <form
          onSubmit={handleSubmitRequest}
          className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900">Request Lead-Stage Student Discount</span>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {courseInfo.standardFee <= 0 && courses.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-md p-2.5 space-y-1.5">
              <label htmlFor="discount-inline-course" className="block font-semibold text-amber-900">
                Link a Course to Calculate Standard Fee *
              </label>
              <select
                id="discount-inline-course"
                value={lead.Course__c || ''}
                onChange={e => {
                  const chosen = courses.find(c => c.id === e.target.value);
                  if (!chosen) return;
                  repository.updateRecord(
                    'Lead',
                    lead.id,
                    {
                      Course__c: chosen.id,
                      CourseName__c: chosen.Name,
                      Standard_Course_Fee__c: Number(chosen.Course_Fee__c) || 0,
                    },
                    currentUser
                  );
                  refreshData();
                }}
                className="w-full p-2 bg-white border border-amber-300 rounded text-xs focus:ring-2 focus:ring-[#1E5BC6]"
              >
                <option value="">-- Select Course &amp; Standard Fee --</option>
                {courses.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.Name} ({formatINR(Number(c.Course_Fee__c) || 0)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Discount Type</label>
              <select
                value={discountType}
                onChange={e => {
                  const nextType = e.target.value as DiscountType;
                  setDiscountType(nextType);
                  setRequestedValue(nextType === 'Percentage' ? '10' : '10000');
                }}
                className="w-full p-2 bg-white border border-slate-300 rounded text-xs"
              >
                <option value="Fixed INR">Fixed Amount (INR)</option>
                <option value="Percentage">Percentage (%)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {discountType === 'Percentage' ? 'Discount Percentage (%) *' : 'Discount Amount (INR) *'}
              </label>
              <input
                type="number"
                min={discountType === 'Percentage' ? 0.5 : 1}
                step="any"
                value={requestedValue}
                onChange={e => setRequestedValue(e.target.value)}
                className="w-full p-2 bg-white border border-slate-300 rounded text-xs font-mono"
                required
              />
            </div>

            <div className="bg-white border border-slate-200 rounded p-2 flex flex-col justify-center">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                Net Fee Preview
              </span>
              {previewBreakdown.valid ? (
                <div className="font-mono font-bold text-emerald-700 text-sm tabular-nums">
                  {formatINR(previewBreakdown.netPayableFee)}{' '}
                  <span className="text-[11px] font-normal text-slate-500">
                    (−{previewBreakdown.discountPercent}%)
                  </span>
                </div>
              ) : (
                <span className="text-[11px] text-rose-600 font-medium">
                  {previewBreakdown.error}
                </span>
              )}
            </div>
          </div>

          {previewBreakdown.valid &&
            config.maxRecommendedDiscountPercent &&
            previewBreakdown.discountPercent > config.maxRecommendedDiscountPercent && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 font-medium">
                Note: Requested discount ({previewBreakdown.discountPercent}%) exceeds standard guidance ({config.maxRecommendedDiscountPercent}%). Include strong justification for Management review.
              </p>
            )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Justification for Management Panel *
            </label>
            <textarea
              rows={2}
              value={justification}
              onChange={e => setJustification(e.target.value)}
              placeholder="e.g. Alumni referral + full upfront fee payment commitment for upcoming weekend batch..."
              className="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-2 focus:ring-[#1E5BC6]"
              required
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200">
            <span className="text-[11px] text-slate-500">
              Alerts all {activePanel.length} Management approvers via Gmail &amp; in-app notification
            </span>
            <button
              type="submit"
              disabled={isSubmitting || !previewBreakdown.valid}
              className="px-4 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-2xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Submitting...' : 'Submit for Management Approval'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
