/**
 * SV CRM - Client API Wrapper for Server-Side Meta WhatsApp Cloud API & Insights Proxy
 * Security: Never accesses Meta secrets or tokens in browser code. Always routes through
 * authenticated /api/* endpoints on the Express backend.
 */

import { auth } from '../firebase/firebase';

export interface MetaEnvStatusDto {
  accessTokenConfigured: boolean;
  appSecretConfigured: boolean;
  verifyTokenConfigured: boolean;
  phoneNumberIdConfigured: boolean;
  wabaIdConfigured: boolean;
  adsTokenConfigured: boolean;
  graphApiVersion: string;
  defaultPhoneNumberId: string;
  defaultWabaId: string;
  mode: 'live' | 'sandbox';
}

export interface WhatsAppHealthStatsDto {
  processedCount: number;
  failedCount: number;
  pendingSyncCount: number;
  dedupCacheSize: number;
  lastWebhookAt: string | null;
}

export interface WhatsAppHealthResponse {
  ok: boolean;
  webhookUrl: string;
  envStatus: MetaEnvStatusDto;
  stats: WhatsAppHealthStatsDto;
}

export interface WhatsAppTestConnectionResponse {
  ok: boolean;
  mode: 'live' | 'sandbox';
  status: 'Connected' | 'Sandbox Ready' | 'Error';
  verifiedName?: string;
  displayPhoneNumber?: string;
  qualityRating?: string;
  graphApiVersion: string;
  message: string;
  checkedAt: string;
}

export interface WhatsAppSendRequest {
  toPhone: string;
  phoneNumberId?: string;
  text?: string;
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
}

export interface WhatsAppSendResponse {
  ok: boolean;
  mode: 'live' | 'sandbox';
  waMessageId?: string;
  status: 'sent' | 'failed';
  error?: string;
  httpStatus?: number;
  attempts: number;
}

export interface ServerQueuedEventDto {
  id: string;
  kind: 'message' | 'status';
  receivedAt: string;
  acked: boolean;
  message?: {
    eventId: string;
    waMessageId: string;
    fromPhone: string;
    waContactId: string;
    profileName: string;
    messageType: 'text' | 'template' | 'interactive' | 'image' | 'document' | 'other';
    text: string;
    timestamp: string;
    phoneNumberId: string;
    displayPhoneNumber: string;
    referral?: {
      sourceUrl?: string;
      sourceType?: string;
      sourceId?: string;
      headline?: string;
      body?: string;
      mediaType?: string;
      ctwaClid?: string;
      campaignId?: string;
      sourcePlatform?: 'Facebook' | 'Instagram' | 'WhatsApp';
    };
  };
  statusUpdate?: {
    eventId: string;
    waMessageId: string;
    recipientId: string;
    status: 'sent' | 'delivered' | 'read' | 'failed';
    timestamp: string;
    phoneNumberId: string;
    errorReason?: string;
  };
}

export interface ServerWebhookLogDto {
  id: string;
  eventId: string;
  receivedAt: string;
  eventType: 'message' | 'status' | 'unknown';
  status: 'Processed' | 'Duplicate Skipped' | 'Failed' | 'Retried';
  retryCount: number;
  errorMessage?: string;
  phoneNumberId?: string;
  fromPhone?: string;
  summary: string;
}

export interface WhatsAppEventsResponse {
  ok: boolean;
  events: ServerQueuedEventDto[];
  logs: ServerWebhookLogDto[];
  stats: WhatsAppHealthStatsDto;
}

export interface MetaInsightsResponse {
  ok: boolean;
  configured: boolean;
  mode: 'live' | 'unconfigured';
  campaigns: Array<{
    metaCampaignId: string;
    campaignName: string;
    spendINR: number;
    impressions: number;
    clicks: number;
  }>;
  message: string;
}

async function buildCrmHeaders(userRole?: string): Promise<Record<string, string>> {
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
    // Non-blocking: fall back to X-SV-CRM-Client header when offline/unauthenticated
  }
  return headers;
}

export async function fetchWhatsAppHealth(userRole?: string): Promise<WhatsAppHealthResponse | null> {
  try {
    const res = await fetch('/api/whatsapp/health', {
      method: 'GET',
      headers: await buildCrmHeaders(userRole),
    });
    if (!res.ok) return null;
    return (await res.json()) as WhatsAppHealthResponse;
  } catch {
    return null;
  }
}

export async function testWhatsAppConnection(
  phoneNumberId: string | undefined,
  userRole: string
): Promise<WhatsAppTestConnectionResponse> {
  const res = await fetch('/api/whatsapp/test-connection', {
    method: 'POST',
    headers: await buildCrmHeaders(userRole),
    body: JSON.stringify({ phoneNumberId }),
  });
  const data = await res.json();
  return data as WhatsAppTestConnectionResponse;
}

export async function sendWhatsAppViaApi(
  payload: WhatsAppSendRequest,
  userRole?: string
): Promise<WhatsAppSendResponse> {
  try {
    const res = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers: await buildCrmHeaders(userRole),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    return data as WhatsAppSendResponse;
  } catch (err) {
    return {
      ok: false,
      mode: 'sandbox',
      status: 'failed',
      error: err instanceof Error ? err.message : 'Unable to reach WhatsApp Cloud API proxy.',
      attempts: 1,
    };
  }
}

export async function simulateMetaWebhookApi(
  payload: Record<string, any>,
  userRole: string,
  forceFail = false
): Promise<{
  ok: boolean;
  acceptedMessages?: number;
  acceptedStatuses?: number;
  skippedDuplicates?: number;
  failedCount?: number;
  error?: string;
}> {
  const res = await fetch('/api/whatsapp/simulate-webhook', {
    method: 'POST',
    headers: await buildCrmHeaders(userRole),
    body: JSON.stringify({ payload, forceFail }),
  });
  return (await res.json()) as any;
}

export async function fetchPendingWhatsAppEvents(userRole?: string): Promise<WhatsAppEventsResponse | null> {
  try {
    const res = await fetch('/api/whatsapp/events', {
      method: 'GET',
      headers: await buildCrmHeaders(userRole),
    });
    if (!res.ok) return null;
    return (await res.json()) as WhatsAppEventsResponse;
  } catch {
    return null;
  }
}

export async function acknowledgeWhatsAppEvents(eventIds: string[], userRole?: string): Promise<boolean> {
  if (eventIds.length === 0) return true;
  try {
    const res = await fetch('/api/whatsapp/events/ack', {
      method: 'POST',
      headers: await buildCrmHeaders(userRole),
      body: JSON.stringify({ eventIds }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function retryFailedWebhookLogApi(
  logId: string,
  userRole: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch(`/api/whatsapp/events/${encodeURIComponent(logId)}/retry`, {
    method: 'POST',
    headers: await buildCrmHeaders(userRole),
  });
  return (await res.json()) as { ok: boolean; message: string };
}

export async function fetchMetaAdsInsightsApi(userRole: string): Promise<MetaInsightsResponse> {
  const res = await fetch('/api/meta/insights', {
    method: 'GET',
    headers: await buildCrmHeaders(userRole),
  });
  return (await res.json()) as MetaInsightsResponse;
}
