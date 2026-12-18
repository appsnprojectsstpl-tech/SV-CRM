import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTaskActionPatch, getAvailableTaskActions } from './taskActions';

test('buildTaskActionPatch generates accurate Salesforce Task status patches', () => {
  assert.deepEqual(buildTaskActionPatch('mark_completed'), {
    kind: 'update',
    patch: { Status: 'Completed', IsClosed: true },
    summaryLabel: 'Marked as Completed',
  });

  assert.deepEqual(buildTaskActionPatch('mark_in_progress'), {
    kind: 'update',
    patch: { Status: 'In Progress', IsClosed: false },
    summaryLabel: 'Moved to In Progress',
  });

  assert.deepEqual(buildTaskActionPatch('mark_waiting'), {
    kind: 'update',
    patch: { Status: 'Waiting on someone else', IsClosed: false },
    summaryLabel: 'Set to Waiting on someone else',
  });

  assert.deepEqual(buildTaskActionPatch('mark_deferred'), {
    kind: 'update',
    patch: { Status: 'Deferred', IsClosed: false },
    summaryLabel: 'Deferred task',
  });

  assert.deepEqual(buildTaskActionPatch('mark_not_started'), {
    kind: 'update',
    patch: { Status: 'Not Started', IsClosed: false },
    summaryLabel: 'Reopened as Not Started',
  });
});

test('buildTaskActionPatch handles priority, reschedule tomorrow, and delete actions', () => {
  assert.deepEqual(buildTaskActionPatch('priority_high'), {
    kind: 'update',
    patch: { Priority: 'High', IsHighPriority: true },
    summaryLabel: 'Priority set to High',
  });

  const fixedNow = new Date('2026-12-13T10:00:00.000Z');
  const rescheduled = buildTaskActionPatch('reschedule_tomorrow', fixedNow);
  assert.equal(rescheduled.kind, 'update');
  if (rescheduled.kind === 'update') {
    assert.equal(rescheduled.patch.ActivityDate, '2026-12-14');
  }

  assert.deepEqual(buildTaskActionPatch('delete_task'), {
    kind: 'delete',
    summaryLabel: 'Deleted task(s)',
  });
});

test('getAvailableTaskActions hides delete option when user lacks Task delete permission', () => {
  const withoutDelete = getAvailableTaskActions(false);
  const withDelete = getAvailableTaskActions(true);
  assert.equal(withoutDelete.some(o => o.id === 'delete_task'), false);
  assert.equal(withDelete.some(o => o.id === 'delete_task'), true);
});
