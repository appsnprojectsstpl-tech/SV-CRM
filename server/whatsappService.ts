/**
 * SV CRM - Official Meta WhatsApp Business Platform (Cloud API) Server Service
 * Handles:
 *  - Timing-safe webhook verification (GET hub.verify_token)
 *  - HMAC-SHA256 X-Hub-Signature-256 verification on raw webhook payloads
 *  - Structured extraction of incoming messages, contacts, referral ad metadata & delivery/read statuses
 *  - Idempotent wamid deduplication & recoverable dead-letter / retry log queue
 *  - Outbound Graph API v21.0 text & template messaging with 429 rate-limit backoff
 *  - Live connection health test & optional Meta Marketing API insights fetch
 *
 * Security: Strictly allowlists https://graph.facebook.com and keeps all tokens in process.env.
 */

import crypto from 'node:crypto';

export type WebhookEventStatus = 'Processed' | 'Duplicate Skipped' | 'Failed' | 'Retried';

export interface ParsedMetaReferral {
  sourceUrl?: string;
  sourceType?: string; // e.g. 'ad' | 'post'
  sourceId?: string; // Meta Ad ID
  headline?: string;
  body?: string;
  mediaType?: string;
  ctwaClid?: string;
  campaignId?: string; // Optional Meta Campaign ID if forwarded/custom
  sourcePlatform?: 'Facebook' | 'Instagram' | 'WhatsApp';
}

export interface ParsedIncomingWhatsAppMessage {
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
  referral?: ParsedMetaReferral;
}

export interface ParsedWhatsAppStatusUpdate {
  eventId: string;
  waMessageId: string;
  recipientId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp: string;
  phoneNumberId: string;
  errorReason?: string;
}

export interface ServerWebhookLogEntry {
  id: string;
  eventId: string;
  receivedAt: string;
  eventType: 'message' | 'status' | 'unknown';
  status: WebhookEventStatus;
  retryCount: number;
  errorMessage?: string;
  phoneNumberId?: string;
  fromPhone?: string;
  summary: string;
  rawPayload?: Record<string, any>;
}

export interface QueuedInboundEvent {
  id: string;
  kind: 'message' | 'status';
  receivedAt: string;
  acked: boolean;
  message?: ParsedIncomingWhatsAppMessage;
  statusUpdate?: ParsedWhatsAppStatusUpdate;
}

