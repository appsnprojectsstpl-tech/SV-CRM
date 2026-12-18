/**
 * SV CRM - Discount Approval & Gmail Alert Workflow Orchestrator
 * Coordinates repository mutations, optional Firestore atomic transactions,
 * Normal Gmail SMTP delivery (/api/email/send), and CRM EmailLog auditing.
 */

import { User as FirebaseUser } from 'firebase/auth';
import {
  DiscountApprovalRequest,
  DiscountType,
  EmailLogRecord,
  Lead,
  User,
} from '../types/crm';
import { repository } from '../data/dataLayer';
import {
  sendEmailViaGmailApi,
  sendGmailTestEmailApi,
} from './emailApiClient';
import { commitDiscountDecisionTransaction } from '../firebase/crmFirestore';

export interface DiscountRequestWorkflowResult {
  request: DiscountApprovalRequest;
  lead: Lead;
  emailLog?: EmailLogRecord;
  emailDeliverySummary: string;
}

export interface DiscountDecisionWorkflowResult {
  ok: boolean;
  alreadyDecided?: boolean;
  error?: string;
  request?: DiscountApprovalRequest;
  lead?: Lead;
  emailLog?: EmailLogRecord;
  emailDeliverySummary?: string;
}

export async function submitLeadDiscountRequestWorkflow(
  leadId: string,
  payload: {
    discountType: DiscountType;
    requestedDiscountValue: number;
    justification: string;
  },
  actor: User
): Promise<DiscountRequestWorkflowResult> {
  const { request, lead, emailPayload } = repository.requestLeadDiscount(leadId, payload, actor);
  const emailConfig = repository.getEmailServiceConfig();

  if (!emailConfig.isEnabled || !emailConfig.notifyManagersOnDiscountRequest || emailPayload.to.length === 0) {
    return {
      request,
      lead,
      emailDeliverySummary: 'In-app notifications sent to Management panel (Gmail alert toggle disabled).',
    };
  }

  const sendRes = await sendEmailViaGmailApi(
    {
      to: emailPayload.to,
      subject: emailPayload.subject,
      text: emailPayload.text,
      html: emailPayload.html,
      replyTo: emailConfig.replyToEmail,
      fromName: emailConfig.senderDisplayName,
      triggerType: 'DISCOUNT_REQUEST',
    },
    actor.UserRoleName || actor.role
  );

  const emailLog = repository.recordEmailLog({
    triggerType: 'DISCOUNT_REQUEST',
    toEmails: emailPayload.to,
    subject: emailPayload.subject,
    bodyPreview: `${request.requestedByName} requested ₹${request.discountAmountINR.toLocaleString('en-IN')} (${request.discountPercent}%) discount for ${request.leadName} (${request.courseName}).`,
    status: sendRes.status,
    providerMode: sendRes.providerMode,
    messageId: sendRes.messageId,
    errorMessage: sendRes.error,
    relatedObjectType: 'Lead',
    relatedRecordId: lead.id,
    relatedRecordName: lead.Name,
    approvalRequestId: request.id,
    sentByUserId: actor.id,
    sentByName: actor.Name || actor.name,
  });

  const emailDeliverySummary =
    sendRes.status === 'Sent'
      ? `Gmail alert sent to ${emailPayload.to.length} Management approvers.`
      : sendRes.status === 'Sandbox Logged'
      ? `Gmail alert logged in Sandbox Mode for ${emailPayload.to.length} Management approvers.`
      : `Approval saved, but Gmail alert failed: ${sendRes.error || 'SMTP error'}`;

  return {
    request,
    lead,
    emailLog,
    emailDeliverySummary,
  };
}

