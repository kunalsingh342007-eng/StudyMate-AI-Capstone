import {
  ActiveTimerState,
  FocusSessionType,
  FocusTimerConfig,
  StudySessionRecord,
  TimerMode,
} from '../../types';
import { formatLocalDateKey } from '../../utils/dateUtils';

export const MIN_RECORDABLE_STOPPED_SECONDS = 30;
export const MAX_STOPWATCH_SECONDS = 12 * 3600; // 12h upper safety cap per continuous stopwatch session

export const DEFAULT_TIMER_CONFIG: FocusTimerConfig = {
  sessionType: 'pomodoro',
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEveryRounds: 4,
};

export interface TimerSnapshot {
  mode: TimerMode;
  sessionType: FocusSessionType;
  status: 'idle' | 'running' | 'paused';
  elapsedSeconds: number;
  remainingSeconds: number;
  pausedSeconds: number;
  plannedDurationSeconds: number;
  progressPercent: number;
  isExpired: boolean;
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function sanitizeTimerConfig(input?: Partial<FocusTimerConfig>): FocusTimerConfig {
  const focusMinutes = clampInt(input?.focusMinutes ?? DEFAULT_TIMER_CONFIG.focusMinutes, 1, 240);
  const shortBreakMinutes = clampInt(
    input?.shortBreakMinutes ?? DEFAULT_TIMER_CONFIG.shortBreakMinutes,
    1,
    60
  );
  const longBreakMinutes = clampInt(
    input?.longBreakMinutes ?? DEFAULT_TIMER_CONFIG.longBreakMinutes,
    1,
    90
  );
  const longBreakEveryRounds = clampInt(
    input?.longBreakEveryRounds ?? DEFAULT_TIMER_CONFIG.longBreakEveryRounds,
    2,
    8
  );
  const sessionType: FocusSessionType =
    input?.sessionType === 'stopwatch' ? 'stopwatch' : 'pomodoro';

  return {
    sessionType,
    focusMinutes,
    shortBreakMinutes,
    longBreakMinutes,
    longBreakEveryRounds,
  };
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function getPlannedSecondsForMode(mode: TimerMode, config: FocusTimerConfig): number {
  if (mode === 'short_break') return config.shortBreakMinutes * 60;
  if (mode === 'long_break') return config.longBreakMinutes * 60;
  return config.sessionType === 'stopwatch' ? 0 : config.focusMinutes * 60;
}

export function createIdleTimerState(params: {
  userId?: string;
  subjectId: string;
  subjectName: string;
  taskId?: string;
  taskTitle?: string;
  mode?: TimerMode;
  focusRoundsCompleted?: number;
  config?: Partial<FocusTimerConfig>;
  nowMs?: number;
}): ActiveTimerState {
  const nowMs = params.nowMs ?? Date.now();
  const config = sanitizeTimerConfig(params.config);
  const mode: TimerMode =
    config.sessionType === 'stopwatch' ? 'focus' : params.mode || 'focus';

  return {
    sessionId: generateId('timer'),
    userId: params.userId,
    clientSessionKey: generateId('skey'),
    sessionType: config.sessionType,
    mode,
    status: 'idle',
    subjectId: params.subjectId,
    subjectName: params.subjectName,
    taskId: params.taskId,
    taskTitle: params.taskTitle,
    plannedDurationSeconds: getPlannedSecondsForMode(mode, config),
    phaseStartedAtMs: null,
    sessionStartedAtMs: null,
    accumulatedActiveMs: 0,
    pausedAtMs: null,
    totalPausedMs: 0,
    pauseCount: 0,
    focusRoundsCompleted: params.focusRoundsCompleted ?? 0,
    finalized: false,
    config,
    updatedAtMs: nowMs,
  };
}

export function startTimer(state: ActiveTimerState, nowMs: number = Date.now()): ActiveTimerState {
  if (state.status !== 'idle') {
    // Prevent duplicate concurrent starts
    return state;
  }
  return {
    ...state,
    status: 'running',
    phaseStartedAtMs: nowMs,
    sessionStartedAtMs: state.mode === 'focus' ? nowMs : state.sessionStartedAtMs,
    accumulatedActiveMs: 0,
    pausedAtMs: null,
    totalPausedMs: 0,
    pauseCount: 0,
    finalized: false,
    updatedAtMs: nowMs,
  };
}

export function pauseTimer(state: ActiveTimerState, nowMs: number = Date.now()): ActiveTimerState {
  if (state.status !== 'running' || state.phaseStartedAtMs === null) {
    return state;
  }
  const activeDelta = Math.max(0, nowMs - state.phaseStartedAtMs);
  return {
    ...state,
    status: 'paused',
    accumulatedActiveMs: state.accumulatedActiveMs + activeDelta,
    phaseStartedAtMs: null,
    pausedAtMs: nowMs,
    pauseCount: state.pauseCount + 1,
    updatedAtMs: nowMs,
  };
}

export function resumeTimer(state: ActiveTimerState, nowMs: number = Date.now()): ActiveTimerState {
  if (state.status !== 'paused') {
    return state;
  }
  const pausedDelta = state.pausedAtMs !== null ? Math.max(0, nowMs - state.pausedAtMs) : 0;
  return {
    ...state,
    status: 'running',
    phaseStartedAtMs: nowMs,
    pausedAtMs: null,
    totalPausedMs: state.totalPausedMs + pausedDelta,
    updatedAtMs: nowMs,
  };
}

export function resetIdleTimer(
  state: ActiveTimerState,
  nowMs: number = Date.now()
): ActiveTimerState {
  // Explicitly preserve subject/task/config while resetting timestamps cleanly
  return createIdleTimerState({
    userId: state.userId,
    subjectId: state.subjectId,
    subjectName: state.subjectName,
    taskId: state.taskId,
    taskTitle: state.taskTitle,
    mode: state.mode,
    focusRoundsCompleted: state.focusRoundsCompleted,
    config: state.config,
    nowMs,
  });
}

export function updateIdleTimerConfig(
  state: ActiveTimerState,
  patch: Partial<FocusTimerConfig>,
  nowMs: number = Date.now()
): ActiveTimerState {
  if (state.status !== 'idle') return state;
  const nextConfig = sanitizeTimerConfig({ ...state.config, ...patch });
  const nextMode: TimerMode = nextConfig.sessionType === 'stopwatch' ? 'focus' : state.mode;
  return {
    ...state,
    sessionType: nextConfig.sessionType,
    mode: nextMode,
    config: nextConfig,
    plannedDurationSeconds: getPlannedSecondsForMode(nextMode, nextConfig),
    updatedAtMs: nowMs,
  };
}

export function switchIdleTimerMode(
  state: ActiveTimerState,
  mode: TimerMode,
  nowMs: number = Date.now()
): ActiveTimerState {
  if (state.status !== 'idle') return state;
  const effectiveMode: TimerMode = state.config.sessionType === 'stopwatch' ? 'focus' : mode;
  return {
    ...state,
    mode: effectiveMode,
    plannedDurationSeconds: getPlannedSecondsForMode(effectiveMode, state.config),
    updatedAtMs: nowMs,
  };
}

export function computeTimerSnapshot(
  state: ActiveTimerState,
  nowMs: number = Date.now()
): TimerSnapshot {
  const runningSegmentMs =
    state.status === 'running' && state.phaseStartedAtMs !== null
      ? Math.max(0, nowMs - state.phaseStartedAtMs)
      : 0;
  const rawElapsedMs = Math.max(0, state.accumulatedActiveMs + runningSegmentMs);

  const currentPauseMs =
    state.status === 'paused' && state.pausedAtMs !== null
      ? Math.max(0, nowMs - state.pausedAtMs)
      : 0;
  const pausedSeconds = Math.max(0, Math.floor((state.totalPausedMs + currentPauseMs) / 1000));

  const isTimedMode = state.mode !== 'focus' || state.sessionType === 'pomodoro';

  if (!isTimedMode) {
    // Continuous stopwatch mode
    const clampedElapsedSeconds = Math.min(MAX_STOPWATCH_SECONDS, Math.floor(rawElapsedMs / 1000));
    const hourProgress = Math.min(100, Math.round(((clampedElapsedSeconds % 3600) / 3600) * 100));
    return {
      mode: state.mode,
      sessionType: state.sessionType,
      status: state.status,
      elapsedSeconds: clampedElapsedSeconds,
      remainingSeconds: 0,
      pausedSeconds,
      plannedDurationSeconds: 0,
      progressPercent: state.status === 'idle' ? 0 : hourProgress,
      isExpired: false,
    };
  }

  const plannedMs = Math.max(1000, state.plannedDurationSeconds * 1000);
  // Cap Pomodoro / break elapsed duration at planned target so background sleep never inflates focus time
  const effectiveElapsedMs = Math.min(rawElapsedMs, plannedMs);
  const remainingMs = Math.max(0, plannedMs - effectiveElapsedMs);
  const elapsedSeconds = Math.floor(effectiveElapsedMs / 1000);
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const progressPercent = Math.max(0, Math.min(100, Math.round((effectiveElapsedMs / plannedMs) * 100)));

  return {
    mode: state.mode,
    sessionType: state.sessionType,
    status: state.status,
    elapsedSeconds,
    remainingSeconds,
    pausedSeconds,
    plannedDurationSeconds: state.plannedDurationSeconds,
    progressPercent,
    isExpired: state.status !== 'idle' && remainingMs === 0,
  };
}

export interface FinalizeResult {
  session: Omit<StudySessionRecord, 'id' | 'completedAt'> | null;
  discardedReason?: 'not_started' | 'break_mode' | 'already_finalized' | 'below_minimum_duration';
  nextState: ActiveTimerState;
}

/**
 * Safely finalizes an active focus session (or discards break / unstarted / duplicate calls).
 * Never credits full planned duration when stopped early, and never credits break or paused time.
 */
export function finalizeFocusTimerSession(params: {
  state: ActiveTimerState;
  reason: 'completed' | 'stopped';
  nowMs?: number;
  notes?: string;
  userId?: string;
  timeZone?: string;
  minStoppedSeconds?: number;
}): FinalizeResult {
  const {
    state,
    reason,
    nowMs = Date.now(),
    notes,
    userId,
    timeZone,
    minStoppedSeconds = MIN_RECORDABLE_STOPPED_SECONDS,
  } = params;

  if (state.finalized) {
    return {
      session: null,
      discardedReason: 'already_finalized',
      nextState: createIdleTimerState({
        userId: userId ?? state.userId,
        subjectId: state.subjectId,
        subjectName: state.subjectName,
        taskId: state.taskId,
        taskTitle: state.taskTitle,
        mode: 'focus',
        focusRoundsCompleted: state.focusRoundsCompleted,
        config: state.config,
        nowMs,
      }),
    };
  }

  if (state.mode !== 'focus') {
    // Break completion or break stop returns cleanly to focus idle without recording study hours
    const nextState = createIdleTimerState({
      userId: userId ?? state.userId,
      subjectId: state.subjectId,
      subjectName: state.subjectName,
      taskId: state.taskId,
      taskTitle: state.taskTitle,
      mode: 'focus',
      focusRoundsCompleted: state.focusRoundsCompleted,
      config: state.config,
      nowMs,
    });
    return {
      session: null,
      discardedReason: 'break_mode',
      nextState,
    };
  }

  if (state.status === 'idle' || state.sessionStartedAtMs === null) {
    return {
      session: null,
      discardedReason: 'not_started',
      nextState: resetIdleTimer(state, nowMs),
    };
  }

  const snapshot = computeTimerSnapshot(state, nowMs);
  const actualSeconds =
    reason === 'completed' && state.sessionType === 'pomodoro'
      ? state.plannedDurationSeconds
      : snapshot.elapsedSeconds;

  if (actualSeconds < 1 || (reason === 'stopped' && actualSeconds < minStoppedSeconds)) {
    const nextState = createIdleTimerState({
      userId: userId ?? state.userId,
      subjectId: state.subjectId,
      subjectName: state.subjectName,
      taskId: state.taskId,
      taskTitle: state.taskTitle,
      mode: 'focus',
      focusRoundsCompleted: state.focusRoundsCompleted,
      config: state.config,
      nowMs,
    });
    return {
      session: null,
      discardedReason: 'below_minimum_duration',
      nextState,
    };
  }

  // Cap effective end timestamp for Pomodoro completion so sleep time doesn't push endTimestamp arbitrarily far
  const effectiveEndMs =
    reason === 'completed' && state.sessionType === 'pomodoro'
      ? Math.min(nowMs, state.sessionStartedAtMs + (actualSeconds + snapshot.pausedSeconds) * 1000)
      : nowMs;

  const sessionDate = formatLocalDateKey(new Date(effectiveEndMs), timeZone);
  const nextRounds =
    reason === 'completed' ? state.focusRoundsCompleted + 1 : state.focusRoundsCompleted;

  const sessionRecord: Omit<StudySessionRecord, 'id' | 'completedAt'> = {
    userId: userId ?? state.userId,
    topic: state.taskTitle || state.subjectName,
    subject: state.subjectName,
    subjectId: state.subjectId,
    taskId: state.taskId,
    taskTitle: state.taskTitle,
    sessionType: state.sessionType,
    startTimestamp: new Date(state.sessionStartedAtMs).toISOString(),
    endTimestamp: new Date(effectiveEndMs).toISOString(),
    actualSeconds,
    actualMinutes: Math.max(1, Math.round(actualSeconds / 60)),
    plannedMinutes:
      state.sessionType === 'pomodoro'
        ? Math.max(1, Math.round(state.plannedDurationSeconds / 60))
        : undefined,
    pausedDurationSeconds: snapshot.pausedSeconds,
    pauseCount: state.pauseCount,
    completionStatus: reason === 'completed' ? 'completed' : 'stopped',
    clientSessionKey: state.clientSessionKey,
    date: sessionDate,
    notes: notes?.trim() || undefined,
  };

  // Suggest next break on Pomodoro completion, or reset to focus idle on manual stop
  let nextMode: TimerMode = 'focus';
  if (reason === 'completed' && state.sessionType === 'pomodoro') {
    nextMode =
      nextRounds % state.config.longBreakEveryRounds === 0 ? 'long_break' : 'short_break';
  }

  const nextState = createIdleTimerState({
    userId: userId ?? state.userId,
    subjectId: state.subjectId,
    subjectName: state.subjectName,
    taskId: state.taskId,
    taskTitle: state.taskTitle,
    mode: nextMode,
    focusRoundsCompleted: nextRounds,
    config: state.config,
    nowMs,
  });

  return {
    session: sessionRecord,
    nextState,
  };
}

/**
 * Safely validates and recovers persisted timer state after page refresh or browser restart.
 */
export function recoverPersistedTimerState(raw: unknown): ActiveTimerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<ActiveTimerState>;
  if (
    typeof candidate.sessionId !== 'string' ||
    typeof candidate.subjectId !== 'string' ||
    typeof candidate.subjectName !== 'string' ||
    (candidate.status !== 'idle' && candidate.status !== 'running' && candidate.status !== 'paused') ||
    (candidate.mode !== 'focus' &&
      candidate.mode !== 'short_break' &&
      candidate.mode !== 'long_break')
  ) {
    return null;
  }

  const config = sanitizeTimerConfig(candidate.config);
  const plannedDurationSeconds = getPlannedSecondsForMode(candidate.mode, config);

  return {
    sessionId: candidate.sessionId,
    userId: typeof candidate.userId === 'string' ? candidate.userId : undefined,
    clientSessionKey:
      typeof candidate.clientSessionKey === 'string'
        ? candidate.clientSessionKey
        : generateId('skey'),
    sessionType: config.sessionType,
    mode: candidate.mode,
    status: candidate.status,
    subjectId: candidate.subjectId,
    subjectName: candidate.subjectName,
    taskId: typeof candidate.taskId === 'string' ? candidate.taskId : undefined,
    taskTitle: typeof candidate.taskTitle === 'string' ? candidate.taskTitle : undefined,
    plannedDurationSeconds,
    phaseStartedAtMs:
      typeof candidate.phaseStartedAtMs === 'number' && Number.isFinite(candidate.phaseStartedAtMs)
        ? candidate.phaseStartedAtMs
        : null,
    sessionStartedAtMs:
      typeof candidate.sessionStartedAtMs === 'number' &&
      Number.isFinite(candidate.sessionStartedAtMs)
        ? candidate.sessionStartedAtMs
        : null,
    accumulatedActiveMs:
      typeof candidate.accumulatedActiveMs === 'number' &&
      Number.isFinite(candidate.accumulatedActiveMs) &&
      candidate.accumulatedActiveMs >= 0
        ? candidate.accumulatedActiveMs
        : 0,
    pausedAtMs:
      typeof candidate.pausedAtMs === 'number' && Number.isFinite(candidate.pausedAtMs)
        ? candidate.pausedAtMs
        : null,
    totalPausedMs:
      typeof candidate.totalPausedMs === 'number' &&
      Number.isFinite(candidate.totalPausedMs) &&
      candidate.totalPausedMs >= 0
        ? candidate.totalPausedMs
        : 0,
    pauseCount:
      typeof candidate.pauseCount === 'number' &&
      Number.isFinite(candidate.pauseCount) &&
      candidate.pauseCount >= 0
        ? Math.floor(candidate.pauseCount)
        : 0,
    focusRoundsCompleted:
      typeof candidate.focusRoundsCompleted === 'number' &&
      Number.isFinite(candidate.focusRoundsCompleted) &&
      candidate.focusRoundsCompleted >= 0
        ? Math.floor(candidate.focusRoundsCompleted)
        : 0,
    finalized: Boolean(candidate.finalized),
    config,
    updatedAtMs:
      typeof candidate.updatedAtMs === 'number' && Number.isFinite(candidate.updatedAtMs)
        ? candidate.updatedAtMs
        : Date.now(),
  };
}
