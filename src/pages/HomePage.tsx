/**
 * SV CRM - Home Page Workspace
 * Features: Assistant Next Actions, Pipeline INR Chart, Today's Tasks, My Open Leads & Recent Records.
 */

import React, { useState } from 'react';
import {
  Sparkles,
  CheckSquare,
  UserPlus,
  ArrowRight,
  AlertCircle,
  Briefcase,
  Share2,
  CheckCircle2,
  Megaphone,
  MessageSquare,
  Lock,
  Database,
  UploadCloud
} from 'lucide-react';
import { useCRM } from '../context/CRMContext';
import { repository } from '../data/dataLayer';
import { formatINR, formatCompactINR } from '../utils/formatters';
import { FIRESTORE_SCHEMA_CATALOG } from '../firebase/crmSerializers';
import { TaskBulkActionBar } from '../components/common/TaskBulkActionBar';
import { buildTaskActionPatch, TaskActionId } from '../utils/taskActions';

interface HomePageProps {
  onNavigate: (tab: string, recordId?: string) => void;
  onOpenQuickCreate: (objectType: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, onOpenQuickCreate }) => {
  const {
    currentUser,
    capabilities,
    showToast,
    refreshData,
    firebaseUser,
    firestoreSnapshots,
    isSeeding,
    loadDummyDataToCloud,
  } = useCRM();

  const totalLiveFirestoreDocs = Object.values(firestoreSnapshots).reduce(
    (sum, snap) => sum + (snap?.count || 0),
    0
  );

  const leads = capabilities.canReadObject('Lead') ? repository.getLeads() : [];
  const opps = capabilities.canReadObject('Opportunity') ? repository.getOpportunities() : [];
  const tasks = capabilities.canReadObject('Task') ? repository.getTasks() : [];
  const referrals = capabilities.canManageReferrals ? repository.getReferrals() : [];
  const campaigns = capabilities.canReadObject('Campaign') ? repository.getCampaigns() : [];

  const openLeads = leads.filter(
    l => !l.IsConverted && l.Status !== 'Converted' && l.Status !== 'Not Converted'
  );
  const uncontactedHotLeads = openLeads.filter(
    l => l.Status === 'New Enquiry' || l.Rating === 'Hot'
  );
  const topLead = uncontactedHotLeads[0] || openLeads[0];

  const todayTasks = tasks
    .filter(t => !t.IsClosed && t.Status !== 'Completed')
    .sort((a, b) => (a.ActivityDate || '').localeCompare(b.ActivityDate || ''));
  const nextTask = todayTasks[0];

  const pendingReferrals = referrals.filter(r => r.Status__c === 'Pending');
  const nextReferral = pendingReferrals[0];
  const activeCampaigns = campaigns.filter(c => c.IsActive || c.Status === 'In Progress');

  const totalPipelineFee = opps.reduce((acc, o) => acc + (o.Amount || 0), 0);
  const showPipelineSnapshot =
    capabilities.roleCategory === 'Super Admin' && capabilities.canReadObject('Opportunity');
  const isOppReadOnly = capabilities.isObjectReadOnly('Opportunity');
  const canEditTask = capabilities.canEditObject('Task');
  const canDeleteTask = capabilities.canDeleteObject('Task');

  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const visibleTaskIdSet = new Set(todayTasks.map(t => t.id));
  const activeSelectedTaskIds = selectedTaskIds.filter(id => visibleTaskIdSet.has(id));
  const allTodayTasksSelected =
    todayTasks.length > 0 && activeSelectedTaskIds.length === todayTasks.length;

  const handleToggleSelectTask = (taskId: string) => {
    setSelectedTaskIds(prev =>
      prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
    );
  };

  const handleToggleSelectAllTasks = () => {
    if (allTodayTasksSelected) {
      setSelectedTaskIds([]);
    } else {
      setSelectedTaskIds(todayTasks.map(t => t.id));
    }
  };

  const handleApplyTaskAction = (actionId: TaskActionId) => {
    if (activeSelectedTaskIds.length === 0) return;
    const result = buildTaskActionPatch(actionId);
    if (result.kind === 'delete') {
      if (!canDeleteTask) return;
      activeSelectedTaskIds.forEach(id => repository.deleteRecord('Task', id, currentUser));
    } else {
      if (!canEditTask) return;
      activeSelectedTaskIds.forEach(id =>
        repository.updateRecord('Task', id, result.patch, currentUser)
      );
    }
    showToast(
      'Task Action Applied',
      `${result.summaryLabel} for ${activeSelectedTaskIds.length} task${activeSelectedTaskIds.length === 1 ? '' : 's'}.`,
      result.kind === 'delete' ? 'info' : 'success'
    );
    setSelectedTaskIds([]);
    refreshData();
  };

  return (
    <div className="p-4 space-y-5 max-w-7xl mx-auto">
      {/* GREETING BANNER & ASSISTANT SUGGESTED ACTIONS */}
      <div className="bg-gradient-to-r from-[#0B2545] to-[#1E5BC6] text-white p-6 rounded-lg shadow-md flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider bg-white/20 text-[#00A38C] px-2 py-0.5 rounded">
              Welcome Back
            </span>
            <span className="text-xs text-slate-300">IST (GMT+5:30)</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight mt-1">
            Good day, {currentUser.name}!
          </h1>
          <p className="text-xs text-slate-200 mt-1">
            Logged in as <strong className="text-white">{currentUser.role}</strong> ({currentUser.profile}).
          </p>
        </div>

        <div className="flex items-center gap-3">
          {capabilities.canCreateObject('Lead') ? (
            <button
              onClick={() => onOpenQuickCreate('Lead')}
              className="px-4 py-2 bg-[#00A38C] hover:bg-[#008f7a] text-white font-bold text-xs rounded shadow-sm transition-transform active:scale-95 flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ New Lead</span>
            </button>
          ) : capabilities.canCreateObject('Opportunity') ? (
            <button
              onClick={() => onOpenQuickCreate('Opportunity')}
              className="px-4 py-2 bg-[#00A38C] hover:bg-[#008f7a] text-white font-bold text-xs rounded shadow-sm transition-transform active:scale-95 flex items-center gap-2"
            >
              <Briefcase className="w-4 h-4" />
              <span>+ New Opportunity</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* FIRESTORE DATABASE & DUMMY DATA LOADER BANNER (ADMIN / SUPER ADMIN ONLY) */}
      {capabilities.canViewModule('Firestore') && (
        <div className="bg-white border border-[#D8DDE6] rounded-lg p-4 shadow-xs flex flex-wrap lg:flex-nowrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0B2545] text-[#00A38C] flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Cloud Firestore Storage &amp; Schema Explorer
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {firebaseUser ? (
                  <>
                    Connected as{' '}
                    <span className="font-semibold text-slate-800">
                      {firebaseUser.isAnonymous
                        ? 'Anonymous Tester (Shared Sync)'
                        : firebaseUser.email}
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono font-bold text-[#1E5BC6]">{totalLiveFirestoreDocs}</span> live
                    document(s) synced across {FIRESTORE_SCHEMA_CATALOG.length} collections.
                  </>
                ) : (
                  'Load SV CRM dummy records (4-role profiles, queues, courses, leads & pipeline) directly into Cloud Firestore and inspect the live schema.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <button
              type="button"
              onClick={() => {
                onNavigate('Firestore');
                void loadDummyDataToCloud(false);
              }}
              disabled={isSeeding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{isSeeding ? 'Loading Dummy Data...' : 'Load Dummy Data to Firestore'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('Firestore')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-slate-50 hover:bg-slate-100 border border-[#D8DDE6] text-slate-800 text-xs font-semibold transition-colors"
            >
              <span>View Schema &amp; Live Data</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ASSISTANT NEXT ACTIONS (UNCONTACTED LEADS, OVERDUE TASKS) */}
      <div className="bg-amber-50/80 border border-amber-200 p-4 rounded-lg shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-amber-900 font-bold text-xs uppercase tracking-wider">
          <Sparkles className="w-4 h-4 text-amber-600 fill-current" />
          <span>Assistant Suggested Next Actions</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {/* Action 1: Open / Hot Leads */}
          <button
            type="button"
            onClick={() => (topLead ? onNavigate('Leads', topLead.id) : onNavigate('Leads'))}
            className="p-3 bg-white rounded border border-amber-200 hover:border-[#1E5BC6] cursor-pointer transition-all shadow-2xs flex items-start gap-3 text-left"
          >
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-bold text-slate-900">
                {uncontactedHotLeads.length > 0
                  ? `${uncontactedHotLeads.length} Priority Open Lead${uncontactedHotLeads.length === 1 ? '' : 's'}`
                  : `${openLeads.length} Open Pipeline Lead${openLeads.length === 1 ? '' : 's'}`}
              </p>
              <p className="text-slate-500 mt-0.5 truncate">
                {topLead
                  ? `${topLead.Name || `${topLead.FirstName} ${topLead.LastName}`} (${topLead.Channel_Source__c || topLead.LeadSource}) · ${topLead.Status}`
                  : 'All leads are qualified or closed.'}
              </p>
            </div>
          </button>

          {/* Action 2: Next Open Task (Hidden for Leads-only roles) */}
          {capabilities.canReadObject('Task') && (
            <button
              type="button"
              onClick={() => (nextTask ? onNavigate('Tasks', nextTask.id) : onNavigate('Tasks'))}
              className="p-3 bg-white rounded border border-amber-200 hover:border-[#1E5BC6] cursor-pointer transition-all shadow-2xs flex items-start gap-3 text-left"
            >
              {nextTask ? (
                <CheckSquare className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="font-bold text-slate-900">
                  {todayTasks.length > 0
                    ? `${todayTasks.length} Open Task${todayTasks.length === 1 ? '' : 's'} Due`
                    : 'All Tasks Completed'}
                </p>
                <p className="text-slate-500 mt-0.5 truncate">
                  {nextTask
                    ? `${nextTask.Subject} (${nextTask.ActivityDate || 'Scheduled'})`
                    : 'Schedule follow-up calls from any Lead or Opportunity.'}
                </p>
              </div>
            </button>
          )}

          {/* Action 3: Referrals (Super Admin), Campaigns (Admin), or WhatsApp Inbox (Counsellor) */}
          {capabilities.canManageReferrals ? (
            <button
              type="button"
              onClick={() =>
                nextReferral?.Referrer__c
                  ? onNavigate('Referrals', nextReferral.Referrer__c)
                  : onNavigate('Referrals')
              }
              className="p-3 bg-white rounded border border-amber-200 hover:border-[#1E5BC6] cursor-pointer transition-all shadow-2xs flex items-start gap-3 text-left"
            >
              <Share2 className="w-5 h-5 text-[#00A38C] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-bold text-slate-900">
                  {pendingReferrals.length > 0
                    ? `${pendingReferrals.length} Pending Referral Approval${pendingReferrals.length === 1 ? '' : 's'}`
                    : 'Referral Queue Up to Date'}
                </p>
                <p className="text-slate-500 mt-0.5 truncate">
                  {nextReferral
                    ? `${nextReferral.ReferrerName__c} referred ${nextReferral.LeadName__c || nextReferral.Name} (${formatINR(nextReferral.Reward_Amount__c)} reward)`
                    : 'Review ambassador tiers & referral payout rules.'}
                </p>
              </div>
            </button>
          ) : capabilities.canViewModule('Campaigns') ? (
            <button
              type="button"
              onClick={() => onNavigate('Campaigns')}
              className="p-3 bg-white rounded border border-amber-200 hover:border-[#1E5BC6] cursor-pointer transition-all shadow-2xs flex items-start gap-3 text-left"
            >
              <Megaphone className="w-5 h-5 text-pink-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-bold text-slate-900">
                  {activeCampaigns.length} Active Campaign{activeCampaigns.length === 1 ? '' : 's'}
                </p>
                <p className="text-slate-500 mt-0.5 truncate">
                  {activeCampaigns[0]
                    ? `${activeCampaigns[0].Name} · ${activeCampaigns[0].NumberOfLeads || 0} Leads`
                    : 'Review lead generation ROI & marketing budgets.'}
                </p>
              </div>
            </button>
          ) : capabilities.canSendWhatsApp ? (
            <button
              type="button"
              onClick={() => onNavigate('Messages')}
              className="p-3 bg-white rounded border border-amber-200 hover:border-[#1E5BC6] cursor-pointer transition-all shadow-2xs flex items-start gap-3 text-left"
            >
              <MessageSquare className="w-5 h-5 text-[#00A38C] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-bold text-slate-900">WhatsApp & Lead Conversations</p>
                <p className="text-slate-500 mt-0.5 truncate">
                  Send pre-approved WhatsApp templates & follow up on applicant replies.
                </p>
              </div>
            </button>
          ) : null}
        </div>
      </div>

      {/* DASHBOARD GRID SNAPSHOT (PIPELINE SNAPSHOT SUPER ADMIN ONLY; HIDDEN WHEN ROLE IS LEADS-ONLY) */}
      {(showPipelineSnapshot || capabilities.canReadObject('Task')) && (
        <div
          className={`grid grid-cols-1 gap-4 ${
            showPipelineSnapshot && capabilities.canReadObject('Task') ? 'lg:grid-cols-3' : ''
          }`}
        >
          {/* PIPELINE SNAPSHOT WIDGET (SUPER ADMIN ONLY) */}
          {showPipelineSnapshot && (
            <div className="lg:col-span-2 bg-white p-5 rounded-lg border border-[#D8DDE6] shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <Briefcase className="w-4 h-4 text-[#1E5BC6]" />
                  <span>Admissions Pipeline INR Snapshot</span>
                  {isOppReadOnly && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                      <Lock className="w-3 h-3" /> Read-Only
                    </span>
                  )}
                </div>
                <span className="font-mono font-extrabold text-slate-900 text-sm">
                  {formatINR(totalPipelineFee)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {opps.map(o => (
                  <div key={o.id} onClick={() => onNavigate('Opportunities', o.id)} className="p-3 bg-slate-50 border border-slate-200 rounded hover:border-[#1E5BC6] cursor-pointer transition-all">
                    <p className="font-bold text-slate-900 truncate">{o.Name.split('-')[0]}</p>
                    <p className="text-[11px] text-slate-500 truncate">{o.StageName}</p>
                    <p className="font-mono font-bold text-[#1E5BC6] mt-1">{formatCompactINR(o.Amount || 0)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TODAY'S TASKS LIST */}
          {capabilities.canReadObject('Task') && (
            <div className="bg-white p-5 rounded-lg border border-[#D8DDE6] shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  {canEditTask && todayTasks.length > 0 && (
                    <input
                      type="checkbox"
                      checked={allTodayTasksSelected}
                      onChange={handleToggleSelectAllTasks}
                      aria-label="Select all today's tasks"
                      className="rounded border-slate-300 text-[#1E5BC6] focus:ring-[#1E5BC6] cursor-pointer"
                    />
                  )}
                  <CheckSquare className="w-4 h-4 text-emerald-600" />
                  <span>Today's Tasks ({todayTasks.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('Tasks')}
                  className="text-xs text-[#1E5BC6] font-semibold hover:underline"
                >
                  View All
                </button>
              </div>

              {canEditTask && (
                <TaskBulkActionBar
                  selectedCount={activeSelectedTaskIds.length}
                  canDelete={canDeleteTask}
                  onApply={handleApplyTaskAction}
                  onClear={() => setSelectedTaskIds([])}
                  compact
                />
              )}

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {todayTasks.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">All tasks completed for today!</p>
                ) : (
                  todayTasks.map(t => {
                    const isSelected = activeSelectedTaskIds.includes(t.id);
                    return (
                      <div
                        key={t.id}
                        className={`p-2.5 border rounded text-xs flex items-start gap-2.5 transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 border-[#1E5BC6]'
                            : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={!canEditTask}
                          onChange={() => handleToggleSelectTask(t.id)}
                          aria-label={`Select task: ${t.Subject}`}
                          className="mt-0.5 rounded border-slate-300 text-[#1E5BC6] focus:ring-[#1E5BC6] cursor-pointer disabled:opacity-50"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onNavigate('Tasks', t.id)}
                              className="font-bold text-slate-800 hover:text-[#1E5BC6] hover:underline leading-tight text-left"
                            >
                              {t.Subject}
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              {t.Priority === 'High' && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                                  High
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded bg-white text-slate-600 border border-slate-200 text-[10px] font-semibold">
                                {t.Status}
                              </span>
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {t.Related_Record_Name__c || t.WhoName || t.WhatName}
                            {t.ActivityDate ? ` · Due ${t.ActivityDate}` : ''}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MY OPEN LEADS TABLE WIDGET */}
      <div className="bg-white p-5 rounded-lg border border-[#D8DDE6] shadow-xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <UserPlus className="w-4 h-4 text-[#1E5BC6]" />
            <span>My Open Leads ({openLeads.length})</span>
          </div>
          <button onClick={() => onNavigate('Leads')} className="text-xs text-[#1E5BC6] font-semibold hover:underline flex items-center gap-1">
            <span>Open Leads List</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <th className="p-2 font-bold">Candidate Name</th>
                <th className="p-2 font-bold">Course Interested</th>
                <th className="p-2 font-bold">Source</th>
                <th className="p-2 font-bold">Status</th>
                <th className="p-2 font-bold">Rating</th>
                <th className="p-2 font-bold">Assigned Owner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {openLeads.slice(0, 5).map(l => (
                <tr
                  key={l.id}
                  onClick={() => onNavigate('Leads', l.id)}
                  className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                >
                  <td className="p-2 font-bold text-[#1E5BC6] hover:underline">{l.Name || `${l.FirstName} ${l.LastName}`}</td>
                  <td className="p-2 text-slate-700">{l.CourseName__c}</td>
                  <td className="p-2 text-slate-600">{l.Channel_Source__c || l.LeadSource}</td>
                  <td className="p-2 font-semibold text-slate-800">{l.Status}</td>
                  <td className="p-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${l.Rating === 'Hot' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>
                      {l.Rating}
                    </span>
                  </td>
                  <td className="p-2 text-slate-600">{l.OwnerName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
