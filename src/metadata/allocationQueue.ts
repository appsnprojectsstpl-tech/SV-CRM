/**
 * SV CRM - Dynamic Counsellor Allocation Queues & Configurable SLA Escalation Engine
 * Pure, deterministic functions powering 3 specialized Lead Queues, capacity/shift enforcement,
 * load balancing (LeastLoad, WeightedCapacity, RoundRobin, QueueClaiming), and background SLA sweeps.
 */

import {
  AllocationQueue,
  AuditLog,
  Lead,
  Notification,
  QueueMemberConfig,
  SLAEventLog,
  SLAPolicyConfig,
  Task,
  User,
} from '../types/crm';

export function formatTimestamp(date: Date = new Date()): string {
  return date.toISOString().replace('T', ' ').substring(0, 19);
}

export function parseTimestamp(value?: string | null): Date | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const d = new Date(trimmed.replace(' ', 'T') + 'Z');
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function addMinutesToTimestamp(date: Date, minutes: number): string {
  return formatTimestamp(new Date(date.getTime() + minutes * 60_000));
}

export function getISTDateParts(date: Date = new Date()): { hour: number; dayOfWeek: number } {
  const istDate = new Date(date.getTime() + 330 * 60_000);
  return {
    hour: istDate.getUTCHours(),
    dayOfWeek: istDate.getUTCDay(), // 0 = Sunday .. 6 = Saturday
  };
}

export function isMemberWithinShift(member: QueueMemberConfig, now: Date = new Date()): boolean {
  const { hour, dayOfWeek } = getISTDateParts(now);

  if (member.shiftDays === 'Mon-Fri' && (dayOfWeek === 0 || dayOfWeek === 6)) {
    return false;
  }
  if (member.shiftDays === 'Mon-Sat' && dayOfWeek === 0) {
    return false;
  }

  const start = member.shiftStartHour;
  const end = member.shiftEndHour;
  if (start === 0 && end >= 24) return true;
  if (end > start) {
    return hour >= start && hour < end;
  }
  // Overnight shift (e.g. 20 -> 5)
  return hour >= start || hour < end;
}

export function isUserActiveEligible(user?: User): boolean {
  if (!user) return false;
  const active = user.IsActive ?? user.active ?? true;
  const frozen = Boolean(user.IsFrozen ?? false);
  return Boolean(active) && !frozen;
}

export function getMemberOpenLeadLoad(userId: string, leads: Lead[]): number {
  return leads.filter(
    l =>
      l.OwnerId === userId &&
      !l.IsConverted &&
      l.Status !== 'Converted' &&
      l.Status !== 'Not Converted'
  ).length;
}

