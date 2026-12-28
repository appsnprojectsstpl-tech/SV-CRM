import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTH_BYPASS_FOR_TESTING,
  getSelectableRoleUsers,
  resolveInitialRoleUser,
  resolveRoleUserSwitch,
} from './roleSwitcherPolicy';
import { SEED_USERS } from '../data/seedData';

test('AUTH_BYPASS_FOR_TESTING is enabled and selectable role users span all 4 roles without inactive/frozen accounts', () => {
  assert.equal(AUTH_BYPASS_FOR_TESTING, true);
  const augmented = [
    ...SEED_USERS,
    { ...SEED_USERS[2], id: 'usr-frozen', Name: 'Frozen User', IsFrozen: true },
    { ...SEED_USERS[3], id: 'usr-inactive', Name: 'Inactive User', IsActive: false },
  ];
  const selectable = getSelectableRoleUsers(augmented);
  assert.equal(selectable.length, SEED_USERS.length);
  assert.equal(selectable.some(u => u.id === 'usr-frozen' || u.id === 'usr-inactive'), false);

  // Ordered by Super Admin -> Admin -> Counsellor -> Sales Executive
  assert.equal(selectable[0].UserRoleName, 'Super Admin');
  assert.equal(selectable[selectable.length - 1].UserRoleName, 'Sales Executive');
});

test('resolveInitialRoleUser defaults to Super Admin and respects stored user ID when valid', () => {
  const def = resolveInitialRoleUser(SEED_USERS, null);
  assert.equal(def.UserRoleName, 'Super Admin');

  const stored = resolveInitialRoleUser(SEED_USERS, 'usr-3');
  assert.equal(stored.id, 'usr-3');
  assert.equal(stored.UserRoleName, 'Counsellor');

  const fallbackOnInvalid = resolveInitialRoleUser(SEED_USERS, 'usr-nonexistent');
  assert.equal(fallbackOnInvalid.UserRoleName, 'Super Admin');
});

test('resolveRoleUserSwitch switches cleanly across Counsellor, Admin, Sales Executive, and Super Admin', () => {
  const admin = resolveRoleUserSwitch(SEED_USERS, 'usr-2');
  assert.equal(admin?.UserRoleName, 'Admin');
  assert.equal(admin?.Name, 'Priya Sundaram');

  const counsellor = resolveRoleUserSwitch(SEED_USERS, 'usr-13');
  assert.equal(counsellor?.UserRoleName, 'Counsellor');
  assert.equal(counsellor?.Name, 'Kavya Nair');

  const salesExec = resolveRoleUserSwitch(SEED_USERS, 'usr-4');
  assert.equal(salesExec?.UserRoleName, 'Sales Executive');

  assert.equal(resolveRoleUserSwitch(SEED_USERS, 'missing-id'), null);
});
