/**
 * SV CRM - Setup Console: Referral Reward Rules & Payout Approval Queue
 * Configures incentive slabs by Referrer Type and allows 1-click Approval / Payout of pending Referrals.
 */

import React, { useState } from 'react';
import {
  Award,
  Plus,
  Trash2,
  CheckCircle2,
  IndianRupee,
  Clock,
  Check,
} from 'lucide-react';
import { ReferrerType, ReferralRewardRule } from '../../types/crm';
import { repository } from '../../data/dataLayer';
import { useCRM } from '../../context/CRMContext';
import { formatINR, formatDate } from '../../utils/formatters';

const REFERRER_TYPES: ReferrerType[] = [
  'Alumni',
  'Student',
  'Staff',
  'Partner',
];

export const ReferralRewardRulesPanel: React.FC = () => {
  const { currentUser, showToast, refreshData, dataTick } = useCRM();

  const rules = repository.getReferralRewardRules();
  const referrals = repository.getReferrals();

  const [isAddingRule, setIsAddingRule] = useState(false);
  const [newReferrerType, setNewReferrerType] = useState<ReferrerType>('Alumni');
  const [newRewardType, setNewRewardType] = useState<'Fixed INR' | 'Percentage'>('Fixed INR');
  const [newRewardValue, setNewRewardValue] = useState<number>(5000);
  const [newMinFee, setNewMinFee] = useState<number>(75000);
  const [newPayoutMethod, setNewPayoutMethod] = useState<'UPI' | 'Bank Transfer'>('UPI');
  const [newAutoApprove, setNewAutoApprove] = useState<boolean>(true);
  const [newNotes, setNewNotes] = useState<string>('');

  const pendingAmount = referrals
    .filter(r => r.Status__c === 'Pending')
    .reduce((sum, r) => sum + (Number(r.Reward_Amount__c) || 0), 0);
  const approvedAmount = referrals
    .filter(r => r.Status__c === 'Approved')
    .reduce((sum, r) => sum + (Number(r.Reward_Amount__c) || 0), 0);
  const paidAmount = referrals
    .filter(r => r.Status__c === 'Paid')
    .reduce((sum, r) => sum + (Number(r.Reward_Amount__c) || 0), 0);

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (newRewardValue <= 0) {
      showToast('Validation Error', 'Reward value must be greater than zero.', 'error');
      return;
    }
    repository.addReferralRewardRule(
      {
        referrerType: newReferrerType,
        rewardType: newRewardType,
        rewardValue: Number(newRewardValue),
        minCourseFee: Number(newMinFee) || 0,
        autoApproveOnClosedWon: newAutoApprove,
        payoutMethod: newPayoutMethod,
        isActive: true,
        notes: newNotes.trim() || undefined,
      },
      currentUser
    );
    showToast('Reward Rule Saved', `Added referral slab for ${newReferrerType}.`, 'success');
    setIsAddingRule(false);
    setNewNotes('');
    refreshData();
  };

  const handleUpdateRuleField = (id: string, updates: Partial<ReferralRewardRule>) => {
    repository.updateReferralRewardRule(id, updates, currentUser);
    refreshData();
  };

  const handleDeleteRule = (id: string) => {
    repository.deleteReferralRewardRule(id, currentUser);
    showToast('Rule Deleted', 'Referral reward rule removed.', 'info');
    refreshData();
  };

  const handleTransitionReferral = (referralId: string, nextStatus: 'Approved' | 'Paid') => {
    const updated = repository.updateReferralStatus(referralId, nextStatus, currentUser);
    if (updated) {
      showToast(
        nextStatus === 'Approved' ? 'Referral Approved' : 'Payout Marked Paid',
        `${updated.Name} (${updated.ReferrerName__c}) moved to ${nextStatus}.`,
        'success'
      );
      refreshData();
    }
  };

  return (
    <div className="space-y-6 text-xs" data-tick={dataTick}>
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#00A38C]" />
            <h3 className="font-bold text-sm text-slate-900">
              Referral Reward Rules & Payout Approvals
            </h3>
          </div>
          <p className="text-slate-500 mt-0.5">
            Define automated incentive slabs by Referrer Type and process Pending/Approved payouts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddingRule(prev => !prev)}
          className="px-3.5 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isAddingRule ? 'Cancel New Rule' : 'Add Reward Rule'}</span>
        </button>
      </div>

      {/* PAYOUT SUMMARY METRICS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
          <span className="text-[11px] font-semibold text-slate-500">Pending Approval</span>
          <p className="text-lg font-extrabold font-mono tabular-nums text-amber-700 mt-1">
            {formatINR(pendingAmount)}
          </p>
          <span className="text-[11px] text-slate-500">
            {referrals.filter(r => r.Status__c === 'Pending').length} referral(s) awaiting review
          </span>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
          <span className="text-[11px] font-semibold text-slate-500">Approved (Ready to Pay)</span>
          <p className="text-lg font-extrabold font-mono tabular-nums text-[#1E5BC6] mt-1">
            {formatINR(approvedAmount)}
          </p>
          <span className="text-[11px] text-slate-500">
            {referrals.filter(r => r.Status__c === 'Approved').length} payout(s) queued for NEFT/UPI
          </span>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
          <span className="text-[11px] font-semibold text-slate-500">Total Disbursed (Paid)</span>
          <p className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
            {formatINR(paidAmount)}
          </p>
          <span className="text-[11px] text-slate-500">
            {referrals.filter(r => r.Status__c === 'Paid').length} completed disbursement(s)
          </span>
        </div>
      </div>

      {/* NEW RULE FORM */}
      {isAddingRule && (
        <form
          onSubmit={handleCreateRule}
          className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
        >
          <h4 className="font-bold text-slate-800">Create New Referral Incentive Slab</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Referrer Type</label>
              <select
                value={newReferrerType}
                onChange={e => setNewReferrerType(e.target.value as ReferrerType)}
                className="w-full p-2 bg-white border border-slate-300 rounded"
              >
                {REFERRER_TYPES.map(rt => (
                  <option key={rt} value={rt}>{rt}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reward Type</label>
              <select
                value={newRewardType}
                onChange={e => setNewRewardType(e.target.value as 'Fixed INR' | 'Percentage')}
                className="w-full p-2 bg-white border border-slate-300 rounded"
              >
                <option value="Fixed INR">Fixed INR (₹)</option>
                <option value="Percentage">Percentage of Course Fee (%)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {newRewardType === 'Fixed INR' ? 'Reward Amount (₹)' : 'Commission (%)'}
              </label>
              <input
                type="number"
                min={1}
                value={newRewardValue}
                onChange={e => setNewRewardValue(Number(e.target.value))}
                className="w-full p-2 bg-white border border-slate-300 rounded font-mono"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Min Course Fee (₹)</label>
              <input
                type="number"
                min={0}
                value={newMinFee}
                onChange={e => setNewMinFee(Number(e.target.value))}
                className="w-full p-2 bg-white border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Default Payout Method</label>
              <select
                value={newPayoutMethod}
                onChange={e => setNewPayoutMethod(e.target.value as 'UPI' | 'Bank Transfer')}
                className="w-full p-2 bg-white border border-slate-300 rounded"
              >
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer (NEFT/IMPS)</option>
              </select>
            </div>
            <label className="flex items-center gap-2 p-2 bg-white border border-slate-300 rounded cursor-pointer">
              <input
                type="checkbox"
                checked={newAutoApprove}
                onChange={e => setNewAutoApprove(e.target.checked)}
                className="rounded text-[#1E5BC6]"
              />
              <span className="font-semibold text-slate-700">Auto-approve on Closed Won</span>
            </label>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Policy Notes</label>
            <input
              type="text"
              value={newNotes}
              onChange={e => setNewNotes(e.target.value)}
              placeholder="e.g. Disbursed within 7 working days of fee receipt"
              className="w-full p-2 bg-white border border-slate-300 rounded"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAddingRule(false)}
              className="px-3.5 py-1.5 border border-slate-300 rounded font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 bg-[#00A38C] hover:bg-[#008f7a] text-white font-bold rounded"
            >
              Save Reward Rule
            </button>
          </div>
        </form>
      )}

      {/* REWARD RULES TABLE */}
      <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-800">
          Configured Referral Incentive Slabs ({rules.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/70 text-slate-600 border-b border-slate-200 text-[11px]">
                <th className="p-2.5 font-semibold">Referrer Type</th>
                <th className="p-2.5 font-semibold">Reward Slab</th>
                <th className="p-2.5 font-semibold text-right">Min Fee</th>
                <th className="p-2.5 font-semibold">Payout Mode</th>
                <th className="p-2.5 font-semibold">Auto-Approve</th>
                <th className="p-2.5 font-semibold">Active</th>
                <th className="p-2.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rules.map(rule => (
                <tr key={rule.id} className="hover:bg-slate-50">
                  <td className="p-2.5">
                    <span className="font-bold text-slate-900 block">{rule.referrerType}</span>
                    {rule.notes && <span className="text-[11px] text-slate-500">{rule.notes}</span>}
                  </td>
                  <td className="p-2.5 font-mono font-bold text-[#1E5BC6] tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        value={rule.rewardValue}
                        onChange={e =>
                          handleUpdateRuleField(rule.id, { rewardValue: Number(e.target.value) || 0 })
                        }
                        aria-label={`Reward value for ${rule.referrerType}`}
                        className="w-24 p-1 bg-white border border-slate-200 rounded text-xs font-mono text-slate-900"
                      />
                      <span className="text-slate-500 text-[11px]">
                        {rule.rewardType === 'Fixed INR' ? 'INR' : '% Fee'}
                      </span>
                    </div>
                  </td>
                  <td className="p-2.5 text-right font-mono tabular-nums text-slate-700">
                    {formatINR(rule.minCourseFee)}
                  </td>
                  <td className="p-2.5">
                    <select
                      value={rule.payoutMethod}
                      onChange={e =>
                        handleUpdateRuleField(rule.id, {
                          payoutMethod: e.target.value as 'UPI' | 'Bank Transfer',
                        })
                      }
                      aria-label={`Payout method for ${rule.referrerType}`}
                      className="p-1 bg-white border border-slate-200 rounded text-xs text-slate-700"
                    >
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                  </td>
                  <td className="p-2.5">
                    <input
                      type="checkbox"
                      checked={rule.autoApproveOnClosedWon}
                      onChange={e =>
                        handleUpdateRuleField(rule.id, { autoApproveOnClosedWon: e.target.checked })
                      }
                      aria-label={`Auto approve for ${rule.referrerType}`}
                      className="rounded text-[#1E5BC6] cursor-pointer"
                    />
                  </td>
                  <td className="p-2.5">
                    <input
                      type="checkbox"
                      checked={rule.isActive}
                      onChange={e => handleUpdateRuleField(rule.id, { isActive: e.target.checked })}
                      aria-label={`Active status for ${rule.referrerType}`}
                      className="rounded text-emerald-600 cursor-pointer"
                    />
                  </td>
                  <td className="p-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteRule(rule.id)}
                      title="Delete Rule"
                      aria-label={`Delete ${rule.referrerType} rule`}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* REFERRAL PAYOUT APPROVAL QUEUE */}
      <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <span className="font-bold text-slate-800">
            Referral Attribution & Payout Approval Queue ({referrals.length})
          </span>
          <span className="text-[11px] text-slate-500">
            Approve verified referrals or mark disbursements Paid
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/70 text-slate-600 border-b border-slate-200 text-[11px]">
                <th className="p-2.5 font-semibold">Ref #</th>
                <th className="p-2.5 font-semibold">Referrer</th>
                <th className="p-2.5 font-semibold">Candidate / Opportunity</th>
                <th className="p-2.5 font-semibold text-right">Reward (INR)</th>
                <th className="p-2.5 font-semibold">Status</th>
                <th className="p-2.5 font-semibold text-right">Workflow Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {referrals.map(ref => (
                <tr key={ref.id} className="hover:bg-slate-50">
                  <td className="p-2.5 font-mono font-bold text-slate-800">{ref.Name}</td>
                  <td className="p-2.5 font-semibold text-slate-900">{ref.ReferrerName__c}</td>
                  <td className="p-2.5 text-slate-600">
                    {ref.LeadName__c || ref.OpportunityName__c || '-'}
                    {ref.Course_Name__c && (
                      <span className="block text-[11px] text-slate-400">{ref.Course_Name__c}</span>
                    )}
                  </td>
                  <td className="p-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                    {formatINR(ref.Reward_Amount__c)}
                  </td>
                  <td className="p-2.5">
                    <span
                      className={`font-semibold text-[11px] inline-flex items-center gap-1 ${
                        ref.Status__c === 'Paid'
                          ? 'text-emerald-700'
                          : ref.Status__c === 'Approved'
                          ? 'text-[#1E5BC6]'
                          : 'text-amber-700'
                      }`}
                    >
                      {ref.Status__c === 'Paid' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : ref.Status__c === 'Approved' ? (
                        <IndianRupee className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {ref.Status__c}
                    </span>
                    {ref.Paid_Date__c && (
                      <span className="block text-[10px] text-slate-400">
                        Paid {formatDate(ref.Paid_Date__c)}
                      </span>
                    )}
                  </td>
                  <td className="p-2.5 text-right">
                    {ref.Status__c === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => handleTransitionReferral(ref.id, 'Approved')}
                        className="px-3 py-1 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded text-[11px]"
                      >
                        Approve Reward
                      </button>
                    )}
                    {ref.Status__c === 'Approved' && (
                      <button
                        type="button"
                        onClick={() => handleTransitionReferral(ref.id, 'Paid')}
                        className="px-3 py-1 bg-[#00A38C] hover:bg-[#008f7a] text-white font-bold rounded text-[11px]"
                      >
                        Mark Paid
                      </button>
                    )}
                    {ref.Status__c === 'Paid' && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                        <Check className="w-3.5 h-3.5" />
                        Settled
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