export interface MetaEnvStatus {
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

const META_GRAPH_HOST = 'https://graph.facebook.com';
const SAFE_ID_REGEX = /^[a-zA-Z0-9_.\-:]+$/;
const MAX_LOGS = 200;
const MAX_EVENTS = 250;

export function getMetaEnvStatus(env: NodeJS.ProcessEnv = process.env): MetaEnvStatus {
  const accessTokenConfigured = Boolean(env.META_WA_ACCESS_TOKEN && env.META_WA_ACCESS_TOKEN.trim().length > 10);
  const appSecretConfigured = Boolean(env.META_APP_SECRET && env.META_APP_SECRET.trim().length >= 8);
  const verifyTokenConfigured = Boolean(env.META_WEBHOOK_VERIFY_TOKEN && env.META_WEBHOOK_VERIFY_TOKEN.trim().length >= 4);
  const defaultPhoneNumberId = (env.META_WA_PHONE_NUMBER_ID || '').trim();
  const defaultWabaId = (env.META_WA_BUSINESS_ACCOUNT_ID || '').trim();
  const phoneNumberIdConfigured = defaultPhoneNumberId.length > 0;
  const wabaIdConfigured = defaultWabaId.length > 0;
  const adsTokenConfigured = Boolean(env.META_ADS_ACCESS_TOKEN && env.META_ADS_ACCESS_TOKEN.trim().length > 10);
  const rawVersion = (env.META_GRAPH_API_VERSION || 'v21.0').trim();
  const graphApiVersion = /^v\d+\.\d+$/.test(rawVersion) ? rawVersion : 'v21.0';

  return {
    accessTokenConfigured,
    appSecretConfigured,
    verifyTokenConfigured,
    phoneNumberIdConfigured,
    wabaIdConfigured,
    adsTokenConfigured,
    graphApiVersion,
    defaultPhoneNumberId,
    defaultWabaId,
    mode: accessTokenConfigured && phoneNumberIdConfigured ? 'live' : 'sandbox',
  };
}

/**
 * Timing-safe string comparison to prevent side-channel verification leaks.
 */
export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies Meta webhook GET handshake (`hub.mode=subscribe&hub.verify_token=...&hub.challenge=...`).
 */
export function verifyWebhookChallenge(
  params: { mode?: string; token?: string; challenge?: string },
  expectedVerifyToken?: string
): { ok: boolean; statusCode: number; body: string } {
  const mode = String(params.mode || '').trim();
  const token = String(params.token || '').trim();
  const challenge = String(params.challenge || '').trim();

  if (mode !== 'subscribe' || !challenge) {
    return { ok: false, statusCode: 400, body: 'Missing subscribe mode or challenge' };
  }
  if (!expectedVerifyToken || !expectedVerifyToken.trim()) {
    return { ok: false, statusCode: 503, body: 'META_WEBHOOK_VERIFY_TOKEN not configured on server' };
  }
  if (!safeTimingEqual(token, expectedVerifyToken.trim())) {
    return { ok: false, statusCode: 403, body: 'Webhook verify token mismatch' };
  }
  return { ok: true, statusCode: 200, body: challenge };
}

/**
 * Computes and verifies Meta's `X-Hub-Signature-256: sha256=<hex>` header against raw body bytes.
 */
export function computeMetaHmacSignature(rawBody: Buffer | string, appSecret: string): string {
  const hmac = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  return `sha256=${hmac}`;
}

export function verifyMetaWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  appSecret: string | undefined
): { valid: boolean; enforced: boolean; reason?: string } {
  if (!appSecret || !appSecret.trim()) {
    return { valid: true, enforced: false, reason: 'META_APP_SECRET not configured (sandbox verification bypassed)' };
  }
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return { valid: false, enforced: true, reason: 'Missing or malformed X-Hub-Signature-256 header' };
  }
  const expected = computeMetaHmacSignature(rawBody, appSecret.trim());
  const matches = safeTimingEqual(signatureHeader.trim(), expected);
  return matches
    ? { valid: true, enforced: true }
    : { valid: false, enforced: true, reason: 'HMAC-SHA256 signature verification failed' };
}

function inferPlatformFromReferral(referral: Record<string, any>): 'Facebook' | 'Instagram' | 'WhatsApp' {
  const url = String(referral.source_url || '').toLowerCase();
  const explicit = String(referral.source_platform || referral.platform || '').toLowerCase();
  if (explicit.includes('instagram') || url.includes('instagram.com') || url.includes('ig.me')) {
    return 'Instagram';
  }
  if (
    explicit.includes('facebook') ||
    url.includes('fb.me') ||
    url.includes('facebook.com') ||
    String(referral.source_type || '').toLowerCase() === 'ad'
  ) {
    return 'Facebook';
  }
  return 'WhatsApp';
}

function sanitizeHttpUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function parseMetaTimestamp(rawTs: unknown): string {
  if (typeof rawTs === 'string' && /^\d{9,13}$/.test(rawTs.trim())) {
    const num = Number(rawTs.trim());
    const ms = rawTs.trim().length <= 10 ? num * 1000 : num;
    return new Date(ms).toISOString();
  }
  if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
    const ms = rawTs < 1e12 ? rawTs * 1000 : rawTs;
    return new Date(ms).toISOString();
  }
  if (typeof rawTs === 'string' && !Number.isNaN(Date.parse(rawTs))) {
    return new Date(rawTs).toISOString();
  }
  return new Date().toISOString();
}

/**
 * Parses an official Meta WhatsApp Cloud API webhook payload into normalized incoming messages
 * and delivery/read status updates.
 */
