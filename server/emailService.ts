/**
 * SV CRM - Server-Side Normal Gmail SMTP Email Service
 * Uses Nodemailer against smtp.gmail.com with Google App Password credentials stored strictly
 * in server-side environment secrets (process.env.GMAIL_USER / process.env.GMAIL_APP_PASSWORD).
 * Falls back cleanly to Sandbox Logging Mode when secrets are not yet configured.
 */

import nodemailer from 'nodemailer';

export interface GmailEnvStatus {
  configured: boolean;
  mode: 'live' | 'sandbox';
  gmailUserMasked: string;
  gmailUser: string;
  fromName: string;
  smtpHost: string;
  smtpPort: number;
}

export interface EmailSendInput {
  to: string[];
  cc?: string[];
  subject: string;
  text: string;
  html?: string;
  fromName?: string;
  replyTo?: string;
}

export interface EmailSendResult {
  ok: boolean;
  mode: 'live' | 'sandbox';
  status: 'Sent' | 'Sandbox Logged' | 'Failed';
  messageId?: string;
  accepted?: string[];
  rejected?: string[];
  message: string;
  error?: string;
  sentAt: string;
}

export interface EmailTestResult {
  ok: boolean;
  mode: 'live' | 'sandbox';
  status: 'Sent' | 'Sandbox Logged' | 'Failed';
  smtpVerified: boolean;
  messageId?: string;
  message: string;
  error?: string;
  checkedAt: string;
}

const EMAIL_REGEX = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[^\s@<>(),;:"[\]]{2,}$/i;

export function isValidEmailAddress(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length >= 5 && trimmed.length <= 160 && EMAIL_REGEX.test(trimmed);
}

export function sanitizeRecipientList(raw: unknown, maxCount = 10): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().toLowerCase();
    if (isValidEmailAddress(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
      if (out.length >= maxCount) break;
    }
  }
  return out;
}

export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) return trimmed ? '***' : '';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}${domain}`;
}

export function getGmailEnvStatus(env: NodeJS.ProcessEnv = process.env): GmailEnvStatus {
  const gmailUser = String(env.GMAIL_USER || '').trim();
  const gmailAppPassword = String(env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim();
  const fromName = String(env.GMAIL_FROM_NAME || 'SV Professionals CRM Alerts').trim() || 'SV Professionals CRM Alerts';
  const smtpHost = String(env.GMAIL_SMTP_HOST || 'smtp.gmail.com').trim() || 'smtp.gmail.com';
  const rawPort = Number(env.GMAIL_SMTP_PORT || 465);
  const smtpPort = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 465;

  const configured = isValidEmailAddress(gmailUser) && gmailAppPassword.length >= 8;
  return {
    configured,
    mode: configured ? 'live' : 'sandbox',
    gmailUserMasked: configured ? maskEmailAddress(gmailUser) : '',
    gmailUser: configured ? gmailUser : '',
    fromName,
    smtpHost,
    smtpPort,
  };
}

export function validateEmailSendInput(body: any): {
  valid: boolean;
  error?: string;
  sanitized?: EmailSendInput;
} {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Email payload must be a JSON object.' };
  }

  const to = sanitizeRecipientList(Array.isArray(body.to) ? body.to : body.to ? [body.to] : [], 10);
  if (to.length === 0) {
    return { valid: false, error: 'At least one valid recipient email address is required.' };
  }

  const cc = sanitizeRecipientList(Array.isArray(body.cc) ? body.cc : [], 10).filter(
    addr => !to.includes(addr)
  );

  const subject = String(body.subject || '').replace(/[\r\n]+/g, ' ').trim();
  if (!subject || subject.length > 240) {
    return { valid: false, error: 'Email subject is required and must be 240 characters or fewer.' };
  }

  const text = String(body.text || '').trim();
  if (!text || text.length > 15000) {
    return { valid: false, error: 'Email body text is required and must be 15,000 characters or fewer.' };
  }

  const fromName = typeof body.fromName === 'string'
    ? body.fromName.replace(/[\r\n<>"]+/g, '').trim().slice(0, 120)
    : undefined;

  const replyTo = isValidEmailAddress(body.replyTo) ? body.replyTo.trim() : undefined;

  // Build safe HTML from sanitized text when caller does not supply pre-rendered safe template HTML,
  // or sanitize/bound supplied HTML length.
  const html = typeof body.html === 'string' && body.html.trim().length > 0 && body.html.length <= 40000
    ? body.html.trim()
    : buildSafePlainTextHtml(subject, text);

  return {
    valid: true,
    sanitized: {
      to,
      cc: cc.length > 0 ? cc : undefined,
      subject,
      text,
      html,
      fromName,
      replyTo,
    },
  };
}

export function buildSafePlainTextHtml(subject: string, text: string): string {
  const safeSubject = escapeHtml(subject);
  const safeParagraphs = escapeHtml(text)
    .split(/\n{2,}/)
    .map(block => `<p style="margin:0 0 12px 0;line-height:1.6;color:#1e293b;">${block.replace(/\n/g, '<br/>')}</p>`)
    .join('');

  return `
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #d8dde6;border-radius:8px;overflow:hidden;background:#ffffff;">
      <div style="background:#0b2545;color:#ffffff;padding:16px 20px;">
        <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#93c5fd;font-weight:700;">SV CRM · SV Professionals India</div>
        <div style="font-size:16px;font-weight:700;margin-top:4px;">${safeSubject}</div>
      </div>
      <div style="padding:20px;font-size:14px;">
        ${safeParagraphs}
      </div>
      <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 20px;font-size:11px;color:#64748b;">
        Sent via SV CRM Gmail Alert Service. Please do not share sensitive credentials via email.
      </div>
    </div>
  `.trim();
}

function createGmailTransporter(env: NodeJS.ProcessEnv) {
  const status = getGmailEnvStatus(env);
  const pass = String(env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim();
  return nodemailer.createTransport({
    host: status.smtpHost,
    port: status.smtpPort,
    secure: status.smtpPort === 465,
    auth: {
      user: status.gmailUser,
      pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

export async function sendGmailSmtpEmail(
  input: EmailSendInput,
  env: NodeJS.ProcessEnv = process.env
): Promise<EmailSendResult> {
  const sentAt = new Date().toISOString();
  const envStatus = getGmailEnvStatus(env);

  if (!envStatus.configured) {
    const sandboxId = `sandbox-gmail-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    return {
      ok: true,
      mode: 'sandbox',
      status: 'Sandbox Logged',
      messageId: sandboxId,
      accepted: [...input.to, ...(input.cc || [])],
      rejected: [],
      message:
        'Gmail SMTP secrets (GMAIL_USER & GMAIL_APP_PASSWORD) are not yet configured. Email payload logged in Sandbox Mode.',
      sentAt,
    };
  }

  try {
    const transporter = createGmailTransporter(env);
    const displayFromName = input.fromName || envStatus.fromName;
    const info = await transporter.sendMail({
      from: `"${displayFromName}" <${envStatus.gmailUser}>`,
      to: input.to.join(', '),
      cc: input.cc && input.cc.length > 0 ? input.cc.join(', ') : undefined,
      replyTo: input.replyTo || envStatus.gmailUser,
      subject: input.subject,
      text: input.text,
      html: input.html || buildSafePlainTextHtml(input.subject, input.text),
    });

    return {
      ok: true,
      mode: 'live',
      status: 'Sent',
      messageId: info.messageId || `gmail-${Date.now().toString(36)}`,
      accepted: Array.isArray(info.accepted) ? info.accepted.map(String) : input.to,
      rejected: Array.isArray(info.rejected) ? info.rejected.map(String) : [],
      message: `Email delivered via Gmail SMTP (${envStatus.gmailUserMasked}).`,
      sentAt,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Gmail SMTP delivery failed.';
    return {
      ok: false,
      mode: 'live',
      status: 'Failed',
      error: errMsg,
      message: `Gmail SMTP error: ${errMsg}`,
      sentAt,
    };
  }
}