export function createDefaultAllocationQueues(): AllocationQueue[] {
  return [
    {
      id: 'queue-1',
      name: 'Analytics & Tech Social Queue',
      developerName: 'SV_Analytics_Tech_Queue',
      description:
        'Routes Meta, Google Ads & Social Media leads for Data Analytics and Software & Tech programs using live Least-Load balancing.',
      isActive: true,
      priority: 1,
      assignmentMode: 'LeastLoad',
      enforceShiftLimits: true,
      claimTimeoutMinutes: 15,
      roundRobinCursor: 0,
      criteria: {
        campaignIds: ['cmp-1', 'cmp-2'],
        trainingTypes: ['Data Analytics', 'Software & Tech'],
        channelSources: ['Facebook', 'Instagram', 'Google Ads'],
        courseKeywords: ['Analytics', 'Data', 'Tech', 'AI', 'Cloud', 'Full Stack'],
      },
      members: [
        {
          userId: 'usr-3',
          userName: 'Amitabh Verma',
          weight: 2,
          maxActiveLeads: 12,
          shiftStartHour: 8,
          shiftEndHour: 21,
          shiftDays: 'Mon-Sat',
          isAvailable: true,
          skills: ['Data Analytics', 'Software & Tech'],
        },
        {
          userId: 'usr-5',
          userName: 'Neha Kulkarni',
          weight: 2,
          maxActiveLeads: 12,
          shiftStartHour: 0,
          shiftEndHour: 24,
          shiftDays: 'All Days',
          isAvailable: true,
          skills: ['Data Analytics', 'Digital Marketing'],
        },
        {
          userId: 'usr-6',
          userName: 'Rohan Deshmukh',
          weight: 1,
          maxActiveLeads: 10,
          shiftStartHour: 10,
          shiftEndHour: 22,
          shiftDays: 'Mon-Sat',
          isAvailable: true,
          skills: ['Software & Tech', 'Leadership'],
        },
      ],
      overflowStrategy: 'ReassignNextCounsellor',
      fallbackAdminId: 'usr-2',
    },
    {
      id: 'queue-2',
      name: 'Finance & Leadership Queue',
      developerName: 'SV_Finance_Leadership_Queue',
      description:
        'Routes LinkedIn Lead Gen and Executive Finance/Leadership inquiries using Weighted Capacity allocation.',
      isActive: true,
      priority: 2,
      assignmentMode: 'WeightedCapacity',
      enforceShiftLimits: true,
      claimTimeoutMinutes: 15,
      roundRobinCursor: 0,
      criteria: {
        campaignIds: ['cmp-4', 'cmp-5'],
        trainingTypes: ['Finance & Accounts', 'Leadership'],
        channelSources: ['LinkedIn'],
        courseKeywords: ['Financial', 'Finance', 'Leadership', 'GST', 'Fintech', 'Product'],
      },
      members: [
        {
          userId: 'usr-6',
          userName: 'Rohan Deshmukh',
          weight: 3,
          maxActiveLeads: 10,
          shiftStartHour: 8,
          shiftEndHour: 22,
          shiftDays: 'Mon-Sat',
          isAvailable: true,
          skills: ['Finance & Accounts', 'Leadership'],
        },
        {
          userId: 'usr-3',
          userName: 'Amitabh Verma',
          weight: 2,
          maxActiveLeads: 12,
          shiftStartHour: 8,
          shiftEndHour: 21,
          shiftDays: 'Mon-Sat',
          isAvailable: true,
          skills: ['Finance & Accounts'],
        },
        {
          userId: 'usr-5',
          userName: 'Neha Kulkarni',
          weight: 1,
          maxActiveLeads: 12,
          shiftStartHour: 0,
          shiftEndHour: 24,
          shiftDays: 'All Days',
          isAvailable: true,
          skills: ['Leadership'],
        },
      ],
      overflowStrategy: 'ReassignNextCounsellor',
      fallbackAdminId: 'usr-2',
    },
    {
      id: 'queue-3',
      name: 'HR, Marketing & Referral Pool',
      developerName: 'SV_HR_Marketing_Referral_Queue',
      description:
        'Handles HR Management, Digital Marketing, WhatsApp, Website & Referral leads with Queue-Claiming pool & Round-Robin fallback.',
      isActive: true,
      priority: 3,
      assignmentMode: 'QueueClaiming',
      enforceShiftLimits: true,
      claimTimeoutMinutes: 15,
      roundRobinCursor: 0,
      criteria: {
        campaignIds: ['cmp-3', 'cmp-6'],
        trainingTypes: ['HR Management', 'Digital Marketing'],
        channelSources: ['Referral', 'WhatsApp', 'Website', 'Walk-in'],
        courseKeywords: ['HR', 'Marketing', 'Talent'],
        matchAll: true,
      },
      members: [
        {
          userId: 'usr-5',
          userName: 'Neha Kulkarni',
          weight: 2,
          maxActiveLeads: 12,
          shiftStartHour: 0,
          shiftEndHour: 24,
          shiftDays: 'All Days',
          isAvailable: true,
          skills: ['HR Management', 'Digital Marketing'],
        },
        {
          userId: 'usr-3',
          userName: 'Amitabh Verma',
          weight: 2,
          maxActiveLeads: 12,
          shiftStartHour: 8,
          shiftEndHour: 21,
          shiftDays: 'Mon-Sat',
          isAvailable: true,
          skills: ['HR Management', 'Digital Marketing'],
        },
        {
          userId: 'usr-6',
          userName: 'Rohan Deshmukh',
          weight: 1,
          maxActiveLeads: 10,
          shiftStartHour: 10,
          shiftEndHour: 22,
          shiftDays: 'Mon-Sat',
          isAvailable: true,
          skills: ['Digital Marketing'],
        },
      ],
      overflowStrategy: 'EscalateToAdmin',
      fallbackAdminId: 'usr-2',
    },
  ];
}

export function createDefaultSLAPolicy(): SLAPolicyConfig {
  return {
    id: 'sla-policy-default',
    firstResponseSlaMinutes: 15,
    warmResponseSlaMinutes: 240,
    counsellingSlaHours: 48,
    demoFollowUpHours: 24,
    schedulerEnabled: true,
    schedulerIntervalSeconds: 30,
    autoReassignOnFirstResponseBreach: true,
    autoEscalateOnCounsellingBreach: true,
    notifyManagerOnBreach: true,
    escalationTargetUserId: 'usr-2',
    maxReassignmentsPerLead: 2,
    totalAutoReassigned: 0,
    totalEscalated: 0,
  };
}

export function queueMatchesLead(
  queue: AllocationQueue,
  lead: Partial<Lead> & Record<string, any>
): boolean {
  if (!queue.isActive) return false;
  const c = queue.criteria || {};
  if (c.matchAll) return true;

  const campaignId = String(lead.Campaign__c || '').trim();
  const trainingType = String(lead.Training_Type__c || lead.trainingType || '').trim();
  const channel = String(lead.Channel_Source__c || lead.source || '').trim();
  const courseName = String(lead.CourseName__c || lead.courseName || '').trim();

  // Prioritize Training Type & Campaign match so a specific topic routes accurately before broad social channel match
  if (c.trainingTypes && c.trainingTypes.length > 0 && trainingType) {
    if (c.trainingTypes.some(t => t.toLowerCase() === trainingType.toLowerCase())) {
      return true;
    }
  }
  if (c.campaignIds && c.campaignIds.length > 0 && campaignId) {
    if (c.campaignIds.includes(campaignId)) {
      return true;
    }
  }
  if (c.courseKeywords && c.courseKeywords.length > 0 && courseName) {
    if (c.courseKeywords.some(kw => courseName.toLowerCase().includes(kw.toLowerCase()))) {
      return true;
    }
  }
  if (c.channelSources && c.channelSources.length > 0 && channel && !trainingType) {
    if (c.channelSources.some(s => s.toLowerCase() === channel.toLowerCase())) {
      return true;
    }
  }

  return false;
}