export function parseMetaWebhookPayload(payload: Record<string, any>): {
  messages: ParsedIncomingWhatsAppMessage[];
  statuses: ParsedWhatsAppStatusUpdate[];
  errors: string[];
} {
  const messages: ParsedIncomingWhatsAppMessage[] = [];
  const statuses: ParsedWhatsAppStatusUpdate[] = [];
  const errors: string[] = [];

  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.entry)) {
    errors.push('Invalid Meta webhook payload: missing entry array.');
    return { messages, statuses, errors };
  }

  for (const entry of payload.entry) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value;
      if (!value || typeof value !== 'object') continue;

      const phoneNumberId = String(value.metadata?.phone_number_id || '').trim().slice(0, 128);
      const displayPhoneNumber = String(value.metadata?.display_phone_number || '').trim().slice(0, 40);

      const contactsMap = new Map<string, string>();
      if (Array.isArray(value.contacts)) {
        for (const c of value.contacts) {
          const waId = String(c?.wa_id || '').trim();
          const name = String(c?.profile?.name || '').trim();
          if (waId && name) contactsMap.set(waId, name.slice(0, 160));
        }
      }

      if (Array.isArray(value.messages)) {
        for (const msg of value.messages) {
          const waMessageId = String(msg?.id || '').trim().slice(0, 160);
          const fromPhone = String(msg?.from || '').trim().slice(0, 40);
          if (!waMessageId || !fromPhone) {
            errors.push('Skipped malformed message missing id or from phone.');
            continue;
          }

          const rawType = String(msg?.type || 'text').toLowerCase();
          let messageType: ParsedIncomingWhatsAppMessage['messageType'] = 'other';
          let text = '';

          if (rawType === 'text') {
            messageType = 'text';
            text = String(msg?.text?.body || '').trim();
          } else if (rawType === 'interactive') {
            messageType = 'interactive';
            text = String(
              msg?.interactive?.button_reply?.title ||
                msg?.interactive?.list_reply?.title ||
                msg?.interactive?.nfm_reply?.response_json ||
                '[Interactive Reply]'
            ).trim();
          } else if (rawType === 'button') {
            messageType = 'interactive';
            text = String(msg?.button?.text || msg?.button?.payload || '[Quick Reply]').trim();
          } else if (rawType === 'image') {
            messageType = 'image';
            text = String(msg?.image?.caption || '[Image Attachment]').trim();
          } else if (rawType === 'document') {
            messageType = 'document';
            text = String(msg?.document?.caption || msg?.document?.filename || '[Document Attachment]').trim();
          } else {
            text = String(msg?.text?.body || `[${rawType} message]`).trim();
          }

          let referral: ParsedMetaReferral | undefined;
          if (msg?.referral && typeof msg.referral === 'object') {
            const r = msg.referral;
            referral = {
              sourceUrl: sanitizeHttpUrl(r.source_url),
              sourceType: r.source_type ? String(r.source_type).slice(0, 40) : undefined,
              sourceId: r.source_id ? String(r.source_id).trim().slice(0, 128) : undefined,
              headline: r.headline ? String(r.headline).trim().slice(0, 240) : undefined,
              body: r.body ? String(r.body).trim().slice(0, 500) : undefined,
              mediaType: r.media_type ? String(r.media_type).slice(0, 40) : undefined,
              ctwaClid: r.ctwa_clid ? String(r.ctwa_clid).trim().slice(0, 200) : undefined,
              campaignId: r.campaign_id ? String(r.campaign_id).trim().slice(0, 128) : undefined,
              sourcePlatform: inferPlatformFromReferral(r),
            };
          }

          messages.push({
            eventId: `msg_${waMessageId}`,
            waMessageId,
            fromPhone,
            waContactId: fromPhone,
            profileName: contactsMap.get(fromPhone) || `WhatsApp ${fromPhone.slice(-4)}`,
            messageType,
            text: text.slice(0, 2000) || '[Empty message]',
            timestamp: parseMetaTimestamp(msg?.timestamp),
            phoneNumberId,
            displayPhoneNumber,
            referral,
          });
        }
      }

      if (Array.isArray(value.statuses)) {
        for (const st of value.statuses) {
          const waMessageId = String(st?.id || '').trim().slice(0, 160);
          const rawStatus = String(st?.status || '').toLowerCase();
          if (!waMessageId || !['sent', 'delivered', 'read', 'failed'].includes(rawStatus)) {
            continue;
          }
          const errObj = Array.isArray(st?.errors) && st.errors[0] ? st.errors[0] : undefined;
          const errorReason = errObj
            ? `${errObj.code || ''} ${errObj.title || errObj.message || ''}`.trim().slice(0, 300)
            : undefined;

          statuses.push({
            eventId: `st_${waMessageId}_${rawStatus}`,
            waMessageId,
            recipientId: String(st?.recipient_id || '').trim().slice(0, 40),
            status: rawStatus as ParsedWhatsAppStatusUpdate['status'],
            timestamp: parseMetaTimestamp(st?.timestamp),
            phoneNumberId,
            errorReason,
          });
        }
      }
    }
  }

  return { messages, statuses, errors };
}

