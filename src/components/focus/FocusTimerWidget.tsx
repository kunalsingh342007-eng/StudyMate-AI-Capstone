import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Play,
  Pause,
  Square,
  RotateCcw,
  Coffee,
  Timer,
  Bell,
  BellOff,
  Plus,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  ActiveTimerState,
  FocusSessionType,
  TimerMode,
} from '../../types';
import {
  computeTimerSnapshot,
  createIdleTimerState,
  DEFAULT_TIMER_CONFIG,
  finalizeFocusTimerSession,
  MIN_RECORDABLE_STOPPED_SECONDS,
  pauseTimer,
  resumeTimer,
  resetIdleTimer,
  startTimer,
  switchIdleTimerMode,
  updateIdleTimerConfig,
} from '../../services/timer/focusTimerEngine';
import { getSessionFocusedSeconds, resolveSessionDateKey } from '../../services/analytics/studyAnalytics';
import { SUBJECT_COLOR_CLASSES } from '../../services/subjects/subjectService';
import { formatFocusedDuration, formatLocalDateKey, formatTimerClock } from '../../utils/dateUtils';
import { ProgressMeter, StatusIndicator } from '../ui/Common';

interface FocusTimerWidgetProps {
  compact?: boolean;
  initialSubjectId?: string;
  initialTaskId?: string;
  initialTaskTitle?: string;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14); // A5
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // Ignore audio errors when autoplay is blocked or unavailable
  }
}

