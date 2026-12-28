/**
 * SV CRM - Pure Lead Discount Approval & Gmail Alert Template Engine
 * Decoupled, deterministic business rules for:
 *  - INR / Percentage discount math & boundary validation
 *  - 4-member Management approval panel initialization (2 Super Admins + 2 Admins)
 *  - 1-level parallel "Any 1 of 4 approves" decision evaluation with duplicate-decision guard
 *  - Lead conversion discount gate & approved net fee carryover
 *  - Structured Gmail SMTP alert email content builders
 */

import {
  Course,
  DiscountApprovalConfig,
  DiscountApprovalRequest,
  DiscountType,
  EmailServiceConfig,
  Lead,
  ManagementApproverSeat,
  User,
} from '../types/crm';

export interface DiscountBreakdownResult {
  valid: boolean;
  error?: string;
  standardFee: number;
  discountAmountINR: number;
  discountPercent: number;
  netPayableFee: number;
}

export interface DiscountDecisionEvaluation {
  ok: boolean;
  alreadyDecided?: boolean;
  error?: string;
  updatedRequest?: DiscountApprovalRequest;
  leadPatch?: Partial<Lead>;
  otherManagerEmails?: string[];
}

export interface LeadConversionGateResult {
  blocked: boolean;
  reason?: string;
  pendingRequestId?: string;
  standardFee?: number;
  approvedDiscountAmount?: number;
  approvedNetFee?: number;
}

export function resolveLeadStandardCourseFee(lead: Lead, courses: Course[]): {
  courseId?: string;
  courseName: string;
  standardFee: number;
} {
  const byId = lead.Course__c ? courses.find(c => c.id === lead.Course__c) : undefined;
  const byName = !byId && lead.CourseName__c
    ? courses.find(c => c.Name.toLowerCase() === String(lead.CourseName__c).toLowerCase())
    : undefined;
  const matched = byId || byName;

  if (matched) {
    return {
      courseId: matched.id,
      courseName: matched.Name,
      standardFee: Number(matched.Course_Fee__c) || 0,
    };
  }

  return {
    courseId: lead.Course__c,
    courseName: lead.CourseName__c || 'Selected Course',
    standardFee: Number(lead.Standard_Course_Fee__c) || 0,
  };
}

export function computeDiscountBreakdown(
  standardFee: number,
  discountType: DiscountType,
  requestedValue: number
): DiscountBreakdownResult {
  const fee = Math.round(Number(standardFee));
  const rawVal = Number(requestedValue);

  if (!Number.isFinite(fee) || fee <= 0) {
    return {
      valid: false,
      error: 'Please link a Course with a valid Course Fee (INR) on this Lead before requesting a discount.',
      standardFee: 0,
      discountAmountINR: 0,
      discountPercent: 0,
      netPayableFee: 0,
    };
  }

  if (!Number.isFinite(rawVal) || rawVal <= 0) {
    return {
      valid: false,
      error: 'Requested discount must be greater than zero.',
      standardFee: fee,
      discountAmountINR: 0,
      discountPercent: 0,
      netPayableFee: fee,
    };
  }

  let discountAmountINR = 0;
  let discountPercent = 0;

  if (discountType === 'Percentage') {
    if (rawVal > 95) {
      return {
        valid: false,
        error: 'Discount percentage cannot exceed 95% of the standard course fee.',
        standardFee: fee,
        discountAmountINR: 0,
        discountPercent: 0,
        netPayableFee: fee,
      };
    }
    discountPercent = Math.round(rawVal * 100) / 100;
    discountAmountINR = Math.round((fee * discountPercent) / 100);
  } else {
    discountAmountINR = Math.round(rawVal);
    if (discountAmountINR >= fee) {
      return {
        valid: false,
        error: 'Requested discount (INR) must be less than the standard course fee.',
        standardFee: fee,
        discountAmountINR: 0,
        discountPercent: 0,
        netPayableFee: fee,
      };
    }
    discountPercent = Math.round(((discountAmountINR / fee) * 100) * 100) / 100;
  }

  if (discountAmountINR <= 0 || discountAmountINR >= fee) {
    return {
      valid: false,
      error: 'Computed discount must be at least ₹1 and strictly less than the course fee.',
      standardFee: fee,
      discountAmountINR: 0,
      discountPercent: 0,
      netPayableFee: fee,
    };
  }

  return {
    valid: true,
    standardFee: fee,
    discountAmountINR,
    discountPercent,
    netPayableFee: fee - discountAmountINR,
  };
}

