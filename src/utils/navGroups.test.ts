import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVisibleNavEntries,
  findActiveNavMatch,
  getActiveTabDisplayLabel,
  NAV_GROUP_DEFINITIONS,
} from './navGroups';

test('Super Admin sees all 15 modules organized into 6 compact top-level entries', () => {
  const entries = buildVisibleNavEntries(() => true);

  assert.equal(entries.length, 6);
  assert.deepEqual(
    entries.map(e => (e.kind === 'direct' ? e.item.label : e.label)),
    ['Home', 'Sales', 'Marketing', 'Tasks & Calendar', 'Analytics', 'Operations']
  );

  const totalModules = entries.reduce(
    (sum, e) => sum + (e.kind === 'direct' ? 1 : e.items.length),
    0
  );
  assert.equal(totalModules, 15);
});

test('Counsellor automatically promotes single-item Marketing group to direct WhatsApp & Leads button', () => {
  const counsellorModules = new Set([
    'Home',
    'Leads',
    'Contacts',
    'Accounts',
    'Opportunities',
    'Tasks',
    'Messages',
  ]);
  const entries = buildVisibleNavEntries(key => counsellorModules.has(key));

  assert.deepEqual(
    entries.map(e => ({ kind: e.kind, label: e.kind === 'direct' ? e.item.label : e.label })),
    [
      { kind: 'direct', label: 'Home' },
      { kind: 'group', label: 'Sales' },
      { kind: 'direct', label: 'WhatsApp & Leads' },
      { kind: 'direct', label: 'Tasks & Calendar' },
    ]
  );
});

test('Sales Executive promotes single-item Sales group directly to Leads without unnecessary dropdown', () => {
  const salesExecModules = new Set(['Home', 'Leads']);
  const entries = buildVisibleNavEntries(key => salesExecModules.has(key));

  assert.deepEqual(
    entries.map(e => ({ kind: e.kind, label: e.kind === 'direct' ? e.item.label : e.label })),
    [
      { kind: 'direct', label: 'Home' },
      { kind: 'direct', label: 'Leads' },
    ]
  );
});

test('findActiveNavMatch and getActiveTabDisplayLabel resolve nested group items and special routes', () => {
  const entries = buildVisibleNavEntries(() => true);

  const oppMatch = findActiveNavMatch(entries, 'Opportunities');
  assert.ok(oppMatch);
  assert.equal(oppMatch.entry.kind, 'group');
  assert.equal(oppMatch.entry.id, 'sales');
  assert.equal(oppMatch.item.key, 'Opportunities');

  assert.equal(getActiveTabDisplayLabel(entries, 'Opportunities'), 'Sales · Opportunities');
  assert.equal(getActiveTabDisplayLabel(entries, 'Approvals'), 'Sales · Managers Approval Queue');
  assert.equal(getActiveTabDisplayLabel(entries, 'Tasks'), 'Tasks & Calendar');
  assert.equal(getActiveTabDisplayLabel(entries, 'Setup'), 'Setup & Administration');
  assert.equal(NAV_GROUP_DEFINITIONS.length, 6);
});