export function matchAllocationQueue(
  lead: Partial<Lead> & Record<string, any>,
  queues: AllocationQueue[]
): AllocationQueue | null {
  const sorted = [...queues]
    .filter(q => q.isActive)
    .sort((a, b) => a.priority - b.priority);

  // First pass: strict non-matchAll match
  for (const q of sorted) {
    if (!q.criteria?.matchAll && queueMatchesLead(q, lead)) {
      return q;
    }
  }

  // Second pass: catch-all fallback queue
  for (const q of sorted) {
    if (q.criteria?.matchAll) {
      return q;
    }
  }

  return sorted[0] || null;
}

export interface QueueMemberEligibility {
  member: QueueMemberConfig;
  user: User;
  openLoad: number;
  remainingCapacity: number;
  withinShift: boolean;
  eligible: boolean;
  ineligibleReason?: string;
}

export function evaluateQueueMemberEligibility(
  queue: AllocationQueue,
  leads: Lead[],
  users: User[],
  now: Date = new Date(),
  excludeUserIds: string[] = []
): QueueMemberEligibility[] {
  return queue.members
    .map(member => {
      const user = users.find(u => u.id === member.userId);
      const openLoad = getMemberOpenLeadLoad(member.userId, leads);
      const remainingCapacity = Math.max(0, member.maxActiveLeads - openLoad);
      const withinShift = queue.enforceShiftLimits ? isMemberWithinShift(member, now) : true;

      let ineligibleReason: string | undefined;
      if (!user || !isUserActiveEligible(user)) {
        ineligibleReason = 'User Inactive or Frozen';
      } else if (!member.isAvailable) {
        ineligibleReason = 'Paused in Queue';
      } else if (excludeUserIds.includes(member.userId)) {
        ineligibleReason = 'Previously Assigned';
      } else if (!withinShift) {
        ineligibleReason = `Off-Shift (${member.shiftStartHour}:00-${member.shiftEndHour}:00 IST)`;
      } else if (openLoad >= member.maxActiveLeads) {
        ineligibleReason = `At Capacity (${openLoad}/${member.maxActiveLeads})`;
      }

      return {
        member,
        user: user || ({ id: member.userId, name: member.userName || member.userId, Name: member.userName || member.userId } as User),
        openLoad,
        remainingCapacity,
        withinShift,
        eligible: !ineligibleReason && Boolean(user),
        ineligibleReason,
      };
    });
}

export interface QueueAllocationDecision {
  queueId: string;
  queueName: string;
  queueStatus: Lead['Queue_Status__c'];
  ownerId: string;
  ownerName: string;
  nextCursor: number;
  modeUsed: AllocationQueue['assignmentMode'] | 'OverflowFallback';
  reason: string;
}

export function allocateLeadFromQueue(
  queue: AllocationQueue,
  leads: Lead[],
  users: User[],
  options: {
    now?: Date;
    excludeUserIds?: string[];
    forceAutoAssign?: boolean; // Used when claimTimeout expires
  } = {}
): QueueAllocationDecision {
  const now = options.now || new Date();
  const exclude = options.excludeUserIds || [];

  // Queue-Claiming Mode places newly incoming leads into the unclaimed pool for counsellors to claim
  if (queue.assignmentMode === 'QueueClaiming' && !options.forceAutoAssign) {
    return {
      queueId: queue.id,
      queueName: queue.name,
      queueStatus: 'Queued - Unclaimed',
      ownerId: queue.id,
      ownerName: `Queue: ${queue.name}`,
      nextCursor: queue.roundRobinCursor,
      modeUsed: 'QueueClaiming',
      reason: `Placed in "${queue.name}" Queue Pool for counsellor claiming (timeout: ${queue.claimTimeoutMinutes} mins).`,
    };
  }

  const statuses = evaluateQueueMemberEligibility(queue, leads, users, now, exclude);
  const eligible = statuses.filter(s => s.eligible);

  if (eligible.length === 0) {
    const adminFallback =
      users.find(u => u.id === queue.fallbackAdminId && isUserActiveEligible(u)) ||
      users.find(u => (u.UserRoleName || u.role) === 'Admin' && isUserActiveEligible(u)) ||
      users.find(isUserActiveEligible) ||
      users[0];

    if (queue.overflowStrategy === 'ReturnToQueuePool' && !options.forceAutoAssign) {
      return {
        queueId: queue.id,
        queueName: queue.name,
        queueStatus: 'Queued - Unclaimed',
        ownerId: queue.id,
        ownerName: `Queue: ${queue.name}`,
        nextCursor: queue.roundRobinCursor,
        modeUsed: 'OverflowFallback',
        reason: `All counsellors in "${queue.name}" at capacity or off-shift; held in Queue Pool.`,
      };
    }

    return {
      queueId: queue.id,
      queueName: queue.name,
      queueStatus: 'Escalated (SLA)',
      ownerId: adminFallback?.id || 'usr-2',
      ownerName: adminFallback?.Name || adminFallback?.name || 'Priya Sundaram',
      nextCursor: queue.roundRobinCursor,
      modeUsed: 'OverflowFallback',
      reason: `No eligible in-shift/under-capacity counsellor available in "${queue.name}"; routed to Admin fallback.`,
    };
  }

  let chosen = eligible[0];
  let nextCursor = queue.roundRobinCursor;

  if (queue.assignmentMode === 'LeastLoad' || (queue.assignmentMode === 'QueueClaiming' && options.forceAutoAssign)) {
    chosen = [...eligible].sort((a, b) => {
      if (a.openLoad !== b.openLoad) return a.openLoad - b.openLoad;
      return b.member.weight - a.member.weight;
    })[0];
  } else if (queue.assignmentMode === 'WeightedCapacity') {
    // Prefer lower normalized load ratio (openLoad / (maxActiveLeads * weight)) and higher remaining capacity
    chosen = [...eligible].sort((a, b) => {
      const scoreA = a.openLoad / Math.max(1, a.member.maxActiveLeads * Math.max(1, a.member.weight));
      const scoreB = b.openLoad / Math.max(1, b.member.maxActiveLeads * Math.max(1, b.member.weight));
      if (Math.abs(scoreA - scoreB) > 0.0001) return scoreA - scoreB;
      return b.member.weight - a.member.weight;
    })[0];
  } else {
    // RoundRobin
    const idx = queue.roundRobinCursor % eligible.length;
    chosen = eligible[idx];
    nextCursor = (queue.roundRobinCursor + 1) % Math.max(1, queue.members.length);
  }

  return {
    queueId: queue.id,
    queueName: queue.name,
    queueStatus: 'Assigned',
    ownerId: chosen.user.id,
    ownerName: chosen.user.Name || chosen.user.name,
    nextCursor,
    modeUsed: options.forceAutoAssign ? 'LeastLoad' : queue.assignmentMode,
    reason: `Assigned to ${chosen.user.Name || chosen.user.name} via ${
      options.forceAutoAssign ? 'Claim-Timeout Auto-Balance' : queue.assignmentMode
    } (Load: ${chosen.openLoad}/${chosen.member.maxActiveLeads}).`,
  };
}