/**
 * Builds the default 4-member Management approval panel from active Super Admins and Admins.
 */
export function createDefaultDiscountApprovalConfig(users: User[]): DiscountApprovalConfig {
  const managementCandidates = users.filter(u => {
    const role = (u.UserRoleName || u.role || '').trim();
    return Boolean(u.IsActive ?? u.active ?? true) && !Boolean(u.IsFrozen) && (role === 'Super Admin' || role === 'Admin');
  });

  // Sort Super Admins first, then Admins, capping to 4 Management seats
  const sorted = [...managementCandidates].sort((a, b) => {
    const roleA = (a.UserRoleName || a.role) === 'Super Admin' ? 0 : 1;
    const roleB = (b.UserRoleName || b.role) === 'Super Admin' ? 0 : 1;
    return roleA - roleB;
  });

  const approvers: ManagementApproverSeat[] = sorted.slice(0, 4).map(u => ({
    userId: u.id,
    name: u.Name || u.name,
    role: u.UserRoleName || u.role || 'Admin',
    email: u.Email || u.email || '',
    isActive: true,
  }));

  return {
    id: 'discount-approval-config-primary',
    isEnabled: true,
    quorumMode: 'ANY_ONE',
    maxApproverSlots: 4,
    blockLeadConversionWhilePending: true,
    maxRecommendedDiscountPercent: 25,
    approvers,
  };
}

export function createDefaultEmailServiceConfig(): EmailServiceConfig {
  return {
    id: 'email-service-config-primary',
    isEnabled: true,
    senderDisplayName: 'SV Professionals CRM Alerts',
    replyToEmail: 'admissions@svprofessionals.in',
    notifyManagersOnDiscountRequest: true,
    notifyCounsellorOnDiscountDecision: true,
    notifyOtherManagersOnResolution: true,
    lastTestStatus: 'Sandbox Logged',
    lastTestSummary: 'Ready for Normal Gmail SMTP (Google App Password) or Sandbox Mode logging.',
  };
}

export function getActiveApprovers(config: DiscountApprovalConfig): ManagementApproverSeat[] {
  return (config.approvers || []).filter(a => a.isActive && a.userId).slice(0, 4);
}

export function canUserDecideDiscountApproval(
  actor: Pick<User, 'id' | 'UserRoleName' | 'role' | 'IsActive' | 'IsFrozen'>,
  request: DiscountApprovalRequest,
  config?: DiscountApprovalConfig
): boolean {
  if (actor.IsFrozen || actor.IsActive === false) return false;
  const role = (actor.UserRoleName || actor.role || '').trim();
  if (role === 'Super Admin' || role === 'Admin') return true;
  if (request.approverUserIds.includes(actor.id)) return true;
  if (config) {
    const inActiveConfig = getActiveApprovers(config).some(a => a.userId === actor.id);
    if (inActiveConfig) return true;
  }
  return false;
}

export function isApprovalRequestPendingForUser(
  request: DiscountApprovalRequest,
  user: Pick<User, 'id' | 'UserRoleName' | 'role' | 'IsActive' | 'IsFrozen'>,
  config?: DiscountApprovalConfig
): boolean {
  return request.status === 'Pending Approval' && canUserDecideDiscountApproval(user, request, config);
}

/**
 * Evaluates a single-level Managers Approval Queue decision.
 * First valid manager decision completes the workflow immediately; subsequent clicks are rejected cleanly.
 */