export async function decideLeadDiscountWorkflow(
  requestId: string,
  decision: 'Approved' | 'Rejected',
  remarks: string,
  actor: User,
  firebaseUser?: FirebaseUser | null
): Promise<DiscountDecisionWorkflowResult> {
  const res = repository.decideDiscountApproval(requestId, decision, remarks, actor);
  if (!res.ok || !res.request) {
    return {
      ok: false,
      alreadyDecided: res.alreadyDecided,
      error: res.error,
    };
  }

  // If authenticated with Firebase, also commit atomically via Firestore runTransaction
  // to guard concurrent first-responder decisions across browser sessions.
  if (firebaseUser && res.lead) {
    try {
      const txRes = await commitDiscountDecisionTransaction(
        res.request,
        res.lead,
        firebaseUser
      );
      if (txRes.alreadyDecided) {
        return {
          ok: false,
          alreadyDecided: true,
          error: txRes.message || 'Another Management approver already finalized this request.',
        };
      }
    } catch (txErr) {
      // Non-fatal fallback when Firestore doc was created locally before cloud sync
      console.warn('Firestore discount approval transaction skipped/fallback:', txErr);
    }
  }

  const emailConfig = repository.getEmailServiceConfig();
  const emailPayload = res.counsellorEmailPayload;

  if (
    !emailConfig.isEnabled ||
    !emailConfig.notifyCounsellorOnDiscountDecision ||
    !emailPayload ||
    emailPayload.to.length === 0
  ) {
    return {
      ok: true,
      request: res.request,
      lead: res.lead,
      emailDeliverySummary: `Request ${decision}. In-app notification delivered to ${res.request.requestedByName}.`,
    };
  }

  const triggerType = decision === 'Approved' ? 'DISCOUNT_APPROVED' : 'DISCOUNT_REJECTED';
  const sendRes = await sendEmailViaGmailApi(
    {
      to: emailPayload.to,
      cc: emailPayload.cc.length > 0 ? emailPayload.cc : undefined,
      subject: emailPayload.subject,
      text: emailPayload.text,
      html: emailPayload.html,
      replyTo: emailConfig.replyToEmail,
      fromName: emailConfig.senderDisplayName,
      triggerType,
    },
    actor.UserRoleName || actor.role
  );

  const emailLog = repository.recordEmailLog({
    triggerType,
    toEmails: emailPayload.to,
    ccEmails: emailPayload.cc.length > 0 ? emailPayload.cc : undefined,
    subject: emailPayload.subject,
    bodyPreview: `${decision} by ${actor.Name || actor.name}: ₹${res.request.discountAmountINR.toLocaleString('en-IN')} (${res.request.discountPercent}%) for ${res.request.leadName}. ${res.request.decisionRemarks || ''}`,
    status: sendRes.status,
    providerMode: sendRes.providerMode,
    messageId: sendRes.messageId,
    errorMessage: sendRes.error,
    relatedObjectType: 'Lead',
    relatedRecordId: res.request.leadId,
    relatedRecordName: res.request.leadName,
    approvalRequestId: res.request.id,
    sentByUserId: actor.id,
    sentByName: actor.Name || actor.name,
  });

  const emailDeliverySummary =
    sendRes.status === 'Sent'
      ? `Gmail ${decision.toLowerCase()} alert sent to ${res.request.requestedByName}${emailPayload.cc.length > 0 ? ` (+${emailPayload.cc.length} managers CC'd)` : ''}.`
      : sendRes.status === 'Sandbox Logged'
      ? `Gmail ${decision.toLowerCase()} alert logged in Sandbox Mode for ${res.request.requestedByName}.`
      : `Decision saved, but Gmail alert failed: ${sendRes.error || 'SMTP error'}`;

  return {
    ok: true,
    request: res.request,
    lead: res.lead,
    emailLog,
    emailDeliverySummary,
  };
}

export async function sendDirectActivityEmailWorkflow(
  payload: {
    toEmail: string;
    ccEmail?: string;
    subject: string;
    body: string;
    relatedObjectType: string;
    relatedRecordId: string;
    relatedRecordName: string;
  },
  actor: User
): Promise<{ ok: boolean; log: EmailLogRecord; message: string }> {
  const emailConfig = repository.getEmailServiceConfig();
  const toList = payload.toEmail
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const ccList = payload.ccEmail
    ? payload.ccEmail
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : [];

  const sendRes = await sendEmailViaGmailApi(
    {
      to: toList,
      cc: ccList.length > 0 ? ccList : undefined,
      subject: payload.subject.trim(),
      text: payload.body.trim(),
      replyTo: actor.Email || emailConfig.replyToEmail,
      fromName: emailConfig.senderDisplayName,
      triggerType: 'DIRECT_CRM_EMAIL',
    },
    actor.UserRoleName || actor.role
  );

  const log = repository.recordEmailLog({
    triggerType: 'DIRECT_CRM_EMAIL',
    toEmails: toList,
    ccEmails: ccList.length > 0 ? ccList : undefined,
    subject: payload.subject.trim(),
    bodyPreview: payload.body.trim().slice(0, 400),
    status: sendRes.status,
    providerMode: sendRes.providerMode,
    messageId: sendRes.messageId,
    errorMessage: sendRes.error,
    relatedObjectType: payload.relatedObjectType,
    relatedRecordId: payload.relatedRecordId,
    relatedRecordName: payload.relatedRecordName,
    sentByUserId: actor.id,
    sentByName: actor.Name || actor.name,
  });

  const ok = sendRes.ok && sendRes.status !== 'Failed';
  const message =
    sendRes.status === 'Sent'
      ? `Email sent via Gmail SMTP to ${toList.join(', ')}.`
      : sendRes.status === 'Sandbox Logged'
      ? `Email logged in Sandbox Mode for ${toList.join(', ')} (add Gmail secrets for live inbox delivery).`
      : sendRes.error || 'Email delivery failed.';

  return { ok, log, message };
}

export async function sendAdminTestEmailWorkflow(
  toEmail: string,
  actor: User
): Promise<{ ok: boolean; log: EmailLogRecord; message: string }> {
  const emailConfig = repository.getEmailServiceConfig();
  const res = await sendGmailTestEmailApi(
    toEmail.trim(),
    emailConfig.senderDisplayName,
    actor.UserRoleName || actor.role
  );

  const log = repository.recordEmailLog({
    triggerType: 'TEST_EMAIL',
    toEmails: [toEmail.trim()],
    subject: '[SV CRM] Gmail SMTP Test Email',
    bodyPreview: `Admin connectivity test triggered by ${actor.Name || actor.name}. Mode: ${res.providerMode}.`,
    status: res.status,
    providerMode: res.providerMode,
    messageId: res.messageId,
    errorMessage: res.error,
    relatedObjectType: 'System',
    relatedRecordId: 'email-service-config-primary',
    relatedRecordName: 'Gmail Email Service',
    sentByUserId: actor.id,
    sentByName: actor.Name || actor.name,
  });

  repository.updateEmailServiceConfig(
    {
      lastTestedAt: new Date().toISOString().replace('T', ' ').substring(0, 19),
      lastTestStatus: res.status,
      lastTestSummary:
        res.status === 'Sent'
          ? `Live Gmail SMTP test delivered to ${toEmail.trim()} (${res.messageId || 'OK'}).`
          : res.status === 'Sandbox Logged'
          ? `Sandbox test logged for ${toEmail.trim()} (configure GMAIL_USER & GMAIL_APP_PASSWORD for live Gmail delivery).`
          : `Test failed: ${res.error || 'SMTP error'}`,
    },
    actor
  );

  return {
    ok: res.ok && res.status !== 'Failed',
    log,
    message:
      res.status === 'Sent'
        ? `Live Gmail test email delivered to ${toEmail.trim()}.`
        : res.status === 'Sandbox Logged'
        ? `Test email logged in Sandbox Mode for ${toEmail.trim()}.`
        : res.error || 'Test email failed.',
  };
}
