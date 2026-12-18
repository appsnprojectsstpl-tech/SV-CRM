/**
 * SV CRM - Setup Panel: Lead Discount Approval Rules (4-Member Management Panel)
 * Configures the 4 Management seats (default: all 4 Super Admins & Admins) where
 * any 1 of 4 approving immediately completes the Lead-stage discount approval.
 */

import React, { useEffect, useState } from 'react';
import { BadgePercent, Users, Save, RotateCcw, ShieldCheck } from 'lucide-react';
import { DiscountApprovalConfig, ManagementApproverSeat } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { createDefaultDiscountApprovalConfig } from '../../utils/discountApprovalEngine';

export const DiscountApprovalRulesPanel: React.FC = () => {
  const { currentUser, showToast, refreshData, dataTick } = useCRM();

  const users = repository.getUsers().filter(u => u.IsActive && !u.IsFrozen);
  const [form, setForm] = useState<DiscountApprovalConfig>(() =>
    repository.getDiscountApprovalConfig()
  );

  useEffect(() => {
    setForm(repository.getDiscountApprovalConfig());
  }, [dataTick]);

  // Ensure exactly 4 editable seats in UI
  const seats: ManagementApproverSeat[] = Array.from({ length: 4 }, (_, idx) => {
    return (
      form.approvers[idx] || {
        userId: '',
        name: '',
        role: 'Admin',
        email: '',
        isActive: false,
      }
    );
  });

  const updateSeat = (index: number, patch: Partial<ManagementApproverSeat>) => {
    const nextSeats = seats.map((s, idx) => (idx === index ? { ...s, ...patch } : s));
    setForm({ ...form, approvers: nextSeats });
  };

  const handleSelectUser = (index: number, userId: string) => {
    if (!userId) {
      updateSeat(index, { userId: '', name: '', role: 'Admin', email: '', isActive: false });
      return;
    }
    const matched = users.find(u => u.id === userId);
    if (!matched) return;
    updateSeat(index, {
      userId: matched.id,
      name: matched.Name || matched.name,
      role: matched.UserRoleName || matched.role || 'Admin',
      email: matched.Email || matched.email || '',
      isActive: true,
    });
  };

  const handleResetDefaultPanel = () => {
    const defaults = createDefaultDiscountApprovalConfig(repository.getUsers());
    setForm({
      ...form,
      approvers: defaults.approvers,
    });
    showToast('Default 4-Member Panel Loaded', 'Populated all 4 active Super Admins & Admins. Click Save to apply.', 'info');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedApprovers = seats.filter(s => s.userId && s.name);
    const activeCount = cleanedApprovers.filter(s => s.isActive).length;
    if (activeCount === 0) {
      showToast('Validation Error', 'At least 1 active Management approver is required.', 'error');
      return;
    }

    const uniqueIds = new Set(cleanedApprovers.map(s => s.userId));
    if (uniqueIds.size !== cleanedApprovers.length) {
      showToast('Duplicate Approver', 'Each of the 4 Management seats must be assigned to a different CRM user.', 'warning');
      return;
    }

    repository.updateDiscountApprovalConfig(
      {
        ...form,
        approvers: cleanedApprovers,
      },
      currentUser
    );
    showToast(
      'Discount Approval Rules Saved',
      `Updated 1-level approval panel (${activeCount} active Management approvers · any 1 approves).`,
      'success'
    );
    refreshData();
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <BadgePercent className="w-4 h-4 text-[#1E5BC6]" />
            <span>Lead Discount Approval Rules (1-Level · Any 1 of 4 Approves)</span>
          </h3>
          <p className="text-slate-500 mt-0.5">
            Whenever a Counsellor requests a student fee discount at the Lead stage, the Lead automatically enters Pending Approval and alerts all 4 Management approvers.
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetDefaultPanel}
          className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset to 4 Admins &amp; Super Admins</span>
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        {/* WORKFLOW POLICY */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#1E5BC6]" />
              <span>Approval Workflow &amp; Lead Conversion Gate</span>
            </span>
            <span className="px-2 py-0.5 rounded bg-blue-50 text-[#1E5BC6] border border-blue-200 font-bold text-[11px]">
              Quorum: Single-Level (Any 1 of 4)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <label className="flex items-start gap-2.5 bg-white border border-slate-200 rounded p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isEnabled}
                onChange={e => setForm({ ...form, isEnabled: e.target.checked })}
                className="mt-0.5 rounded text-[#1E5BC6]"
              />
              <div>
                <span className="font-semibold text-slate-900">Enable Lead Discount Approval Process</span>
                <p className="text-[11px] text-slate-500">
                  Shows the Request Student Discount card on all unconverted Lead pages.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 bg-white border border-slate-200 rounded p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.blockLeadConversionWhilePending}
                onChange={e =>
                  setForm({ ...form, blockLeadConversionWhilePending: e.target.checked })
                }
                className="mt-0.5 rounded text-[#1E5BC6]"
              />
              <div>
                <span className="font-semibold text-slate-900">
                  Pause Lead Conversion While Pending Approval
                </span>
                <p className="text-[11px] text-slate-500">
                  Blocks Lead conversion until any 1 of the 4 Management approvers approves or rejects.
                </p>
              </div>
            </label>
          </div>

          <div className="max-w-xs">
            <label className="block font-semibold text-slate-700 mb-1">
              Recommended Discount Guidance (%)
            </label>
            <input
              type="number"
              min={1}
              max={95}
              value={form.maxRecommendedDiscountPercent ?? 25}
              onChange={e =>
                setForm({
                  ...form,
                  maxRecommendedDiscountPercent: Number(e.target.value) || 25,
                })
              }
              className="w-full p-2 bg-white border border-slate-300 rounded font-mono text-xs"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Requests above this % display an advisory reminder to provide stronger justification.
            </p>
          </div>
        </div>

        {/* 4 MANAGEMENT APPROVER SEATS */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#1E5BC6]" />
              <span>4-Member Management Approval Panel</span>
            </div>
            <span className="text-[11px] text-slate-500">
              All 4 receive Gmail alerts · First decision completes the approval
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {seats.map((seat, idx) => (
              <div
                key={idx}
                className="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
              >
                <div className="md:col-span-1 font-mono font-bold text-slate-500">
                  Seat #{idx + 1}
                </div>

                <div className="md:col-span-4">
                  <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                    CRM Management User
                  </label>
                  <select
                    value={seat.userId}
                    onChange={e => handleSelectUser(idx, e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded text-xs"
                  >
                    <option value="">-- Unassigned Seat --</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.Name || u.name} ({u.UserRoleName || u.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-5">
                  <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                    Alert Gmail / Email Address
                  </label>
                  <input
                    type="email"
                    value={seat.email}
                    disabled={!seat.userId}
                    onChange={e => updateSeat(idx, { email: e.target.value })}
                    placeholder="manager@gmail.com"
                    className="w-full p-2 bg-white border border-slate-300 rounded text-xs font-mono disabled:bg-slate-100"
                  />
                </div>

                <div className="md:col-span-2 flex items-center justify-end">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(seat.isActive && seat.userId)}
                      disabled={!seat.userId}
                      onChange={e => updateSeat(idx, { isActive: e.target.checked })}
                      className="rounded text-[#1E5BC6]"
                    />
                    <span>Active</span>
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save 4-Member Approval Rules</span>
          </button>
        </div>
      </form>
    </div>
  );
};
