/**
 * SV CRM - Interactive Monthly Task Calendar View
 * Renders scheduled Tasks on a monthly calendar grid with quick completion,
 * month navigation, and direct navigation to Task Record Pages.
 */

import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Plus,
} from 'lucide-react';
import { Task } from '../../types/crm';
import { TaskBulkActionBar } from './TaskBulkActionBar';
import { TaskActionId } from '../../utils/taskActions';

interface TaskCalendarViewProps {
  tasks: Task[];
  onTaskClick: (task: Task) => void;
  onApplyTaskAction: (taskIds: string[], actionId: TaskActionId) => void;
  onNewTask: () => void;
  canEdit?: boolean;
  canDelete?: boolean;
  canCreate?: boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseInitialMonth(tasks: Task[]): { year: number; month: number } {
  const dated = tasks
    .map(t => t.ActivityDate)
    .filter(Boolean)
    .sort();
  const sample = dated[dated.length - 1];
  if (sample && /^\d{4}-\d{2}/.test(sample)) {
    const [y, m] = sample.split('-').map(Number);
    return { year: y, month: m - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

export const TaskCalendarView: React.FC<TaskCalendarViewProps> = ({
  tasks,
  onTaskClick,
  onApplyTaskAction,
  onNewTask,
  canEdit = true,
  canDelete = false,
  canCreate = true,
}) => {
  const [{ year, month }, setViewMonth] = useState(() => parseInitialMonth(tasks));
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);

  const visibleIds = new Set(tasks.map(t => t.id));
  const activeSelectedIds = selectedTaskIds.filter(id => visibleIds.has(id));

  const toggleSelectTask = (taskId: string) => {
    setSelectedTaskIds(prev =>
      prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
    );
  };

  const firstDayOfMonth = new Date(year, month, 1);
  const startWeekday = firstDayOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const monthLabel = firstDayOfMonth.toLocaleString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const handlePrevMonth = () => {
    setViewMonth(prev =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const handleNextMonth = () => {
    setViewMonth(prev =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  const handleToday = () => {
    const now = new Date();
    setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
  };

  // Group tasks by YYYY-MM-DD
  const tasksByDate = new Map<string, Task[]>();
  tasks.forEach(t => {
    const key = (t.ActivityDate || '').substring(0, 10);
    if (!key) return;
    const list = tasksByDate.get(key) || [];
    list.push(t);
    tasksByDate.set(key, list);
  });

  const cells: Array<{ day: number | null; dateStr: string }> = [];
  for (let i = 0; i < startWeekday; i++) {
    cells.push({ day: null, dateStr: `pad-start-${i}` });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(month + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push({ day: d, dateStr: `${year}-${mm}-${dd}` });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ day: null, dateStr: `pad-end-${cells.length}` });
  }

  const todayStr = new Date().toISOString().substring(0, 10);

  return (
    <div className="bg-white rounded-lg border border-[#D8DDE6] shadow-xs overflow-hidden">
      {/* CALENDAR HEADER */}
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
        <div className="flex items-center gap-3">
          <CalendarIcon className="w-4 h-4 text-[#1E5BC6]" />
          <h3 className="font-bold text-sm text-slate-900">{monthLabel}</h3>
          <span className="text-xs text-slate-500">
            · {tasks.filter(t => !t.IsClosed && t.Status !== 'Completed').length} open tasks
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Previous Month"
            className="p-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleToday}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded font-semibold text-slate-700 hover:bg-slate-100"
          >
            Today
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Next Month"
            className="p-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={onNewTask}
              className="ml-2 px-3 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Schedule Task</span>
            </button>
          )}
        </div>
      </div>

      {/* BULK ACTION BAR WHEN CALENDAR TASKS ARE SELECTED */}
      {canEdit && activeSelectedIds.length > 0 && (
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
          <TaskBulkActionBar
            selectedCount={activeSelectedIds.length}
            canDelete={canDelete}
            onApply={(actionId) => {
              onApplyTaskAction(activeSelectedIds, actionId);
              setSelectedTaskIds([]);
            }}
            onClear={() => setSelectedTaskIds([])}
          />
        </div>
      )}

      {/* WEEKDAY HEADERS */}
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70">
        {WEEKDAYS.map(day => (
          <div
            key={day}
            className="py-2 px-3 text-[11px] font-bold text-slate-500 border-r border-slate-200 last:border-r-0 text-center"
          >
            {day}
          </div>
        ))}
      </div>

      {/* MONTH GRID */}
      <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
        {cells.map(cell => {
          if (cell.day === null) {
            return <div key={cell.dateStr} className="min-h-[110px] bg-slate-50/40" />;
          }

          const dayTasks = tasksByDate.get(cell.dateStr) || [];
          const isToday = cell.dateStr === todayStr;

          return (
            <div
              key={cell.dateStr}
              className={`min-h-[110px] p-2 flex flex-col gap-1.5 ${
                isToday ? 'bg-blue-50/40' : 'bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-mono tabular-nums font-bold px-1.5 py-0.5 rounded ${
                    isToday ? 'bg-[#1E5BC6] text-white' : 'text-slate-700'
                  }`}
                >
                  {cell.day}
                </span>
                {dayTasks.length > 0 && (
                  <span className="text-[10px] font-mono text-slate-400">
                    {dayTasks.length}
                  </span>
                )}
              </div>

              <div className="space-y-1 overflow-y-auto max-h-24">
                {dayTasks.map(task => {
                  const isDone = task.IsClosed || task.Status === 'Completed';
                  const isSelected = activeSelectedIds.includes(task.id);
                  return (
                    <div
                      key={task.id}
                      onClick={() => onTaskClick(task)}
                      className={`p-1.5 rounded border text-[11px] cursor-pointer transition-colors flex items-start gap-1.5 ${
                        isSelected
                          ? 'bg-blue-50 border-[#1E5BC6] text-slate-900'
                          : isDone
                          ? 'bg-emerald-50/60 border-emerald-200 text-slate-500 line-through'
                          : task.Priority === 'High'
                          ? 'bg-rose-50/70 border-rose-200 text-slate-900 hover:border-rose-400'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-[#1E5BC6]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={!canEdit}
                        onClick={e => e.stopPropagation()}
                        onChange={() => toggleSelectTask(task.id)}
                        aria-label={`Select task: ${task.Subject}`}
                        className="mt-0.5 shrink-0 rounded border-slate-300 text-[#1E5BC6] focus:ring-[#1E5BC6] cursor-pointer disabled:opacity-40"
                      />
                      <span className="truncate font-medium leading-tight">{task.Subject}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
