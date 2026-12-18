import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapFirebaseAuthError,
  normalizeEmail,
  resolveAuthenticatedCrmUser,
  validateFirstRunAdminInput,
  validatePasswordStrength,
} from './authPolicy';
import { computeSalesforceUserFields } from '../metadata/userManagement';

test('validatePasswordStrength enforces minimum length and character classes', () => {
  assert.equal(validatePasswordStrength('Short1').valid, false);
  assert.equal(validatePasswordStrength('alllowercase1').valid, false);
  assert.equal(validatePasswordStrength('ALLUPPERCASE1').valid, false);
  assert.equal(validatePasswordStrength('NoDigitsHere').valid, false);
  assert.equal(validatePasswordStrength('SvAdmin@2026').valid, true);
});

test('validateFirstRunAdminInput validates required fields and password match', () => {
  const bad = validateFirstRunAdminInput({
    firstName: '',
    lastName: 'Raja',
    email: 'invalid-email',
    password: 'SvPassword1',
    confirmPassword: 'Mismatch1',
  });
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 3);

  const ok = validateFirstRunAdminInput({
    firstName: 'Suri',
    lastName: 'Raja',
    email: 'admin@svprofessionals.in',
    password: 'SvPassword1',
    confirmPassword: 'SvPassword1',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.errors.length, 0);
});

test('mapFirebaseAuthError provides Firebase Console enablement link and workspace lock message', () => {
  const mapped = mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }, 'gen-lang-client-0033259175');
  assert.equal(mapped.needsEmailPasswordProviderEnable, true);
  assert.match(mapped.consoleProvidersUrl || '', /gen-lang-client-0033259175\/authentication\/providers/);

  const wrong = mapFirebaseAuthError({ code: 'auth/invalid-credential' }, 'gen-lang-client-0033259175');
  assert.equal(wrong.needsEmailPasswordProviderEnable, undefined);
  assert.match(wrong.message, /Incorrect email address or password/i);

  const locked = mapFirebaseAuthError({ code: 'workspace/already-initialized' }, 'gen-lang-client-0033259175');
  assert.equal(locked.title, 'Super Admin Already Configured');
  assert.match(locked.message, /User Management/i);

  const dupAdmin = mapFirebaseAuthError(
    { code: 'auth/email-already-in-use' },
    'gen-lang-client-0033259175',
    'admin_provision'
  );
  assert.equal(dupAdmin.title, 'Firebase Login Already Exists for This Email');
  assert.match(dupAdmin.consoleUsersUrl || '', /gen-lang-client-0033259175\/authentication\/users/);
});

test('resolveAuthenticatedCrmUser enforces Active, Frozen, and Unregistered checks', () => {
  const activeCounsellor = computeSalesforceUserFields({
    id: 'usr-c1',
    firebaseUid: 'uid-c1',
    FirstName: 'Ananya',
    LastName: 'Iyer',
    Email: 'ananya@svprofessionals.in',
    UserRoleName: 'Counsellor',
    ProfileName: 'Admissions Counsellor',
    IsActive: true,
    IsFrozen: false,
  });

  const frozenCounsellor = computeSalesforceUserFields({
    id: 'usr-c2',
    firebaseUid: 'uid-c2',
    FirstName: 'Karan',
    LastName: 'Mehta',
    Email: 'karan@svprofessionals.in',
    UserRoleName: 'Counsellor',
    ProfileName: 'Admissions Counsellor',
    IsActive: true,
    IsFrozen: true,
  });

  const inactiveCounsellor = computeSalesforceUserFields({
    id: 'usr-c3',
    firebaseUid: 'uid-c3',
    FirstName: 'Meera',
    LastName: 'Nair',
    Email: 'meera@svprofessionals.in',
    UserRoleName: 'Counsellor',
    ProfileName: 'Admissions Counsellor',
    IsActive: false,
    IsFrozen: false,
  });

  const all = [activeCounsellor, frozenCounsellor, inactiveCounsellor];

  const okRes = resolveAuthenticatedCrmUser(
    { uid: 'uid-c1', email: 'ANANYA@svprofessionals.in' },
    all,
    { id: 'uid-c1', crmUserId: 'usr-c1', email: 'ananya@svprofessionals.in', role: 'Counsellor', isActive: true, isFrozen: false },
    'suriraja@gmail.com'
  );
  assert.equal(okRes.status, 'ok');
  if (okRes.status === 'ok') {
    assert.equal(okRes.user.id, 'usr-c1');
  }

  const frozenRes = resolveAuthenticatedCrmUser(
    { uid: 'uid-c2', email: 'karan@svprofessionals.in' },
    all,
    null,
    'suriraja@gmail.com'
  );
  assert.equal(frozenRes.status, 'frozen');

  const inactiveRes = resolveAuthenticatedCrmUser(
    { uid: 'uid-c3', email: 'meera@svprofessionals.in' },
    all,
    null,
    'suriraja@gmail.com'
  );
  assert.equal(inactiveRes.status, 'inactive');

  const unregRes = resolveAuthenticatedCrmUser(
    { uid: 'uid-stranger', email: 'stranger@example.com' },
    all,
    null,
    'suriraja@gmail.com'
  );
  assert.equal(unregRes.status, 'unregistered');

  const bootstrapRes = resolveAuthenticatedCrmUser(
    { uid: 'uid-root', email: 'suriraja@gmail.com' },
    all,
    null,
    'suriraja@gmail.com'
  );
  assert.equal(bootstrapRes.status, 'needs_admin_bootstrap');
  assert.equal(normalizeEmail('  SuriRaja@GMAIL.com '), 'suriraja@gmail.com');
});
