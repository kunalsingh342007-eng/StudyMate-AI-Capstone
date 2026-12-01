import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Clock,
  BookOpen,
  Archive,
  RotateCcw,
  Target,
  BarChart3,
  Plus,
} from 'lucide-react';
import { useStorage } from '../hooks/useStorage';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { FocusTimerWidget } from '../components/focus/FocusTimerWidget';
import { PageHeader, StudioPanel, ProgressMeter, EmptyState } from '../components/ui/Common';
import { SUBJECT_COLOR_CLASSES } from '../services/subjects/subjectService';
import {
  buildStudyAnalyticsReport,
  getSessionFocusedSeconds,
  resolveSessionDateKey,
} from '../services/analytics/studyAnalytics';
import { formatFocusedDuration, formatLocalDateKey } from '../utils/dateUtils';
import { SubjectColorToken } from '../types';

const COLOR_OPTIONS: SubjectColorToken[] = ['teal', 'sky', 'amber', 'lime', 'indigo', 'rose'];

export const FocusPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialSubjectId = searchParams.get('subjectId') || undefined;
  const initialTaskId = searchParams.get('taskId') || undefined;
  const initialTaskTitle = searchParams.get('taskTitle') || undefined;

  const {
    studySessions,
    subjects,
    dailyTasks,
    activePlan,
    saveSubject,
    archiveSubject,
  } = useStorage();
  const { preferences } = useAuth();
  const { showToast } = useToast();

  const [showArchived, setShowArchived] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subjName, setSubjName] = useState('');
  const [subjDailyGoal, setSubjDailyGoal] = useState('');
  const [subjColor, setSubjColor] = useState<SubjectColorToken>('teal');
  const [subjCourse, setSubjCourse] = useState('');

  const todayKey = formatLocalDateKey(new Date());

  const analytics = useMemo(
    () =>
      buildStudyAnalyticsReport({
        sessions: studySessions,
        subjects,
        dailyTasks,
        activePlan,
        range: '7d',
      }),
    [studySessions, subjects, dailyTasks, activePlan]
  );

  const todaySessions = useMemo(
    () =>
      studySessions.filter(
        (s) => resolveSessionDateKey(s) === todayKey && getSessionFocusedSeconds(s) > 0
      ),
    [studySessions, todayKey]
  );

  const todayTotalSeconds = todaySessions.reduce(
    (sum, s) => sum + getSessionFocusedSeconds(s),
    0
  );
  const dailyGoalMinutes = preferences.dailyStudyGoalMinutes || 180;
  const dailyGoalPercent =
    dailyGoalMinutes > 0
      ? Math.min(100, Math.round((todayTotalSeconds / (dailyGoalMinutes * 60)) * 100))
      : 0;

  const startEditingSubject = (subjectId: string) => {
    const found = subjects.find((s) => s.id === subjectId);
    if (!found) return;
    setEditingSubjectId(found.id);
    setSubjName(found.name);
    setSubjDailyGoal(found.dailyGoalMinutes ? String(found.dailyGoalMinutes) : '');
    setSubjColor(found.colorToken || 'teal');
    setSubjCourse(found.courseOrSemester || '');
  };

  const handleSaveSubjectEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjName.trim()) return;
    const goalVal = subjDailyGoal.trim() ? Math.max(5, Math.min(720, Number(subjDailyGoal))) : undefined;
    saveSubject({
      id: editingSubjectId || undefined,
      name: subjName.trim(),
      dailyGoalMinutes: goalVal,
      colorToken: subjColor,
      courseOrSemester: subjCourse.trim() || undefined,
    });
    setEditingSubjectId(null);
    setSubjName('');
    setSubjDailyGoal('');
    setSubjCourse('');
    showToast({ variant: 'success', title: 'Subject updated' });
  };

  const displayedSubjects = subjects.filter((s) => (showArchived ? true : !s.archived));

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <PageHeader
        eyebrow="Deep Work Studio"
        title="Focus Timer & Subject Tracker"
        description="Timestamp-accurate Pomodoro and stopwatch sessions with subject time tracking, pause exclusion, and refresh recovery."
        actions={
          <Link
            to="/progress"
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0F1D32] hover:bg-[#EFECE3] dark:hover:bg-[#16263D] border border-[#E5E1D6] dark:border-[#1E2F47] rounded-xl transition-colors flex items-center gap-1.5"
          >
            <BarChart3 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span>View Full Analytics</span>
          </Link>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Main Focus Timer */}
        <div className="xl:col-span-7 space-y-6">
          <FocusTimerWidget
            initialSubjectId={initialSubjectId}
            initialTaskId={initialTaskId}
            initialTaskTitle={initialTaskTitle}
          />

          {/* Recent Focus Sessions */}
          <StudioPanel className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#E5E1D6] dark:border-[#1E2F47] pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Clock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>Recent Focus Sessions</span>
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {studySessions.length} logged
              </span>
            </div>

            {studySessions.length === 0 ? (
              <EmptyState
                icon={<Clock className="w-5 h-5" />}
                title="No focus sessions recorded yet"
                description="Start a Pomodoro or continuous study timer above. Completed and stopped sessions (30s+) will appear here."
              />
            ) : (
              <div className="space-y-2.5">
                {studySessions.slice(0, 8).map((s) => {
                  const secs = getSessionFocusedSeconds(s);
                  const subjMeta = subjects.find(
                    (sub) =>
                      sub.id === s.subjectId ||
                      (s.subject && sub.name.toLowerCase() === s.subject.toLowerCase())
                  );
                  const colors =
                    SUBJECT_COLOR_CLASSES[subjMeta?.colorToken || 'teal'] ||
                    SUBJECT_COLOR_CLASSES.teal;
                  return (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-xl bg-[#F7F5EF] dark:bg-[#16263D] border border-[#E5E1D6] dark:border-[#1E2F47] flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${colors.dot}`} />
                          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {s.subject || s.topic}
                          </span>
                          {subjMeta?.archived && (
                            <span className="text-[10px] font-mono text-slate-400">(Archived)</span>
                          )}
                          {s.sessionType && (
                            <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                              &middot; {s.sessionType}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate pl-4">
                          {s.taskTitle ? `Task: ${s.taskTitle}` : s.topic}
                          {s.notes ? ` — ${s.notes}` : ''}
                        </p>
                      </div>

                      <div className="text-right shrink-0 space-y-0.5">
                        <div className="text-xs sm:text-sm font-bold font-mono text-teal-700 dark:text-teal-400 tabular-nums">
                          {formatFocusedDuration(secs)}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {resolveSessionDateKey(s)}
                          {s.completionStatus === 'stopped' ? ' · Stopped early' : ''}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </StudioPanel>
        </div>

        {/* Right Column: Today's Daily Goal & Subject Breakdown */}
        <div className="xl:col-span-5 space-y-6">
          <StudioPanel className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Target className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>Today&apos;s Focus Goal</span>
              </h2>
              <span className="text-xs font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                {dailyGoalPercent}%
              </span>
            </div>

            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatFocusedDuration(todayTotalSeconds)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Goal: {formatFocusedDuration(dailyGoalMinutes * 60)}
              </span>
            </div>

            <ProgressMeter value={dailyGoalPercent} tone="teal" label="Today's study goal" />

            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {todaySessions.length} session{todaySessions.length === 1 ? '' : 's'} logged today &middot; Active streak:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {analytics.streak.currentStreakDays}d
              </strong>
            </p>
          </StudioPanel>

          {/* Subject-Wise Study Time & Management */}
          <StudioPanel className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#E5E1D6] dark:border-[#1E2F47] pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Subjects &amp; Study Time</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Synced with your Student Profile &amp; Study Plans
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowArchived(!showArchived)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showArchived ? 'Hide Archived' : 'Show Archived'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSubjectId('new');
                    setSubjName('');
                    setSubjDailyGoal('');
                    setSubjColor('teal');
                    setSubjCourse('');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F7F5EF] dark:bg-[#16263D] border border-[#E5E1D6] dark:border-[#1E2F47] text-xs font-semibold text-teal-700 dark:text-teal-400 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Subject</span>
                </button>
              </div>
            </div>

            {editingSubjectId && (
              <form
                onSubmit={handleSaveSubjectEdit}
                className="p-3.5 rounded-xl bg-[#F7F5EF] dark:bg-[#16263D] border border-[#E5E1D6] dark:border-[#1E2F47] space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={subjName}
                    onChange={(e) => setSubjName(e.target.value)}
                    placeholder="Subject name"
                    className="text-xs px-3 py-2 rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="number"
                    min={5}
                    max={720}
                    value={subjDailyGoal}
                    onChange={(e) => setSubjDailyGoal(e.target.value)}
                    placeholder="Daily goal min (opt.)"
                    className="text-xs px-3 py-2 rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {COLOR_OPTIONS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSubjColor(c)}
                        aria-label={`Color ${c}`}
                        className={`w-5 h-5 rounded-full ${SUBJECT_COLOR_CLASSES[c].dot} ${
                          subjColor === c ? 'ring-2 ring-offset-2 ring-teal-600 dark:ring-offset-[#16263D]' : ''
                        } cursor-pointer`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingSubjectId(null)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </form>
            )}

            {displayedSubjects.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No subjects added yet. Add a subject to track daily and weekly study time.
              </p>
            ) : (
              <div className="space-y-3">
                {displayedSubjects.map((subj) => {
                  const stats = analytics.subjectBreakdown.find((sb) => sb.subjectId === subj.id);
                  const colors =
                    SUBJECT_COLOR_CLASSES[subj.colorToken || 'teal'] || SUBJECT_COLOR_CLASSES.teal;
                  const todaySecs = stats?.todayFocusedSeconds || 0;
                  const weekSecs = stats?.weeklyFocusedSeconds || 0;
                  const goalPct =
                    subj.dailyGoalMinutes && subj.dailyGoalMinutes > 0
                      ? Math.min(100, Math.round((todaySecs / (subj.dailyGoalMinutes * 60)) * 100))
                      : null;

                  return (
                    <div
                      key={subj.id}
                      className={`p-3.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] space-y-2 ${
                        subj.archived ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colors.dot}`} />
                          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {subj.name}
                          </span>
                          {subj.archived && (
                            <span className="text-[10px] font-mono text-slate-500">(Archived)</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[11px]">
                          <button
                            type="button"
                            onClick={() => startEditingSubject(subj.id)}
                            className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              archiveSubject(subj.id, !subj.archived);
                              showToast({
                                variant: 'info',
                                title: subj.archived ? `Restored "${subj.name}"` : `Archived "${subj.name}"`,
                                description: subj.archived
                                  ? 'Subject is active again.'
                                  : 'Historical sessions are preserved.',
                              });
                            }}
                            className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                            title={subj.archived ? 'Restore subject' : 'Archive subject (preserves history)'}
                            aria-label={subj.archived ? `Restore ${subj.name}` : `Archive ${subj.name}`}
                          >
                            {subj.archived ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                        <span>Today: {formatFocusedDuration(todaySecs)}</span>
                        <span>7d: {formatFocusedDuration(weekSecs)}</span>
                        <span>{stats?.sessionCount || 0} sessions</span>
                      </div>

                      {goalPct !== null && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>Daily goal: {subj.dailyGoalMinutes}m</span>
                            <span>{goalPct}%</span>
                          </div>
                          <ProgressMeter value={goalPct} tone="teal" label={`${subj.name} daily goal`} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </StudioPanel>
        </div>
      </div>
    </div>
  );
};
