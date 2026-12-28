/**
 * SV CRM - Full-Stack Express Server (Dev + Production)
 * Mounts official Meta WhatsApp Cloud API Webhook & Outbound Proxy routes alongside Vite middleware.
 * Port 3000 (0.0.0.0) per AI Studio runtime guidelines.
 */

import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchMetaAdsSpendInsights,
  getMetaEnvStatus,
  sendMetaWhatsAppMessage,
  testMetaCloudConnection,
  verifyMetaWebhookSignature,
  verifyWebhookChallenge,
  WhatsAppWebhookStore,
} from './server/whatsappService.ts';
import {
  getGmailEnvStatus,
  sendGmailSmtpEmail,
  testGmailSmtpDelivery,
  validateEmailSendInput,
} from './server/emailService.ts';
import {
  extractGeminiHttpError,
  runRoleAssistantChat,
  runWhatsAppThreadTriage,
} from './server/assistantService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const match = process.argv.find(arg => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

const PORT = Number(parseCliArg('--port') || process.env.PORT || 3000);
const HOST = parseCliArg('--host') || '0.0.0.0';
const webhookStore = new WhatsAppWebhookStore();
const emailRuntimeStats = {
  sentCount: 0,
  sandboxCount: 0,
  failedCount: 0,
  lastSentAt: null as string | null,
};

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

/**
 * Lightweight protection for internal CRM proxy routes:
 * Accepts requests originating from the SV CRM client with the explicit client header
 * (or Firebase ID token Bearer header when signed in).
 */
function requireCrmClientHeader(req: Request, res: Response, next: NextFunction) {
  const clientHeader = req.header('X-SV-CRM-Client');
  const authHeader = req.header('Authorization');
  if (clientHeader === 'sv-crm-web' || (authHeader && authHeader.startsWith('Bearer '))) {
    return next();
  }
  return res.status(401).json({ error: 'Unauthorized CRM API request.' });
}

