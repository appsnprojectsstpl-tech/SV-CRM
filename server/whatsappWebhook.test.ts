import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMetaHmacSignature,
  verifyMetaWebhookSignature,
  verifyWebhookChallenge,
  parseMetaWebhookPayload,
  WhatsAppWebhookStore,
  sendMetaWhatsAppMessage,
} from './whatsappService';

test('verifyWebhookChallenge accepts valid subscribe handshake and rejects mismatch', () => {
  const ok = verifyWebhookChallenge(
    { mode: 'subscribe', token: 'svp_secret_token', challenge: '1158201444' },
    'svp_secret_token'
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body, '1158201444');

  const bad = verifyWebhookChallenge(
    { mode: 'subscribe', token: 'wrong_token', challenge: '1158201444' },
    'svp_secret_token'
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.statusCode, 403);
});

test('verifyMetaWebhookSignature validates HMAC-SHA256 strictly when app secret is set', () => {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const secret = 'test_meta_app_secret_123';
  const validSig = computeMetaHmacSignature(body, secret);

  assert.equal(verifyMetaWebhookSignature(body, validSig, secret).valid, true);
  assert.equal(verifyMetaWebhookSignature(body, 'sha256=deadbeef', secret).valid, false);
  assert.equal(verifyMetaWebhookSignature(body, undefined, secret).valid, false);
});

test('parseMetaWebhookPayload extracts Click-to-WhatsApp referral metadata and delivery statuses', () => {
  const payload = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA_9988',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '+91 98200 11223',
                phone_number_id: '10492837465',
              },
              contacts: [{ profile: { name: 'Rohan Kulkarni' }, wa_id: '919876543210' }],
              messages: [
                {
                  from: '919876543210',
                  id: 'wamid.HBgMOTE5ODc2NTQzMjEw',
                  timestamp: '1734112200',
                  type: 'text',
                  text: { body: 'Hi SVP, I saw your Instagram ad for Data Analytics.' },
                  referral: {
                    source_url: 'https://www.instagram.com/p/svp_da_2026/',
                    source_type: 'ad',
                    source_id: '23859102938471',
                    headline: 'Master Data Analytics with Placement Support',
                    body: 'Weekend Live Batch starting soon',
                    ctwa_clid: 'ctwa_abc123xyz',
                  },
                },
              ],
              statuses: [
                {
                  id: 'wamid.outbound.001',
                  status: 'read',
                  timestamp: '1734112260',
                  recipient_id: '919876543210',
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const parsed = parseMetaWebhookPayload(payload);
  assert.equal(parsed.messages.length, 1);
  assert.equal(parsed.statuses.length, 1);
  assert.equal(parsed.messages[0].profileName, 'Rohan Kulkarni');
  assert.equal(parsed.messages[0].referral?.sourceId, '23859102938471');
  assert.equal(parsed.messages[0].referral?.sourcePlatform, 'Instagram');
  assert.equal(parsed.messages[0].referral?.ctwaClid, 'ctwa_abc123xyz');
  assert.equal(parsed.statuses[0].status, 'read');
});

test('WhatsAppWebhookStore enforces idempotency on duplicate wamid and recovers failed logs on retry', () => {
  const store = new WhatsAppWebhookStore();
  const samplePayload = {
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: '10492837465', display_phone_number: '+91 98200 11223' },
              contacts: [{ profile: { name: 'Meera Nair' }, wa_id: '919811223344' }],
              messages: [
                {
                  from: '919811223344',
                  id: 'wamid.DEDUP_001',
                  timestamp: '1734112300',
                  type: 'text',
                  text: { body: 'Interested in SAP FICO fees' },
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const first = store.ingestWebhookPayload(samplePayload);
  assert.equal(first.acceptedMessages, 1);
  assert.equal(first.skippedDuplicates, 0);

  const duplicate = store.ingestWebhookPayload(samplePayload);
  assert.equal(duplicate.acceptedMessages, 0);
  assert.equal(duplicate.skippedDuplicates, 1);

  // Force a recoverable failure and retry it with a new wamid
  const failedPayload = structuredClone(samplePayload);
  failedPayload.entry[0].changes[0].value.messages[0].id = 'wamid.RETRY_002';
  const failedRes = store.ingestWebhookPayload(failedPayload, { forceFail: true });
  assert.equal(failedRes.failedCount, 1);
  const failedLogId = failedRes.logEntries[0].id;

  const retried = store.retryFailedLog(failedLogId);
  assert.equal(retried.ok, true);
  assert.equal(retried.log?.status, 'Retried');
  assert.equal(store.getPendingEvents().length, 2);
});

test('sendMetaWhatsAppMessage runs cleanly in sandbox mode when server token is unset', async () => {
  const res = await sendMetaWhatsAppMessage(
    { toPhone: '+91 98765 43210', text: 'Hello from SV CRM' },
    {}
  );
  assert.equal(res.ok, true);
  assert.equal(res.mode, 'sandbox');
  assert.ok(res.waMessageId?.startsWith('wamid.sandbox.'));
});