export const FocusTimerWidget: React.FC<FocusTimerWidgetProps> = ({
  compact = false,
  initialSubjectId,
  initialTaskId,
  initialTaskTitle,
}) => {
  const {
    subjects,
    dailyTasks,
    activePlan,
    studySessions,
    activeTimerState,
    preferences,
    saveActiveTimerState,
    logStudySession,
    saveSubject,
  } = useStorage();
  const { currentUser } = useAuth();
  const { showToast } = useToast();

  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);

  const selectableTasks = useMemo(() => {
    const list: { id: string; title: string; subjectId?: string; subjectName: string; source: 'daily' | 'plan' }[] = [];
    dailyTasks
      .filter((t) => t.status === 'pending')
      .forEach((t) => {
        list.push({
          id: t.id,
          title: t.title,
          subjectId: t.subjectId,
          subjectName: t.subjectName,
          source: 'daily',
        });
      });
    const importedIds = new Set(
      dailyTasks.map((t) => t.sourcePlanTaskId).filter((v): v is string => Boolean(v))
    );
    if (activePlan) {
      activePlan.tasks
        .filter((t) => t.status === 'pending' && !importedIds.has(t.id))
        .forEach((t) => {
          list.push({
            id: t.id,
            title: t.topic,
            subjectName: activePlan.subject,
            source: 'plan',
          });
        });
    }
    return list;
  }, [dailyTasks, activePlan]);

  // Initialize local reactive state from persisted activeTimerState or safe idle default
  const [timerState, setTimerState] = useState<ActiveTimerState>(() => {
    if (activeTimerState) return activeTimerState;
    const defaultSubject =
      activeSubjects.find((s) => s.id === initialSubjectId) ||
      activeSubjects[0] || { id: 'subj-general', name: 'General Study' };
    return createIdleTimerState({
      userId: currentUser?.uid,
      subjectId: defaultSubject.id,
      subjectName: defaultSubject.name,
      taskId: initialTaskId,
      taskTitle: initialTaskTitle,
      config: DEFAULT_TIMER_CONFIG,
    });
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [confirmStopOpen, setConfirmStopOpen] = useState(false);
  const [sessionNotes, setSessionNotes] = useState('');
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [addingSubject, setAddingSubject] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  // Guard against double-finalizing when interval & mount reconciliation coincide
  const finalizingKeyRef = useRef<string | null>(null);

  // Sync external storage recovery changes (e.g. across tabs or Dashboard <-> FocusPage)
  useEffect(() => {
    if (activeTimerState && activeTimerState.updatedAtMs > timerState.updatedAtMs) {
      setTimerState(activeTimerState);
    }
  }, [activeTimerState, timerState.updatedAtMs]);

  // Apply URL query selection when idle (e.g., launching "Start Focus" from Planner task)
  useEffect(() => {
    if (timerState.status !== 'idle') return;
    if (!initialSubjectId && !initialTaskId) return;

    const matchedSubj = activeSubjects.find((s) => s.id === initialSubjectId);
    const matchedTask = selectableTasks.find((t) => t.id === initialTaskId);

    const nextSubjectId = matchedSubj?.id || matchedTask?.subjectId || timerState.subjectId;
    const nextSubjectName = matchedSubj?.name || matchedTask?.subjectName || timerState.subjectName;
    const nextTaskId = initialTaskId ?? timerState.taskId;
    const nextTaskTitle = initialTaskTitle || matchedTask?.title || timerState.taskTitle;

    if (
      nextSubjectId !== timerState.subjectId ||
      nextTaskId !== timerState.taskId ||
      nextTaskTitle !== timerState.taskTitle
    ) {
      const updated: ActiveTimerState = {
        ...timerState,
        subjectId: nextSubjectId,
        subjectName: nextSubjectName,
        taskId: nextTaskId,
        taskTitle: nextTaskTitle,
        updatedAtMs: Date.now(),
      };
      setTimerState(updated);
      saveActiveTimerState(updated);
    }
  }, [
    initialSubjectId,
    initialTaskId,
    initialTaskTitle,
    activeSubjects,
    selectableTasks,
    timerState,
    saveActiveTimerState,
  ]);

  // Update subject selection automatically if user added their first subject while idle
  useEffect(() => {
    if (
      timerState.status === 'idle' &&
      timerState.subjectId === 'subj-general' &&
      activeSubjects.length > 0
    ) {
      const first = activeSubjects[0];
      const next: ActiveTimerState = {
        ...timerState,
        subjectId: first.id,
        subjectName: first.name,
        updatedAtMs: Date.now(),
      };
      setTimerState(next);
      saveActiveTimerState(next);
    }
  }, [activeSubjects, timerState, saveActiveTimerState]);

  const commitState = (next: ActiveTimerState) => {
    setTimerState(next);
    saveActiveTimerState(next);
  };

  const sendCompletionNotification = (title: string, body: string) => {
    if (preferences.soundEnabled) {
      playGentleChime();
    }
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(title, { body });
      } catch {
        // Fallback already handled via toast below
      }
    }
  };

  // Reconcile timestamps periodically + on visibility/focus changes
  useEffect(() => {
    if (timerState.status !== 'running') return;

    const tick = () => {
      setNowMs(Date.now());
    };
    tick();
    const id = window.setInterval(tick, 250);

    const handleResumeCheck = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', handleResumeCheck);
    window.addEventListener('focus', handleResumeCheck);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleResumeCheck);
      window.removeEventListener('focus', handleResumeCheck);
    };
  }, [timerState.status]);

  const snapshot = useMemo(() => computeTimerSnapshot(timerState, nowMs), [timerState, nowMs]);

  // Handle automatic Pomodoro / Break completion safely via timestamps
  useEffect(() => {
    if (timerState.status !== 'running' || !snapshot.isExpired) return;
    if (finalizingKeyRef.current === timerState.clientSessionKey) return;
    finalizingKeyRef.current = timerState.clientSessionKey;

    const currentNow = Date.now();
    const result = finalizeFocusTimerSession({
      state: timerState,
      reason: 'completed',
      nowMs: currentNow,
      notes: sessionNotes,
      userId: currentUser?.uid,
    });

    if (result.session) {
      logStudySession(result.session);
      setSessionNotes('');
      const msg = `${result.session.subject || result.session.topic} · ${formatFocusedDuration(
        result.session.actualSeconds || 0
      )} logged.`;
      showToast({
        variant: 'success',
        title: 'Focus session completed!',
        description: msg,
      });
      sendCompletionNotification('Focus Session Completed', msg);
    } else if (result.discardedReason === 'break_mode') {
      showToast({
        variant: 'info',
        title: 'Break finished',
        description: 'Ready to start your next focused round.',
      });
      sendCompletionNotification('Break Finished', 'Ready to begin your next focus session.');
    }

    commitState(result.nextState);
  }, [
    snapshot.isExpired,
    timerState,
    sessionNotes,
    currentUser?.uid,
    logStudySession,
    showToast,
  ]);

  const todayKey = formatLocalDateKey(new Date(nowMs));
  const todayAccumulatedSeconds = useMemo(() => {
    const savedToday = studySessions
      .filter((s) => resolveSessionDateKey(s) === todayKey)
      .reduce((sum, s) => sum + getSessionFocusedSeconds(s), 0);
    const liveSeconds =
      timerState.mode === 'focus' && timerState.status !== 'idle' ? snapshot.elapsedSeconds : 0;
    return savedToday + liveSeconds;
  }, [studySessions, todayKey, timerState.mode, timerState.status, snapshot.elapsedSeconds]);

  const currentSubject = activeSubjects.find((s) => s.id === timerState.subjectId);
  const subjectColors =
    SUBJECT_COLOR_CLASSES[currentSubject?.colorToken || 'teal'] || SUBJECT_COLOR_CLASSES.teal;

  const handleStart = () => {
    if (timerState.status !== 'idle') return;
    const now = Date.now();
    setNowMs(now);
    commitState(startTimer(timerState, now));
  };

  const handlePause = () => {
    if (timerState.status !== 'running') return;
    const now = Date.now();
    setNowMs(now);
    commitState(pauseTimer(timerState, now));
  };

  const handleResume = () => {
    if (timerState.status !== 'paused') return;
    const now = Date.now();
    setNowMs(now);
    commitState(resumeTimer(timerState, now));
  };

  const handleStopConfirmed = () => {
    if (finalizingKeyRef.current === timerState.clientSessionKey) return;
    finalizingKeyRef.current = timerState.clientSessionKey;

    const now = Date.now();
    const res = finalizeFocusTimerSession({
      state: timerState,
      reason: 'stopped',
      nowMs: now,
      notes: sessionNotes,
      userId: currentUser?.uid,
    });

    setConfirmStopOpen(false);

    if (res.session) {
      logStudySession(res.session);
      setSessionNotes('');
      showToast({
        variant: 'success',
        title: 'Focus session saved',
        description: `Recorded ${formatFocusedDuration(res.session.actualSeconds || 0)} for ${
          res.session.subject || res.session.topic
        }.`,
      });
    } else if (res.discardedReason === 'below_minimum_duration') {
      showToast({
        variant: 'info',
        title: 'Session discarded',
        description: `Sessions stopped under ${MIN_RECORDABLE_STOPPED_SECONDS} seconds are not logged.`,
      });
    } else if (res.discardedReason === 'break_mode') {
      showToast({
        variant: 'info',
        title: 'Break ended',
        description: 'Returned to Focus mode.',
      });
    }

    commitState(res.nextState);
  };

  const handleReset = () => {
    if (timerState.status !== 'idle') return;
    commitState(resetIdleTimer(timerState, Date.now()));
  };

  const handleSessionTypeChange = (sessionType: FocusSessionType) => {
    if (timerState.status !== 'idle') return;
    commitState(updateIdleTimerConfig(timerState, { sessionType }, Date.now()));
  };

  const handleModeChange = (mode: TimerMode) => {
    if (timerState.status !== 'idle') return;
    commitState(switchIdleTimerMode(timerState, mode, Date.now()));
  };

  const handleSubjectChange = (subjectId: string) => {
    if (timerState.status !== 'idle') return;
    const found = activeSubjects.find((s) => s.id === subjectId);
    const nextSubjectName = found ? found.name : 'General Study';
    const clearTaskIfDifferent =
      timerState.taskId &&
      selectableTasks.find((t) => t.id === timerState.taskId)?.subjectId !== subjectId;

    commitState({
      ...timerState,
      subjectId,
      subjectName: nextSubjectName,
      taskId: clearTaskIfDifferent ? undefined : timerState.taskId,
      taskTitle: clearTaskIfDifferent ? undefined : timerState.taskTitle,
      updatedAtMs: Date.now(),
    });
  };

  const handleTaskChange = (taskId: string) => {
    if (timerState.status !== 'idle') return;
    if (!taskId) {
      commitState({
        ...timerState,
        taskId: undefined,
        taskTitle: undefined,
        updatedAtMs: Date.now(),
      });
      return;
    }
    const foundTask = selectableTasks.find((t) => t.id === taskId);
    if (!foundTask) return;
    const ensuredSubject =
      activeSubjects.find((s) => s.id === foundTask.subjectId) ||
      activeSubjects.find((s) => s.name.toLowerCase() === foundTask.subjectName.toLowerCase()) ||
      saveSubject({ name: foundTask.subjectName });

    commitState({
      ...timerState,
      subjectId: ensuredSubject.id,
      subjectName: ensuredSubject.name,
      taskId: foundTask.id,
      taskTitle: foundTask.title,
      updatedAtMs: Date.now(),
    });
  };

  const handleQuickAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSubjectInput.trim();
    if (!trimmed) return;
    const created = saveSubject({ name: trimmed });
    setNewSubjectInput('');
    setAddingSubject(false);
    if (timerState.status === 'idle') {
      commitState({
        ...timerState,
        subjectId: created.id,
        subjectName: created.name,
        updatedAtMs: Date.now(),
      });
    }
    showToast({ variant: 'success', title: `Added subject "${created.name}"` });
  };

  const requestNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === 'granted') {
        showToast({ variant: 'success', title: 'Session alerts enabled' });
      } else if (perm === 'denied') {
        showToast({
          variant: 'info',
          title: 'Browser notifications blocked',
          description: 'You will still see in-app completion alerts and sound chimes.',
        });
      }
    } catch {
      // Ignore permission rejection errors
    }
  };

  const modeLabel =
    timerState.mode === 'short_break'
      ? 'Short Break'
      : timerState.mode === 'long_break'
      ? 'Long Break'
      : timerState.sessionType === 'stopwatch'
      ? 'Continuous Focus'
      : 'Focus Session';

  const displayTime =
    timerState.mode === 'focus' && timerState.sessionType === 'stopwatch'
      ? formatTimerClock(snapshot.elapsedSeconds)
      : formatTimerClock(snapshot.remainingSeconds);

  const isLocked = timerState.status !== 'idle';

  if (compact) {
    return (
      <section
        aria-label="Quick Focus Timer"
        className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#E5E1D6] dark:border-[#1E2F47] pb-2.5">
          <span className="text-[11px] font-mono font-semibold text-teal-700 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5" />
            <span>{modeLabel}</span>
          </span>
          <Link
            to="/focus"
            className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-1"
          >
            <span>Full Timer</span>
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div
              className="text-3xl font-bold font-mono tracking-tight text-slate-900 dark:text-slate-100 tabular-nums"
              aria-live="off"
            >
              {displayTime}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full shrink-0 ${subjectColors.dot}`} />
              <span className="truncate font-medium">{timerState.subjectName}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {timerState.status === 'idle' && (
              <button
                type="button"
                onClick={handleStart}
                className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                aria-label="Start focus timer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Start</span>
              </button>
            )}
            {timerState.status === 'running' && (
              <button
                type="button"
                onClick={handlePause}
                className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                aria-label="Pause focus timer"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Pause</span>
              </button>
            )}
            {timerState.status === 'paused' && (
              <button
                type="button"
                onClick={handleResume}
                className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                aria-label="Resume focus timer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume</span>
              </button>
            )}
            {timerState.status !== 'idle' && (
              <Link
                to="/focus"
                className="px-3 py-2 rounded-xl bg-[#EFECE3] dark:bg-[#16263D] text-slate-800 dark:text-slate-200 text-xs font-semibold"
              >
                Manage
              </Link>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          <span>Today&apos;s Focus: {formatFocusedDuration(todayAccumulatedSeconds)}</span>
          {timerState.sessionType === 'pomodoro' && <span>{snapshot.progressPercent}%</span>}
        </div>
      </section>
    );
  }

  return (
    <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] p-6 sm:p-8 space-y-6">
      {/* Top Bar: Session Type Switch & Mode Badges */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5E1D6] dark:border-[#1E2F47]">
        <div className="flex items-center gap-1.5 p-1 bg-[#EFECE3] dark:bg-[#16263D] rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47]">
          <button
            type="button"
            disabled={isLocked}
            onClick={() => handleSessionTypeChange('pomodoro')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              timerState.sessionType === 'pomodoro'
                ? 'bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            } ${isLocked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            Pomodoro
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => handleSessionTypeChange('stopwatch')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              timerState.sessionType === 'stopwatch'
                ? 'bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            } ${isLocked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            Continuous Stopwatch
          </button>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>Today:</span>
            <strong className="text-slate-900 dark:text-slate-100">
              {formatFocusedDuration(todayAccumulatedSeconds)}
            </strong>
          </div>

          {notificationPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={requestNotificationPermission}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F7F5EF] dark:bg-[#16263D] border border-[#E5E1D6] dark:border-[#1E2F47] text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:border-teal-500/50 cursor-pointer"
              title="Enable browser completion notifications"
            >
              {notificationPermission === 'granted' ? (
                <>
                  <Bell className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Alerts On</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5 text-slate-400" />
                  <span>{notificationPermission === 'denied' ? 'Alerts Blocked' : 'Enable Alerts'}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher (Pomodoro only) */}
      {timerState.sessionType === 'pomodoro' && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {(
            [
              { id: 'focus', label: `Focus (${timerState.config.focusMinutes}m)`, icon: Timer },
              { id: 'short_break', label: `Short Break (${timerState.config.shortBreakMinutes}m)`, icon: Coffee },
              { id: 'long_break', label: `Long Break (${timerState.config.longBreakMinutes}m)`, icon: Coffee },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            const active = timerState.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={isLocked}
                onClick={() => handleModeChange(m.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                  active
                    ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-600 dark:border-teal-600'
                    : 'bg-[#F7F5EF] dark:bg-[#16263D] text-slate-700 dark:text-slate-300 border-[#E5E1D6] dark:border-[#1E2F47]'
                } ${isLocked ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer hover:border-teal-500/50'}`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Countdown / Elapsed Clock Display */}
      <div className="py-4 text-center space-y-4">
        <div className="flex items-center justify-center gap-2.5 flex-wrap">
          <StatusIndicator
            label={
              timerState.status === 'running'
                ? `${modeLabel} Running`
                : timerState.status === 'paused'
                ? `${modeLabel} Paused`
                : `${modeLabel} Ready`
            }
            tone={
              timerState.status === 'running'
                ? timerState.mode === 'focus'
                  ? 'teal'
                  : 'lime'
                : timerState.status === 'paused'
                ? 'amber'
                : 'neutral'
            }
          />
          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">&middot;</span>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <span className={`w-2 h-2 rounded-full ${subjectColors.dot}`} />
            {timerState.subjectName}
          </span>
          {timerState.taskTitle && (
            <>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">&middot;</span>
              <span className="text-xs text-teal-700 dark:text-teal-400 font-medium">
                Task: {timerState.taskTitle}
              </span>
            </>
          )}
        </div>

        <div
          role="timer"
          aria-label={`${modeLabel} timer`}
          className="text-6xl sm:text-7xl font-bold font-mono tracking-tight text-slate-900 dark:text-slate-100 tabular-nums select-none"
        >
          {displayTime}
        </div>

        {timerState.mode !== 'focus' && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Break intervals help recovery and are never added to focused study totals.
          </p>
        )}

        <div className="max-w-md mx-auto space-y-1.5">
          <ProgressMeter
            value={snapshot.progressPercent}
            tone={timerState.mode === 'focus' ? 'teal' : 'lime'}
            label={`${modeLabel} progress`}
          />
          <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            <span>Elapsed: {formatFocusedDuration(snapshot.elapsedSeconds)}</span>
            {snapshot.pausedSeconds > 0 && <span>Paused: {formatFocusedDuration(snapshot.pausedSeconds)}</span>}
            <span>Rounds: {timerState.focusRoundsCompleted}</span>
          </div>
        </div>
      </div>

      {/* Primary & Secondary Timer Controls */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        {timerState.status === 'idle' && (
          <>
            <button
              type="button"
              onClick={handleStart}
              className="px-6 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Start {timerState.mode === 'focus' ? 'Focus' : 'Break'}</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-4 py-3 rounded-xl bg-[#F7F5EF] dark:bg-[#16263D] hover:bg-[#EFECE3] dark:hover:bg-[#1E2F47] border border-[#E5E1D6] dark:border-[#1E2F47] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </>
        )}

        {timerState.status === 'running' && (
          <>
            <button
              type="button"
              onClick={handlePause}
              className="px-6 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
              <span>Pause</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmStopOpen(true)}
              className="px-5 py-3 rounded-xl bg-white dark:bg-[#16263D] hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-[#E5E1D6] dark:border-[#1E2F47] hover:border-rose-300 text-rose-700 dark:text-rose-300 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Square className="w-4 h-4" />
              <span>Stop &amp; Finish</span>
            </button>
          </>
        )}

        {timerState.status === 'paused' && (
          <>
            <button
              type="button"
              onClick={handleResume}
              className="px-6 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Resume</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmStopOpen(true)}
              className="px-5 py-3 rounded-xl bg-white dark:bg-[#16263D] hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-[#E5E1D6] dark:border-[#1E2F47] hover:border-rose-300 text-rose-700 dark:text-rose-300 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Square className="w-4 h-4" />
              <span>Stop &amp; Finish</span>
            </button>
          </>
        )}
      </div>

      {/* Confirmation Panel before stopping an active session */}
      {confirmStopOpen && (
        <div
          role="alertdialog"
          aria-labelledby="stop-confirm-title"
          className="p-4 rounded-xl bg-[#F7F5EF] dark:bg-[#16263D] border border-amber-300 dark:border-amber-700/60 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            <div className="space-y-1 flex-1">
              <h3 id="stop-confirm-title" className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {timerState.mode !== 'focus'
                  ? 'End Break Early?'
                  : snapshot.elapsedSeconds < MIN_RECORDABLE_STOPPED_SECONDS
                  ? 'Discard Short Session?'
                  : 'Finish and Log Actual Focused Time?'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {timerState.mode !== 'focus'
                  ? 'Ending this break returns the timer to Focus mode.'
                  : snapshot.elapsedSeconds < MIN_RECORDABLE_STOPPED_SECONDS
                  ? `Only ${snapshot.elapsedSeconds}s elapsed. Sessions under ${MIN_RECORDABLE_STOPPED_SECONDS}s are discarded and not added to your focus totals.`
                  : `You have focused for ${formatFocusedDuration(snapshot.elapsedSeconds)} (${snapshot.elapsedSeconds}s). Only actual focused time is recorded—never the full planned target.`}
              </p>
            </div>
          </div>

          {timerState.mode === 'focus' && snapshot.elapsedSeconds >= MIN_RECORDABLE_STOPPED_SECONDS && (
            <input
              type="text"
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              placeholder="Optional note about what you covered..."
              className="w-full text-xs px-3 py-2 rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100"
            />
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmStopOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-[#0F1D32] border border-[#E5E1D6] dark:border-[#1E2F47] cursor-pointer"
            >
              Keep Going
            </button>
            <button
              type="button"
              onClick={handleStopConfirmed}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {timerState.mode === 'focus' && snapshot.elapsedSeconds >= MIN_RECORDABLE_STOPPED_SECONDS
                  ? 'Save Actual Time'
                  : 'Confirm Stop'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Configuration & Target Selection (Subject, Optional Task, Durations) */}
      <div className="pt-5 border-t border-[#E5E1D6] dark:border-[#1E2F47] grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="focus-subject-select" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Study Subject
            </label>
            {!isLocked && (
              <button
                type="button"
                onClick={() => setAddingSubject(!addingSubject)}
                className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add Subject</span>
              </button>
            )}
          </div>

          {addingSubject ? (
            <form onSubmit={handleQuickAddSubject} className="flex gap-2">
              <input
                type="text"
                value={newSubjectInput}
                onChange={(e) => setNewSubjectInput(e.target.value)}
                placeholder="e.g. Organic Chemistry"
                className="flex-1 text-xs px-3 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                Save
              </button>
            </form>
          ) : (
            <select
              id="focus-subject-select"
              disabled={isLocked}
              value={timerState.subjectId}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="w-full text-xs sm:text-sm px-3.5 py-2.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 disabled:opacity-60"
            >
              {activeSubjects.length === 0 && <option value="subj-general">General Study</option>}
              {activeSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="focus-task-select" className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
            Link Planned Task (optional)
          </label>
          <select
            id="focus-task-select"
            disabled={isLocked}
            value={timerState.taskId || ''}
            onChange={(e) => handleTaskChange(e.target.value)}
            className="w-full text-xs sm:text-sm px-3.5 py-2.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 disabled:opacity-60"
          >
            <option value="">Free study (no specific task)</option>
            {selectableTasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.subjectName})
              </option>
            ))}
          </select>
        </div>

        {timerState.sessionType === 'pomodoro' && (
          <div className="md:col-span-2 grid grid-cols-3 gap-3 pt-1">
            <div>
              <label htmlFor="cfg-focus-min" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Focus (min)
              </label>
              <input
                id="cfg-focus-min"
                type="number"
                min={1}
                max={240}
                disabled={isLocked}
                value={timerState.config.focusMinutes}
                onChange={(e) =>
                  commitState(
                    updateIdleTimerConfig(timerState, { focusMinutes: Number(e.target.value) || 25 })
                  )
                }
                className="w-full text-xs px-3 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 tabular-nums disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="cfg-short-min" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Short Break (min)
              </label>
              <input
                id="cfg-short-min"
                type="number"
                min={1}
                max={60}
                disabled={isLocked}
                value={timerState.config.shortBreakMinutes}
                onChange={(e) =>
                  commitState(
                    updateIdleTimerConfig(timerState, {
                      shortBreakMinutes: Number(e.target.value) || 5,
                    })
                  )
                }
                className="w-full text-xs px-3 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 tabular-nums disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="cfg-long-min" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Long Break (min)
              </label>
              <input
                id="cfg-long-min"
                type="number"
                min={1}
                max={90}
                disabled={isLocked}
                value={timerState.config.longBreakMinutes}
                onChange={(e) =>
                  commitState(
                    updateIdleTimerConfig(timerState, {
                      longBreakMinutes: Number(e.target.value) || 15,
                    })
                  )
                }
                className="w-full text-xs px-3 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 tabular-nums disabled:opacity-60"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