/**
 * In-memory idempotent webhook queue, event log store, and retry manager.
 * Guarantees duplicate deliveries from Meta retries never create duplicate leads or messages.
 */
export class WhatsAppWebhookStore {
  private processedEventIds = new Set<string>();
  private queuedEvents: QueuedInboundEvent[] = [];
  private logs: ServerWebhookLogEntry[] = [];
  private lastWebhookAt: string | null = null;
  private failedCount = 0;
  private processedCount = 0;

  public ingestWebhookPayload(
    payload: Record<string, any>,
    options?: { forceFail?: boolean }
  ): {
    acceptedMessages: number;
    acceptedStatuses: number;
    skippedDuplicates: number;
    failedCount: number;
    logEntries: ServerWebhookLogEntry[];
  } {
    const now = new Date().toISOString();
    const logEntries: ServerWebhookLogEntry[] = [];

    if (options?.forceFail) {
      const failLog: ServerWebhookLogEntry = {
        id: `whlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        eventId: `fail_${Date.now()}`,
        receivedAt: now,
        eventType: 'message',
        status: 'Failed',
        retryCount: 0,
        errorMessage: 'Simulated transient webhook processing timeout (recoverable via Retry)',
        summary: 'Simulated webhook failure queued for retry recovery',
        rawPayload: payload,
      };
      this.pushLog(failLog);
      this.failedCount += 1;
      return {
        acceptedMessages: 0,
        acceptedStatuses: 0,
        skippedDuplicates: 0,
        failedCount: 1,
        logEntries: [failLog],
      };
    }

    const parsed = parseMetaWebhookPayload(payload);
    let acceptedMessages = 0;
    let acceptedStatuses = 0;
    let skippedDuplicates = 0;
    let failedCount = 0;

    if (parsed.errors.length > 0 && parsed.messages.length === 0 && parsed.statuses.length === 0) {
      const errLog: ServerWebhookLogEntry = {
        id: `whlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        eventId: `err_${Date.now()}`,
        receivedAt: now,
        eventType: 'unknown',
        status: 'Failed',
        retryCount: 0,
        errorMessage: parsed.errors.join(' | ').slice(0, 400),
        summary: 'Malformed webhook payload rejected',
        rawPayload: payload,
      };
      this.pushLog(errLog);
      this.failedCount += 1;
      return {
        acceptedMessages: 0,
        acceptedStatuses: 0,
        skippedDuplicates: 0,
        failedCount: 1,
        logEntries: [errLog],
      };
    }

    for (const msg of parsed.messages) {
      if (this.processedEventIds.has(msg.eventId)) {
        skippedDuplicates += 1;
        const dupLog: ServerWebhookLogEntry = {
          id: `whlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          eventId: msg.eventId,
          receivedAt: now,
          eventType: 'message',
          status: 'Duplicate Skipped',
          retryCount: 0,
          phoneNumberId: msg.phoneNumberId,
          fromPhone: msg.fromPhone,
          summary: `Idempotent skip for already-processed wamid ${msg.waMessageId}`,
        };
        this.pushLog(dupLog);
        logEntries.push(dupLog);
        continue;
      }

      this.processedEventIds.add(msg.eventId);
      const qEvent: QueuedInboundEvent = {
        id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: 'message',
        receivedAt: now,
        acked: false,
        message: msg,
      };
      this.pushEvent(qEvent);
      acceptedMessages += 1;
      this.processedCount += 1;
      this.lastWebhookAt = now;

      const okLog: ServerWebhookLogEntry = {
        id: `whlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        eventId: msg.eventId,
        receivedAt: now,
        eventType: 'message',
        status: 'Processed',
        retryCount: 0,
        phoneNumberId: msg.phoneNumberId,
        fromPhone: msg.fromPhone,
        summary: `Inbound ${msg.referral?.sourcePlatform || 'WhatsApp'} message from ${msg.profileName} (${msg.fromPhone})`,
        rawPayload: payload,
      };
      this.pushLog(okLog);
      logEntries.push(okLog);
    }

    for (const st of parsed.statuses) {
      if (this.processedEventIds.has(st.eventId)) {
        skippedDuplicates += 1;
        continue;
      }
      this.processedEventIds.add(st.eventId);
      const qEvent: QueuedInboundEvent = {
        id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: 'status',
        receivedAt: now,
        acked: false,
        statusUpdate: st,
      };
      this.pushEvent(qEvent);
      acceptedStatuses += 1;
      this.processedCount += 1;
      this.lastWebhookAt = now;

      const stLog: ServerWebhookLogEntry = {
        id: `whlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        eventId: st.eventId,
        receivedAt: now,
        eventType: 'status',
        status: 'Processed',
        retryCount: 0,
        phoneNumberId: st.phoneNumberId,
        fromPhone: st.recipientId,
        summary: `Delivery status "${st.status}" for message ${st.waMessageId}`,
      };
      this.pushLog(stLog);
      logEntries.push(stLog);
    }

    return { acceptedMessages, acceptedStatuses, skippedDuplicates, failedCount, logEntries };
  }

  public retryFailedLog(logId: string): { ok: boolean; log?: ServerWebhookLogEntry; message: string } {
    const idx = this.logs.findIndex(l => l.id === logId);
    if (idx === -1) return { ok: false, message: 'Webhook log entry not found.' };
    const existing = this.logs[idx];
    if (!existing.rawPayload) {
      return { ok: false, message: 'No recoverable raw payload stored for this event.' };
    }

    const replay = this.ingestWebhookPayload(existing.rawPayload);
    if (replay.failedCount === 0 && (replay.acceptedMessages > 0 || replay.acceptedStatuses > 0 || replay.skippedDuplicates > 0)) {
      const updated: ServerWebhookLogEntry = {
        ...existing,
        status: 'Retried',
        retryCount: existing.retryCount + 1,
        errorMessage: undefined,
        summary: `${existing.summary} · Recovered on retry #${existing.retryCount + 1}`,
      };
      this.logs[idx] = updated;
      return { ok: true, log: updated, message: 'Failed webhook event successfully recovered and queued.' };
    }

    const updatedFail: ServerWebhookLogEntry = {
      ...existing,
      retryCount: existing.retryCount + 1,
      errorMessage: 'Retry attempt failed: payload still invalid.',
    };
    this.logs[idx] = updatedFail;
    return { ok: false, log: updatedFail, message: 'Retry failed: payload could not be parsed.' };
  }

  public getPendingEvents(): QueuedInboundEvent[] {
    return this.queuedEvents.filter(e => !e.acked);
  }

  public acknowledgeEvents(eventIds: string[]): number {
    const idSet = new Set(eventIds);
    let count = 0;
    for (const ev of this.queuedEvents) {
      if (idSet.has(ev.id) && !ev.acked) {
        ev.acked = true;
        count += 1;
      }
    }
    return count;
  }

  public getLogs(): ServerWebhookLogEntry[] {
    return [...this.logs];
  }

  public getHealthStats() {
    return {
      lastWebhookAt: this.lastWebhookAt,
      processedCount: this.processedCount,
      failedCount: this.failedCount,
      pendingSyncCount: this.queuedEvents.filter(e => !e.acked).length,
      dedupCacheSize: this.processedEventIds.size,
    };
  }

  private pushLog(entry: ServerWebhookLogEntry) {
    this.logs.unshift(entry);
    if (this.logs.length > MAX_LOGS) {
      this.logs.length = MAX_LOGS;
    }
  }

  private pushEvent(event: QueuedInboundEvent) {
    this.queuedEvents.push(event);
    if (this.queuedEvents.length > MAX_EVENTS) {
      this.queuedEvents.shift();
    }
  }
}

export interface SendWhatsAppRequest {
  toPhone: string;
  phoneNumberId?: string;
  text?: string;
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
}

export interface SendWhatsAppResult {
  ok: boolean;
  mode: 'live' | 'sandbox';
  waMessageId?: string;
  status: 'sent' | 'queued' | 'failed';
  error?: string;
  httpStatus?: number;
}

/**
 * Outbound Meta Cloud API sender with exponential backoff on 429/5xx rate limits.
 * Strictly communicates only with https://graph.facebook.com.
 */
export async function sendMetaWhatsAppMessage(
  req: SendWhatsAppRequest,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<SendWhatsAppResult> {
  const digitsOnly = String(req.toPhone || '').replace(/[^\d]/g, '');
  if (digitsOnly.length < 10 || digitsOnly.length > 15) {
    return { ok: false, mode: 'sandbox', status: 'failed', error: 'Invalid recipient phone number.' };
  }

  const envStatus = getMetaEnvStatus(env);
  const phoneNumberId = (req.phoneNumberId || envStatus.defaultPhoneNumberId || '').trim();

  if (!envStatus.accessTokenConfigured || !phoneNumberId) {
    return {
      ok: true,
      mode: 'sandbox',
      waMessageId: `wamid.sandbox.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`,
      status: 'sent',
    };
  }

  if (!SAFE_ID_REGEX.test(phoneNumberId)) {
    return { ok: false, mode: 'live', status: 'failed', error: 'Invalid Meta Phone Number ID format.' };
  }

  const endpoint = `${META_GRAPH_HOST}/${envStatus.graphApiVersion}/${encodeURIComponent(phoneNumberId)}/messages`;
  const bodyPayload: Record<string, any> = req.templateName
    ? {
        messaging_product: 'whatsapp',
        to: digitsOnly,
        type: 'template',
        template: {
          name: String(req.templateName).slice(0, 120),
          language: { code: String(req.templateLanguage || 'en_IN').slice(0, 20) },
          ...(Array.isArray(req.templateParams) && req.templateParams.length > 0
            ? {
                components: [
                  {
                    type: 'body',
                    parameters: req.templateParams.slice(0, 10).map(p => ({ type: 'text', text: String(p).slice(0, 200) })),
                  },
                ],
              }
            : {}),
        },
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: digitsOnly,
        type: 'text',
        text: {
          preview_url: false,
          body: String(req.text || '').trim().slice(0, 2000),
        },
      };

  const maxAttempts = 3;
  let lastError = 'Meta Graph API request failed.';
  let lastStatus = 500;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.META_WA_ACCESS_TOKEN!.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      });