function requireAdminRoleHeader(req: Request, res: Response, next: NextFunction) {
  const role = String(req.header('X-SV-CRM-Role') || '').trim();
  if (role === 'Super Admin' || role === 'Admin') {
    return next();
  }
  return res.status(403).json({ error: 'Administrator role required for this operation.' });
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Capture raw body buffer for Meta X-Hub-Signature-256 HMAC verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = Buffer.from(buf);
      },
    })
  );

  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true, status: 'ready' });
  });

  // ===========================================================================
  // 1. OFFICIAL META WHATSAPP CLOUD API WEBHOOK ENDPOINTS
  // ===========================================================================
  app.get('/api/webhooks/whatsapp', (req: Request, res: Response) => {
    const result = verifyWebhookChallenge(
      {
        mode: typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : undefined,
        token: typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : undefined,
        challenge: typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : undefined,
      },
      process.env.META_WEBHOOK_VERIFY_TOKEN
    );
    res.status(result.statusCode).type('text/plain').send(result.body);
  });

  app.post('/api/webhooks/whatsapp', (req: RawBodyRequest, res: Response) => {
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8');
    const sigCheck = verifyMetaWebhookSignature(
      rawBody,
      req.header('X-Hub-Signature-256'),
      process.env.META_APP_SECRET
    );

    if (!sigCheck.valid) {
      return res.status(401).json({
        ok: false,
        error: sigCheck.reason || 'Invalid webhook signature',
      });
    }

    const result = webhookStore.ingestWebhookPayload(req.body || {});
    // Always acknowledge 200 OK quickly per Meta Cloud API webhook retry contract
    return res.status(200).json({
      ok: true,
      signatureEnforced: sigCheck.enforced,
      acceptedMessages: result.acceptedMessages,
      acceptedStatuses: result.acceptedStatuses,
      skippedDuplicates: result.skippedDuplicates,
      failedCount: result.failedCount,
    });
  });

  // ===========================================================================
  // 2. AUTHENTICATED SV CRM WHATSAPP PROXY, HEALTH & RECOVERY ENDPOINTS
  // ===========================================================================
  app.get('/api/whatsapp/health', requireCrmClientHeader, (req: Request, res: Response) => {
    const envStatus = getMetaEnvStatus(process.env);
    const stats = webhookStore.getHealthStats();
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

    res.json({
      ok: true,
      webhookUrl: `${baseUrl}/api/webhooks/whatsapp`,
      envStatus,
      stats,
    });
  });

  app.post(
    '/api/whatsapp/test-connection',
    requireCrmClientHeader,
    requireAdminRoleHeader,
    async (req: Request, res: Response) => {
      const phoneNumberId =
        typeof req.body?.phoneNumberId === 'string' ? req.body.phoneNumberId.trim() : undefined;
      const result = await testMetaCloudConnection(phoneNumberId, process.env);
      res.status(result.ok ? 200 : 502).json(result);
    }
  );

  app.post('/api/whatsapp/send', requireCrmClientHeader, async (req: Request, res: Response) => {
    const { toPhone, phoneNumberId, text, templateName, templateLanguage, templateParams } = req.body || {};
    if (typeof toPhone !== 'string' || (!text && !templateName)) {
      return res.status(400).json({ ok: false, error: 'toPhone and either text or templateName are required.' });
    }

    const result = await sendMetaWhatsAppMessage(
      {
        toPhone,
        phoneNumberId: typeof phoneNumberId === 'string' ? phoneNumberId : undefined,
        text: typeof text === 'string' ? text : undefined,
        templateName: typeof templateName === 'string' ? templateName : undefined,
        templateLanguage: typeof templateLanguage === 'string' ? templateLanguage : undefined,
        templateParams: Array.isArray(templateParams) ? templateParams.map(String) : undefined,
      },
      process.env
    );

    return res.status(result.ok ? 200 : result.httpStatus || 502).json(result);
  });

  // Admin-only QA simulator that exercises the exact same webhook ingestion pipeline
  app.post(
    '/api/whatsapp/simulate-webhook',
    requireCrmClientHeader,
    requireAdminRoleHeader,
    (req: Request, res: Response) => {
      const payload = req.body?.payload;
      const forceFail = Boolean(req.body?.forceFail);
      if (!payload || typeof payload !== 'object') {
        return res.status(400).json({ ok: false, error: 'Missing webhook payload object.' });
      }
      const result = webhookStore.ingestWebhookPayload(payload, { forceFail });
      return res.status(200).json({ ok: true, ...result });
    }
  );

  app.get('/api/whatsapp/events', requireCrmClientHeader, (_req: Request, res: Response) => {
    res.json({
      ok: true,
      events: webhookStore.getPendingEvents(),
      logs: webhookStore.getLogs(),
      stats: webhookStore.getHealthStats(),
    });
  });

  app.post('/api/whatsapp/events/ack', requireCrmClientHeader, (req: Request, res: Response) => {
    const eventIds = Array.isArray(req.body?.eventIds) ? req.body.eventIds.map(String) : [];
    const acked = webhookStore.acknowledgeEvents(eventIds);
    res.json({ ok: true, acked });
  });

  app.post(
    '/api/whatsapp/events/:logId/retry',
    requireCrmClientHeader,
    requireAdminRoleHeader,
    (req: Request, res: Response) => {
      const logId = String(req.params.logId || '').trim();
      if (!logId || logId.length > 128) {
        return res.status(400).json({ ok: false, error: 'Invalid log ID.' });
      }
      const result = webhookStore.retryFailedLog(logId);
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  // ===========================================================================
  // 3. OPTIONAL META MARKETING API INSIGHTS (AD SPEND / CPL SYNC)
  // ===========================================================================
  app.get(
    '/api/meta/insights',
    requireCrmClientHeader,
    requireAdminRoleHeader,
    async (_req: Request, res: Response) => {
      const result = await fetchMetaAdsSpendInsights(process.env);
      res.json({ ok: true, ...result });
    }
  );

  // ===========================================================================
  // 3B. NORMAL GMAIL SMTP EMAIL SERVICE ENDPOINTS (Google App Password)
  // ===========================================================================
  app.get('/api/email/health', requireCrmClientHeader, (_req: Request, res: Response) => {
    const envStatus = getGmailEnvStatus(process.env);
    res.json({
      ok: true,
      envStatus,
      stats: { ...emailRuntimeStats },
    });
  });

  app.post('/api/email/send', requireCrmClientHeader, async (req: Request, res: Response) => {
    const validation = validateEmailSendInput(req.body);
    if (!validation.valid || !validation.sanitized) {
      return res.status(400).json({
        ok: false,
        mode: getGmailEnvStatus(process.env).mode,
        status: 'Failed',
        error: validation.error || 'Invalid email request.',
        message: validation.error || 'Invalid email request.',
        sentAt: new Date().toISOString(),
      });
    }

    const result = await sendGmailSmtpEmail(validation.sanitized, process.env);
    if (result.status === 'Sent') {
      emailRuntimeStats.sentCount += 1;
      emailRuntimeStats.lastSentAt = result.sentAt;
    } else if (result.status === 'Sandbox Logged') {
      emailRuntimeStats.sandboxCount += 1;
      emailRuntimeStats.lastSentAt = result.sentAt;
    } else {
      emailRuntimeStats.failedCount += 1;
    }

    return res.status(result.ok ? 200 : 502).json(result);
  });

  app.post(
    '/api/email/test',
    requireCrmClientHeader,
    requireAdminRoleHeader,
    async (req: Request, res: Response) => {
      const toEmail = typeof req.body?.toEmail === 'string' ? req.body.toEmail.trim() : '';
      const fromName = typeof req.body?.fromName === 'string' ? req.body.fromName.trim() : undefined;
      const result = await testGmailSmtpDelivery(toEmail, fromName, process.env);
      if (result.status === 'Sent') {
        emailRuntimeStats.sentCount += 1;
        emailRuntimeStats.lastSentAt = result.checkedAt;
      } else if (result.status === 'Sandbox Logged') {
        emailRuntimeStats.sandboxCount += 1;
        emailRuntimeStats.lastSentAt = result.checkedAt;
      } else {
        emailRuntimeStats.failedCount += 1;
      }
      return res.status(result.ok ? 200 : 502).json(result);
    }
  );

  // ===========================================================================
  // 3C. ROLE-AWARE AI WORK ASSISTANT & WHATSAPP TRIAGE (GEMINI INTERACTIONS API)
  // ===========================================================================
  app.post('/api/assistant/chat', requireCrmClientHeader, async (req: Request, res: Response) => {
    const body = req.body || {};
    if (typeof body.question !== 'string' || !body.question.trim() || !body.context?.user) {
      return res.status(400).json({ ok: false, error: 'question and role context are required.' });
    }
    try {
      const result = await runRoleAssistantChat(body, process.env);
      return res.status(200).json(result);
    } catch (err) {
      const mapped = extractGeminiHttpError(err);
      return res.status(mapped.status).json({ ok: false, error: mapped.message });
    }
  });

  app.post('/api/assistant/whatsapp-triage', requireCrmClientHeader, async (req: Request, res: Response) => {
    const body = req.body || {};
    if (!body.thread || typeof body.thread.leadId !== 'string') {
      return res.status(400).json({ ok: false, error: 'WhatsApp thread payload is required.' });
    }
    try {
      const result = await runWhatsAppThreadTriage(body, process.env);
      return res.status(200).json(result);
    } catch (err) {
      const mapped = extractGeminiHttpError(err);
      return res.status(mapped.status).json({ ok: false, error: mapped.message });
    }
  });

  // ===========================================================================
  // 4. FRONTEND STATIC / VITE MIDDLEWARE
  // ===========================================================================
  let viteServerRef: { close: () => Promise<void> } | null = null;

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const viteReadyPromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          hmr: disableHmr ? false : undefined,
          watch: disableHmr ? null : undefined,
        },
        appType: 'spa',
      })
    );

    viteReadyPromise
      .then(vite => {
        viteServerRef = vite;
      })
      .catch(err => {
        console.error('[SV CRM Server] Vite initialization failed:', err);
      });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      try {
        const vite = await viteReadyPromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(`[SV CRM Server] Listening on http://${HOST}:${PORT}`);
  });

  const shutdown = () => {
    httpServer.close(() => {
      Promise.resolve(viteServerRef?.close())
        .catch(() => {})
        .finally(() => process.exit(0));
    });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

createServer().catch(err => {
  console.error('[SV CRM Server] Fatal startup error:', err);
  process.exit(1);
});
