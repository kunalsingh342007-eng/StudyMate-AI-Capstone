import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  computeTimerSnapshot,
  createIdleTimerState,
  DEFAULT_TIMER_CONFIG,
  finalizeFocusTimerSession,
  MAX_STOPWATCH_SECONDS,
  MIN_RECORDABLE_STOPPED_SECONDS,
  pauseTimer,
  recoverPersistedTimerState,
  resumeTimer,
  startTimer,
} from '../services/timer/focusTimerEngine';
import { StorageService } from '../services/storage/storageService';

describe('FocusTimerEngine & Session Persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-10T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tracks start, pause, resume, and accurate elapsed/paused seconds via timestamps', () => {
    const startMs = Date.now();
    let state = createIdleTimerState({
      userId: 'user-1',
      subjectId: 'subj-math',
      subjectName: 'Mathematics',
      config: { ...DEFAULT_TIMER_CONFIG, sessionType: 'pomodoro', focusMinutes: 25 },
      nowMs: startMs,
    });

    state = startTimer(state, startMs);
    expect(state.status).toBe('running');

    // Trying to start again while already running must be a no-op (prevents concurrent sessions)
    const duplicateStart = startTimer(state, startMs + 5000);
    expect(duplicateStart).toBe(state);

    // Advance 10 minutes active
    vi.advanceTimersByTime(10 * 60 * 1000);
    let snap = computeTimerSnapshot(state, Date.now());
    expect(snap.elapsedSeconds).toBe(600);
    expect(snap.remainingSeconds).toBe(900);
    expect(snap.pausedSeconds).toBe(0);

    // Pause for 5 minutes -> paused time must NOT count toward focused study
    state = pauseTimer(state, Date.now());
    expect(state.status).toBe('paused');
    expect(state.pauseCount).toBe(1);
    vi.advanceTimersByTime(5 * 60 * 1000);

    snap = computeTimerSnapshot(state, Date.now());
    expect(snap.elapsedSeconds).toBe(600);
    expect(snap.remainingSeconds).toBe(900);
    expect(snap.pausedSeconds).toBe(300);

    // Resume and study 3 more minutes
    state = resumeTimer(state, Date.now());
    expect(state.status).toBe('running');
    vi.advanceTimersByTime(3 * 60 * 1000);

    snap = computeTimerSnapshot(state, Date.now());
    expect(snap.elapsedSeconds).toBe(780); // 13 minutes total active
    expect(snap.remainingSeconds).toBe(720);
    expect(snap.pausedSeconds).toBe(300);
  });

  it('reconciles tab throttling/sleep and caps Pomodoro overrun at plannedDurationSeconds', () => {
    const startMs = Date.now();
    let state = createIdleTimerState({
      subjectId: 'subj-phys',
      subjectName: 'Physics',
      config: { sessionType: 'pomodoro', focusMinutes: 25 },
      nowMs: startMs,
    });
    state = startTimer(state, startMs);

    // Simulate laptop sleep for 2 hours without ticks
    vi.advanceTimersByTime(2 * 3600 * 1000);
    const snap = computeTimerSnapshot(state, Date.now());
    expect(snap.isExpired).toBe(true);
    expect(snap.elapsedSeconds).toBe(25 * 60);
    expect(snap.remainingSeconds).toBe(0);

    const finalized = finalizeFocusTimerSession({
      state,
      reason: 'completed',
      nowMs: Date.now(),
    });
    expect(finalized.session).not.toBeNull();
    expect(finalized.session?.actualSeconds).toBe(1500);
    expect(finalized.session?.actualMinutes).toBe(25);
    expect(finalized.session?.completionStatus).toBe('completed');
    expect(finalized.nextState.mode).toBe('short_break');
    expect(finalized.nextState.focusRoundsCompleted).toBe(1);
  });

  it('reconciles continuous stopwatch elapsed time excluding pause intervals and caps at MAX_STOPWATCH_SECONDS', () => {
    const startMs = Date.now();
    let state = createIdleTimerState({
      subjectId: 'subj-cs',
      subjectName: 'Computer Science',
      config: { sessionType: 'stopwatch' },
      nowMs: startMs,
    });
    state = startTimer(state, startMs);

    vi.advanceTimersByTime(45 * 60 * 1000); // 45m active
    state = pauseTimer(state, Date.now());
    vi.advanceTimersByTime(15 * 60 * 1000); // 15m paused
    state = resumeTimer(state, Date.now());
    vi.advanceTimersByTime(15 * 60 * 1000); // +15m active => 60m active

    const snap = computeTimerSnapshot(state, Date.now());
    expect(snap.elapsedSeconds).toBe(3600);
    expect(snap.pausedSeconds).toBe(900);
    expect(snap.isExpired).toBe(false);

    // Exceeding safety cap clamps gracefully
    vi.advanceTimersByTime(20 * 3600 * 1000);
    const cappedSnap = computeTimerSnapshot(state, Date.now());
    expect(cappedSnap.elapsedSeconds).toBe(MAX_STOPWATCH_SECONDS);
  });

  it('recovers persisted running timer state across page refresh', () => {
    StorageService.setActiveUser('user-refresh');
    const startMs = Date.now();
    const running = startTimer(
      createIdleTimerState({
        userId: 'user-refresh',
        subjectId: 'subj-bio',
        subjectName: 'Biology',
        taskId: 'task-9',
        taskTitle: 'Cell Respiration',
        config: { sessionType: 'pomodoro', focusMinutes: 30 },
        nowMs: startMs,
      }),
      startMs
    );

    StorageService.saveActiveTimerState(running);

    // Simulate closing tab for 12 minutes, then reopening
    vi.advanceTimersByTime(12 * 60 * 1000);
    const recovered = StorageService.getActiveTimerState();
    expect(recovered).not.toBeNull();
    expect(recovered?.status).toBe('running');
    expect(recovered?.taskId).toBe('task-9');

    const snap = computeTimerSnapshot(recovered!, Date.now());
    expect(snap.elapsedSeconds).toBe(12 * 60);
    expect(snap.remainingSeconds).toBe(18 * 60);

    // Corrupted JSON/shape is safely rejected
    expect(recoverPersistedTimerState({ bad: true })).toBeNull();
  });

  it('discards early stop under minimum threshold and logs exact actual seconds above threshold', () => {
    const startMs = Date.now();
    const stateShort = startTimer(
      createIdleTimerState({
        subjectId: 'subj-chem',
        subjectName: 'Chemistry',
        config: { sessionType: 'pomodoro', focusMinutes: 25 },
        nowMs: startMs,
      }),
      startMs
    );

    // Stopped at 20 seconds (< 30s)
    vi.advanceTimersByTime((MIN_RECORDABLE_STOPPED_SECONDS - 10) * 1000);
    const discarded = finalizeFocusTimerSession({
      state: stateShort,
      reason: 'stopped',
      nowMs: Date.now(),
    });
    expect(discarded.session).toBeNull();
    expect(discarded.discardedReason).toBe('below_minimum_duration');

    // New session stopped early at 7 minutes 15 seconds (435s) -> must NOT record 25m
    const start2 = Date.now();
    const statePartial = startTimer(
      createIdleTimerState({
        subjectId: 'subj-chem',
        subjectName: 'Chemistry',
        config: { sessionType: 'pomodoro', focusMinutes: 25 },
        nowMs: start2,
      }),
      start2
    );
    vi.advanceTimersByTime(435 * 1000);
    const stoppedPartial = finalizeFocusTimerSession({
      state: statePartial,
      reason: 'stopped',
      nowMs: Date.now(),
    });
    expect(stoppedPartial.session).not.toBeNull();
    expect(stoppedPartial.session?.actualSeconds).toBe(435);
    expect(stoppedPartial.session?.actualMinutes).toBe(7);
    expect(stoppedPartial.session?.completionStatus).toBe('stopped');
  });

  it('prevents duplicate logging via finalized flag and StorageService clientSessionKey idempotency', () => {
    StorageService.setActiveUser('user-dedupe');
    const startMs = Date.now();
    const running = startTimer(
      createIdleTimerState({
        userId: 'user-dedupe',
        subjectId: 'subj-hist',
        subjectName: 'History',
        config: { sessionType: 'pomodoro', focusMinutes: 10 },
        nowMs: startMs,
      }),
      startMs
    );

    vi.advanceTimersByTime(10 * 60 * 1000);
    const res1 = finalizeFocusTimerSession({ state: running, reason: 'completed', nowMs: Date.now() });
    expect(res1.session).not.toBeNull();

    // Calling finalize on a state flagged finalized returns already_finalized
    const alreadyFinalized = finalizeFocusTimerSession({
      state: { ...running, finalized: true },
      reason: 'completed',
      nowMs: Date.now(),
    });
    expect(alreadyFinalized.session).toBeNull();
    expect(alreadyFinalized.discardedReason).toBe('already_finalized');

    // Calling StorageService.logStudySession twice with the same clientSessionKey stores only 1 record
    StorageService.logStudySession(res1.session!);
    StorageService.logStudySession(res1.session!);
    expect(StorageService.getStudySessions().length).toBe(1);
  });

  it('never logs break intervals or idle sessions as study sessions', () => {
    const startMs = Date.now();
    const idleState = createIdleTimerState({
      subjectId: 'subj-1',
      subjectName: 'Math',
      nowMs: startMs,
    });
    const idleFinalize = finalizeFocusTimerSession({
      state: idleState,
      reason: 'stopped',
      nowMs: startMs + 60000,
    });
    expect(idleFinalize.session).toBeNull();
    expect(idleFinalize.discardedReason).toBe('not_started');

    const breakState = startTimer(
      createIdleTimerState({
        subjectId: 'subj-1',
        subjectName: 'Math',
        mode: 'short_break',
        config: { sessionType: 'pomodoro', shortBreakMinutes: 5 },
        nowMs: startMs,
      }),
      startMs
    );
    vi.advanceTimersByTime(5 * 60 * 1000);
    const breakFinalize = finalizeFocusTimerSession({
      state: breakState,
      reason: 'completed',
      nowMs: Date.now(),
    });
    expect(breakFinalize.session).toBeNull();
    expect(breakFinalize.discardedReason).toBe('break_mode');
    expect(breakFinalize.nextState.mode).toBe('focus');
  });
});
