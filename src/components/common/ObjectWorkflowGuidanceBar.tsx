/**
 * SV CRM - Universal Salesforce Object Workflow Guidance Bar
 * Renders stage SLA, guidance, key fields, active automations, and 1-click stage progression
 * across all 8 CRM objects (Lead, Opportunity, Account, Contact, Campaign, Referrer, Course, Task).
 */

import React from 'react';
import {
  Workflow,
  Clock,
  Sparkles,
  ArrowRightCircle,
  CheckCircle2,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import {
  getObjectWorkflowBlueprint,
  getObjectStageSpec,
  getNextRecommendedObjectStage,
} from '../../metadata/objectWorkflows';

interface ObjectWorkflowGuidanceBarProps {
  objectType: string;
  record: Record<string, any>;
  onAdvanceStage: (nextStage: string) => void;
  onConvertLead?: () => void;
  readOnly?: boolean;
}

export const ObjectWorkflowGuidanceBar: React.FC<ObjectWorkflowGuidanceBarProps> = ({
  objectType,
  record,
  onAdvanceStage,
  onConvertLead,
  readOnly = false,
}) => {
  const blueprint = getObjectWorkflowBlueprint(objectType);
  if (!blueprint) return null;

  const currentStageVal = String(record[blueprint.stageField] || blueprint.stages[0]?.stageValue || '');
  const stageSpec = getObjectStageSpec(objectType, currentStageVal);
  if (!stageSpec) return null;

  const nextStage = getNextRecommendedObjectStage(objectType, currentStageVal);
  const totalSteps = blueprint.stages.length;

  return (
    <div className="mx-4 bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1.5 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#1E5BC6]">
              <Workflow className="w-4 h-4" />
              <span>
                {blueprint.objectLabel} Flow Guidance · Step {stageSpec.stepOrder} of {totalSteps}
              </span>
            </span>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
              <Clock className="w-3 h-3 text-slate-500" />
              SLA / Target: {stageSpec.slaTarget}
            </span>

            {objectType === 'Lead' && record.Assignment_Rule_Applied__c && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#1E5BC6] text-[11px] font-semibold">
                <Sparkles className="w-3 h-3" />
                Rule: {record.Assignment_Rule_Applied__c}
              </span>
            )}

            {objectType === 'Opportunity' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#1E5BC6] text-[11px] font-semibold">
                Probability: {record.Probability ?? 20}% · Forecast: {record.ForecastCategoryName || 'Pipeline'}
              </span>
            )}

            {objectType === 'Campaign' && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                  record.IsActive
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {record.IsActive ? 'Active Campaign' : 'Inactive Campaign'}
              </span>
            )}
          </div>

          <p className="text-xs text-slate-700 leading-relaxed">{stageSpec.guidance}</p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-0.5">
            <span>
              <strong className="text-slate-700">Key Fields:</strong>{' '}
              {stageSpec.keyFields.join(' · ')}
            </span>
            <span>
              <strong className="text-slate-700">Automation:</strong>{' '}
              {stageSpec.automatedActions[0]}
            </span>
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-2">
          {readOnly ? (
            !stageSpec.isTerminal ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-800 rounded text-xs font-semibold">
                <Lock className="w-3.5 h-3.5" />
                <span>Read-Only</span>
              </span>
            ) : null
          ) : objectType === 'Lead' && currentStageVal === 'Demo Confirmed' && !record.IsConverted && onConvertLead ? (
            <button
              type="button"
              onClick={onConvertLead}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Student Joined Demo → Convert Lead</span>
            </button>
          ) : objectType === 'Lead' && currentStageVal === 'Counselling In Progress' && !record.IsConverted ? (
            <div className="flex flex-wrap items-center gap-2">
              {nextStage && (
                <button
                  type="button"
                  onClick={() => onAdvanceStage(nextStage)}
                  className="px-3.5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white text-xs font-bold rounded shadow-xs flex items-center gap-1.5 transition-colors"
                >
                  <ArrowRightCircle className="w-4 h-4" />
                  <span>Advance to {nextStage}</span>
                </button>
              )}
              {onConvertLead && (
                <button
                  type="button"
                  onClick={onConvertLead}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-xs flex items-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Convert Lead</span>
                </button>
              )}
            </div>
          ) : objectType === 'Lead' && nextStage === 'Converted' && !onConvertLead ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 border border-slate-200 text-slate-600 rounded text-xs font-semibold">
              <Lock className="w-3.5 h-3.5" />
              <span>Lead Conversion: Counsellor / Admin Only</span>
            </span>
          ) : nextStage && !stageSpec.isTerminal ? (
            <button
              type="button"
              onClick={() => onAdvanceStage(nextStage)}
              className="px-3.5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white text-xs font-bold rounded shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <ArrowRightCircle className="w-4 h-4" />
              <span>Advance to {nextStage}</span>
            </button>
          ) : null}

          {stageSpec.isTerminal && stageSpec.isWon && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded text-xs font-bold">
              <CheckCircle2 className="w-4 h-4" />
              <span>{stageSpec.label}</span>
            </span>
          )}

          {stageSpec.isTerminal && stageSpec.isLost && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 border border-rose-200 text-rose-700 rounded text-xs font-bold">
              <AlertTriangle className="w-4 h-4" />
              <span>
                {stageSpec.label}
                {record.Unqualified_Reason__c || record.Loss_Reason__c
                  ? ` · ${record.Unqualified_Reason__c || record.Loss_Reason__c}`
                  : ''}
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