export function evaluateDiscountDecision(
  request: DiscountApprovalRequest,
  decision: 'Approved' | 'Rejected',
  actor: User,
  remarks: string,
  nowStr: string,
  config?: DiscountApprovalConfig
): DiscountDecisionEvaluation {
  if (!canUserDecideDiscountApproval(actor, request, config)) {
    return {
      ok: false,
      error: `${actor.Name || actor.name} is not a Manager in the Managers Approval Queue.`,
    };
  }

  if (request.status !== 'Pending Approval') {
    const decidedInfo = request.decidedByName
      ? ` by ${request.decidedByName}${request.decidedAt ? ` on ${request.decidedAt}` : ''}`
      : '';
    return {
      ok: false,
      alreadyDecided: true,
      error: `This discount request is already ${request.status}${decidedInfo}. No further action is required.`,
    };
  }

  const trimmedRemarks = String(remarks || '').trim();
  if (decision === 'Rejected' && trimmedRemarks.length < 3) {
    return {
      ok: false,
      error: 'Please enter rejection remarks (at least 3 characters) so the counsellor knows why.',
    };
  }

  const actorName = actor.Name || actor.name;
  const actorEmail = actor.Email || actor.email || '';

  const updatedRequest: DiscountApprovalRequest = {
    ...request,
    status: decision,
    decidedByUserId: actor.id,
    decidedByName: actorName,
    decidedByEmail: actorEmail,
    decidedAt: nowStr,
    decisionRemarks: trimmedRemarks || (decision === 'Approved' ? 'Approved by Management.' : ''),
  };

  const leadPatch: Partial<Lead> =
    decision === 'Approved'
      ? {
          Discount_Approval_Status__c: 'Approved',
          Active_Discount_Request_Id__c: request.id,
          Standard_Course_Fee__c: request.standardFee,
          Requested_Discount_Amount__c: request.discountAmountINR,
          Requested_Discount_Percent__c: request.discountPercent,
          Approved_Discount_Amount__c: request.discountAmountINR,
          Approved_Net_Fee__c: request.netPayableFee,
          Discount_Approved_By__c: actorName,
          Discount_Approval_Date__c: nowStr,
        }
      : {
          Discount_Approval_Status__c: 'Rejected',
          Active_Discount_Request_Id__c: request.id,
          Standard_Course_Fee__c: request.standardFee,
          Requested_Discount_Amount__c: request.discountAmountINR,
          Requested_Discount_Percent__c: request.discountPercent,
          Approved_Discount_Amount__c: 0,
          Approved_Net_Fee__c: request.standardFee,
          Discount_Approved_By__c: undefined,
          Discount_Approval_Date__c: nowStr,
        };

  const otherManagerEmails = request.approverEmails.filter(
    e => e && e.toLowerCase() !== actorEmail.toLowerCase()
  );

  return {
    ok: true,
    updatedRequest,
    leadPatch,
    otherManagerEmails,
  };
}

/**
 * Enforces the Lead-stage approval gate during Lead conversion and returns pre-filled approved fee data.
 */
export function checkLeadConversionDiscountGate(
  lead: Lead,
  requestsForLead: DiscountApprovalRequest[]
): LeadConversionGateResult {
  const pendingReq = requestsForLead.find(r => r.status === 'Pending Approval');
  if (lead.Discount_Approval_Status__c === 'Pending Approval' || pendingReq) {
    return {
      blocked: true,
      pendingRequestId: pendingReq?.id || lead.Active_Discount_Request_Id__c,
      reason:
        'A student discount request is currently Pending Management Approval (any 1 of 4 Management approvers must approve before converting this Lead).',
    };
  }

  const latestApproved = requestsForLead.find(r => r.status === 'Approved');
  if (lead.Discount_Approval_Status__c === 'Approved' || latestApproved) {
    const standardFee = latestApproved?.standardFee ?? lead.Standard_Course_Fee__c;
    const approvedDiscountAmount =
      latestApproved?.discountAmountINR ?? lead.Approved_Discount_Amount__c;
    const approvedNetFee = latestApproved?.netPayableFee ?? lead.Approved_Net_Fee__c;
    return {
      blocked: false,
      standardFee,
      approvedDiscountAmount,
      approvedNetFee,
    };
  }

  return { blocked: false };
}

