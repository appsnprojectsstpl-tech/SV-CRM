/**
 * SV CRM - Pure Task Bulk Action Helpers
 * Powers explicit "select checkbox -> choose action required -> Apply" workflows
 * across Home Page, Record Activity Timeline, and Task Calendar View.
 */

export type TaskActionId =
  | 'mark_in_progress'
  | 'mark_waiting'
  | 'mark_deferred'
  | 'mark_completed'
  | 'mark_not_started'
  | 'priority_high'
  | 'priority_normal'
  | 'reschedule_tomorrow'
  | 'delete_task';

export interface TaskActionOption {
  id: TaskActionId;
  label: string;
  group: 'Status' | 'Priority & Schedule' | 'Danger';
  requiresDelete?: boolean;
  includeWhenOpenOnly?: boolean;
}

export const TASK_ACTION_OPTIONS: TaskActionOption[] = [
  { id: 'mark_in_progress', label: 'Mark In Progress', group: 'Status' },
  { id: 'mark_waiting', label: 'Waiting on Someone Else', group: 'Status' },
  { id: 'mark_deferred', label: 'Defer Task', group: 'Status' },
  { id: 'mark_completed', label: 'Mark Completed', group: 'Status' },
  { id: 'mark_not_started', label: 'Reopen (Not Started)', group: 'Status' },
  { id: 'priority_high', label: 'Set Priority: High', group: 'Priority & Schedule' },
  { id: 'priority_normal', label: 'Set Priority: Normal', group: 'Priority & Schedule' },
  { id: 'reschedule_tomorrow', label: 'Reschedule Due Date to Tomorrow', group: 'Priority & Schedule' },
  { id: 'delete_task', label: 'Delete Selected Task(s)', group: 'Danger', requiresDelete: true },
];

export type TaskActionResult =
  | {
      kind: 'update';
      patch: Record<string, any>;
      summaryLabel: string;
    }
  | {
      kind: 'delete';
      summaryLabel: string;
    };

function formatDateYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildTaskActionPatch(
  actionId: TaskActionId,
  now: Date = new Date()
): TaskActionResult {
  switch (actionId) {
    case 'mark_completed':
      return {
        kind: 'update',
        patch: { Status: 'Completed', IsClosed: true },
        summaryLabel: 'Marked as Completed',
      };
    case 'mark_in_progress':
      return {
        kind: 'update',
        patch: { Status: 'In Progress', IsClosed: false },
        summaryLabel: 'Moved to In Progress',
      };
    case 'mark_waiting':
      return {
        kind: 'update',
        patch: { Status: 'Waiting on someone else', IsClosed: false },
        summaryLabel: 'Set to Waiting on someone else',
      };
    case 'mark_deferred':
      return {
        kind: 'update',
        patch: { Status: 'Deferred', IsClosed: false },
        summaryLabel: 'Deferred task',
      };
    case 'mark_not_started':
      return {
        kind: 'update',
        patch: { Status: 'Not Started', IsClosed: false },
        summaryLabel: 'Reopened as Not Started',
      };
    case 'priority_high':
      return {
        kind: 'update',
        patch: { Priority: 'High', IsHighPriority: true },
        summaryLabel: 'Priority set to High',
      };
    case 'priority_normal':
      return {
        kind: 'update',
        patch: { Priority: 'Normal', IsHighPriority: false },
        summaryLabel: 'Priority set to Normal',
      };
    case 'reschedule_tomorrow': {
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const isoDate = formatDateYMD(tomorrow);
      return {
        kind: 'update',
        patch: { ActivityDate: isoDate },
        summaryLabel: `Rescheduled due date to ${isoDate}`,
      };
    }
    case 'delete_task':
      return {
        kind: 'delete',
        summaryLabel: 'Deleted task(s)',
      };
  }
}

export function getAvailableTaskActions(canDelete: boolean): TaskActionOption[] {
  return TASK_ACTION_OPTIONS.filter(opt => !opt.requiresDelete || canDelete);
}
