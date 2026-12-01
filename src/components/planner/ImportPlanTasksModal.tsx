import React, { useEffect, useMemo, useState } from 'react';
import { X, Download, CheckCircle2 } from 'lucide-react';
import { DailyTask, StudyPlan } from '../../types';

interface ImportPlanTasksModalProps {
  isOpen: boolean;
  savedPlans: StudyPlan[];
  activePlan: StudyPlan | null;
  existingDailyTasks: DailyTask[];
  onClose: () => void;
  onImport: (plan: StudyPlan, selectedTaskIds: string[]) => void;
}

export const ImportPlanTasksModal: React.FC<ImportPlanTasksModalProps> = ({
  isOpen,
  savedPlans,
  activePlan,
  existingDailyTasks,
  onClose,
  onImport,
}) => {
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    activePlan?.id || savedPlans[0]?.id || ''
  );
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  const importedSourceIds = useMemo(
    () =>
      new Set(
        existingDailyTasks
          .map((t) => t.sourcePlanTaskId)
          .filter((id): id is string => Boolean(id))
      ),
    [existingDailyTasks]
  );

  const selectedPlan = useMemo(
    () => savedPlans.find((p) => p.id === selectedPlanId) || activePlan || savedPlans[0] || null,
    [savedPlans, selectedPlanId, activePlan]
  );

  useEffect(() => {
    if (!isOpen || !selectedPlan) return;
    const defaults: Record<string, boolean> = {};
    selectedPlan.tasks.forEach((t) => {
      if (!importedSourceIds.has(t.id) && t.status !== 'completed') {
        defaults[t.id] = true;
      }
    });
    setCheckedIds(defaults);
  }, [isOpen, selectedPlan, importedSourceIds]);

  if (!isOpen || !selectedPlan) return null;

  const selectableTasks = selectedPlan.tasks.filter((t) => !importedSourceIds.has(t.id));
  const selectedIds = Object.keys(checkedIds).filter((id) => checkedIds[id]);

  const toggleAll = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    selectableTasks.forEach((t) => {
      next[t.id] = checked;
    });
    setCheckedIds(next);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-plan-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#0F1D32] border border-[#E5E1D6] dark:border-[#1E2F47] rounded-2xl w-full max-w-xl p-6 space-y-5 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-[#E5E1D6] dark:border-[#1E2F47] pb-3.5">
          <div>
            <h2 id="import-plan-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Import Tasks from Study Plan
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select sessions from your saved syllabus plan to track in your Daily Planner. Already-imported items are skipped automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {savedPlans.length > 1 && (
          <div className="space-y-1">
            <label htmlFor="import-plan-select" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Source Study Plan
            </label>
            <select
              id="import-plan-select"
              value={selectedPlan.id}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="w-full text-xs sm:text-sm px-3.5 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100"
            >
              {savedPlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.subject} ({p.tasks.length} tasks)
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-600 dark:text-slate-400 tabular-nums">
            {selectedIds.length} of {selectableTasks.length} importable tasks selected
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => toggleAll(true)}
              className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => toggleAll(false)}
              className="font-semibold text-slate-500 hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {selectedPlan.tasks.map((task) => {
            const alreadyImported = importedSourceIds.has(task.id);
            return (
              <label
                key={task.id}
                className={`flex items-start gap-3 p-3 rounded-xl border text-xs transition-colors ${
                  alreadyImported
                    ? 'bg-[#F7F5EF]/60 dark:bg-[#0B1626] border-[#E5E1D6] dark:border-[#1E2F47] opacity-60 cursor-not-allowed'
                    : 'bg-[#F7F5EF] dark:bg-[#16263D] border-[#E5E1D6] dark:border-[#1E2F47] hover:border-teal-500/50 cursor-pointer'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={alreadyImported}
                  checked={!alreadyImported && Boolean(checkedIds[task.id])}
                  onChange={(e) =>
                    setCheckedIds((prev) => ({ ...prev, [task.id]: e.target.checked }))
                  }
                  className="mt-0.5 rounded border-[#E5E1D6] text-teal-700 focus:ring-teal-600"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                      {task.topic}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      {task.date} &middot; {task.durationMinutes}m
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 truncate">{task.subtopic}</p>
                  {alreadyImported && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 pt-0.5">
                      <CheckCircle2 className="w-3 h-3" /> Already imported
                    </span>
                  )}
                </div>
              </label>
            );
          })}
        </div>

        <div className="pt-3 border-t border-[#E5E1D6] dark:border-[#1E2F47] flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => {
              onImport(selectedPlan, selectedIds);
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Import Selected ({selectedIds.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
};
