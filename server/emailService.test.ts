import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGmailEnvStatus,
  validateEmailSendInput,
  sendGmailSmtpEmail,
  maskEmailAddress,
  escapeHtml,
} from './emailService';

test('getGmailEnvStatus detects sandbox vs live mode and masks Gmail address', () => {
  const sandbox = getGmailEnvStatus({});
  assert.equal(sandbox.configured, false);
  assert.equal(sandbox.mode, 'sandbox');

  const live = getGmailEnvStatus({
    GMAIL_USER: 'alerts.svcrm@gmail.com',
    GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
  });
  assert.equal(live.configured, true);
  assert.equal(live.mode, 'live');
  assert.equal(live.gmailUserMasked, 'al**********@gmail.com');
  assert.equal(maskEmailAddress('a@b.com'), '***');
});

test('validateEmailSendInput rejects invalid payloads and strips CRLF header injection', () => {
  const empty = validateEmailSendInput({});
  assert.equal(empty.valid, false);

  const valid = validateEmailSendInput({
    to: ['Manager1@svprofessionals.in', 'invalid-email', 'manager1@svprofessionals.in'],
    cc: ['Manager2@svprofessionals.in', 'manager1@svprofessionals.in'],
    subject: 'Test Alert\r\nBcc: attacker@evil.com',
    text: 'Hello <script>bad()</script>',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.sanitized?.to, ['manager1@svprofessionals.in']);
  assert.deepEqual(valid.sanitized?.cc, ['manager2@svprofessionals.in']);
  assert.equal(valid.sanitized?.subject.includes('\n'), false);
  assert.equal(valid.sanitized?.html?.includes('<script>'), false);
  assert.equal(escapeHtml('<b>hi</b>'), '&lt;b&gt;hi&lt;/b&gt;');
});

test('sendGmailSmtpEmail gracefully logs in Sandbox Mode when credentials are unset', async () => {
  const res = await sendGmailSmtpEmail(
    {
      to: ['manager@svprofessionals.in'],
      subject: 'Sandbox Discount Alert',
      text: 'Approval needed for student discount.',
    },
    {}
  );
  assert.equal(res.ok, true);
  assert.equal(res.mode, 'sandbox');
  assert.equal(res.status, 'Sandbox Logged');
  assert.ok(res.messageId?.startsWith('sandbox-gmail-'));
});