export async function testGmailSmtpDelivery(
  toEmail: string,
  fromName: string | undefined,
  env: NodeJS.ProcessEnv = process.env
): Promise<EmailTestResult> {
  const checkedAt = new Date().toISOString();
  if (!isValidEmailAddress(toEmail)) {
    return {
      ok: false,
      mode: getGmailEnvStatus(env).mode,
      status: 'Failed',
      smtpVerified: false,
      error: 'Please enter a valid recipient email address for the test email.',
      message: 'Invalid recipient email address.',
      checkedAt,
    };
  }

  const envStatus = getGmailEnvStatus(env);
  if (!envStatus.configured) {
    return {
      ok: true,
      mode: 'sandbox',
      status: 'Sandbox Logged',
      smtpVerified: false,
      messageId: `sandbox-test-${Date.now().toString(36)}`,
      message:
        'Sandbox Mode active: set GMAIL_USER and GMAIL_APP_PASSWORD in server secrets to verify live Gmail SMTP delivery.',
      checkedAt,
    };
  }

  try {
    const transporter = createGmailTransporter(env);
    await transporter.verify();

    const sendRes = await sendGmailSmtpEmail(
      {
        to: [toEmail.trim()],
        subject: 'SV CRM — Gmail SMTP Connection Verified',
        fromName: fromName || envStatus.fromName,
        text: [
          'Hello,',
          '',
          'This is a live verification email from SV CRM confirming that your Normal Gmail SMTP service (Google App Password) is connected and ready to deliver Lead Discount Approval alerts and student emails.',
          '',
          `Checked At: ${checkedAt}`,
          `SMTP Host: ${envStatus.smtpHost}:${envStatus.smtpPort}`,
          `Sender Account: ${envStatus.gmailUser}`,
        ].join('\n'),
      },
      env
    );

    return {
      ok: sendRes.ok,
      mode: 'live',
      status: sendRes.status,
      smtpVerified: sendRes.ok,
      messageId: sendRes.messageId,
      message: sendRes.message,
      error: sendRes.error,
      checkedAt,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'SMTP verification failed.';
    return {
      ok: false,
      mode: 'live',
      status: 'Failed',
      smtpVerified: false,
      error: errMsg,
      message: `Gmail SMTP connection test failed: ${errMsg}`,
      checkedAt,
    };
  }
}
