/**
 * SV CRM - Admin & Super Admin Console for Dynamic Counsellor Allocation Queues (x3)
 * and Configurable Background SLA Escalation Scheduler.
 */

import React, { useState, useEffect } from 'react';
import {
  Layers,
  Clock,
  Play,
  RotateCcw,
  Save,
  UserPlus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import {
  evaluateLeadSlaStatus,
  evaluateQueueMemberEligibility,
  formatDurationCompact,
} from '../../metadata/allocationQueue';
import { normalizeLeadTrainingType } from '../../metadata/salesforceMappings';
import {
  AllocationQueue,
  CounsellorShiftDays,
  LeadAssignmentMatch,
  LeadRating,
  QueueAssignmentMode,
  SLAPolicyConfig,
} from '../../types/crm';

export const AllocationQueuesSLAPage: React.FC = () => {
  const { currentUser, showToast, refreshData, dataTick } = useCRM();

  const queues = repository.getAllocationQueues();
  const slaPolicy = repository.getSLAPolicy();
  const slaEvents = repository.getSLAEventLogs();
  const leads = repository.getLeads();
  const users = repository.getUsers();
  const courses = repository.getCourses();
  const campaigns = repository.getCampaigns();

  const [selectedQueueId, setSelectedQueueId] = useState<string>(queues[0]?.id || 'queue-1');
  const [policyDraft, setPolicyDraft] = useState<SLAPolicyConfig>(() => ({ ...slaPolicy }));
  const [addMemberUserId, setAddMemberUserId] = useState<string>('');

  // Simulator state
  const activeNewEnquiryLeads = leads.filter(
    l => !l.IsConverted && l.Status === 'New Enquiry' && l.Queue_Status__c !== 'Escalated (SLA)'
  );
  const [selectedGraceLeadId, setSelectedGraceLeadId] = useState<string>(
    activeNewEnquiryLeads[0]?.id || ''
  );
  const [lastGraceResult, setLastGraceResult] = useState<{
    leadName: string;
    queueName: string;
    previousOwnerName: string;
    newOwnerName: string;
  } | null>(null);
  const [simCampaignId, setSimCampaignId] = useState<string>(campaigns[0]?.id || 'cmp-1');
  const [simCourseId, setSimCourseId] = useState<string>(courses[0]?.id || 'crs-1');
  const [simChannel, setSimChannel] = useState<string>('Facebook');
  const [simRating, setSimRating] = useState<LeadRating>('Hot');
  const [simResult, setSimResult] = useState<LeadAssignmentMatch | null>(() => {
    const crs = courses[0];
    return repository.previewLeadAssignment({
      Campaign__c: campaigns[0]?.id || 'cmp-1',
      CampaignName__c: campaigns[0]?.Name || '',
      Training_Type__c: normalizeLeadTrainingType(crs?.Category__c),
      Course__c: crs?.id,
      CourseName__c: crs?.Name,
      Channel_Source__c: 'Facebook',
      Rating: 'Hot',
    });
  });

  useEffect(() => {
    setPolicyDraft({ ...repository.getSLAPolicy() });
    const latestNew = repository
      .getLeads()
      .filter(l => !l.IsConverted && l.Status === 'New Enquiry' && l.Queue_Status__c !== 'Escalated (SLA)');
    if (latestNew.length > 0 && !latestNew.some(l => l.id === selectedGraceLeadId)) {
      setSelectedGraceLeadId(latestNew[0].id);
    }
  }, [dataTick, selectedGraceLeadId]);

  const activeQueue = queues.find(q => q.id === selectedQueueId) || queues[0];
  const counsellors = users.filter(
    u => (u.UserRoleName || u.role) === 'Counsellor' && Boolean(u.IsActive) && !Boolean(u.IsFrozen)
  );
  const adminUsers = users.filter(
    u =>
      ((u.UserRoleName || u.role) === 'Admin' || (u.UserRoleName || u.role) === 'Super Admin') &&
      Boolean(u.IsActive) &&
      !Boolean(u.IsFrozen)
  );

  // KPI computations
  const activeQueueCount = queues.filter(q => q.isActive).length;
  const unclaimedCount = leads.filter(
    l => !l.IsConverted && (l.Queue_Status__c === 'Queued - Unclaimed' || String(l.OwnerId).startsWith('queue-'))
  ).length;

  const activeSlaEvaluations = leads
    .filter(l => !l.IsConverted && l.Status !== 'Converted' && l.Status !== 'Not Converted')
    .map(lead => ({
      lead,
      evalRes: evaluateLeadSlaStatus(lead, slaPolicy, queues),
    }));

  const breachedOrAtRiskLeads = activeSlaEvaluations.filter(
    item => item.evalRes.breached || item.evalRes.atRisk
  );

  const memberStatusesForSelected = activeQueue
    ? evaluateQueueMemberEligibility(activeQueue, leads, users)
    : [];

  const totalUniqueEligibleNow = new Set(
    queues.flatMap(q =>
      evaluateQueueMemberEligibility(q, leads, users)
        .filter(e => e.eligible)
        .map(e => e.member.userId)
    )
  ).size;

  const availableCounsellorsToAdd = activeQueue
    ? counsellors.filter(c => !activeQueue.members.some(m => m.userId === c.id))
    : [];

  const handleQueueUpdate = (queueId: string, updates: Partial<AllocationQueue>, label: string) => {
    repository.updateAllocationQueue(queueId, updates, currentUser);
    showToast('Queue Updated', label, 'success');
    refreshData();
  };

  const handleMemberUpdate = (
    queueId: string,
    userId: string,
    updates: Record<string, any>,
    label: string
  ) => {
    repository.updateQueueMember(queueId, userId, updates, currentUser);
    showToast('Counsellor Allocation Updated', label, 'info');
    refreshData();
  };

  const handleAddMember = () => {
    if (!activeQueue) return;
    const chosenId = addMemberUserId || availableCounsellorsToAdd[0]?.id;
    if (!chosenId) return;
    const targetUser = users.find(u => u.id === chosenId);
    repository.addQueueMember(
      activeQueue.id,
      {
        userId: chosenId,
        userName: targetUser?.Name || targetUser?.name,
        weight: 2,
        maxActiveLeads: 10,
        shiftStartHour: 9,
        shiftEndHour: 21,
        shiftDays: 'Mon-Sat',
        isAvailable: true,
      },
      currentUser
    );
    setAddMemberUserId('');
    showToast('Counsellor Added', `Added ${targetUser?.Name || chosenId} to ${activeQueue.name}.`, 'success');
    refreshData();
  };

  const handleSaveSlaPolicy = (e: React.FormEvent) => {
    e.preventDefault();
    const sanitized: Partial<SLAPolicyConfig> = {
      firstResponseSlaMinutes: Math.max(1, Number(policyDraft.firstResponseSlaMinutes) || 15),
      warmResponseSlaMinutes: Math.max(5, Number(policyDraft.warmResponseSlaMinutes) || 15),
      counsellingSlaHours: Math.max(1, Number(policyDraft.counsellingSlaHours) || 48),
      demoFollowUpHours: Math.max(1, Number(policyDraft.demoFollowUpHours) || 24),
      maxReassignmentsPerLead: Math.max(1, Math.min(5, Number(policyDraft.maxReassignmentsPerLead) || 2)),
      schedulerIntervalSeconds: Math.max(10, Number(policyDraft.schedulerIntervalSeconds) || 30),
      schedulerEnabled: Boolean(policyDraft.schedulerEnabled),
      autoReassignOnFirstResponseBreach: Boolean(policyDraft.autoReassignOnFirstResponseBreach),
      autoEscalateOnCounsellingBreach: Boolean(policyDraft.autoEscalateOnCounsellingBreach),
      notifyManagerOnBreach: Boolean(policyDraft.notifyManagerOnBreach),
      escalationTargetUserId: policyDraft.escalationTargetUserId || 'usr-2',
    };
    repository.updateSLAPolicy(sanitized, currentUser);
    showToast(
      'SLA Policy Saved',
      `First response set to ${sanitized.firstResponseSlaMinutes}m and counselling SLA to ${sanitized.counsellingSlaHours}h.`,
      'success'
    );
    refreshData();
  };

  const handleRunSchedulerNow = () => {
    const sweep = repository.runBackgroundSLAScheduler(currentUser);
    const totalActions = sweep.reassignedCount + sweep.escalatedCount + sweep.overdueTasksFlaggedCount;
    if (totalActions === 0) {
      showToast('SLA Sweep Complete', 'All active Leads and Tasks are within configured SLA limits.', 'info');
    } else {
      showToast(
        'SLA Escalation Sweep Executed',
        `${sweep.reassignedCount} auto-reassigned · ${sweep.escalatedCount} escalated to Admin · ${sweep.overdueTasksFlaggedCount} overdue task(s) flagged.`,
        'warning'
      );
    }
    refreshData();
  };

  const handleRunSimulator = (e: React.FormEvent) => {
    e.preventDefault();
    const crs = courses.find(c => c.id === simCourseId);
    const cmp = campaigns.find(c => c.id === simCampaignId);
    const result = repository.previewLeadAssignment({
      Campaign__c: cmp?.id,
      CampaignName__c: cmp?.Name,
      Training_Type__c: normalizeLeadTrainingType(crs?.Category__c),
      Course__c: crs?.id,
      CourseName__c: crs?.Name,
      Channel_Source__c: simChannel as any,
      Rating: simRating,
    });
    setSimResult(result);
  };

  return (
    <div className="p-4 max-w-7xl mx-auto space-y-5 text-xs">
      {/* HEADER BAR */}
      <div className="bg-white border border-[#D8DDE6] rounded-lg p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#1E5BC6]" />
            <h1 className="text-base font-bold text-slate-900">
              Dynamic Counsellor Allocation Queues & SLA Automation
            </h1>
          </div>
          <p className="text-slate-600">
            Distribute counsellors across 2 specialized Lead Queues, assign incoming leads to the First Available Counsellor, and enforce a 15-minute grace period before reassigning to the next available counsellor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              repository.resetAllocationQueues(currentUser);
              showToast('Queues Restored', 'Restored 2 default Counsellor Allocation Queues (FirstAvailable · 15m Grace).', 'info');
              refreshData();
            }}
            className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Queues</span>
          </button>

          <button
            type="button"
            onClick={handleRunSchedulerNow}
            className="px-3.5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run SLA Sweep Now</span>
          </button>
        </div>
      </div>

      {/* KPI SUMMARY STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Allocation Queues</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {activeQueueCount} / {queues.length} Active
          </p>
        </div>
        <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Eligible On-Shift</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {totalUniqueEligibleNow} / {counsellors.length} Counsellors
          </p>
        </div>
        <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Queue Claim Pool</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#1E5BC6] mt-1">
            {unclaimedCount} Unclaimed
          </p>
        </div>
        <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">SLA Breached / At Risk</p>
          <p className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-1">
            {breachedOrAtRiskLeads.length} Lead(s)
          </p>
        </div>
        <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs col-span-2 lg:col-span-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Auto-SLA Actions</p>
          <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-2">
            {slaPolicy.totalAutoReassigned} Reassigned · {slaPolicy.totalEscalated} Escalated
          </p>
        </div>
      </div>

      {/* SECTION 1: 2 DISTRIBUTED COUNSELLOR ALLOCATION QUEUES */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {queues.map(q => {
            const isSelected = q.id === activeQueue?.id;
            const evalMembers = evaluateQueueMemberEligibility(q, leads, users);
            const readyCount = evalMembers.filter(m => m.eligible).length;
            const totalCap = evalMembers.reduce((acc, m) => acc + m.member.maxActiveLeads, 0);
            const totalLoad = evalMembers.reduce((acc, m) => acc + m.openLoad, 0);

            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setSelectedQueueId(q.id)}
                className={`text-left p-4 rounded-lg border transition-colors bg-white shadow-xs ${
                  isSelected
                    ? 'border-[#1E5BC6] ring-2 ring-[#1E5BC6]/20'
                    : 'border-[#D8DDE6] hover:border-slate-400'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Queue #{q.priority} · {q.assignmentMode}
                    </span>
                    <h2 className="text-sm font-bold text-slate-900 mt-0.5">{q.name}</h2>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      q.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {q.isActive ? 'ACTIVE' : 'PAUSED'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 line-clamp-2">{q.description}</p>
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between font-mono tabular-nums text-[11px] text-slate-700">
                  <span>{readyCount}/{q.members.length} Ready Now</span>
                  <span>Load {totalLoad}/{totalCap}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* SELECTED QUEUE DETAIL CONFIGURATOR */}
        {activeQueue && (
          <div className="bg-white border border-[#D8DDE6] rounded-lg p-4 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Configure: {activeQueue.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Criteria:{' '}
                  {activeQueue.criteria.trainingTypes?.join(', ') || 'All Courses'}{' '}
                  {activeQueue.criteria.campaignIds?.length
                    ? `· Campaigns (${activeQueue.criteria.campaignIds.join(', ')})`
                    : ''}
                  {activeQueue.criteria.matchAll ? ' · Catch-all fallback enabled' : ''}
                </p>
              </div>

              <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeQueue.isActive}
                  onChange={e =>
                    handleQueueUpdate(
                      activeQueue.id,
                      { isActive: e.target.checked },
                      `${activeQueue.name} ${e.target.checked ? 'activated' : 'paused'}.`
                    )
                  }
                  className="rounded text-[#1E5BC6] w-4 h-4"
                />
                <span>Queue Active</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="queue-mode-select" className="block font-semibold text-slate-700 mb-1">
                  Load Balancing / Rule Mode
                </label>
                <select
                  id="queue-mode-select"
                  value={activeQueue.assignmentMode}
                  onChange={e =>
                    handleQueueUpdate(
                      activeQueue.id,
                      { assignmentMode: e.target.value as QueueAssignmentMode },
                      `${activeQueue.name} switched to ${e.target.value}.`
                    )
                  }
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                >
                  <option value="FirstAvailable">First Available Counsellor (15m Grace)</option>
                  <option value="LeastLoad">Least Load Balancing</option>
                  <option value="WeightedCapacity">Weighted Capacity</option>
                  <option value="RoundRobin">Round-Robin Rotation</option>
                  <option value="QueueClaiming">Queue-Claiming Pool</option>
                </select>
              </div>

              <div>
                <label htmlFor="queue-claim-timeout" className="block font-semibold text-slate-700 mb-1">
                  Claim / Pickup Timeout (Minutes)
                </label>
                <input
                  id="queue-claim-timeout"
                  type="number"
                  min={1}
                  max={240}
                  value={activeQueue.claimTimeoutMinutes}
                  onChange={e =>
                    handleQueueUpdate(
                      activeQueue.id,
                      { claimTimeoutMinutes: Math.max(1, Number(e.target.value) || 15) },
                      `Updated claim timeout for ${activeQueue.name}.`
                    )
                  }
                  className="w-full p-2 bg-white border border-slate-300 rounded font-mono tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="queue-overflow-select" className="block font-semibold text-slate-700 mb-1">
                  Capacity / Shift Overflow Action
                </label>
                <select
                  id="queue-overflow-select"
                  value={activeQueue.overflowStrategy}
                  onChange={e =>
                    handleQueueUpdate(
                      activeQueue.id,
                      { overflowStrategy: e.target.value as AllocationQueue['overflowStrategy'] },
                      `Updated overflow behavior for ${activeQueue.name}.`
                    )
                  }
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                >
                  <option value="ReassignNextCounsellor">Reassign Backup / Escalate</option>
                  <option value="ReturnToQueuePool">Hold in Unclaimed Queue Pool</option>
                  <option value="EscalateToAdmin">Escalate Directly to Admin</option>
                </select>
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeQueue.enforceShiftLimits}
                    onChange={e =>
                      handleQueueUpdate(
                        activeQueue.id,
                        { enforceShiftLimits: e.target.checked },
                        `Shift limits ${e.target.checked ? 'enabled' : 'disabled'} on ${activeQueue.name}.`
                      )
                    }
                    className="rounded text-[#1E5BC6] w-4 h-4"
                  />
                  <span>Enforce IST Shift Window Limits</span>
                </label>
              </div>
            </div>

            {/* COUNSELLOR CAPACITY & SHIFT MATRIX */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-600">
                    <th className="p-2.5">Counsellor</th>
                    <th className="p-2.5">Open Load / Capacity</th>
                    <th className="p-2.5">Max Leads</th>
                    <th className="p-2.5">Weight</th>
                    <th className="p-2.5">IST Shift Hours</th>
                    <th className="p-2.5">Shift Days</th>
                    <th className="p-2.5">Available</th>
                    <th className="p-2.5">Live Eligibility</th>
                    <th className="p-2.5 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {memberStatusesForSelected.map(({ member, user, openLoad, eligible, ineligibleReason }) => {
                    const pct = Math.min(
                      100,
                      Math.round((openLoad / Math.max(1, member.maxActiveLeads)) * 100)
                    );
                    return (
                      <tr key={member.userId} className="hover:bg-slate-50/70">
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{user.Name || member.userName}</div>
                          <div className="text-[10px] text-slate-500">{user.Email || member.skills?.join(', ')}</div>
                        </td>
                        <td className="p-2.5 min-w-[140px]">
                          <div className="flex items-center justify-between font-mono tabular-nums text-[11px] mb-1">
                            <span>{openLoad} / {member.maxActiveLeads}</span>
                            <span>{pct}%</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded overflow-hidden">
                            <div
                              className={`h-full ${
                                pct >= 100 ? 'bg-rose-600' : pct >= 75 ? 'bg-amber-500' : 'bg-[#00A38C]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            aria-label={`Max leads for ${user.Name || member.userId}`}
                            min={1}
                            max={100}
                            value={member.maxActiveLeads}
                            onChange={e =>
                              handleMemberUpdate(
                                activeQueue.id,
                                member.userId,
                                { maxActiveLeads: Math.max(1, Number(e.target.value) || 1) },
                                `Updated capacity for ${user.Name}.`
                              )
                            }
                            className="w-16 p-1 border border-slate-300 rounded font-mono tabular-nums text-center"
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            aria-label={`Weight for ${user.Name || member.userId}`}
                            min={1}
                            max={5}
                            value={member.weight}
                            onChange={e =>
                              handleMemberUpdate(
                                activeQueue.id,
                                member.userId,
                                { weight: Math.max(1, Math.min(5, Number(e.target.value) || 1)) },
                                `Updated weight for ${user.Name}.`
                              )
                            }
                            className="w-14 p-1 border border-slate-300 rounded font-mono tabular-nums text-center"
                          />
                        </td>
                        <td className="p-2.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <input
                              type="number"
                              aria-label={`Shift start for ${user.Name || member.userId}`}
                              min={0}
                              max={23}
                              value={member.shiftStartHour}
                              onChange={e =>
                                handleMemberUpdate(
                                  activeQueue.id,
                                  member.userId,
                                  { shiftStartHour: Math.max(0, Math.min(23, Number(e.target.value) || 0)) },
                                  `Updated shift start for ${user.Name}.`
                                )
                              }
                              className="w-12 p-1 border border-slate-300 rounded text-center"
                            />
                            <span>–</span>
                            <input
                              type="number"
                              aria-label={`Shift end for ${user.Name || member.userId}`}
                              min={1}
                              max={24}
                              value={member.shiftEndHour}
                              onChange={e =>
                                handleMemberUpdate(
                                  activeQueue.id,
                                  member.userId,
                                  { shiftEndHour: Math.max(1, Math.min(24, Number(e.target.value) || 24)) },
                                  `Updated shift end for ${user.Name}.`
                                )
                              }
                              className="w-12 p-1 border border-slate-300 rounded text-center"
                            />
                          </div>
                        </td>
                        <td className="p-2.5">
                          <select
                            aria-label={`Shift days for ${user.Name || member.userId}`}
                            value={member.shiftDays}
                            onChange={e =>
                              handleMemberUpdate(
                                activeQueue.id,
                                member.userId,
                                { shiftDays: e.target.value as CounsellorShiftDays },
                                `Updated shift days for ${user.Name}.`
                              )
                            }
                            className="p-1 bg-white border border-slate-300 rounded"
                          >
                            <option value="All Days">All Days</option>
                            <option value="Mon-Sat">Mon-Sat</option>
                            <option value="Mon-Fri">Mon-Fri</option>
                          </select>
                        </td>
                        <td className="p-2.5 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Toggle availability for ${user.Name || member.userId}`}
                            checked={member.isAvailable}
                            onChange={e =>
                              handleMemberUpdate(
                                activeQueue.id,
                                member.userId,
                                { isAvailable: e.target.checked },
                                `${user.Name} marked ${e.target.checked ? 'Available' : 'Paused'}.`
                              )
                            }
                            className="rounded text-[#1E5BC6] w-4 h-4"
                          />
                        </td>
                        <td className="p-2.5">
                          {eligible ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3 h-3" />
                              Eligible
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold">
                              <AlertTriangle className="w-3 h-3" />
                              {ineligibleReason}
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 text-right">
                          <button
                            type="button"
                            disabled={activeQueue.members.length <= 1}
                            onClick={() => {
                              repository.removeQueueMember(activeQueue.id, member.userId, currentUser);
                              showToast('Member Removed', `Removed ${user.Name} from ${activeQueue.name}.`, 'info');
                              refreshData();
                            }}
                            aria-label={`Remove ${user.Name || member.userId}`}
                            className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {availableCounsellorsToAdd.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <select
                  aria-label="Select counsellor to add to queue"
                  value={addMemberUserId || availableCounsellorsToAdd[0].id}
                  onChange={e => setAddMemberUserId(e.target.value)}
                  className="p-2 bg-white border border-slate-300 rounded"
                >
                  {availableCounsellorsToAdd.map(c => (
                    <option key={c.id} value={c.id}>{c.Name} ({c.City || 'India'})</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddMember}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Counsellor to Queue</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION 2: CONFIGURABLE SLA POLICY & BACKGROUND SCHEDULER */}
      <form
        onSubmit={handleSaveSlaPolicy}
        className="bg-white border border-[#D8DDE6] rounded-lg p-4 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#1E5BC6]" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Configurable SLA Thresholds & Background Escalation Scheduler
              </h2>
              <p className="text-[11px] text-slate-500">
                Modify 15-minute first-response, 48-hour counselling SLA, auto-reassignment limits, and escalation Admin notifications.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            Last Sweep: {slaPolicy.lastSchedulerRunAt || 'Ready'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="sla-first-response-mins" className="block font-semibold text-slate-700 mb-1">
              Hot Lead First-Response SLA (Minutes)
            </label>
            <input
              id="sla-first-response-mins"
              type="number"
              min={1}
              max={1440}
              value={policyDraft.firstResponseSlaMinutes}
              onChange={e =>
                setPolicyDraft(prev => ({
                  ...prev,
                  firstResponseSlaMinutes: Number(e.target.value) || 1,
                }))
              }
              className="w-full p-2 bg-white border border-slate-300 rounded font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="sla-warm-response-mins" className="block font-semibold text-slate-700 mb-1">
              Warm/Cold First-Response SLA (Minutes)
            </label>
            <input
              id="sla-warm-response-mins"
              type="number"
              min={5}
              max={4320}
              value={policyDraft.warmResponseSlaMinutes}
              onChange={e =>
                setPolicyDraft(prev => ({
                  ...prev,
                  warmResponseSlaMinutes: Number(e.target.value) || 5,
                }))
              }
              className="w-full p-2 bg-white border border-slate-300 rounded font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="sla-counselling-hours" className="block font-semibold text-slate-700 mb-1">
              Counselling Stage SLA (Hours)
            </label>
            <input
              id="sla-counselling-hours"
              type="number"
              min={1}
              max={240}
              value={policyDraft.counsellingSlaHours}
              onChange={e =>
                setPolicyDraft(prev => ({
                  ...prev,
                  counsellingSlaHours: Number(e.target.value) || 1,
                }))
              }
              className="w-full p-2 bg-white border border-slate-300 rounded font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="sla-demo-followup-hours" className="block font-semibold text-slate-700 mb-1">
              Demo Follow-Up Target (Hours)
            </label>
            <input
              id="sla-demo-followup-hours"
              type="number"
              min={1}
              max={168}
              value={policyDraft.demoFollowUpHours}
              onChange={e =>
                setPolicyDraft(prev => ({
                  ...prev,
                  demoFollowUpHours: Number(e.target.value) || 1,
                }))
              }
              className="w-full p-2 bg-white border border-slate-300 rounded font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="sla-max-reassign" className="block font-semibold text-slate-700 mb-1">
              Max Auto-Reassignments Before Escalation
            </label>
            <input
              id="sla-max-reassign"
              type="number"
              min={1}
              max={5}
              value={policyDraft.maxReassignmentsPerLead}
              onChange={e =>
                setPolicyDraft(prev => ({
                  ...prev,
                  maxReassignmentsPerLead: Number(e.target.value) || 1,
                }))
              }
              className="w-full p-2 bg-white border border-slate-300 rounded font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="sla-scheduler-interval" className="block font-semibold text-slate-700 mb-1">
              Background Sweep Interval (Seconds)
            </label>
            <input
              id="sla-scheduler-interval"
              type="number"
              min={10}
              max={3600}
              value={policyDraft.schedulerIntervalSeconds}
              onChange={e =>
                setPolicyDraft(prev => ({
                  ...prev,
                  schedulerIntervalSeconds: Number(e.target.value) || 10,
                }))
              }
              className="w-full p-2 bg-white border border-slate-300 rounded font-mono tabular-nums"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="sla-escalation-admin" className="block font-semibold text-slate-700 mb-1">
              Escalation Target Manager (Receives Breached SLA Alerts & Tasks)
            </label>
            <select
              id="sla-escalation-admin"
              value={policyDraft.escalationTargetUserId}
              onChange={e =>
                setPolicyDraft(prev => ({
                  ...prev,
                  escalationTargetUserId: e.target.value,
                }))
              }
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              {adminUsers.map(u => (
                <option key={u.id} value={u.id}>{u.Name} ({u.UserRoleName})</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <label className="flex items-center gap-2.5 p-2.5 border border-slate-200 rounded bg-slate-50 cursor-pointer font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={policyDraft.schedulerEnabled}
              onChange={e => setPolicyDraft(prev => ({ ...prev, schedulerEnabled: e.target.checked }))}
              className="rounded text-[#1E5BC6] w-4 h-4"
            />
            <span>Enable Background SLA Escalation Scheduler</span>
          </label>

          <label className="flex items-center gap-2.5 p-2.5 border border-slate-200 rounded bg-slate-50 cursor-pointer font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={policyDraft.autoReassignOnFirstResponseBreach}
              onChange={e =>
                setPolicyDraft(prev => ({ ...prev, autoReassignOnFirstResponseBreach: e.target.checked }))
              }
              className="rounded text-[#1E5BC6] w-4 h-4"
            />
            <span>Auto-Reassign to Next Eligible Counsellor on 1st-Response Breach</span>
          </label>

          <label className="flex items-center gap-2.5 p-2.5 border border-slate-200 rounded bg-slate-50 cursor-pointer font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={policyDraft.autoEscalateOnCounsellingBreach}
              onChange={e =>
                setPolicyDraft(prev => ({ ...prev, autoEscalateOnCounsellingBreach: e.target.checked }))
              }
              className="rounded text-[#1E5BC6] w-4 h-4"
            />
            <span>Escalate to Admin on 48h Counselling SLA Breach</span>
          </label>

          <label className="flex items-center gap-2.5 p-2.5 border border-slate-200 rounded bg-slate-50 cursor-pointer font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={policyDraft.notifyManagerOnBreach}
              onChange={e => setPolicyDraft(prev => ({ ...prev, notifyManagerOnBreach: e.target.checked }))}
              className="rounded text-[#1E5BC6] w-4 h-4"
            />
            <span>Notify Escalation Manager & Escalate Overdue Tasks</span>
          </label>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="submit"
            className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save SLA Configuration</span>
          </button>
        </div>
      </form>

      {/* SECTION 3: LIVE 2-QUEUE ROUTING & 15-MINUTE GRACE SIMULATOR */}
      <div className="bg-white border border-[#D8DDE6] rounded-lg p-4 shadow-xs space-y-4">
        <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
          <Clock className="w-4 h-4 text-[#1E5BC6]" />
          <span>Live 2-Queue Allocation &amp; 15-Minute Grace Window Simulator</span>
        </div>

        <form onSubmit={handleRunSimulator} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
          <div>
            <label htmlFor="qsim-campaign" className="block font-semibold text-slate-700 mb-1">Campaign</label>
            <select
              id="qsim-campaign"
              value={simCampaignId}
              onChange={e => setSimCampaignId(e.target.value)}
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              {campaigns.map(c => (
                <option key={c.id} value={c.id}>{c.Name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="qsim-course" className="block font-semibold text-slate-700 mb-1">Course / Training Type</label>
            <select
              id="qsim-course"
              value={simCourseId}
              onChange={e => setSimCourseId(e.target.value)}
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              {courses.map(c => (
                <option key={c.id} value={c.id}>{c.Name} ({c.Category__c})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="qsim-channel" className="block font-semibold text-slate-700 mb-1">Channel</label>
            <select
              id="qsim-channel"
              value={simChannel}
              onChange={e => setSimChannel(e.target.value)}
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              {['Facebook', 'Instagram', 'Google Ads', 'LinkedIn', 'WhatsApp', 'Referral', 'Website'].map(ch => (
                <option key={ch} value={ch}>{ch}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="qsim-rating" className="block font-semibold text-slate-700 mb-1">Rating</label>
            <select
              id="qsim-rating"
              value={simRating}
              onChange={e => setSimRating(e.target.value as LeadRating)}
              className="w-full p-2 bg-white border border-slate-300 rounded"
            >
              <option value="Hot">Hot ({slaPolicy.firstResponseSlaMinutes}m Grace)</option>
              <option value="Warm">Warm ({slaPolicy.warmResponseSlaMinutes}m Grace)</option>
              <option value="Cold">Cold ({slaPolicy.warmResponseSlaMinutes}m Grace)</option>
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs"
          >
            Simulate Queue Routing
          </button>
        </form>

        {simResult && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <span className="text-slate-500">Matched Queue:</span>{' '}
              <strong className="text-[#1E5BC6]">{simResult.queueName || simResult.matchedRuleName}</strong>
            </div>
            <div>
              <span className="text-slate-500">First Available Counsellor:</span>{' '}
              <strong className="text-slate-900">{simResult.ownerName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Queue State:</span>{' '}
              <strong className="text-slate-900">{simResult.queueStatus || 'Assigned'}</strong>
            </div>
          </div>
        )}

        {/* 15-MINUTE GRACE WINDOW REASSIGNMENT TESTER */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900">
                15-Minute Grace Window Reassignment Tester
              </h3>
              <p className="text-[11px] text-slate-500">
                Verify automatic fallback when an assigned counsellor does not engage within the 15-minute grace window.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              aria-label="Select New Enquiry Lead for 15-minute grace simulation"
              value={selectedGraceLeadId}
              onChange={e => setSelectedGraceLeadId(e.target.value)}
              className="flex-1 p-2 bg-white border border-slate-300 rounded text-xs"
            >
              {activeNewEnquiryLeads.length === 0 ? (
                <option value="">No New Enquiry leads available</option>
              ) : (
                activeNewEnquiryLeads.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.Name} — Current: {l.OwnerName} ({l.Allocation_Queue_Name__c || 'Queue'})
                  </option>
                ))
              )}
            </select>

            <button
              type="button"
              data-testid="simulate-15m-grace-btn"
              disabled={activeNewEnquiryLeads.length === 0}
              onClick={() => {
                const res = repository.simulateLeadGracePeriodElapsed(
                  selectedGraceLeadId || undefined,
                  16,
                  currentUser
                );
                if (!res.simulated) {
                  showToast('No Eligible Lead', 'Create or pick an active New Enquiry lead first.', 'warning');
                  return;
                }
                setLastGraceResult({
                  leadName: res.leadName || 'Lead',
                  queueName: res.queueName || 'Queue',
                  previousOwnerName: res.previousOwnerName || 'Previous Counsellor',
                  newOwnerName: res.newOwnerName || 'Next Counsellor',
                });
                showToast(
                  '15m Grace Elapsed — Auto-Reassigned',
                  `${res.leadName}: ${res.previousOwnerName} → ${res.newOwnerName} (${res.queueName}).`,
                  'success'
                );
                refreshData();
              }}
              className="px-4 py-2 bg-[#00A38C] hover:bg-[#008b77] disabled:opacity-50 text-white font-bold rounded shadow-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Simulate +15m Grace Elapsed &amp; Reassign</span>
            </button>
          </div>

          {lastGraceResult && (
            <div
              data-testid="grace-reassignment-banner"
              className="p-3 bg-emerald-50 border border-emerald-200 rounded text-emerald-900 flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                <strong>15m Grace Expired:</strong> <strong>{lastGraceResult.leadName}</strong> in{' '}
                <strong>{lastGraceResult.queueName}</strong> automatically reassigned from{' '}
                <strong className="line-through text-rose-700">{lastGraceResult.previousOwnerName}</strong> →{' '}
                <strong className="text-emerald-800">{lastGraceResult.newOwnerName}</strong>.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 4: LIVE SLA WATCHLIST & ESCALATION EVENT LOG */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#D8DDE6] rounded-lg p-4 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            Active SLA Watchlist ({breachedOrAtRiskLeads.length} Requiring Attention)
          </h3>
          {breachedOrAtRiskLeads.length === 0 ? (
            <p className="text-slate-500 py-4 text-center">No leads currently at risk or breaching SLA thresholds.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {breachedOrAtRiskLeads.map(({ lead, evalRes }) => (
                <div key={lead.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">{lead.Name} · {lead.Status}</p>
                    <p className="text-[11px] text-slate-500">
                      Owner: {lead.OwnerName}
                      {lead.Escalated_To_Name__c ? ` → Escalated to ${lead.Escalated_To_Name__c}` : ''} · Queue:{' '}
                      {lead.Allocation_Queue_Name__c || 'Default'} · Elapsed:{' '}
                      <span className="font-mono tabular-nums">{formatDurationCompact(evalRes.elapsedMinutes)}</span>
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-bold text-[10px] shrink-0 ${
                      evalRes.status === 'Escalated' || evalRes.breached
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {evalRes.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#D8DDE6] rounded-lg p-4 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            SLA Escalation & Reassignment Audit Log ({slaEvents.length})
          </h3>
          {slaEvents.length === 0 ? (
            <p className="text-slate-500 py-4 text-center">
              No automated SLA reassignments or escalations executed yet. Click &ldquo;Run SLA Sweep Now&rdquo; above or wait for the background scheduler tick.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {slaEvents.map(ev => (
                <div key={ev.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{ev.leadName}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        ev.actionTaken === 'EscalatedToAdmin'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-blue-50 text-[#1E5BC6]'
                      }`}
                    >
                      {ev.actionTaken === 'EscalatedToAdmin' ? 'Escalated to Admin' : 'Auto-Reassigned'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{ev.reason}</p>
                  <p className="text-[10px] font-mono tabular-nums text-slate-400">
                    {ev.timestamp} · {ev.previousOwnerName} → {ev.newOwnerName}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
