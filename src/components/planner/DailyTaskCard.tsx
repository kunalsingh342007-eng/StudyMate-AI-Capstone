import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Edit3,
  Archive,
  RotateCcw,
  Trash2,
  Play,
  AlertTriangle,
} from 'lucide-react';
import { DailyTask, StudySubject } from '../../types';
import { SUBJECT_COLOR_CLASSES } from '../../services/subjects/subjectService';
import { formatFocusedDuration, isValidDateKey } from '../../utils/dateUtils';
import { StatusIndicator } from '../ui/Common';

interface DailyTaskCardProps {
  task: DailyTask;
  subject?: StudySubject;
  todayKey: string;
  actualFocusedSeconds: number;
  onToggleComplete: (task: DailyTask) => void;
  onEdit: (task: DailyTask) => void;
  onArchiveToggle: (task: DailyTask) => void;
  onDelete: (taskId: string) => void;
}

export const DailyTaskCard: React.FC<DailyTaskCardProps> = ({
  task,
  subject,
  todayKey,
  actualFocusedSeconds,
  onToggleComplete,
  onEdit,
  onArchiveToggle,
  onDelete,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isCompleted = task.status === 'completed';
  const isArchived = task.status === 'archived';
  const dueKey = task.deadline || task.plannedDate;
  const isOverdue =
    task.status === 'pending' && isValidDateKey(dueKey) && dueKey < todayKey;

  const colors =
    SUBJECT_COLOR_CLASSES[subject?.colorToken || 'teal'] || SUBJECT_COLOR_CLASSES.teal;

  const priorityTone =
    task.priority === 'High' ? 'rose' : task.priority === 'Medium' ? 'amber' : 'neutral';

  const focusUrl = `/focus?subjectId=${encodeURIComponent(
    task.subjectId
  )}&taskId=${encodeURIComponent(task.id)}&taskTitle=${encodeURIComponent(task.title)}`;

  return (
    <article
      className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
        isCompleted || isArchived
          ? 'bg-[#F7F5EF] dark:bg-[#0B1626] border-[#E5E1D6] dark:border-[#1E2F47] opacity-85'
          : isOverdue
          ? 'bg-amber-50/40 dark:bg-amber-950/15 border-amber-300 dark:border-amber-800/60'
          : 'bg-white dark:bg-[#0F1D32] border-[#E5E1D6] dark:border-[#1E2F47] hover:border-teal-500/40'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          {!isArchived && (
            <button
              type="button"
              onClick={() => onToggleComplete(task)}
              aria-label={
                isCompleted ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" complete`
              }
              className={`mt-0.5 p-1.5 rounded-xl border transition-colors shrink-0 cursor-pointer ${
                isCompleted
                  ? 'bg-lime-600 text-white border-lime-600 hover:bg-lime-700'
                  : 'bg-[#F7F5EF] dark:bg-[#16263D] text-slate-400 border-[#E5E1D6] dark:border-[#1E2F47] hover:text-teal-700 hover:border-teal-600'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
            </button>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
                <span>{task.subjectName}</span>
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                &middot;
              </span>
              <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {task.plannedDate}
              </span>
              {task.deadline && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    &middot;
                  </span>
                  <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    Due {task.deadline}
                  </span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                &middot;
              </span>
              <StatusIndicator label={`${task.priority}`} tone={priorityTone} />
              {isOverdue && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    &middot;
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-3 h-3" /> Overdue
                  </span>
                </>
              )}
            </div>

            <h3
              className={`text-sm sm:text-base font-bold ${
                isCompleted
                  ? 'line-through text-slate-400 dark:text-slate-500'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {task.title}
            </h3>

            {task.description && (
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {task.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                Planned: {task.estimatedMinutes}m
              </span>
              <span aria-hidden="true">&middot;</span>
              <span className="text-slate-700 dark:text-slate-300 font-semibold">
                Focused: {actualFocusedSeconds > 0 ? formatFocusedDuration(actualFocusedSeconds) : '0m'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {!isArchived && !isCompleted && (
            <Link
              to={focusUrl}
              className="px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Play className="w-3 h-3" />
              <span>Start Focus</span>
            </Link>
          )}

          {!isArchived && (
            <button
              type="button"
              onClick={() => onEdit(task)}
              aria-label={`Edit "${task.title}"`}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-[#EFECE3] dark:hover:bg-[#16263D] cursor-pointer"
              title="Edit task"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onArchiveToggle(task)}
            aria-label={isArchived ? `Restore "${task.title}"` : `Archive "${task.title}"`}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-[#EFECE3] dark:hover:bg-[#16263D] cursor-pointer"
            title={isArchived ? 'Restore task' : 'Archive task'}
          >
            {isArchived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
          </button>

          {confirmDelete ? (
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => onDelete(task.id)}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2 py-1 rounded-lg bg-[#EFECE3] dark:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete "${task.title}"`}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              title="Delete task (preserves logged sessions)"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