export interface LeadSLAEvaluation {
  status: NonNullable<Lead['SLA_Status__c']>;
  breached: boolean;
  atRisk: boolean;
  breachType?: SLAEventLog['breachType'];
  thresholdLabel: string;
  elapsedMinutes: number;
  remainingMinutes: number;
  dueAt: string;
}

export function computeLeadSlaDeadlines(
  lead: Partial<Lead>,
  policy: SLAPolicyConfig,
  assignedAtDate: Date = new Date()
): { firstResponseDueAt: string; counsellingDueAt: string } {
  const firstMins =
    lead.Rating === 'Hot' ? policy.firstResponseSlaMinutes : policy.warmResponseSlaMinutes;
  return {
    firstResponseDueAt: addMinutesToTimestamp(assignedAtDate, Math.max(1, firstMins)),
    counsellingDueAt: addMinutesToTimestamp(assignedAtDate, Math.max(1, policy.counsellingSlaHours) * 60),
  };
}

export function evaluateLeadSlaStatus(
  lead: Lead,
  policy: SLAPolicyConfig,
  queues: AllocationQueue[] = [],
  now: Date = new Date()
): LeadSLAEvaluation {
  if (
    lead.IsConverted ||
    lead.Status === 'Converted' ||
    lead.Status === 'Not Converted' ||
    lead.Status === 'Demo Confirmed'
  ) {
    return {
      status: 'On Track',
      breached: false,
      atRisk: false,
      thresholdLabel: lead.Status === 'Demo Confirmed' ? `${policy.demoFollowUpHours} hrs` : 'Closed',
      elapsedMinutes: 0,
      remainingMinutes: 0,
      dueAt: '',
    };
  }

  if (lead.SLA_Status__c === 'Escalated' || lead.Queue_Status__c === 'Escalated (SLA)') {
    const isWorking = lead.Status === 'Counselling In Progress';
    const thresholdMins = isWorking
      ? Math.max(1, policy.counsellingSlaHours) * 60
      : Math.max(
          1,
          lead.Rating === 'Hot' ? policy.firstResponseSlaMinutes : policy.warmResponseSlaMinutes
        );
    const anchorStr = isWorking
      ? lead.Last_Activity_Date__c || lead.Assigned_At__c || lead.createdDate
      : lead.Assigned_At__c || lead.createdDate;
    const anchor = parseTimestamp(anchorStr) || now;
    const elapsedMins = Math.max(0, Math.floor((now.getTime() - anchor.getTime()) / 60_000));
    return {
      status: 'Escalated',
      breached: true,
      atRisk: true,
      breachType: isWorking ? 'CounsellingSLA' : 'FirstResponseSLA',
      thresholdLabel: isWorking
        ? `${policy.counsellingSlaHours} hrs`
        : `${policy.firstResponseSlaMinutes} mins`,
      elapsedMinutes: elapsedMins,
      remainingMinutes: thresholdMins - elapsedMins,
      dueAt: addMinutesToTimestamp(anchor, thresholdMins),
    };
  }

  // Unclaimed queue pool lead
  if (lead.Queue_Status__c === 'Queued - Unclaimed') {
    const queue = queues.find(q => q.id === lead.Allocation_Queue_Id__c);
    const claimMins = Math.max(1, queue?.claimTimeoutMinutes ?? policy.firstResponseSlaMinutes);
    const start = parseTimestamp(lead.Assigned_At__c || lead.createdDate) || now;
    const elapsedMins = Math.max(0, Math.floor((now.getTime() - start.getTime()) / 60_000));
    const remainingMins = claimMins - elapsedMins;
    const breached = elapsedMins >= claimMins;
    const atRisk = !breached && remainingMins <= Math.max(2, Math.floor(claimMins * 0.3));
    return {
      status: breached ? 'Breached - 15m' : atRisk ? 'At Risk' : 'On Track',
      breached,
      atRisk,
      breachType: breached ? 'QueueClaimTimeout' : undefined,
      thresholdLabel: `${claimMins} mins (Claim)`,
      elapsedMinutes: elapsedMins,
      remainingMinutes: remainingMins,
      dueAt: addMinutesToTimestamp(start, claimMins),
    };
  }

  if (lead.Status === 'New Enquiry') {
    const thresholdMins = Math.max(
      1,
      lead.Rating === 'Hot' ? policy.firstResponseSlaMinutes : policy.warmResponseSlaMinutes
    );
    const anchor = parseTimestamp(lead.Assigned_At__c || lead.createdDate) || now;
    const elapsedMins = Math.max(0, Math.floor((now.getTime() - anchor.getTime()) / 60_000));
    const remainingMins = thresholdMins - elapsedMins;
    const breached = elapsedMins >= thresholdMins;
    const atRisk = !breached && remainingMins <= Math.max(3, Math.floor(thresholdMins * 0.25));
    return {
      status: breached ? 'Breached - 15m' : atRisk ? 'At Risk' : 'On Track',
      breached,
      atRisk,
      breachType: breached ? 'FirstResponseSLA' : undefined,
      thresholdLabel:
        thresholdMins >= 60 ? `${Math.round(thresholdMins / 60)} hrs` : `${thresholdMins} mins`,
      elapsedMinutes: elapsedMins,
      remainingMinutes: remainingMins,
      dueAt: addMinutesToTimestamp(anchor, thresholdMins),
    };
  }

  // Counselling In Progress -> 48-hour Counselling SLA
  const thresholdMins = Math.max(1, policy.counsellingSlaHours) * 60;
  const anchor = parseTimestamp(lead.Last_Activity_Date__c || lead.Assigned_At__c || lead.createdDate) || now;
  const elapsedMins = Math.max(0, Math.floor((now.getTime() - anchor.getTime()) / 60_000));
  const remainingMins = thresholdMins - elapsedMins;
  const breached = elapsedMins >= thresholdMins;
  const atRisk = !breached && remainingMins <= Math.max(60, Math.floor(thresholdMins * 0.2));

  return {
    status: breached ? 'Breached - 48h' : atRisk ? 'At Risk' : 'On Track',
    breached,
    atRisk,
    breachType: breached ? 'CounsellingSLA' : undefined,
    thresholdLabel: `${policy.counsellingSlaHours} hrs`,
    elapsedMinutes: elapsedMins,
    remainingMinutes: remainingMins,
    dueAt: addMinutesToTimestamp(anchor, thresholdMins),
  };
}

