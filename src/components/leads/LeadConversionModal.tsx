/**
 * SV CRM - Lead Conversion Wizard Modal
 * Converts Lead to Contact, Account, and Opportunity with full attribution retention.
 */

import React, { useState } from 'react';
import { ArrowRightCircle, X, Users, Building2, Briefcase, Check, ShieldAlert, BadgePercent } from 'lucide-react';
import { Lead } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { resolveConvertedOpportunityOwner } from '../../metadata/accessControl';
import {
  checkLeadConversionDiscountGate,
  resolveLeadStandardCourseFee,
} from '../../utils/discountApprovalEngine';
import { formatINR } from '../../utils/formatters';

interface LeadConversionModalProps {
  lead: Lead;
  onClose: () => void;
  onSuccess: (newContactId: string, newOppId?: string) => void;
}

export const LeadConversionModal: React.FC<LeadConversionModalProps> = ({ lead, onClose, onSuccess }) => {
  const { currentUser, showToast } = useCRM();

  const accounts = repository.getAccounts();
  const oppHandoff = resolveConvertedOpportunityOwner(
    currentUser,
    repository.getUsers(),
    repository.getProfiles(),
    repository.getPermissionSets()
  );

  const courseInfo = resolveLeadStandardCourseFee(lead, repository.getCourses());
  const discountGate = checkLeadConversionDiscountGate(
    lead,
    repository.getDiscountApprovalsForLead(lead.id)
  );
  const isBlockedByPendingDiscount =
    repository.getDiscountApprovalConfig().blockLeadConversionWhilePending &&
    discountGate.blocked;
  const defaultOppAmount =
    discountGate.approvedNetFee ??
    (courseInfo.standardFee > 0 ? courseInfo.standardFee : 185000);

  const [accountOption, setAccountOption] = useState<'create_new' | 'existing' | 'none'>('create_new');
  const [existingAccountId, setExistingAccountId] = useState(accounts[0]?.id || '');
  const [newAccountName, setNewAccountName] = useState(`${lead.LastName} Family / Individual`);

  const [createOpportunity, setCreateOpportunity] = useState(true);
  const [oppName, setOppName] = useState(`${lead.FirstName} ${lead.LastName} - ${lead.CourseName__c || 'Enrolment'}`);
  const [amount, setAmount] = useState<number>(defaultOppAmount);
  const [closeDate, setCloseDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().substring(0, 10);
  });

  const handleConvert = (e: React.FormEvent) => {
    e.preventDefault();

    try {
      const res = repository.convertLead(
        lead.id,
        accountOption,
        existingAccountId,
        newAccountName,
        createOpportunity,
        oppName,
        amount,
        closeDate,
        currentUser
      );

      const handoffNote =
        res.opportunity && oppHandoff.handedOff
          ? ` Opportunity handed off to ${oppHandoff.ownerName} for stage closing.`
          : '';
      showToast(
        'Lead Converted Successfully!',
        `Converted ${lead.FirstName} ${lead.LastName} into Contact${res.opportunity ? ` & Opportunity (${oppName})` : ''}.${handoffNote}`,
        'success'
      );

      onSuccess(res.contact.id, res.opportunity?.id);
      onClose();
    } catch (err: any) {
      showToast('Conversion Error', err.message || 'Failed to convert lead', 'error');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
        <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-base">
            <ArrowRightCircle className="w-5 h-5 text-[#00A38C]" />
            <span>Convert Lead: {lead.FirstName} {lead.LastName}</span>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleConvert} className="p-6 space-y-4 text-xs">
          {isBlockedByPendingDiscount && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-md flex items-start gap-2.5 text-amber-900">
              <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Discount Pending Management Approval</p>
                <p className="mt-0.5">{discountGate.reason}</p>
              </div>
            </div>
          )}

          {!isBlockedByPendingDiscount && discountGate.approvedNetFee !== undefined && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-start gap-2.5 text-emerald-900">
              <BadgePercent className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">Management-Approved Discount Applied</p>
                <p className="font-mono text-[11px] tabular-nums">
                  Standard {formatINR(discountGate.standardFee || courseInfo.standardFee)} − Discount{' '}
                  {formatINR(discountGate.approvedDiscountAmount || 0)} ={' '}
                  <strong>Net Fee {formatINR(discountGate.approvedNetFee)}</strong>
                  {lead.Discount_Approved_By__c ? ` (Approved by ${lead.Discount_Approved_By__c})` : ''}
                </p>
              </div>
            </div>
          )}

          {/* CONTACT CREATION SUMMARY */}
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-md flex items-center gap-3">
            <Users className="w-6 h-6 text-[#1E5BC6] shrink-0" />
            <div>
              <p className="font-bold text-slate-900">New Contact Record</p>
              <p className="text-slate-600">{lead.FirstName} {lead.LastName} ({lead.Phone} · {lead.Email})</p>
            </div>
          </div>

          {/* ACCOUNT SELECTION */}
          <div className="space-y-2 border border-slate-200 p-3 rounded bg-slate-50">
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <Building2 className="w-4 h-4 text-purple-600" />
              <span>Account Association</span>
            </div>
            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="accOpt"
                  checked={accountOption === 'create_new'}
                  onChange={() => setAccountOption('create_new')}
                  className="text-[#1E5BC6]"
                />
                <span>Create New Account:</span>
              </label>
              {accountOption === 'create_new' && (
                <input
                  type="text"
                  value={newAccountName}
                  onChange={e => setNewAccountName(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded bg-white text-xs"
                />
              )}

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="accOpt"
                  checked={accountOption === 'existing'}
                  onChange={() => setAccountOption('existing')}
                  className="text-[#1E5BC6]"
                />
                <span>Attach to Existing Account:</span>
              </label>
              {accountOption === 'existing' && (
                <select
                  value={existingAccountId}
                  onChange={e => setExistingAccountId(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded bg-white text-xs"
                >
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>{a.Name} ({a.Account_Category__c || a.Type})</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* OPPORTUNITY CREATION */}
          <div className="space-y-3 border border-slate-200 p-3 rounded bg-slate-50">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-slate-800">
                <Briefcase className="w-4 h-4 text-amber-600" />
                <span>Create New Opportunity</span>
              </div>
              <input
                type="checkbox"
                checked={createOpportunity}
                onChange={e => setCreateOpportunity(e.target.checked)}
                className="rounded text-[#1E5BC6] w-4 h-4"
              />
            </div>

            {createOpportunity && (
              <div className="space-y-3 pt-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Opportunity Name *</label>
                  <input
                    type="text"
                    value={oppName}
                    onChange={e => setOppName(e.target.value)}
                    className="w-full p-2 bg-white border border-slate-300 rounded text-xs"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Amount (INR) *</label>
                    <input
                      type="number"
                      value={amount}
                      onChange={e => setAmount(Number(e.target.value))}
                      className="w-full p-2 bg-white border border-slate-300 rounded text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Close Date *</label>
                    <input
                      type="date"
                      value={closeDate}
                      onChange={e => setCloseDate(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded text-xs"
                      required
                    />
                  </div>
                </div>
                {oppHandoff.handedOff && (
                  <p className="text-[11px] bg-amber-50 border border-amber-200 text-amber-800 rounded px-2.5 py-1.5 font-medium">
                    Stage Closing Handoff: Opportunity owner will be auto-assigned to{' '}
                    <span className="font-bold">{oppHandoff.ownerName}</span> (Admin — Batch Closing) with Lead & Contact attribution preserved.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* ACTION BUTTONS */}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 border border-slate-300 text-slate-700 font-semibold rounded"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBlockedByPendingDiscount}
              className="px-5 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold rounded shadow-xs"
            >
              Convert Lead Now
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
