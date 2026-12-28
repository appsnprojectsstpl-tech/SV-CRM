/**
 * SV CRM - Pipeline & Status Kanban View Component
 * Grouped by Stage / Status with card previews, column totals in INR & quick stage transition.
 */

import React from 'react';
import { ArrowRight, DollarSign, Calendar, User, ChevronRight, Phone } from 'lucide-react';
import { formatINR, formatCompactINR, formatDate } from '../../utils/formatters';
import { getNextRecommendedObjectStage, getObjectWorkflowBlueprint } from '../../metadata/objectWorkflows';

interface KanbanViewProps {
  objectType: string;
  stages: string[];
  data: any[];
  onCardClick: (record: any) => void;
  onMoveStage: (recordId: string, newStage: string) => void;
  isReadOnly?: boolean;
}

export const KanbanView: React.FC<KanbanViewProps> = ({
  objectType,
  stages,
  data,
  onCardClick,
  onMoveStage,
  isReadOnly = false,
}) => {
  const getStageFieldName = () =>
    getObjectWorkflowBlueprint(objectType)?.stageField ||
    (objectType === 'Opportunity' ? 'StageName' : 'Status');

  const gridColumnsClass =
    stages.length <= 3
      ? 'grid-cols-1 md:grid-cols-3'
      : stages.length === 4
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
      : stages.length === 5
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

  return (
    <div className="bg-slate-100 p-4 rounded-lg min-h-[calc(100vh-250px)]">
      <div className={`grid ${gridColumnsClass} gap-3 items-start`}>
        {stages.map((stage) => {
          const fieldName = getStageFieldName();
          const columnItems = data.filter((item) => item[fieldName] === stage);

          // Calculate column totals
          const totalFeeSum = columnItems.reduce((acc, item) => {
            return acc + (item.Amount ?? 0);
          }, 0);

          return (
            <div
              key={stage}
              className="min-w-0 bg-slate-200/70 rounded-lg flex flex-col max-h-[calc(100vh-270px)] border border-slate-300/80 shadow-xs"
            >
              {/* COLUMN HEADER */}
              <div className="p-3 bg-white border-b border-slate-300 rounded-t-lg flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider truncate">
                    {stage}
                  </h3>
                  <span className="text-xs font-extrabold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                    {columnItems.length}
                  </span>
                </div>

                {/* Column sum in INR */}
                {objectType === 'Opportunity' && (
                  <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                    <span>Column Value:</span>
                    <span className="font-mono font-bold text-[#1E5BC6]">{formatCompactINR(totalFeeSum)}</span>
                  </div>
                )}
              </div>

              {/* COLUMN CARDS CONTAINER */}
              <div className="p-2 space-y-2.5 overflow-y-auto flex-1">
                {columnItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400 border-2 border-dashed border-slate-300 rounded-md">
                    No records in this stage
                  </div>
                ) : (
                  columnItems.map((item) => {
                    const title = item.Name || `${item.FirstName || ''} ${item.LastName || ''}`.trim();
                    const subtitle = item.CourseName__c || item.AccountName || item.Company || '-';
                    const fee = item.Amount;
                    const closeDate = item.CloseDate;
                    const ownerName = item.OwnerName || 'Unassigned';
                    const rating = item.Rating;
                    const phone = item.Phone;

                    return (
                      <div
                        key={item.id}
                        onClick={() => onCardClick(item)}
                        className="bg-white p-3 rounded-md border border-slate-200 hover:border-[#1E5BC6] shadow-xs hover:shadow-md transition-all cursor-pointer group"
                      >
                        {/* Title & Rating / Probability */}
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-slate-900 text-xs group-hover:text-[#1E5BC6] transition-colors leading-tight line-clamp-2">
                            {title}
                          </h4>
                          {rating ? (
                            <span
                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0 ${
                                rating === 'Hot'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : rating === 'Warm'
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {rating}
                            </span>
                          ) : item.Probability !== undefined ? (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-[#1E5BC6] border border-blue-200 shrink-0">
                              {item.Probability}%
                            </span>
                          ) : null}
                        </div>

                        {/* Course / Account Name */}
                        <p className="text-[11px] text-slate-600 mt-1 font-medium truncate">{subtitle}</p>

                        {/* Financials / Close Date */}
                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                          {fee !== undefined ? (
                            <span className="font-mono font-bold text-slate-900">{formatINR(fee)}</span>
                          ) : (
                            <span className="flex items-center gap-1 font-mono text-slate-600">
                              <Phone className="w-3 h-3 text-slate-400" />
                              {phone}
                            </span>
                          )}

                          {closeDate && (
                            <span className="flex items-center gap-1 text-slate-500">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              {formatDate(closeDate)}
                            </span>
                          )}
                        </div>

                        {/* Footer Owner & Quick Move Button */}
                        <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                          <div className="flex items-center gap-1">
                            <User className="w-3 h-3 text-slate-400" />
                            <span className="truncate max-w-[110px]">{ownerName}</span>
                          </div>

                          {/* Move to next stage button */}
                          <div className="flex items-center gap-1">
                            {isReadOnly ? (
                              <span className="text-[10px] font-medium text-slate-400">View only</span>
                            ) : (() => {
                              const nextStage = getNextRecommendedObjectStage(objectType, stage);
                              if (!nextStage) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onMoveStage(item.id, nextStage);
                                  }}
                                  title={`Advance to ${nextStage}`}
                                  aria-label={`Advance to ${nextStage}`}
                                  className="p-1 rounded bg-slate-100 hover:bg-[#1E5BC6] text-slate-600 hover:text-white transition-colors"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