      lastStatus = response.status;
      const json: any = await response.json().catch(() => ({}));

      if (response.ok) {
        const waMessageId = String(json?.messages?.[0]?.id || `wamid.live.${Date.now()}`);
        return {
          ok: true,
          mode: 'live',
          waMessageId,
          status: 'sent',
          httpStatus: response.status,
        };
      }

      lastError = String(json?.error?.message || `Meta API HTTP ${response.status}`).slice(0, 300);

      // Retry only on rate limit (429) or transient 5xx
      if ((response.status === 429 || response.status >= 500) && attempt < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 250 * attempt));
        continue;
      }
      break;
    } catch (err: any) {
      lastError = String(err?.message || 'Network error reaching Meta Graph API').slice(0, 300);
      if (attempt < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 250 * attempt));
        continue;
      }
    }
  }

  return {
    ok: false,
    mode: 'live',
    status: 'failed',
    error: lastError,
    httpStatus: lastStatus,
  };
}

/**
 * Tests live Meta Graph API connectivity against the configured Phone Number ID.
 */
export async function testMetaCloudConnection(
  overridePhoneNumberId?: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<{
  ok: boolean;
  mode: 'live' | 'sandbox';
  statusLabel: string;
  details: string;
  verifiedName?: string;
  displayPhoneNumber?: string;
  qualityRating?: string;
}> {
  const envStatus = getMetaEnvStatus(env);
  const phoneId = (overridePhoneNumberId || envStatus.defaultPhoneNumberId || '').trim();

  if (!envStatus.accessTokenConfigured || !phoneId) {
    const missing: string[] = [];
    if (!envStatus.accessTokenConfigured) missing.push('META_WA_ACCESS_TOKEN');
    if (!phoneId) missing.push('META_WA_PHONE_NUMBER_ID');
    if (!envStatus.appSecretConfigured) missing.push('META_APP_SECRET');
    if (!envStatus.verifyTokenConfigured) missing.push('META_WEBHOOK_VERIFY_TOKEN');
    return {
      ok: true,
      mode: 'sandbox',
      statusLabel: 'Sandbox Ready (Awaiting Meta Server Secrets)',
      details: `Server proxy & webhook routes are active. Configure ${missing.join(', ')} in server environment secrets to switch from Sandbox to live Meta Cloud API traffic.`,
    };
  }

  if (!SAFE_ID_REGEX.test(phoneId)) {
    return {
      ok: false,
      mode: 'live',
      statusLabel: 'Invalid Phone Number ID',
      details: 'The supplied Meta Phone Number ID contains invalid characters.',
    };
  }

  try {
    const url = `${META_GRAPH_HOST}/${envStatus.graphApiVersion}/${encodeURIComponent(phoneId)}?fields=verified_name,display_phone_number,quality_rating`;
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${env.META_WA_ACCESS_TOKEN!.trim()}`,
      },
    });
    const json: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        mode: 'live',
        statusLabel: 'Meta API Auth / Config Error',
        details: String(json?.error?.message || `Meta Graph API returned HTTP ${response.status}`).slice(0, 300),
      };
    }

    return {
      ok: true,
      mode: 'live',
      statusLabel: 'Connected (Official Meta Cloud API)',
      details: `Verified business line ${json.display_phone_number || phoneId} (${json.verified_name || 'SV Professionals'}).`,
      verifiedName: json.verified_name,
      displayPhoneNumber: json.display_phone_number,
      qualityRating: json.quality_rating,
    };
  } catch (err: any) {
    return {
      ok: false,
      mode: 'live',
      statusLabel: 'Network Unreachable',
      details: String(err?.message || 'Unable to reach graph.facebook.com').slice(0, 300),
    };
  }
}

/**
 * Optional Meta Marketing API Insights fetcher (active only when META_ADS_ACCESS_TOKEN & META_AD_ACCOUNT_ID are set).
 */
export async function fetchMetaAdsSpendInsights(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<{
  configured: boolean;
  campaigns: Array<{ metaCampaignId: string; campaignName: string; spendINR: number; clicks: number; impressions: number }>;
  message: string;
}> {
  const token = (env.META_ADS_ACCESS_TOKEN || '').trim();
  const adAccountId = (env.META_AD_ACCOUNT_ID || '').trim().replace(/^act_/, '');
  const envStatus = getMetaEnvStatus(env);

  if (!token || !adAccountId || !/^\d+$/.test(adAccountId)) {
    return {
      configured: false,
      campaigns: [],
      message: 'Meta Marketing API not configured (set META_ADS_ACCESS_TOKEN and META_AD_ACCOUNT_ID on server to auto-sync Ad Spend).',
    };
  }

  try {
    const url = `${META_GRAPH_HOST}/${envStatus.graphApiVersion}/act_${adAccountId}/insights?level=campaign&fields=campaign_id,campaign_name,spend,clicks,impressions&date_preset=last_30d`;
    const res = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        configured: true,
        campaigns: [],
        message: String(json?.error?.message || `Meta Insights HTTP ${res.status}`).slice(0, 260),
      };
    }

    const campaigns = Array.isArray(json?.data)
      ? json.data.map((row: any) => ({
          metaCampaignId: String(row.campaign_id || ''),
          campaignName: String(row.campaign_name || ''),
          spendINR: Number(row.spend || 0),
          clicks: Number(row.clicks || 0),
          impressions: Number(row.impressions || 0),
        }))
      : [];

    return {
      configured: true,
      campaigns,
      message: `Synced ${campaigns.length} Meta campaign spend record(s).`,
    };
  } catch (err: any) {
    return {
      configured: true,
      campaigns: [],
      message: String(err?.message || 'Failed to reach Meta Marketing API').slice(0, 260),
    };
  }
}
