/**
 * SV CRM - 1-Level Management Discount Approvals Hub
 * Dedicated workspace for the 4-member Management panel (2 Super Admins + 2 Admins)
 * and Counsellors to track, approve, or reject Lead-stage student fee discounts.
 * Quorum rule: Any 1 of the 4 Management approvers approving completes the process immediately.
 */

import React, { useMemo, useState } from 'react';
import {
  BadgePercent,
  CheckCircle2,
  XCircle,
  Clock,
  Users,
  Search,
  ExternalLink,
  Mail,
  ShieldCheck,
  FileSpreadsheet,
} from 'lucide-react';
import { DiscountApprovalStatus } from '../types/crm';
import { useCRM } from '../context/CRMContext';
import { repository } from '../data/dataLayer';
import {
  canUserDecideDiscountApproval,
  getActiveApprovers,
} from '../utils/discountApprovalEngine';
import { decideLeadDiscountWorkflow } from '../services/discountEmailWorkflow';
import { formatINR } from '../utils/formatters';
import { exportObjectRecordsToExcel } from '../utils/excelExport';

interface DiscountApprovalsPageProps {
  onOpenLead: (leadId: string) => void;
  onOpenSetup?: () => void;
}

export const DiscountApprovalsPage: React.FC<DiscountApprovalsPageProps> = ({
  onOpenLead,
  onOpenSetup,
}) => {
  const { currentUser, capabilities, firebaseUser, showToast, refreshData, dataTick } = useCRM();

  const [statusFilter, setStatusFilter] = useState<'Pending Approval' | 'Approved' | 'Rejected' | 'All'>('Pending Approval');
  const [searchTerm, setSearchTerm] = useState('');
  const [remarksById, setRemarksById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const config = repository.getDiscountApprovalConfig();
  const activePanel = getActiveApprovers(config);
  const allApprovals = repository.getDiscountApprovals();
  const emailLogs = repository.getEmailLogs();

  const isManager = capabilities.canApproveLeadDiscounts || activePanel.some(a => a.userId === currentUser.id);

  // Counsellors see their own submitted requests; Management sees all requests across SV CRM
  const scopedApprovals = useMemo(() => {
    void dataTick;
    if (isManager) return allApprovals;
    return allApprovals.filter(r => r.requestedByUserId === currentUser.id);
  }, [allApprovals, currentUser.id, isManager, dataTick]);

  const metrics = useMemo(() => {
    const pending = scopedApprovals.filter(r => r.status === 'Pending Approval');
    const approved = scopedApprovals.filter(r => r.status === 'Approved');
    const rejected = scopedApprovals.filter(r => r.status === 'Rejected');
    const totalApprovedDiscount = approved.reduce((sum, r) => sum + Number(r.discountAmountINR || 0), 0);
    return {
      pendingCount: pending.length,
      approvedCount: approved.length,
      rejectedCount: rejected.length,
      totalApprovedDiscount,
    };
  }, [scopedApprovals]);

  const filteredApprovals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return scopedApprovals.filter(req => {
      if (statusFilter !== 'All' && req.status !== statusFilter) return false;
      if (!q) return true;
      return (
        req.requestCode.toLowerCase().includes(q) ||
        req.leadName.toLowerCase().includes(q) ||
        req.courseName.toLowerCase().includes(q) ||
        req.requestedByName.toLowerCase().includes(q) ||
        req.justification.toLowerCase().includes(q)
      );
    });
  }, [scopedApprovals, statusFilter, searchTerm]);

  const handleDecision = async (requestId: string, requestCode: string, decision: 'Approved' | 'Rejected') => {
    const remarks = (remarksById[requestId] || '').trim();
    if (decision === 'Rejected' && remarks.length < 3) {
      showToast('Remarks Required', 'Please enter a brief rejection reason before rejecting.', 'warning');
      return;
    }

    setBusyId(requestId);
    try {
      const res = await decideLeadDiscountWorkflow(
        requestId,
        decision,
        remarks,
        currentUser,
        firebaseUser
      );
      if (!res.ok) {
        showToast(
          res.alreadyDecided ? 'Already Finalized' : 'Action Blocked',
          res.error || 'Unable to apply decision.',
          'warning'
        );
        refreshData();
        return;
      }

      showToast(
        `${requestCode} ${decision}`,
        `1-of-4 approval complete. ${res.emailDeliverySummary || ''}`,
        decision === 'Approved' ? 'success' : 'info'
      );
      setRemarksById(prev => {
        const copy = { ...prev };
        delete copy[requestId];
        return copy;
      });
      refreshData();
    } finally {
      setBusyId(null);
    }
  };

  const getStatusClasses = (status: DiscountApprovalStatus) => {
    if (status === 'Pending Approval') return 'bg-amber-50 text-amber-800 border-amber-200';
    if (status === 'Approved') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'Rejected') return 'bg-rose-50 text-rose-700 border-rose-200';
    return 'bg-slate-100 text-slate-600 border-slate-200';
  };

  return (
    <div className="p-4 max-w-[1440px] mx-auto space-y-4">
      {/* HEADER */}
      <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0B2545] text-white flex items-center justify-center shadow-xs shrink-0">
            <BadgePercent className="w-5 h-5 text-[#00A38C]" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">
              Managers Approval Queue — Lead Discount Approvals
            </h1>
            <p className="text-xs text-slate-500">
              All Lead discount requests route directly to the Managers Approval Queue. Any active Manager (Admin / Super Admin) can approve or reject.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const filename = exportObjectRecordsToExcel(
                'Discount Approvals',
                filteredApprovals,
                [
                  { key: 'requestCode', label: 'Request Code' },
                  { key: 'leadName', label: 'Lead Name' },
                  { key: 'courseName', label: 'Course' },
                  { key: 'standardFee', label: 'Standard Fee (INR)' },
                  { key: 'discountAmountINR', label: 'Discount (INR)' },
                  { key: 'discountPercent', label: 'Discount (%)' },
                  { key: 'netPayableFee', label: 'Net Payable (INR)' },
                  { key: 'status', label: 'Status' },
                  { key: 'requestedByName', label: 'Requested By' },
                  { key: 'decidedByName', label: 'Decided By' },
                  { key: 'requestedAt', label: 'Requested At' },
                ],
                'SV_CRM_Discount_Approvals'
              );
              showToast('Approvals Exported', `Downloaded ${filename} (${filteredApprovals.length} requests).`, 'success');
            }}
            className="px-3 py-1.5 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export Excel (.xlsx)</span>
          </button>

          {capabilities.canAccessSetup && onOpenSetup && (
            <button
              type="button"
              onClick={onOpenSetup}
              className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#1E5BC6]" />
              <span>Edit 4-Member Panel in Setup</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Pending Management Action
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-amber-700">
              {metrics.pendingCount}
            </span>
            <span className="text-[11px] text-slate-500">1-of-{activePanel.length} quorum</span>
          </div>
        </div>

        <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Approved Discounts
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {metrics.approvedCount}
            </span>
            <span className="text-[11px] text-slate-500">Conversion unlocked</span>
          </div>
        </div>

        <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Rejected Requests
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-rose-700">
              {metrics.rejectedCount}
            </span>
            <span className="text-[11px] text-slate-500">Standard fee retained</span>
          </div>
        </div>

        <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total Approved Discount
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatINR(metrics.totalApprovedDiscount)}
            </span>
            <span className="text-[11px] text-slate-500">INR granted</span>
          </div>
        </div>
      </div>

      {/* 4-MEMBER MANAGEMENT PANEL ROSTER */}
      <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Users className="w-4 h-4 text-[#1E5BC6]" />
            <span>Managers Approval Queue Roster ({activePanel.length} Active Managers · Any 1 Approves)</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Lead conversion gate: {config.blockLeadConversionWhilePending ? 'Paused while Pending' : 'Advisory only'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3">
          {activePanel.map((seat, idx) => {
            const isCurrent = seat.userId === currentUser.id;
            return (
              <div
                key={seat.userId}
                className={`p-2.5 rounded border text-xs flex items-center justify-between gap-2 ${
                  isCurrent ? 'bg-blue-50/70 border-[#1E5BC6]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                    <span>{seat.name}</span>
                    {isCurrent && (
                      <span className="text-[10px] font-bold text-[#1E5BC6]">(You)</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{seat.role}</div>
                  <div className="text-[10px] font-mono text-slate-500 truncate">{seat.email}</div>
                </div>
                <span className="text-[10px] font-mono font-bold text-slate-400 shrink-0">
                  #{idx + 1}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* FILTER BAR & APPROVAL QUEUE */}
      <div className="bg-white border border-[#D8DDE6] rounded-lg shadow-xs overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['Pending Approval', 'Approved', 'Rejected', 'All'] as const).map(tab => {
              const count =
                tab === 'All'
                  ? scopedApprovals.length
                  : scopedApprovals.filter(r => r.status === tab).length;
              const active = statusFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 rounded font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1E5BC6] text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {tab} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search code, student, course..."
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded text-xs focus:ring-2 focus:ring-[#1E5BC6]"
            />
          </div>
        </div>

        {/* LIST */}
        {filteredApprovals.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 space-y-1">
            <p className="font-bold text-slate-700">No discount requests in this view</p>
            <p>
              {statusFilter === 'Pending Approval'
                ? 'All Lead discount requests have been decided.'
                : 'Open any unconverted Lead to submit a new student discount request.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredApprovals.map(req => {
              const canAct =
                req.status === 'Pending Approval' &&
                canUserDecideDiscountApproval(currentUser, req, config);
              const relatedEmails = emailLogs.filter(e => e.approvalRequestId === req.id);
              const latestEmail = relatedEmails[0];

              return (
                <div
                  key={req.id}
                  data-testid={`approval-row-${req.requestCode}`}
                  className="p-4 hover:bg-slate-50/50 transition-colors space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-600">{req.requestCode}</span>
                        <button
                          type="button"
                          onClick={() => onOpenLead(req.leadId)}
                          className="font-bold text-sm text-[#1E5BC6] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{req.leadName}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${getStatusClasses(req.status)}`}>
                          {req.status}
                        </span>
                      </div>
                      <p className="text-slate-600">
                        <span className="font-semibold text-slate-800">{req.courseName}</span> · Requested by{' '}
                        <span className="font-semibold text-slate-800">{req.requestedByName}</span> on{' '}
                        <span className="font-mono">{req.requestedAt}</span>
                      </p>
                    </div>

                    {/* FEE BREAKDOWN TABLET */}
                    <div className="flex flex-wrap items-center gap-3 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 font-mono tabular-nums">
                      <div>
                        <div className="text-[10px] font-sans uppercase text-slate-400 font-semibold">Standard</div>
                        <div className="font-bold text-slate-800">{formatINR(req.standardFee)}</div>
                      </div>
                      <div className="text-slate-300">→</div>
                      <div>
                        <div className="text-[10px] font-sans uppercase text-amber-700 font-semibold">Discount</div>
                        <div className="font-bold text-amber-800">
                          −{formatINR(req.discountAmountINR)} ({req.discountPercent}%)
                        </div>
                      </div>
                      <div className="text-slate-300">→</div>
                      <div>
                        <div className="text-[10px] font-sans uppercase text-emerald-700 font-semibold">Net Fee</div>
                        <div className="font-bold text-emerald-700">{formatINR(req.netPayableFee)}</div>
                      </div>
                    </div>
                  </div>

                  {/* JUSTIFICATION & EMAIL TRAIL */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700 bg-white border border-slate-100 rounded px-3 py-2">
                    <p>
                      <strong className="text-slate-900">Justification:</strong> {req.justification}
                    </p>
                    {latestEmail && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 shrink-0">
                        <Mail className="w-3.5 h-3.5 text-[#1E5BC6]" />
                        <span>
                          Gmail Alert: <strong>{latestEmail.status}</strong> ({latestEmail.providerMode})
                        </span>
                      </span>
                    )}
                  </div>

                  {/* DECISION FOOTER */}
                  {canAct ? (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={remarksById[req.id] || ''}
                        onChange={e =>
                          setRemarksById(prev => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Management remarks (optional for Approve, required for Reject)..."
                        className="flex-1 p-2 bg-white border border-slate-300 rounded text-xs focus:ring-2 focus:ring-[#1E5BC6]"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleDecision(req.id, req.requestCode, 'Rejected')}
                          className="px-3 py-1.5 border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleDecision(req.id, req.requestCode, 'Approved')}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded shadow-2xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve (1-of-{req.approverNames.length})</span>
                        </button>
                      </div>
                    </div>
                  ) : req.status !== 'Pending Approval' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-1">
                      <div className="flex items-center gap-1.5">
                        {req.status === 'Approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-rose-600" />
                        )}
                        <span>
                          <strong>{req.status}</strong> by <strong>{req.decidedByName || 'Management'}</strong>
                          {req.decidedAt ? ` on ${req.decidedAt}` : ''}
                        </span>
                      </div>
                      {req.decisionRemarks && (
                        <span className="italic text-slate-500">“{req.decisionRemarks}”</span>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-800 pt-1">
                      <Clock className="w-3.5 h-3.5" />
                      <span>
                        Awaiting decision from any 1 of: {req.approverNames.join(', ')}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
