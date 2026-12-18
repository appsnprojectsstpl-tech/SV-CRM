/**
 * SV CRM - Staff Welcome & Login-Ready Gmail Notification Workflow
 * Automatically notifies newly created staff users via live Gmail SMTP (without passwords).
 */

import { EmailLogRecord, User } from '../types/crm';
import { repository } from '../data/dataLayer';
import { sendEmailViaGmailApi } from './emailApiClient';
import {
  buildStaffWelcomeEmailContent,
  StaffOnboardingMode,
} from '../utils/staffWelcomeEmail';

export interface StaffWelcomeEmailResult {
  status: 'Sent' | 'Sandbox Logged' | 'Failed' | 'Skipped';
  providerMode?: 'Gmail SMTP' | 'Sandbox';
  message: string;
  emailLog?: EmailLogRecord;
}

export async function sendStaffWelcomeEmailWorkflow(
  newUser: User,
  actor: User,
  options: {
    appUrl?: string;
    onboardingMode?: StaffOnboardingMode;
  } = {}
): Promise<StaffWelcomeEmailResult> {
  const recipient = String(newUser.Email || newUser.email || newUser.Username || '').trim().toLowerCase();
  if (!recipient || !recipient.includes('@')) {
    return {
      status: 'Skipped',
      message: 'No valid work email address found for welcome notification.',
    };
  }

  const emailConfig = repository.getEmailServiceConfig();
  if (!emailConfig.isEnabled) {
    return {
      status: 'Skipped',
      message: 'Gmail Email Service is currently paused in Setup -> Email Service.',
    };
  }

  const content = buildStaffWelcomeEmailContent(newUser, {
    appUrl: options.appUrl,
    createdByName: actor.Name || actor.name,
    onboardingMode: options.onboardingMode || 'email_setup_link',
  });

  const sendRes = await sendEmailViaGmailApi(
    {
      to: content.to,
      subject: content.subject,
      text: content.text,
      html: content.html,
      replyTo: actor.Email || emailConfig.replyToEmail,
      fromName: emailConfig.senderDisplayName,
      triggerType: 'STAFF_WELCOME',
    },
    actor.UserRoleName || actor.role
  );

  const emailLog = repository.recordEmailLog({
    triggerType: 'STAFF_WELCOME',
    toEmails: content.to,
    subject: content.subject,
    bodyPreview: content.bodyPreview,
    status: sendRes.status,
    providerMode: sendRes.providerMode,
    messageId: sendRes.messageId,
    errorMessage: sendRes.error,
    relatedObjectType: 'User',
    relatedRecordId: newUser.id,
    relatedRecordName: newUser.Name || newUser.name,
    sentByUserId: actor.id,
    sentByName: actor.Name || actor.name,
  });

  const message =
    sendRes.status === 'Sent'
      ? `Welcome email sent via Gmail SMTP to ${recipient}.`
      : sendRes.status === 'Sandbox Logged'
      ? `Welcome email logged in Sandbox Mode for ${recipient}.`
      : `Staff account created, but welcome email failed: ${sendRes.error || 'SMTP error'}`;

  return {
    status: sendRes.status,
    providerMode: sendRes.providerMode,
    message,
    emailLog,
  };
}
