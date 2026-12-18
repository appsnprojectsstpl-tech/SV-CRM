/**
 * SV CRM - Salesforce Lead Flow Path Guidance Bar
 * Displays active stage SLA, applied Lead Assignment Rule, key fields, and 1-click stage advancement.
 */

import React from 'react';
import {
  Workflow,
  Clock,
  Sparkles,
  ArrowRightCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { Lead } from '../../types/crm';
import { getLeadStageSpec, getNextRecommendedLeadStatus } from '../../metadata/leadFlow';

interface LeadFlowGuidanceBarProps {
  lead: Lead;
  onAdvanceStage: (nextStatus: string) => void;
  onConvertLead: () => void;
  onOpenLeadFlowSetup?: () => void;
}

export const LeadFlowGuidanceBar: React.FC<LeadFlowGuidanceBarProps> = ({
  lead,
  onAdvanceStage,
  onConvertLead,
}) => {
  const stageSpec = getLeadStageSpec(lead.Status);
  const nextStatus = getNextRecommendedLeadStatus(lead.Status);

  return (
    <div className="mx-4 bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1.5 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#1E5BC6]">
              <Workflow className="w-4 h-4" />
              <span>Lead Flow Guidance · Step {stageSpec.stepOrder} of 5</span>
            </span>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
              <Clock className="w-3 h-3 text-slate-500" />
              SLA: {stageSpec.slaTarget}
            </span>

            {lead.Assignment_Rule_Applied__c && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#1E5BC6] text-[11px] font-semibold">
                <Sparkles className="w-3 h-3" />
                Rule: {lead.Assignment_Rule_Applied__c}
              </span>
            )}
          </div>

          <p className="text-xs text-slate-700 leading-relaxed">
            {stageSpec.guidance}
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-0.5">
            <span>
              <strong className="text-slate-700">Key Fields:</strong>{' '}
              {stageSpec.keyFields.join(' · ')}
            </span>
            <span>
              <strong className="text-slate-700">Automations:</strong>{' '}
              {stageSpec.automatedActions[0]}
            </span>
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-2">
          {lead.Status === 'New Enquiry' && nextStatus && (
            <button
              type="button"
              onClick={() => onAdvanceStage(nextStatus)}
              className="px-3.5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white text-xs font-bold rounded shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <ArrowRightCircle className="w-4 h-4" />
              <span>Advance to {nextStatus}</span>
            </button>
          )}

          {(lead.Status === 'Counselling In Progress' || lead.Status === 'Demo Confirmed') && !lead.IsConverted && (
            <button
              type="button"
              onClick={onConvertLead}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Convert Lead Now</span>
            </button>
          )}

          {lead.Status === 'Converted' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded text-xs font-bold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Lead Converted</span>
            </span>
          )}

          {lead.Status === 'Not Converted' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 border border-rose-200 text-rose-700 rounded text-xs font-bold">
              <AlertTriangle className="w-4 h-4" />
              <span>Not Converted · {lead.Unqualified_Reason__c || 'Disqualified'}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
