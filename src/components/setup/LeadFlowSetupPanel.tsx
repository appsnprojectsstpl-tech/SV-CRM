/**
 * SV CRM - Setup Console: Default Lead Flow & Assignment Rules
 * Allows administrators to inspect the 4-stage Salesforce Lead lifecycle,
 * toggle workflow automations, reorder/edit Lead Assignment Rules, and test rule matching live.
 */

import React, { useState } from 'react';
import {
  Workflow,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  Play,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { DEFAULT_LEAD_STAGE_SPECS } from '../../metadata/leadFlow';
import { normalizeLeadTrainingType } from '../../metadata/salesforceMappings';
import { LeadAssignmentMatch, LeadFlowConfig, LeadRating } from '../../types/crm';

export const LeadFlowSetupPanel: React.FC = () => {
  const { currentUser, showToast, refreshData } = useCRM();

  const config = repository.getLeadFlowConfig();
  const users = repository.getUsers().filter(u => (u.IsActive ?? u.active ?? true) && !u.IsFrozen);
  const courses = repository.getCourses();
  const campaigns = repository.getCampaigns();

  // Simulator State
  const [simSource, setSimSource] = useState<string>('Facebook');
  const [simCampaignId, setSimCampaignId] = useState<string>(campaigns[0]?.id || 'cmp-1');
  const [simCity, setSimCity] = useState<string>('Mumbai');
  const [simCourse, setSimCourse] = useState<string>(courses[0]?.Name || 'PG Program in Data Analytics & AI');
  const [simRating, setSimRating] = useState<LeadRating>('Hot');
  const [simResult, setSimResult] = useState<LeadAssignmentMatch | null>(() => {
    const firstCourse = courses[0];
    return repository.previewLeadAssignment({
      Campaign__c: campaigns[0]?.id || 'cmp-1',
      CampaignName__c: campaigns[0]?.Name || '',
      Training_Type__c: normalizeLeadTrainingType(firstCourse?.Category__c),
      Channel_Source__c: 'Facebook',
      City: 'Mumbai',
      CourseName__c: firstCourse?.Name || '',
      Rating: 'Hot',
    });
  });

  const handleToggleConfigFlag = (key: keyof LeadFlowConfig) => {
    const nextVal = !config[key];
    repository.updateLeadFlowConfig({ [key]: nextVal } as Partial<LeadFlowConfig>, currentUser);
    showToast('Lead Flow Updated', `Updated setting "${String(key)}".`, 'info');
    refreshData();
  };

  const handleToggleRuleActive = (ruleId: string) => {
    const updated = config.assignmentRules.map(r =>
      r.id === ruleId ? { ...r, isActive: !r.isActive } : r
    );
    repository.updateLeadAssignmentRules(updated, currentUser);
    showToast('Assignment Rule Updated', 'Toggled rule active status.', 'info');
    refreshData();
  };

  const handleChangeRuleOwner = (ruleId: string, userId: string) => {
    const updated = config.assignmentRules.map(r =>
      r.id === ruleId ? { ...r, assignToUserId: userId } : r
    );
    repository.updateLeadAssignmentRules(updated, currentUser);
    showToast('Assignment Rule Updated', 'Updated target owner for assignment rule.', 'success');
    refreshData();
  };

  const handleMoveRule = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= config.assignmentRules.length) return;
    const copy = [...config.assignmentRules];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    repository.updateLeadAssignmentRules(copy, currentUser);
    showToast('Rule Priority Updated', `Moved "${moved.name}" to priority ${targetIndex + 1}.`, 'info');
    refreshData();
  };

  const handleResetDefaults = () => {
    repository.resetLeadFlowConfig(currentUser);
    showToast('Reset Complete', 'Restored Standard Salesforce Default Lead Flow & Assignment Rules.', 'success');
    refreshData();
  };

  const handleRunSimulator = (e: React.FormEvent) => {
    e.preventDefault();
    const matchedCourse = courses.find(c => c.Name === simCourse);
    const matchedCampaign = campaigns.find(c => c.id === simCampaignId);
    const match = repository.previewLeadAssignment({
      Campaign__c: matchedCampaign?.id,
      CampaignName__c: matchedCampaign?.Name,
      Training_Type__c: normalizeLeadTrainingType(matchedCourse?.Category__c),
      Channel_Source__c: simSource as any,
      LeadSource:
        simSource === 'Referral'
          ? 'Referral'
          : simSource === 'WhatsApp' || simSource === 'Facebook' || simSource === 'Instagram'
          ? 'WhatsApp / Social'
          : simSource === 'Walk-in'
          ? 'Phone / Walk-in'
          : 'Website / Digital',
      City: simCity,
      CourseName__c: simCourse,
      Rating: simRating,
    });
    setSimResult(match);
  };

  const toggleItems: { key: keyof LeadFlowConfig; label: string; desc: string }[] = [
    {
      key: 'autoAssignOnCreate',
      label: 'Run Assignment Rules on Lead Create',
      desc: 'Evaluate priority rules & active Counsellor Round-Robin on every new Lead.',
    },
    {
      key: 'autoCreateInitialTask',
      label: 'Auto-Create First-Touch Qualification Call Task',
      desc: 'Creates a Today Call Task & notifies the assigned owner when a Lead enters New Enquiry.',
    },
    {
      key: 'autoAdvanceOnActivity',
      label: 'Auto-Advance to Counselling In Progress on Call / WhatsApp',
      desc: 'Moves New Enquiry Leads to Counselling In Progress automatically when outreach is logged.',
    },
    {
      key: 'autoCreateCounsellingTaskOnWorking',
      label: 'Create Counselling Follow-Up Task (+2 Days)',
      desc: 'Automatically schedules "Schedule Counselling & Fee Walkthrough" upon reaching Counselling In Progress.',
    },
    {
      key: 'autoCloseOpenTasksOnClosedNotConverted',
      label: 'Auto-Close Open Tasks on Disqualification',
      desc: 'Closes remaining open tasks when Lead Status changes to Not Converted.',
    },
    {
      key: 'launchConvertModalOnClosedConverted',
      label: 'Launch Conversion Wizard on Converted',
      desc: 'Opens Salesforce Lead Conversion Modal when Converted is selected in Path or Kanban.',
    },
  ];

  const sortedRules = [...config.assignmentRules].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="space-y-6 text-xs">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Workflow className="w-5 h-5 text-[#1E5BC6]" />
            <h3 className="font-bold text-sm text-slate-900">{config.name}</h3>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                config.isActive
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {config.isActive ? 'ACTIVE' : 'INACTIVE'}
            </span>
          </div>
          <p className="text-slate-500 mt-0.5">
            Standard Salesforce Lead Status lifecycle, priority-ordered Assignment Rules, and automated task actions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleToggleConfigFlag('isActive')}
            className={`px-3 py-1.5 rounded font-semibold border ${
              config.isActive
                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-emerald-300 bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            {config.isActive ? 'Pause Lead Flow' : 'Activate Lead Flow'}
          </button>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3 py-1.5 rounded font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Default</span>
          </button>
        </div>
      </div>

      {/* 5-STAGE SALESFORCE LEAD LIFECYCLE */}
      <div className="space-y-2">
        <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
          Standard Salesforce Lead Status Flow (5 Stages)
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {DEFAULT_LEAD_STAGE_SPECS.map(stage => (
            <div
              key={stage.status}
              className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-slate-900">
                  {stage.stepOrder}. {stage.label}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                <Clock className="w-3 h-3 text-[#1E5BC6]" />
                <span>{stage.slaTarget}</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">{stage.guidance}</p>
              <ul className="space-y-1 pt-1 border-t border-slate-200 text-[11px] text-slate-700">
                {stage.automatedActions.map((act, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{act}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* WORKFLOW AUTOMATION TOGGLES */}
      <div className="space-y-2">
        <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
          Workflow Automation Rules
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {toggleItems.map(item => (
            <label
              key={String(item.key)}
              className="flex items-start gap-3 p-3 rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={Boolean(config[item.key])}
                onChange={() => handleToggleConfigFlag(item.key)}
                className="mt-0.5 rounded text-[#1E5BC6] w-4 h-4"
              />
              <div>
                <p className="font-bold text-slate-900">{item.label}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{item.desc}</p>
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* PRIORITY-ORDERED LEAD ASSIGNMENT RULES TABLE */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
            Active Lead Assignment Rule Entries (Evaluated Top-to-Bottom)
          </h4>
          <span className="text-[11px] text-slate-500">
            Allocation Cursor: <strong className="text-slate-800">{config.roundRobinCursor}</strong>
          </span>
        </div>

        <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-[11px] text-slate-700">
          <strong className="text-[#1E5BC6]">Current Mode:</strong> Dynamic 2-Queue Counsellor Allocation Engine (First Available Counsellor with a 15-minute grace window before auto-reassigning to the next available counsellor). Manage members &amp; SLA thresholds in the <strong>Queues &amp; SLA</strong> tab.
        </div>

        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-[11px] uppercase text-slate-600 border-b border-slate-200">
                <th className="p-2.5">Order</th>
                <th className="p-2.5">Active</th>
                <th className="p-2.5">Rule Entry</th>
                <th className="p-2.5">Criteria</th>
                <th className="p-2.5">Assign To</th>
                <th className="p-2.5">Task Priority</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedRules.map((rule, idx) => (
                <tr key={rule.id} className="hover:bg-slate-50">
                  <td className="p-2.5 whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <span className="font-mono font-bold text-slate-700 w-4">{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => handleMoveRule(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${rule.name} up`}
                        className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveRule(idx, 1)}
                        disabled={idx === sortedRules.length - 1}
                        aria-label={`Move ${rule.name} down`}
                        className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                  <td className="p-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Toggle ${rule.name}`}
                      checked={rule.isActive}
                      onChange={() => handleToggleRuleActive(rule.id)}
                      className="rounded text-[#1E5BC6] w-4 h-4"
                    />
                  </td>
                  <td className="p-2.5 font-bold text-slate-900">{rule.name}</td>
                  <td className="p-2.5 text-slate-600">{rule.criteriaSummary}</td>
                  <td className="p-2.5">
                    {rule.strategy === 'AllocationQueue' && rule.queueId ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold">
                        <Sparkles className="w-3 h-3" />
                        {repository.getAllocationQueues().find(q => q.id === rule.queueId)?.name || rule.queueId}
                      </span>
                    ) : rule.strategy === 'RoundRobinCounsellors' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-50 text-[#1E5BC6] font-semibold">
                        <Sparkles className="w-3 h-3" />
                        Active Counsellors Round-Robin
                      </span>
                    ) : (
                      <select
                        aria-label={`Assignee for ${rule.name}`}
                        value={rule.assignToUserId || ''}
                        onChange={e => handleChangeRuleOwner(rule.id, e.target.value)}
                        className="p-1.5 bg-white border border-slate-300 rounded text-xs"
                      >
                        {users.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.Name || u.name} ({u.UserRoleName || u.role})
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="p-2.5">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                        rule.taskPriority === 'High'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {rule.taskPriority}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* LIVE ASSIGNMENT SIMULATOR */}
      <div className="p-4 rounded-lg border border-blue-200 bg-blue-50/50 space-y-3">
        <div className="flex items-center gap-2">
          <Play className="w-4 h-4 text-[#1E5BC6]" />
          <h4 className="font-bold text-slate-900">Lead Assignment Rule Test Simulator</h4>
        </div>

        <form onSubmit={handleRunSimulator} className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 items-end">
          <div>
            <label htmlFor="sim-campaign" className="block font-semibold text-slate-700 mb-1">
              Campaign Tag
            </label>
            <select
              id="sim-campaign"
              value={simCampaignId}
              onChange={e => setSimCampaignId(e.target.value)}
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              {campaigns.map(cmp => (
                <option key={cmp.id} value={cmp.id}>{cmp.Name}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sim-channel" className="block font-semibold text-slate-700 mb-1">
              Channel Source
            </label>
            <select
              id="sim-channel"
              value={simSource}
              onChange={e => setSimSource(e.target.value)}
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              {['Referral', 'LinkedIn', 'Google Ads', 'Facebook', 'Instagram', 'WhatsApp', 'Website', 'Walk-in'].map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sim-city" className="block font-semibold text-slate-700 mb-1">
              City
            </label>
            <select
              id="sim-city"
              value={simCity}
              onChange={e => setSimCity(e.target.value)}
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              {['Mumbai', 'Pune', 'Bengaluru', 'Delhi NCR', 'Hyderabad', 'Chennai', 'Jaipur', 'Kolkata'].map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sim-course" className="block font-semibold text-slate-700 mb-1">
              Course (Training Type)
            </label>
            <select
              id="sim-course"
              value={simCourse}
              onChange={e => setSimCourse(e.target.value)}
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              {courses.map(c => (
                <option key={c.id} value={c.Name}>{c.Name} ({c.Category__c})</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sim-rating" className="block font-semibold text-slate-700 mb-1">
              Rating
            </label>
            <select
              id="sim-rating"
              value={simRating}
              onChange={e => setSimRating(e.target.value as LeadRating)}
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              <option value="Hot">Hot</option>
              <option value="Warm">Warm</option>
              <option value="Cold">Cold</option>
            </select>
          </div>

          <button
            type="submit"
            className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs"
          >
            Test Assignment Rule
          </button>
        </form>

        {simResult && (
          <div className="p-3 bg-white border border-blue-200 rounded flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-slate-500">Matched Rule: </span>
              <strong className="text-[#1E5BC6]">{simResult.matchedRuleName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Assigned Owner: </span>
              <strong className="text-slate-900">{simResult.ownerName}</strong>
            </div>
            <div>
              <span className="text-slate-500">First-Touch Task Priority: </span>
              <strong className={simResult.taskPriority === 'High' ? 'text-rose-600' : 'text-slate-900'}>
                {simResult.taskPriority}
              </strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