export function formatDurationCompact(minutes: number): string {
  const abs = Math.abs(Math.round(minutes));
  if (abs < 60) return `${abs}m`;
  const hrs = Math.floor(abs / 60);
  const rem = abs % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export interface SLASweepResult {
  updatedLeads: Lead[];
  updatedQueues: AllocationQueue[];
  newTasks: Task[];
  escalatedTaskIds: string[];
  slaEvents: SLAEventLog[];
  notifications: Notification[];
  auditLogs: AuditLog[];
  reassignedCount: number;
  escalatedCount: number;
  overdueTasksFlaggedCount: number;
  nextPolicyTotals: {
    lastSchedulerRunAt: string;
    totalAutoReassigned: number;
    totalEscalated: number;
  };
}

export function runSlaSchedulerSweep(params: {
  leads: Lead[];
  tasks: Task[];
  queues: AllocationQueue[];
  users: User[];
  policy: SLAPolicyConfig;
  now?: Date;
  notifiedOverdueTaskIds?: string[];
}): SLASweepResult {
  const now = params.now || new Date();
  const nowStr = formatTimestamp(now);
  const todayDate = nowStr.substring(0, 10);

  const updatedQueues = params.queues.map(q => ({
    ...q,
    members: q.members.map(m => ({ ...m })),
  }));
  const updatedLeads = params.leads.map(l => ({ ...l }));

  const newTasks: Task[] = [];
  const slaEvents: SLAEventLog[] = [];
  const notifications: Notification[] = [];
  const auditLogs: AuditLog[] = [];
  const escalatedTaskIds: string[] = [];

  let reassignedCount = 0;
  let escalatedCount = 0;
  let overdueTasksFlaggedCount = 0;

  const escalationAdmin =
    params.users.find(u => u.id === params.policy.escalationTargetUserId && isUserActiveEligible(u)) ||
    params.users.find(u => (u.UserRoleName || u.role) === 'Admin' && isUserActiveEligible(u)) ||
    params.users.find(u => (u.UserRoleName || u.role) === 'Super Admin' && isUserActiveEligible(u)) ||
    params.users[0];

  const notifyAdminIds = Array.from(
    new Set(
      [
        escalationAdmin?.id,
        ...params.users
          .filter(u => (u.UserRoleName || u.role) === 'Super Admin' && isUserActiveEligible(u))
          .map(u => u.id),
      ].filter(Boolean) as string[]
    )
  );

  // 1. Evaluate Leads for SLA breaches
  for (let i = 0; i < updatedLeads.length; i++) {
    const lead = updatedLeads[i];
    if (
      lead.IsConverted ||
      lead.Status === 'Converted' ||
      lead.Status === 'Not Converted' ||
      lead.Status === 'Demo Confirmed'
    ) {
      lead.SLA_Status__c = 'On Track';
      continue;
    }

    const evalRes = evaluateLeadSlaStatus(lead, params.policy, updatedQueues, now);
    lead.SLA_Status__c = evalRes.status;

    if (!evalRes.breached || lead.Queue_Status__c === 'Escalated (SLA)') {
      continue;
    }

    const matchedQueue =
      updatedQueues.find(q => q.id === lead.Allocation_Queue_Id__c) ||
      matchAllocationQueue(lead, updatedQueues);

    const prevOwnerId = lead.OwnerId;
    const prevOwnerName = lead.OwnerName || 'Unassigned';
    const currentReassigns = Number(lead.SLA_Reassign_Count__c || 0);
    const elapsedText = formatDurationCompact(evalRes.elapsedMinutes);

    // Case A: Queue Claim Timeout -> auto-assign to best eligible Counsellor
    if (evalRes.breachType === 'QueueClaimTimeout' && matchedQueue) {
      const decision = allocateLeadFromQueue(matchedQueue, updatedLeads, params.users, {
        now,
        forceAutoAssign: true,
      });

      if (decision.modeUsed !== 'OverflowFallback') {
        matchedQueue.roundRobinCursor = decision.nextCursor;
        const deadlines = computeLeadSlaDeadlines(lead, params.policy, now);
        lead.OwnerId = decision.ownerId;
        lead.OwnerName = decision.ownerName;
        lead.Allocation_Queue_Id__c = matchedQueue.id;
        lead.Allocation_Queue_Name__c = matchedQueue.name;
        lead.Queue_Status__c = 'Reassigned (SLA)';
        lead.Assigned_At__c = nowStr;
        lead.First_Response_Due_At__c = deadlines.firstResponseDueAt;
        lead.Counselling_Due_At__c = deadlines.counsellingDueAt;
        lead.SLA_Status__c = 'On Track';
        lead.SLA_Reassign_Count__c = currentReassigns + 1;
        lead.Assignment_Rule_Applied__c = `${matchedQueue.name} (Claim Timeout Auto-Balance)`;
        lead.lastModifiedDate = nowStr;
        lead.lastModifiedBy = 'SLA Scheduler';
        reassignedCount += 1;

        slaEvents.push({
          id: `sla-${Date.now().toString(36)}-${i}`,
          timestamp: nowStr,
          leadId: lead.id,
          leadName: lead.Name,
          queueId: matchedQueue.id,
          queueName: matchedQueue.name,
          breachType: 'QueueClaimTimeout',
          actionTaken: 'AutoReassigned',
          previousOwnerId: prevOwnerId,
          previousOwnerName: prevOwnerName,
          newOwnerId: decision.ownerId,
          newOwnerName: decision.ownerName,
          slaThresholdLabel: evalRes.thresholdLabel,
          elapsedLabel: elapsedText,
          reason: `Unclaimed beyond ${evalRes.thresholdLabel}; auto-balanced to ${decision.ownerName}.`,
        });

        notifications.push({
          id: `notif-sla-${Date.now().toString(36)}-${i}`,
          userId: decision.ownerId,
          title: 'Queue Timeout Lead Assigned',
          message: `${lead.Name} went unclaimed in ${matchedQueue.name} for ${elapsedText} and was auto-assigned to you.`,
          type: 'warning',
          read: false,
          createdDate: nowStr,
          link: `/Leads/${lead.id}`,
        });

        newTasks.push({
          id: `tsk-sla-${Date.now().toString(36)}-${i}`,
          Subject: `SLA Auto-Assigned First Call: ${lead.Name}`,
          ActivityDate: todayDate,
          Status: 'Not Started',
          Priority: 'High',
          TaskSubtype: 'Call',
          WhoId: lead.id,
          WhoName: lead.Name,
          OwnerId: decision.ownerId,
          OwnerName: decision.ownerName,
          Description: `Auto-assigned after ${matchedQueue.name} claim timeout (${elapsedText}).`,
          IsClosed: false,
          IsHighPriority: true,
          Activity_Channel__c: 'Call',
          Related_Object_Type__c: 'Lead',
          Related_Record_Id__c: lead.id,
          Related_Record_Name__c: lead.Name,
          createdDate: nowStr,
          createdById: 'SLA Scheduler',
        });

        auditLogs.push({
          id: `log-sla-${Date.now().toString(36)}-${i}`,
          userId: 'System',
          userName: 'SLA Scheduler',
          timestamp: nowStr,
          objectType: 'Lead',
          recordId: lead.id,
          action: 'ASSIGN',
          fieldChanged: 'OwnerId',
          oldValue: prevOwnerName,
          newValue: `${decision.ownerName} (Queue Claim Timeout)`,
        });
        continue;
      }
    }

    // Case B: First-Response SLA (15m Hot / 4h Warm) -> Auto-Reassign if under maxReassignments, else Escalate
    if (
      evalRes.breachType === 'FirstResponseSLA' &&
      params.policy.autoReassignOnFirstResponseBreach &&
      matchedQueue &&
      currentReassigns < params.policy.maxReassignmentsPerLead
    ) {
      const decision = allocateLeadFromQueue(matchedQueue, updatedLeads, params.users, {
        now,
        excludeUserIds: [prevOwnerId],
        forceAutoAssign: true,
      });

      if (decision.modeUsed !== 'OverflowFallback' && decision.ownerId !== prevOwnerId) {
        matchedQueue.roundRobinCursor = decision.nextCursor;
        const deadlines = computeLeadSlaDeadlines(lead, params.policy, now);
        lead.OwnerId = decision.ownerId;
        lead.OwnerName = decision.ownerName;
        lead.Allocation_Queue_Id__c = matchedQueue.id;
        lead.Allocation_Queue_Name__c = matchedQueue.name;
        lead.Queue_Status__c = 'Reassigned (SLA)';
        lead.Assigned_At__c = nowStr;
        lead.First_Response_Due_At__c = deadlines.firstResponseDueAt;
        lead.Counselling_Due_At__c = deadlines.counsellingDueAt;
        lead.SLA_Status__c = 'On Track';
        lead.SLA_Reassign_Count__c = currentReassigns + 1;
        lead.Assignment_Rule_Applied__c = `${matchedQueue.name} (SLA Reassign #${currentReassigns + 1})`;
        lead.lastModifiedDate = nowStr;
        lead.lastModifiedBy = 'SLA Scheduler';
        reassignedCount += 1;

        slaEvents.push({
          id: `sla-${Date.now().toString(36)}-${i}`,
          timestamp: nowStr,
          leadId: lead.id,
          leadName: lead.Name,
          queueId: matchedQueue.id,
          queueName: matchedQueue.name,
          breachType: 'FirstResponseSLA',
          actionTaken: 'AutoReassigned',
          previousOwnerId: prevOwnerId,
          previousOwnerName: prevOwnerName,
          newOwnerId: decision.ownerId,
          newOwnerName: decision.ownerName,
          slaThresholdLabel: evalRes.thresholdLabel,
          elapsedLabel: elapsedText,
          reason: `Missed ${evalRes.thresholdLabel} first-response SLA (elapsed ${elapsedText}); reassigned from ${prevOwnerName} to ${decision.ownerName}.`,
        });

        notifications.push({
          id: `notif-sla-new-${Date.now().toString(36)}-${i}`,
          userId: decision.ownerId,
          title: 'SLA Breach Reassignment Alert',
          message: `Urgent: ${lead.Name} missed ${evalRes.thresholdLabel} SLA with ${prevOwnerName} (${elapsedText} elapsed) and is now assigned to you.`,
          type: 'warning',
          read: false,
          createdDate: nowStr,
          link: `/Leads/${lead.id}`,
        });

        if (params.policy.notifyManagerOnBreach && escalationAdmin) {
          notifications.push({
            id: `notif-sla-mgr-${Date.now().toString(36)}-${i}`,
            userId: escalationAdmin.id,
            title: 'Lead SLA Reassigned',
            message: `${lead.Name} breached ${evalRes.thresholdLabel} SLA (${prevOwnerName}) -> Auto-reassigned to ${decision.ownerName}.`,
            type: 'info',
            read: false,
            createdDate: nowStr,
            link: `/Leads/${lead.id}`,
          });
        }

        newTasks.push({
          id: `tsk-sla-re-${Date.now().toString(36)}-${i}`,
          Subject: `Urgent SLA Reassignment Call: ${lead.Name}`,
          ActivityDate: todayDate,
          Status: 'Not Started',
          Priority: 'High',
          TaskSubtype: 'Call',
          WhoId: lead.id,
          WhoName: lead.Name,
          OwnerId: decision.ownerId,
          OwnerName: decision.ownerName,
          Description: `Auto-reassigned after ${prevOwnerName} missed ${evalRes.thresholdLabel} SLA (${elapsedText} elapsed).`,
          IsClosed: false,
          IsHighPriority: true,
          Activity_Channel__c: 'Call',
          Related_Object_Type__c: 'Lead',
          Related_Record_Id__c: lead.id,
          Related_Record_Name__c: lead.Name,
          createdDate: nowStr,
          createdById: 'SLA Scheduler',
        });

        auditLogs.push({
          id: `log-sla-${Date.now().toString(36)}-${i}`,
          userId: 'System',
          userName: 'SLA Scheduler',
          timestamp: nowStr,
          objectType: 'Lead',
          recordId: lead.id,
          action: 'ASSIGN',
          fieldChanged: 'OwnerId',
          oldValue: prevOwnerName,
          newValue: `${decision.ownerName} (15m/First-Response SLA Breach)`,
        });
        continue;
      }
    }

    // Case C: Escalate to Admin (48h Counselling SLA breach, or max reassignments reached, or no eligible counsellor)
    const shouldEscalate =
      (evalRes.breachType === 'CounsellingSLA' && params.policy.autoEscalateOnCounsellingBreach) ||
      evalRes.breachType === 'FirstResponseSLA' ||
      evalRes.breachType === 'QueueClaimTimeout';

    if (shouldEscalate && escalationAdmin) {
      lead.Queue_Status__c = 'Escalated (SLA)';
      lead.SLA_Status__c = 'Escalated';
      lead.Escalated_To_Id__c = escalationAdmin.id;
      lead.Escalated_To_Name__c = escalationAdmin.Name || escalationAdmin.name;
      lead.lastModifiedDate = nowStr;
      lead.lastModifiedBy = 'SLA Scheduler';
      escalatedCount += 1;

      const reason =
        evalRes.breachType === 'CounsellingSLA'
          ? `Missed ${evalRes.thresholdLabel} counselling SLA (elapsed ${elapsedText}) while owned by ${prevOwnerName}; escalated to ${lead.Escalated_To_Name__c}.`
          : `Escalated to ${lead.Escalated_To_Name__c} after ${evalRes.thresholdLabel} breach (${elapsedText} elapsed, ${currentReassigns} reassignments / no available backup).`;

      slaEvents.push({
        id: `sla-esc-${Date.now().toString(36)}-${i}`,
        timestamp: nowStr,
        leadId: lead.id,
        leadName: lead.Name,
        queueId: matchedQueue?.id,
        queueName: matchedQueue?.name,
        breachType: evalRes.breachType || 'CounsellingSLA',
        actionTaken: 'EscalatedToAdmin',
        previousOwnerId: prevOwnerId,
        previousOwnerName: prevOwnerName,
        newOwnerId: escalationAdmin.id,
        newOwnerName: escalationAdmin.Name || escalationAdmin.name,
        slaThresholdLabel: evalRes.thresholdLabel,
        elapsedLabel: elapsedText,
        reason,
      });

      for (const adminId of notifyAdminIds) {
        notifications.push({
          id: `notif-esc-${adminId}-${Date.now().toString(36)}-${i}`,
          userId: adminId,
          title: 'SLA Escalation Alert',
          message: `${lead.Name} breached ${evalRes.thresholdLabel} SLA (${elapsedText} elapsed · Owner: ${prevOwnerName}). Admin intervention required.`,
          type: 'warning',
          read: false,
          createdDate: nowStr,
          link: `/Leads/${lead.id}`,
        });
      }

      newTasks.push({
        id: `tsk-esc-${Date.now().toString(36)}-${i}`,
        Subject: `SLA Escalation Review (${evalRes.thresholdLabel}): ${lead.Name}`,
        ActivityDate: todayDate,
        Status: 'Not Started',
        Priority: 'High',
        TaskSubtype: 'Call',
        WhoId: lead.id,
        WhoName: lead.Name,
        OwnerId: escalationAdmin.id,
        OwnerName: escalationAdmin.Name || escalationAdmin.name,
        Description: reason,
        IsClosed: false,
        IsHighPriority: true,
        Activity_Channel__c: 'Call',
        Related_Object_Type__c: 'Lead',
        Related_Record_Id__c: lead.id,
        Related_Record_Name__c: lead.Name,
        createdDate: nowStr,
        createdById: 'SLA Scheduler',
      });

      auditLogs.push({
        id: `log-esc-${Date.now().toString(36)}-${i}`,
        userId: 'System',
        userName: 'SLA Scheduler',
        timestamp: nowStr,
        objectType: 'Lead',
        recordId: lead.id,
        action: 'UPDATE',
        fieldChanged: 'SLA_Status__c',
        oldValue: evalRes.status,
        newValue: `Escalated to ${lead.Escalated_To_Name__c}`,
      });
    }
  }

  // 2. Scan Overdue Tasks for Admin escalation alerts (avoid duplicate notifications per task)
  const notifiedSet = new Set(params.notifiedOverdueTaskIds || []);
  for (const task of params.tasks) {
    if (task.IsClosed || task.Status === 'Completed') continue;
    if (!task.ActivityDate || task.ActivityDate >= todayDate) continue;
    if (notifiedSet.has(task.id)) continue;

    escalatedTaskIds.push(task.id);
    overdueTasksFlaggedCount += 1;

    if (params.policy.notifyManagerOnBreach && escalationAdmin) {
      notifications.push({
        id: `notif-tsk-${Date.now().toString(36)}-${task.id}`,
        userId: escalationAdmin.id,
        title: 'Overdue Task Escalated',
        message: `Task "${task.Subject}" (Due ${task.ActivityDate} · Owner: ${task.OwnerName || 'Unassigned'}) is overdue and flagged High priority.`,
        type: 'task',
        read: false,
        createdDate: nowStr,
        link: `/Tasks/${task.id}`,
      });
    }
  }

  return {
    updatedLeads,
    updatedQueues,
    newTasks,
    escalatedTaskIds,
    slaEvents,
    notifications,
    auditLogs,
    reassignedCount,
    escalatedCount,
    overdueTasksFlaggedCount,
    nextPolicyTotals: {
      lastSchedulerRunAt: nowStr,
      totalAutoReassigned: (params.policy.totalAutoReassigned || 0) + reassignedCount,
      totalEscalated: (params.policy.totalEscalated || 0) + escalatedCount,
    },
  };
}
