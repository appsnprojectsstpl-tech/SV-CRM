import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStaffWelcomeEmailContent, resolveCrmSignInUrl } from './staffWelcomeEmail';

test('resolveCrmSignInUrl trims trailing slashes and falls back cleanly', () => {
  assert.equal(resolveCrmSignInUrl('https://crm.example.com///'), 'https://crm.example.com');
  assert.ok(resolveCrmSignInUrl('').startsWith('https://'));
});

test('buildStaffWelcomeEmailContent defaults to self-service email setup link mode with safe HTML', () => {
  const email = buildStaffWelcomeEmailContent(
    {
      Name: 'Phani <Rebba>',
      Email: 'Rebbaphani07@GMAIL.com',
      Username: 'rebbaphani07@gmail.com',
      UserRoleName: 'Counsellor',
      ProfileName: 'Admissions Counsellor',
      Department: 'Admissions & Counselling',
    },
    {
      appUrl: 'https://sv-crm.example.com/',
      createdByName: 'Suri Raja',
    }
  );

  assert.deepEqual(email.to, ['rebbaphani07@gmail.com']);
  assert.match(email.subject, /Welcome to SV CRM/);
  assert.match(email.subject, /Counsellor/);
  assert.equal(email.signInUrl, 'https://sv-crm.example.com');
  assert.match(email.text, /rebbaphani07@gmail\.com/);
  assert.match(email.text, /Assigned Role: Counsellor/);
  assert.match(email.text, /Reset your password for SV CRM/);
  assert.match(email.text, /Forgot password\?/);
  assert.match(email.html, /Phani &lt;Rebba&gt;/);
  assert.equal(email.html.includes('<Rebba>'), false);
  assert.match(email.html, /https:\/\/sv-crm\.example\.com/);
  assert.match(email.html, /no admin password handover required/i);
  assert.match(email.bodyPreview, /self-service password setup/i);
});

test('buildStaffWelcomeEmailContent supports manual_handover mode without including passwords', () => {
  const email = buildStaffWelcomeEmailContent(
    {
      Name: 'Alex Mercer',
      Email: 'alex@example.com',
      Username: 'alex@example.com',
      UserRoleName: 'Sales Executive',
      ProfileName: 'Sales Executive',
      Department: 'Admissions',
    },
    {
      appUrl: 'https://sv-crm.example.com/',
      createdByName: 'Suri Raja',
      onboardingMode: 'manual_handover',
    }
  );

  assert.match(email.text, /never sent inside welcome emails/i);
  assert.match(email.html, /not included in this email/i);
  assert.match(email.bodyPreview, /account activation notice/i);
});
