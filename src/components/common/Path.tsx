/**
 * SV CRM - Path Component (Chevron Stage Progress Bar)
 * Inspired by enterprise CRM path design, allowing single-click stage advancement and closed won/lost dialogs.
 */

import React, { useState, useEffect } from 'react';
import { Check, ChevronRight, AlertCircle, X, Lock } from 'lucide-react';

interface PathProps {
  stages: string[];
  currentStage: string;
  onSelectStage: (newStage: string, lostReason?: string) => void;
  readOnly?: boolean;
}

export const Path: React.FC<PathProps> = ({ stages, currentStage, onSelectStage, readOnly = false }) => {
  const [selectedStage, setSelectedStage] = useState<string>(currentStage);
  const [isLostModalOpen, setIsLostModalOpen] = useState(false);
  const [lostReason, setLostReason] = useState('High Fee');

  useEffect(() => {
    setSelectedStage(currentStage);
  }, [currentStage]);

  const currentIndex = stages.indexOf(currentStage);
  const isLostStage = (stage: string) =>
    stage === 'Lost' ||
    stage === 'Closed Lost' ||
    stage === 'Not Converted' ||
    stage === 'Aborted';
  const isWonStage = (stage: string) =>
    stage === 'Closed Won' ||
    stage === 'Enrolled' ||
    stage === 'Converted' ||
    stage === 'Completed';
  const isOnHoldStage = (stage: string) =>
    stage === 'On Hold' || stage === 'On Hold / Next Batch';

  const handleMarkComplete = () => {
    if (isLostStage(selectedStage)) {
      setIsLostModalOpen(true);
    } else {
      onSelectStage(selectedStage);
    }
  };

  const handleSaveLost = () => {
    onSelectStage(selectedStage, lostReason);
    setIsLostModalOpen(false);
  };

  return (
    <div className="bg-white border-b border-[#D8DDE6] p-3 shadow-xs">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* CHEVRON STAGES BAR */}
        <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-3 lg:flex lg:items-center gap-1 lg:gap-0 select-none py-1">
          {stages.map((stage, idx) => {
            const isCompleted = !isLostStage(currentStage) && !isOnHoldStage(currentStage) && idx < currentIndex;
            const isCurrent = idx === currentIndex;
            const isSelected = stage === selectedStage;

            let bgClass = 'bg-slate-100 text-slate-600 hover:bg-slate-200';
            if (isCompleted) bgClass = 'bg-emerald-600 text-white font-bold';
            else if (isCurrent && isLostStage(stage)) bgClass = 'bg-rose-600 text-white font-bold ring-2 ring-rose-300';
            else if (isCurrent && isOnHoldStage(stage)) bgClass = 'bg-amber-600 text-white font-bold ring-2 ring-amber-300';
            else if (isCurrent && isWonStage(stage)) bgClass = 'bg-emerald-700 text-white font-bold ring-2 ring-emerald-300';
            else if (isCurrent) bgClass = 'bg-[#1E5BC6] text-white font-bold ring-2 ring-blue-300';
            else if (isSelected) bgClass = 'bg-blue-100 text-[#1E5BC6] font-bold border border-[#1E5BC6]';

            return (
              <button
                key={stage}
                type="button"
                disabled={readOnly}
                title={stage}
                onClick={() => {
                  if (!readOnly) setSelectedStage(stage);
                }}
                className={`min-w-0 lg:flex-1 h-9 px-2.5 text-xs font-semibold flex items-center justify-center gap-1 rounded lg:rounded-none ${
                  readOnly ? 'cursor-default' : 'cursor-pointer'
                } transition-all relative ${bgClass} ${
                  idx === 0 ? 'lg:rounded-l-md' : ''
                } ${idx === stages.length - 1 ? 'lg:rounded-r-md' : ''}`}
                style={{
                  clipPath:
                    stages.length > 1
                      ? idx === 0
                        ? 'polygon(0% 0%, 93% 0%, 100% 50%, 93% 100%, 0% 100%)'
                        : idx === stages.length - 1
                        ? 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 7% 50%)'
                        : 'polygon(0% 0%, 93% 0%, 100% 50%, 93% 100%, 0% 100%, 7% 50%)'
                      : undefined
                }}
              >
                {isCompleted || (isCurrent && isWonStage(stage)) ? (
                  <Check className="w-3.5 h-3.5 shrink-0 text-white" />
                ) : null}
                <span className="truncate">{stage}</span>
              </button>
            );
          })}
        </div>

        {/* ACTION BUTTON */}
        <div className="shrink-0">
          {readOnly ? (
            <div className="px-3.5 py-2 bg-amber-50 border border-amber-200 text-amber-800 font-semibold text-xs rounded flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>Read-Only Stage View</span>
            </div>
          ) : (
            <button
              onClick={handleMarkComplete}
              disabled={selectedStage === currentStage && !isLostStage(currentStage)}
              className={`px-4 py-2 font-bold text-xs rounded transition-transform active:scale-95 shadow-xs flex items-center gap-1.5 ${
                selectedStage === currentStage && !isLostStage(currentStage)
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  : isLostStage(selectedStage) || selectedStage === 'Unqualified'
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : isOnHoldStage(selectedStage)
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>Mark {selectedStage} as Complete</span>
            </button>
          )}
        </div>
      </div>

      {/* CLOSED LOST REASON DIALOG */}
      {isLostModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-sm w-full p-4 border border-slate-200">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                <span>Specify Lost / Unqualified Reason</span>
              </h3>
              <button onClick={() => setIsLostModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-4 space-y-3 text-xs">
              <label className="block font-semibold text-slate-700">Reason for Lost Status *</label>
              <select
                value={lostReason}
                onChange={e => setLostReason(e.target.value)}
                className="w-full p-2 bg-slate-50 border border-slate-300 rounded focus:ring-2 focus:ring-[#1E5BC6]"
              >
                <option value="High Fee">High Fee / Out of Budget</option>
                <option value="Joined Competitor">Joined Competitor Training Institute</option>
                <option value="Location Preference">Location Preference (Distance)</option>
                <option value="Course Schedule Clash">Course Schedule Clash / Timings</option>
                <option value="Financial Constraint">Financial Constraint / Loan Rejected</option>
                <option value="Not Interested">Not Interested / Changed Mind</option>
                <option value="Deferred to Next Batch">Deferred to Next Batch</option>
                <option value="Unresponsive / No Show">Unresponsive / No Show</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                onClick={() => setIsLostModalOpen(false)}
                className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveLost}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded shadow-xs"
              >
                Save & Close Lost
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
