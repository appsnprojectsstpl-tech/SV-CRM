/**
 * SV CRM - Shared Task Selection & Action Required Bar
 * Shown whenever one or more task checkboxes are ticked across Home, Record Activity Timeline, or Task Calendar.
 */

import React, { useState } from 'react';
import { CheckSquare, X } from 'lucide-react';
import { getAvailableTaskActions, TaskActionId } from '../../utils/taskActions';

interface TaskBulkActionBarProps {
  selectedCount: number;
  canDelete?: boolean;
  onApply: (actionId: TaskActionId) => void;
  onClear: () => void;
  compact?: boolean;
}

export const TaskBulkActionBar: React.FC<TaskBulkActionBarProps> = ({
  selectedCount,
  canDelete = false,
  onApply,
  onClear,
  compact = false,
}) => {
  const [selectedAction, setSelectedAction] = useState<TaskActionId | ''>('');

  if (selectedCount <= 0) return null;

  const actions = getAvailableTaskActions(canDelete);
  const statusActions = actions.filter(a => a.group === 'Status');
  const scheduleActions = actions.filter(a => a.group === 'Priority & Schedule');
  const dangerActions = actions.filter(a => a.group === 'Danger');

  const handleApply = () => {
    if (!selectedAction) return;
    onApply(selectedAction);
    setSelectedAction('');
  };

  const isDanger = selectedAction === 'delete_task';

  return (
    <div
      role="region"
      aria-label="Selected task actions"
      className={`bg-[#0B2545] text-white rounded-md flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs ${
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
      }`}
    >
      <div className="flex items-center gap-1.5 font-bold whitespace-nowrap">
        <CheckSquare className="w-3.5 h-3.5 text-[#00A38C] shrink-0" />
        <span>
          {selectedCount} {selectedCount === 1 ? 'task' : 'tasks'} selected
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <select
          aria-label="Select action required"
          value={selectedAction}
          onChange={e => setSelectedAction(e.target.value as TaskActionId | '')}
          className="bg-[#163359] border border-[#274773] text-white rounded px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00A38C]"
        >
          <option value="">Select action required...</option>
          <optgroup label="Update Status">
            {statusActions.map(opt => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Priority & Schedule">
            {scheduleActions.map(opt => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </optgroup>
          {dangerActions.length > 0 && (
            <optgroup label="Remove">
              {dangerActions.map(opt => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </optgroup>
          )}
        </select>

        <button
          type="button"
          disabled={!selectedAction}
          onClick={handleApply}
          className={`px-3 py-1 rounded font-bold text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            isDanger
              ? 'bg-rose-600 hover:bg-rose-700 text-white'
              : 'bg-[#00A38C] hover:bg-[#008f7a] text-white'
          }`}
        >
          Apply
        </button>

        <button
          type="button"
          onClick={() => {
            setSelectedAction('');
            onClear();
          }}
          aria-label="Clear task selection"
          title="Clear selection"
          className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
