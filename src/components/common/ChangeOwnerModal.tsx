/**
 * SV CRM - Change Owner Modal (Salesforce-style Owner Assignment & Lead Rule Re-evaluation)
 */

import React, { useState } from 'react';
import { UserCheck, X, Sparkles } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';

interface ChangeOwnerModalProps {
  objectType: string;
  record: any;
  onClose: () => void;
  onSuccess: () => void;
}

export const ChangeOwnerModal: React.FC<ChangeOwnerModalProps> = ({
  objectType,
  record,
  onClose,
  onSuccess,
}) => {
  const { currentUser, showToast, refreshData } = useCRM();

  const eligibleUsers = repository
    .getUsers()
    .filter(u => (u.IsActive ?? u.active ?? true) && !u.IsFrozen);

  const [assignmentMode, setAssignmentMode] = useState<'manual' | 'auto'>('manual');
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>(
    record.OwnerId || eligibleUsers[0]?.id || currentUser.id
  );

  const previewMatch =
    objectType === 'Lead' ? repository.previewLeadAssignment(record) : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = assignmentMode === 'auto' && objectType === 'Lead' ? 'AUTO_RULE' : selectedOwnerId;
    const res = repository.assignRecordOwner(objectType, record.id, target, currentUser);
    if (!res) {
      showToast('Assignment Error', 'Could not update record owner.', 'error');
      return;
    }

    showToast(
      'Owner Updated',
      res.ruleName
        ? `Assigned to ${res.ownerName} via "${res.ruleName}".`
        : `${objectType} owner changed to ${res.ownerName}.`,
      'success'
    );
    refreshData();
    onSuccess();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Change Record Owner"
    >
      <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
        <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <UserCheck className="w-4 h-4 text-[#00A38C]" />
            <span>Change {objectType} Owner</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Change Owner Modal"
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <p className="text-[11px] font-semibold uppercase text-slate-400">Record</p>
            <p className="font-bold text-slate-900 mt-0.5">
              {record.Name || record.Subject || record.id}
            </p>
            <p className="text-slate-500 mt-0.5">
              Current Owner: <strong className="text-slate-700">{record.OwnerName || 'Unassigned'}</strong>
            </p>
          </div>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
              <input
                type="radio"
                name="ownerAssignMode"
                checked={assignmentMode === 'manual'}
                onChange={() => setAssignmentMode('manual')}
                className="text-[#1E5BC6]"
              />
              <span>Assign to Specific Active User</span>
            </label>

            {assignmentMode === 'manual' && (
              <div className="pl-5">
                <label htmlFor="change-owner-user-select" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Select New Owner
                </label>
                <select
                  id="change-owner-user-select"
                  value={selectedOwnerId}
                  onChange={e => setSelectedOwnerId(e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                >
                  {eligibleUsers.map(u => (
                    <option key={u.id} value={u.id}>
                      {u.Name || u.name} ({u.UserRoleName || u.role})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {objectType === 'Lead' && (
              <div className="pt-1 space-y-2">
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="radio"
                    name="ownerAssignMode"
                    checked={assignmentMode === 'auto'}
                    onChange={() => setAssignmentMode('auto')}
                    className="text-[#1E5BC6]"
                  />
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-[#1E5BC6]" />
                    Re-run Active Lead Assignment Rules
                  </span>
                </label>

                {assignmentMode === 'auto' && previewMatch && (
                  <div className="ml-5 p-2.5 bg-blue-50 border border-blue-200 rounded text-[11px] text-slate-700 space-y-0.5">
                    <p>
                      <strong>Matched Rule:</strong> {previewMatch.matchedRuleName}
                    </p>
                    <p>
                      <strong>Will Assign To:</strong> {previewMatch.ownerName}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 border border-slate-300 text-slate-700 font-semibold rounded hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs"
            >
              Save Owner
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