function formatInrSimple(amount: number): string {
  return `₹${Math.round(Number(amount) || 0).toLocaleString('en-IN')}`;
}

function escapeEmailHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildDiscountRequestEmailContent(
  request: DiscountApprovalRequest,
  appUrl?: string
): { subject: string; text: string; html: string } {
  const subject = `[Approval Needed] Student Discount ${formatInrSimple(request.discountAmountINR)} (${request.discountPercent}%) — ${request.leadName}`;
  const crmLink = appUrl ? appUrl.replace(/\/+$/, '') : '';

  const text = [
    'Dear Management Panel,',
    '',
    `${request.requestedByName} has requested a student fee discount at the Lead stage and the Lead is now awaiting 1-level Management approval.`,
    '',
    'SINGLE-LEVEL QUORUM: Any 1 of the 4 Management approvers can approve or reject — the first decision completes the process immediately.',
    '',
    `Request Code: ${request.requestCode}`,
    `Student / Lead: ${request.leadName}${request.leadPhone ? ` (${request.leadPhone})` : ''}`,
    `Course: ${request.courseName}`,
    `Standard Course Fee: ${formatInrSimple(request.standardFee)}`,
    `Requested Discount: ${formatInrSimple(request.discountAmountINR)} (${request.discountPercent}%)`,
    `Net Payable Fee After Discount: ${formatInrSimple(request.netPayableFee)}`,
    `Requested By: ${request.requestedByName} (${request.requestedByEmail})`,
    `Justification: ${request.justification}`,
    `Management Panel (4): ${request.approverNames.join(', ')}`,
    ...(crmLink ? ['', `Open SV CRM Approvals: ${crmLink}`] : []),
  ].join('\n');

  const html = `
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:640px;margin:0 auto;border:1px solid #d8dde6;border-radius:8px;overflow:hidden;background:#ffffff;">
      <div style="background:#0b2545;color:#ffffff;padding:18px 22px;">
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;font-weight:700;">SV CRM · 1-Level Lead Discount Approval</div>
        <div style="font-size:17px;font-weight:700;margin-top:4px;">Discount Approval Requested — ${escapeEmailHtml(request.leadName)}</div>
      </div>
      <div style="padding:20px 22px;font-size:13px;color:#1e293b;line-height:1.6;">
        <p style="margin:0 0 14px 0;">
          <strong>${escapeEmailHtml(request.requestedByName)}</strong> requested a student fee discount at the Lead stage.
          <strong>Any 1 of the 4 Management approvers</strong> can approve or reject to complete this request immediately.
        </p>
        <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;width:42%;">Request Code</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">${escapeEmailHtml(request.requestCode)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Student / Lead</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${escapeEmailHtml(request.leadName)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Course</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${escapeEmailHtml(request.courseName)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Standard Fee</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">${formatInrSimple(request.standardFee)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#fffbeb;font-weight:700;color:#b45309;">Requested Discount</td><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#fffbeb;font-weight:700;color:#b45309;font-family:monospace;">${formatInrSimple(request.discountAmountINR)} (${request.discountPercent}%)</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f0fdf4;font-weight:700;color:#15803d;">Net Payable Fee</td><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f0fdf4;font-weight:700;color:#15803d;font-family:monospace;">${formatInrSimple(request.netPayableFee)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Justification</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${escapeEmailHtml(request.justification)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">4-Member Management Panel</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${escapeEmailHtml(request.approverNames.join(', '))}</td></tr>
        </table>
        ${crmLink ? `<p style="margin:16px 0 0 0;"><a href="${escapeEmailHtml(crmLink)}" style="display:inline-block;padding:10px 18px;background:#1e5bc6;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:700;">Review in SV CRM Approvals</a></p>` : ''}
      </div>
      <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 22px;font-size:11px;color:#64748b;">
        SV CRM Automated Gmail Alert · 1-Level Management Approval (Quorum: Any 1 of 4)
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

export function buildDiscountDecisionEmailContent(
  request: DiscountApprovalRequest,
  appUrl?: string
): { subject: string; text: string; html: string } {
  const isApproved = request.status === 'Approved';
  const statusLabel = isApproved ? 'APPROVED' : 'REJECTED';
  const accentColor = isApproved ? '#15803d' : '#dc2626';
  const bgTint = isApproved ? '#f0fdf4' : '#fef2f2';
  const crmLink = appUrl ? appUrl.replace(/\/+$/, '') : '';

  const subject = `[Discount ${statusLabel}] ${request.leadName} (${request.requestCode}) — Decided by ${request.decidedByName || 'Management'}`;

  const text = [
    `Hello ${request.requestedByName},`,
    '',
    `Your Lead discount request (${request.requestCode}) for ${request.leadName} has been ${statusLabel} by ${request.decidedByName || 'Management'}.`,
    '',
    `Course: ${request.courseName}`,
    `Standard Fee: ${formatInrSimple(request.standardFee)}`,
    `Discount Requested: ${formatInrSimple(request.discountAmountINR)} (${request.discountPercent}%)`,
    isApproved
      ? `Approved Net Payable Fee: ${formatInrSimple(request.netPayableFee)} (Lead Conversion is now unlocked with this fee pre-filled)`
      : `Outcome: Rejected — Standard fee ${formatInrSimple(request.standardFee)} applies unless you submit a revised request.`,
    `Decided By: ${request.decidedByName || 'Management'} on ${request.decidedAt || ''}`,
    `Management Remarks: ${request.decisionRemarks || 'None'}`,
    ...(crmLink ? ['', `Open SV CRM: ${crmLink}`] : []),
  ].join('\n');

  const html = `
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:640px;margin:0 auto;border:1px solid #d8dde6;border-radius:8px;overflow:hidden;background:#ffffff;">
      <div style="background:#0b2545;color:#ffffff;padding:18px 22px;">
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;font-weight:700;">SV CRM · Discount Approval Complete</div>
        <div style="font-size:17px;font-weight:700;margin-top:4px;">Discount ${statusLabel} — ${escapeEmailHtml(request.leadName)}</div>
      </div>
      <div style="padding:20px 22px;font-size:13px;color:#1e293b;line-height:1.6;">
        <div style="padding:12px 14px;border-radius:6px;background:${bgTint};border:1px solid ${accentColor}33;color:${accentColor};font-weight:700;margin-bottom:14px;">
          Status: ${statusLabel} · Completed by ${escapeEmailHtml(request.decidedByName || 'Management')} (1-of-4 approval complete)
        </div>
        <table style="width:100%;border-collapse:collapse;margin:12px 0;font-size:13px;">
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;width:42%;">Request Code</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">${escapeEmailHtml(request.requestCode)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Student / Lead</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${escapeEmailHtml(request.leadName)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Course</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${escapeEmailHtml(request.courseName)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Discount</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">${formatInrSimple(request.discountAmountINR)} (${request.discountPercent}%)</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">${isApproved ? 'Approved Net Fee' : 'Standard Fee'}</td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;">${formatInrSimple(isApproved ? request.netPayableFee : request.standardFee)}</td></tr>
          <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;">Management Remarks</td><td style="padding:8px 10px;border:1px solid #e2e8f0;">${escapeEmailHtml(request.decisionRemarks || 'None')}</td></tr>
        </table>
        ${crmLink ? `<p style="margin:14px 0 0 0;"><a href="${escapeEmailHtml(crmLink)}" style="display:inline-block;padding:10px 18px;background:#1e5bc6;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:700;">Open Lead in SV CRM</a></p>` : ''}
      </div>
      <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 22px;font-size:11px;color:#64748b;">
        SV CRM Automated Gmail Alert · Other Management panel members have been informed that this request is resolved.
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}
