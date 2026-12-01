import React, { useEffect, useState } from 'react';
import { X, Plus, Save, AlertCircle } from 'lucide-react';
import { DailyTask, StudySubject, SubjectColorToken, TaskPriority } from '../../types';
import { formatLocalDateKey } from '../../utils/dateUtils';
import { SUBJECT_COLOR_CLASSES } from '../../services/subjects/subjectService';

interface DailyTaskModalProps {
  isOpen: boolean;
  subjects: StudySubject[];
  editingTask?: DailyTask | null;
  onClose: () => void;
  onSaveSubject: (input: {
    name: string;
    colorToken?: SubjectColorToken;
    dailyGoalMinutes?: number;
  }) => StudySubject;
  onSubmit: (payload: {
    title: string;
    description?: string;
    subjectId: string;
    subjectName: string;
    plannedDate: string;
    deadline?: string;
    estimatedMinutes: number;
    priority: TaskPriority;
  }) => void;
}

export const DailyTaskModal: React.FC<DailyTaskModalProps> = ({
  isOpen,
  subjects,
  editingTask,
  onClose,
  onSaveSubject,
  onSubmit,
}) => {
  const activeSubjects = subjects.filter((s) => !s.archived);
  const todayKey = formatLocalDateKey(new Date());

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectColor, setNewSubjectColor] = useState<SubjectColorToken>('teal');
  const [addingSubject, setAddingSubject] = useState(false);
  const [plannedDate, setPlannedDate] = useState(todayKey);
  const [deadline, setDeadline] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setAddingSubject(false);
    setNewSubjectName('');
    if (editingTask) {
      setTitle(editingTask.title);
      setDescription(editingTask.description || '');
      setSubjectId(editingTask.subjectId);
      setPlannedDate(editingTask.plannedDate || todayKey);
      setDeadline(editingTask.deadline || '');
      setEstimatedMinutes(editingTask.estimatedMinutes || 45);
      setPriority(editingTask.priority || 'Medium');
    } else {
      setTitle('');
      setDescription('');
      setSubjectId(activeSubjects[0]?.id || '__new__');
      setAddingSubject(activeSubjects.length === 0);
      setPlannedDate(todayKey);
      setDeadline('');
      setEstimatedMinutes(45);
      setPriority('Medium');
    }
  }, [isOpen, editingTask, todayKey, activeSubjects.length]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Please enter a task title.');
      return;
    }

    let resolvedSubject: StudySubject | undefined = activeSubjects.find((s) => s.id === subjectId);
    if (addingSubject || subjectId === '__new__' || !resolvedSubject) {
      const cleanSubj = newSubjectName.trim();
      if (!cleanSubj) {
        setError('Please select an existing subject or enter a new subject name.');
        return;
      }
      resolvedSubject = onSaveSubject({ name: cleanSubj, colorToken: newSubjectColor });
    }

    onSubmit({
      title: cleanTitle,
      description: description.trim() || undefined,
      subjectId: resolvedSubject.id,
      subjectName: resolvedSubject.name,
      plannedDate: plannedDate || todayKey,
      deadline: deadline.trim() || undefined,
      estimatedMinutes: Math.max(5, Math.min(480, Number(estimatedMinutes) || 45)),
      priority,
    });
    onClose();
  };

  const inputClass =
    'w-full text-sm px-3.5 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-task-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#0F1D32] border border-[#E5E1D6] dark:border-[#1E2F47] rounded-2xl w-full max-w-lg p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#E5E1D6] dark:border-[#1E2F47] pb-3.5">
          <h2 id="daily-task-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {editingTask ? 'Edit Daily Study Task' : 'New Daily Study Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily task dialog"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-200 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="daily-task-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Task Title <span className="text-rose-500">*</span>
            </label>
            <input
              id="daily-task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Solve 15 Thermodynamics Numericals"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="daily-task-subject" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Subject <span className="text-rose-500">*</span>
              </label>
              {activeSubjects.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setAddingSubject(!addingSubject);
                    if (!addingSubject) setSubjectId('__new__');
                    else setSubjectId(activeSubjects[0].id);
                  }}
                  className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  {addingSubject ? 'Choose existing subject' : '+ New subject'}
                </button>
              )}
            </div>

            {addingSubject || activeSubjects.length === 0 ? (
              <div className="space-y-2">
                <input
                  id="daily-task-new-subject"
                  type="text"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="Enter new subject name (e.g. Physics)"
                  className={inputClass}
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Color:</span>
                  {(Object.keys(SUBJECT_COLOR_CLASSES) as SubjectColorToken[]).map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => setNewSubjectColor(token)}
                      aria-label={`Select ${token} subject color`}
                      className={`w-5 h-5 rounded-full ${SUBJECT_COLOR_CLASSES[token].dot} cursor-pointer ${
                        newSubjectColor === token ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-[#0F1D32]' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <select
                id="daily-task-subject"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className={inputClass}
              >
                {activeSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="daily-task-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Planned Date
              </label>
              <input
                id="daily-task-date"
                type="date"
                value={plannedDate}
                onChange={(e) => setPlannedDate(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="daily-task-deadline" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Deadline (optional)
              </label>
              <input
                id="daily-task-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="daily-task-duration" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Estimated Duration (min)
              </label>
              <input
                id="daily-task-duration"
                type="number"
                min={5}
                max={480}
                step={5}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value) || 45)}
                className={`${inputClass} tabular-nums`}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="daily-task-priority" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Priority
              </label>
              <select
                id="daily-task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={inputClass}
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="daily-task-desc" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Notes or Target Outcome (optional)
            </label>
            <textarea
              id="daily-task-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Chapters, question sets, or weak concepts to focus on..."
              className={inputClass}
            />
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
              type="submit"
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {editingTask ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{editingTask ? 'Save Changes' : 'Save Daily Task'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
