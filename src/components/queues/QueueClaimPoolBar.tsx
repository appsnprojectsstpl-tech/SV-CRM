/**
 * SV CRM - Queue Claim Pool & Live Counsellor Capacity Strip
 * Rendered above Leads list for Counsellors, Admins, and Super Admins (hidden from Sales Executive).
 */

import React from 'react';
import { Layers, Hand, AlertTriangle } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import {
  evaluateLeadSlaStatus,
  formatDurationCompact,
  getMemberOpenLeadLoad,
} from '../../metadata/allocationQueue';
import { Lead } from '../../types/crm';

interface QueueClaimPoolBarProps {
  onSelectLead: (leadId: string) => void;
}

export const QueueClaimPoolBar: React.FC<QueueClaimPoolBarProps> = ({ onSelectLead }) => {
  const { currentUser, capabilities, showToast, refreshData } = useCRM();

  // Strictly hidden from Sales Executive (who only sees standard Leads list)
  if (capabilities.roleCategory === 'Sales Executive') {
    return null;
  }

  const leads = repository.getLeads();
  const queues = repository.getAllocationQueues();
  const policy = repository.getSLAPolicy();

  const unclaimedLeads = leads.filter(
    l =>
      !l.IsConverted &&
      l.Status !== 'Converted' &&
      l.Status !== 'Not Converted' &&
      (l.Queue_Status__c === 'Queued - Unclaimed' || String(l.OwnerId).startsWith('queue-'))
  );

  const myOpenLoad = getMemberOpenLeadLoad(currentUser.id, leads);

  const relevantSlaAlerts = leads.filter(l => {
    if (l.IsConverted || l.Status === 'Converted' || l.Status === 'Not Converted') {
      return false;
    }
    if (!capabilities.canManageQueuesSLA && l.OwnerId !== currentUser.id) {
      return false;
    }
    const evalRes = evaluateLeadSlaStatus(l, policy, queues);
    return evalRes.breached || evalRes.atRisk;
  });

  if (unclaimedLeads.length === 0 && relevantSlaAlerts.length === 0 && capabilities.roleCategory !== 'Counsellor') {
    return null;
  }

  const handleClaim = (lead: Lead) => {
    const res = repository.claimLeadFromQueue(lead.id, currentUser);
    if (!res.success) {
      showToast('Claim Blocked', res.message, 'warning');
      return;
    }
    showToast('Lead Claimed from Queue', res.message, 'success');
    refreshData();
  };

  return (
    <div className="mx-4 bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <Layers className="w-4 h-4 text-[#1E5BC6]" />
          <span>Queue Claim Pool & Live SLA Monitor</span>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
          {capabilities.roleCategory === 'Counsellor' && (
            <span className="text-slate-700">
              My Active Load: <strong>{myOpenLoad} Leads</strong>
            </span>
          )}
          <span className="text-[#1E5BC6] font-semibold">
            {unclaimedLeads.length} Unclaimed in Pool
          </span>
          {relevantSlaAlerts.length > 0 && (
            <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" />
              {relevantSlaAlerts.length} SLA At-Risk / Breached
            </span>
          )}
        </div>
      </div>

      {unclaimedLeads.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {unclaimedLeads.map(lead => {
            const evalRes = evaluateLeadSlaStatus(lead, policy, queues);
            return (
              <div
                key={lead.id}
                className="p-2.5 rounded border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectLead(lead.id)}
                    className="font-bold text-[#1E5BC6] hover:underline truncate block text-left"
                  >
                    {lead.Name}
                  </button>
                  <p className="text-[11px] text-slate-600 truncate">
                    {lead.Training_Type__c || lead.CourseName__c} · {lead.City || 'India'}
                  </p>
                  <p className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                    {lead.Allocation_Queue_Name__c || 'Queue Pool'} ·{' '}
                    {evalRes.remainingMinutes >= 0
                      ? `${formatDurationCompact(evalRes.remainingMinutes)} left`
                      : `Overdue ${formatDurationCompact(evalRes.remainingMinutes)}`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleClaim(lead)}
                  className="px-3 py-1.5 bg-[#00A38C] hover:bg-[#008f7a] text-white font-bold rounded shrink-0 flex items-center gap-1 shadow-2xs"
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>Claim Lead</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
