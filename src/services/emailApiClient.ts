/**
 * SV CRM - Client API Wrapper for Server-Side Normal Gmail SMTP Email Service
 * Security: Never accesses Gmail credentials or App Passwords in browser code.
 * Routes all outbound emails through authenticated /api/email/* backend endpoints.
 */

import { auth } from '../firebase/firebase';

export interface GmailHealthResponse {
  ok: boolean;
  envStatus: {
    configured: boolean;
    mode: 'live' | 'sandbox';
    gmailUserMasked: string;
    gmailUser: string;
    fromName: string;
    smtpHost: string;
    smtpPort: number;
  };
  stats: {
    sentCount: number;
    sandboxCount: number;
    failedCount: number;
    lastSentAt: string | null;
  };
}

export interface EmailSendPayload {
  to: string[];
  cc?: string[];
  subject: string;
  text: string;
  html?: string;
  fromName?: string;
  replyTo?: string;
  triggerType?: string;
}

export interface EmailSendApiResponse {
  ok: boolean;
  mode: 'live' | 'sandbox';
  providerMode: 'Gmail SMTP' | 'Sandbox';
  status: 'Sent' | 'Sandbox Logged' | 'Failed';
  messageId?: string;
  accepted?: string[];
  rejected?: string[];
  message: string;
  error?: string;
  sentAt: string;
}

export interface EmailTestApiResponse {
  ok: boolean;
  mode: 'live' | 'sandbox';
  providerMode: 'Gmail SMTP' | 'Sandbox';
  status: 'Sent' | 'Sandbox Logged' | 'Failed';
  smtpVerified: boolean;
  messageId?: string;
  message: string;
  error?: string;
  checkedAt: string;
}

function toProviderMode(mode?: string): 'Gmail SMTP' | 'Sandbox' {
  return mode === 'live' ? 'Gmail SMTP' : 'Sandbox';
}

async function buildCrmEmailHeaders(userRole?: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-SV-CRM-Client': 'sv-crm-web',
  };
  if (userRole) {
    headers['X-SV-CRM-Role'] = userRole;
  }
  try {
    const currentFbUser = auth.currentUser;
    if (currentFbUser) {
      const token = await currentFbUser.getIdToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
  } catch {
    // Non-blocking fallback when running local preview before Google sign-in
  }
  return headers;
}

export async function fetchGmailHealth(userRole?: string): Promise<GmailHealthResponse | null> {
  try {
    const res = await fetch('/api/email/health', {
      method: 'GET',
      headers: await buildCrmEmailHeaders(userRole),
    });
    if (!res.ok) return null;
    return (await res.json()) as GmailHealthResponse;
  } catch {
    return null;
  }
}

export async function sendEmailViaGmailApi(
  payload: EmailSendPayload,
  userRole?: string
): Promise<EmailSendApiResponse> {
  try {
    const res = await fetch('/api/email/send', {
      method: 'POST',
      headers: await buildCrmEmailHeaders(userRole),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as Omit<EmailSendApiResponse, 'providerMode'>;
    return {
      ...data,
      providerMode: toProviderMode(data.mode),
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'sandbox',
      providerMode: 'Sandbox',
      status: 'Failed',
      error: err instanceof Error ? err.message : 'Unable to reach Gmail SMTP API endpoint.',
      message: err instanceof Error ? err.message : 'Unable to reach Gmail SMTP API endpoint.',
      sentAt: new Date().toISOString(),
    };
  }
}

export async function sendGmailTestEmailApi(
  toEmail: string,
  fromName: string | undefined,
  userRole: string
): Promise<EmailTestApiResponse> {
  try {
    const res = await fetch('/api/email/test', {
      method: 'POST',
      headers: await buildCrmEmailHeaders(userRole),
      body: JSON.stringify({ toEmail, fromName }),
    });
    const data = (await res.json()) as Omit<EmailTestApiResponse, 'providerMode'>;
    return {
      ...data,
      providerMode: toProviderMode(data.mode),
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'sandbox',
      providerMode: 'Sandbox',
      status: 'Failed',
      smtpVerified: false,
      error: err instanceof Error ? err.message : 'Unable to reach Gmail test endpoint.',
      message: err instanceof Error ? err.message : 'Unable to reach Gmail test endpoint.',
      checkedAt: new Date().toISOString(),
    };
  }
}
