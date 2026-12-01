import {
  DailyTask,
  StudyPlan,
  StudySessionRecord,
  StudySubject,
  SubjectColorToken,
} from '../../types';
import {
  addDaysToDateKey,
  diffCalendarDays,
  formatLocalDateKey,
  getDateRangeKeys,
  isValidDateKey,
} from '../../utils/dateUtils';
import { createDeterministicSubjectId } from '../subjects/subjectService';

export type AnalyticsTimeRange = 'today' | '7d' | '30d' | 'custom';

export interface AnalyticsPeriodBounds {
  range: AnalyticsTimeRange;
  startKey: string;
  endKey: string;
  prevStartKey: string;
  prevEndKey: string;
  dayCount: number;
}

export interface DailyStudyPoint {
  dateKey: string;
  shortLabel: string;
  focusedSeconds: number;
  sessionCount: number;
}

export interface WeeklyStudyPoint {
  weekStartKey: string;
  label: string;
  focusedSeconds: number;
  sessionCount: number;
}

export interface SubjectAnalyticsSummary {
  subjectId: string;
  subjectName: string;
  colorToken: SubjectColorToken;
  archived: boolean;
  periodFocusedSeconds: number;
  todayFocusedSeconds: number;
  weeklyFocusedSeconds: number;
  monthlyFocusedSeconds: number;
  sharePercent: number;
  sessionCount: number;
  averageSessionSeconds: number;
  dailyGoalMinutes?: number;
  weeklyGoalMinutes?: number;
  goalCompletionPercent: number | null;
}

export interface HeatmapCell {
  dateKey: string;
  focusedSeconds: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface StreakSummary {
  currentStreakDays: number;
  longestStreakDays: number;
  activeDaysCount: number;
  ruleDescription: string;
}

export interface PlannerAnalyticsSummary {
  totalPlannedTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRatePercent: number;
  totalEstimatedMinutes: number;
  actualFocusedSeconds: number;
  todayTotalTasks: number;
  todayCompletedTasks: number;
  todayRemainingTasks: number;
  todayEstimatedMinutes: number;
  todayActualFocusedSeconds: number;
}

export interface StudyAnalyticsReport {
  bounds: AnalyticsPeriodBounds;
  totalFocusedSeconds: number;
  previousFocusedSeconds: number;
  periodComparisonPercent: number | null;
  averageFocusedSecondsPerActiveDay: number;
  sessionCount: number;
  activeDaysInPeriod: number;
  dailySeries: DailyStudyPoint[];
  weeklySeries: WeeklyStudyPoint[];
  subjectBreakdown: SubjectAnalyticsSummary[];
  streak: StreakSummary;
  heatmap: HeatmapCell[];
  planner: PlannerAnalyticsSummary;
}

/**
 * Canonical rule for qualifying active study days used across streak and consistency metrics:
 * A local calendar day counts when valid non-abandoned focus sessions total at least 60 seconds.
 */
export const MIN_DAILY_STREAK_SECONDS = 60;

/**
 * Canonical single source of truth for actual focused seconds per session.
 * Never counts break sessions or abandoned (< threshold) attempts, and never inflates partial sessions.
 */
export function getSessionFocusedSeconds(session: StudySessionRecord): number {
  if (!session || session.completionStatus === 'abandoned') return 0;
  if (
    typeof session.actualSeconds === 'number' &&
    Number.isFinite(session.actualSeconds) &&
    session.actualSeconds >= 0
  ) {
    return Math.floor(session.actualSeconds);
  }
  if (
    typeof session.actualMinutes === 'number' &&
    Number.isFinite(session.actualMinutes) &&
    session.actualMinutes > 0
  ) {
    return Math.round(session.actualMinutes * 60);
  }
  return 0;
}

export function resolveSessionDateKey(session: StudySessionRecord, timeZone?: string): string {
  if (isValidDateKey(session.date)) {
    return session.date.trim();
  }
  const timestamp = session.endTimestamp || session.completedAt || session.startTimestamp;
  if (timestamp) {
    return formatLocalDateKey(timestamp, timeZone);
  }
  return formatLocalDateKey(new Date(), timeZone);
}

export function getAnalyticsPeriodBounds(params: {
  range: AnalyticsTimeRange;
  referenceDate?: Date;
  customStartKey?: string;
  customEndKey?: string;
  timeZone?: string;
}): AnalyticsPeriodBounds {
  const { range, referenceDate = new Date(), customStartKey, customEndKey, timeZone } = params;
  const todayKey = formatLocalDateKey(referenceDate, timeZone);

  let startKey = todayKey;
  let endKey = todayKey;

  if (range === '7d') {
    startKey = addDaysToDateKey(todayKey, -6);
  } else if (range === '30d') {
    startKey = addDaysToDateKey(todayKey, -29);
  } else if (range === 'custom') {
    const validStart = isValidDateKey(customStartKey) ? customStartKey.trim() : todayKey;
    const validEnd = isValidDateKey(customEndKey) ? customEndKey.trim() : todayKey;
    if (diffCalendarDays(validStart, validEnd) >= 0) {
      startKey = validStart;
      endKey = validEnd;
    } else {
      startKey = validEnd;
      endKey = validStart;
    }
  }

  const dayCount = Math.max(1, diffCalendarDays(startKey, endKey) + 1);
  const prevEndKey = addDaysToDateKey(startKey, -1);
  const prevStartKey = addDaysToDateKey(prevEndKey, -(dayCount - 1));

  return {
    range,
    startKey,
    endKey,
    prevStartKey,
    prevEndKey,
    dayCount,
  };
}

export function computeStudyStreaks(
  sessions: StudySessionRecord[],
  todayKey: string,
  timeZone?: string
): StreakSummary {
  const secondsByDay = new Map<string, number>();

  sessions.forEach((session) => {
    const secs = getSessionFocusedSeconds(session);
    if (secs <= 0) return;
    const dayKey = resolveSessionDateKey(session, timeZone);
    secondsByDay.set(dayKey, (secondsByDay.get(dayKey) || 0) + secs);
  });

  const qualifyingDays = Array.from(secondsByDay.entries())
    .filter(([, secs]) => secs >= MIN_DAILY_STREAK_SECONDS)
    .map(([dayKey]) => dayKey)
    .sort();

  if (qualifyingDays.length === 0) {
    return {
      currentStreakDays: 0,
      longestStreakDays: 0,
      activeDaysCount: 0,
      ruleDescription: 'A day qualifies when actual focused study time reaches at least 1 minute.',
    };
  }

  const qualifyingSet = new Set(qualifyingDays);

  // Longest streak across all recorded qualifying days
  let longest = 0;
  let run = 0;
  let prevDay: string | null = null;

  qualifyingDays.forEach((dayKey) => {
    if (prevDay && diffCalendarDays(prevDay, dayKey) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prevDay = dayKey;
  });

  // Current streak: anchored at todayKey, or yesterdayKey if today has no session yet
  let current = 0;
  let cursor = qualifyingSet.has(todayKey)
    ? todayKey
    : qualifyingSet.has(addDaysToDateKey(todayKey, -1))
    ? addDaysToDateKey(todayKey, -1)
    : '';

  while (cursor && qualifyingSet.has(cursor)) {
    current += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }

  return {
    currentStreakDays: current,
    longestStreakDays: longest,
    activeDaysCount: qualifyingDays.length,
    ruleDescription: 'A day qualifies when actual focused study time reaches at least 1 minute.',
  };
}

function formatShortDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function buildStudyAnalyticsReport(params: {
  sessions: StudySessionRecord[];
  subjects: StudySubject[];
  dailyTasks: DailyTask[];
  activePlan: StudyPlan | null;
  range: AnalyticsTimeRange;
  referenceDate?: Date;
  customStartKey?: string;
  customEndKey?: string;
  subjectFilterId?: string;
  timeZone?: string;
}): StudyAnalyticsReport {
  const {
    sessions,
    subjects,
    dailyTasks,
    activePlan,
    range,
    referenceDate = new Date(),
    customStartKey,
    customEndKey,
    subjectFilterId,
    timeZone,
  } = params;

  const bounds = getAnalyticsPeriodBounds({
    range,
    referenceDate,
    customStartKey,
    customEndKey,
    timeZone,
  });
  const todayKey = formatLocalDateKey(referenceDate, timeZone);
  const weekStartKey = addDaysToDateKey(todayKey, -6);
  const monthStartKey = addDaysToDateKey(todayKey, -29);

  // Index canonical subjects by ID & lowercase name
  const subjectById = new Map<string, StudySubject>();
  const subjectByLowerName = new Map<string, StudySubject>();
  subjects.forEach((s) => {
    subjectById.set(s.id, s);
    subjectByLowerName.set(s.name.trim().toLowerCase(), s);
  });

  const resolveSubjectMeta = (session: StudySessionRecord) => {
    if (session.subjectId && subjectById.has(session.subjectId)) {
      return subjectById.get(session.subjectId)!;
    }
    const rawName = (session.subject || session.topic || 'General Study').trim();
    const matched = subjectByLowerName.get(rawName.toLowerCase());
    if (matched) return matched;
    return {
      id: session.subjectId || createDeterministicSubjectId(rawName),
      name: rawName,
      colorToken: 'slate' as SubjectColorToken,
      archived: false,
      createdAt: '',
      updatedAt: '',
    };
  };

  // Optional subject scoping
  const validSessions = sessions.filter((s) => {
    if (getSessionFocusedSeconds(s) <= 0) return false;
    if (subjectFilterId && subjectFilterId !== 'all') {
      const meta = resolveSubjectMeta(s);
      return meta.id === subjectFilterId;
    }
    return true;
  });

  // 1. Period & previous-period totals + daily chart buckets
  const periodKeys = getDateRangeKeys(bounds.startKey, bounds.endKey);
  const dailyMap = new Map<string, { seconds: number; count: number }>();
  periodKeys.forEach((k) => dailyMap.set(k, { seconds: 0, count: 0 }));

  let totalFocusedSeconds = 0;
  let previousFocusedSeconds = 0;
  let sessionCount = 0;

  // Track subject stats across period, today, 7d, and 30d
  interface SubjectAccum {
    meta: StudySubject;
    periodSeconds: number;
    todaySeconds: number;
    weeklySeconds: number;
    monthlySeconds: number;
    sessionCount: number;
  }
  const subjectMap = new Map<string, SubjectAccum>();

  // Pre-seed registered subjects so subjects with goals or active status remain visible
  subjects.forEach((s) => {
    if (subjectFilterId && subjectFilterId !== 'all' && s.id !== subjectFilterId) return;
    subjectMap.set(s.id, {
      meta: s,
      periodSeconds: 0,
      todaySeconds: 0,
      weeklySeconds: 0,
      monthlySeconds: 0,
      sessionCount: 0,
    });
  });

  const allSecondsByDay = new Map<string, number>();

  validSessions.forEach((session) => {
    const secs = getSessionFocusedSeconds(session);
    const dayKey = resolveSessionDateKey(session, timeZone);
    allSecondsByDay.set(dayKey, (allSecondsByDay.get(dayKey) || 0) + secs);

    const subjMeta = resolveSubjectMeta(session);
    if (!subjectMap.has(subjMeta.id)) {
      subjectMap.set(subjMeta.id, {
        meta: subjMeta,
        periodSeconds: 0,
        todaySeconds: 0,
        weeklySeconds: 0,
        monthlySeconds: 0,
        sessionCount: 0,
      });
    }
    const subjBucket = subjectMap.get(subjMeta.id)!;

    if (dayKey === todayKey) {
      subjBucket.todaySeconds += secs;
    }
    if (dayKey >= weekStartKey && dayKey <= todayKey) {
      subjBucket.weeklySeconds += secs;
    }
    if (dayKey >= monthStartKey && dayKey <= todayKey) {
      subjBucket.monthlySeconds += secs;
    }

    if (dayKey >= bounds.startKey && dayKey <= bounds.endKey) {
      totalFocusedSeconds += secs;
      sessionCount += 1;
      subjBucket.periodSeconds += secs;
      subjBucket.sessionCount += 1;

      const existing = dailyMap.get(dayKey);
      if (existing) {
        existing.seconds += secs;
        existing.count += 1;
      }
    } else if (dayKey >= bounds.prevStartKey && dayKey <= bounds.prevEndKey) {
      previousFocusedSeconds += secs;
    }
  });

  const dailySeries: DailyStudyPoint[] = periodKeys.map((dateKey) => {
    const bucket = dailyMap.get(dateKey) || { seconds: 0, count: 0 };
    return {
      dateKey,
      shortLabel: formatShortDayLabel(dateKey),
      focusedSeconds: bucket.seconds,
      sessionCount: bucket.count,
    };
  });

  // Weekly buckets across period (or last 4 weeks if Today is selected)
  const weeklyMap = new Map<string, { seconds: number; count: number }>();
  dailySeries.forEach((pt, idx) => {
    const bucketIdx = Math.floor(idx / 7);
    const bucketStartKey = dailySeries[bucketIdx * 7]?.dateKey || pt.dateKey;
    const prev = weeklyMap.get(bucketStartKey) || { seconds: 0, count: 0 };
    weeklyMap.set(bucketStartKey, {
      seconds: prev.seconds + pt.focusedSeconds,
      count: prev.count + pt.sessionCount,
    });
  });
  const weeklySeries: WeeklyStudyPoint[] = Array.from(weeklyMap.entries()).map(
    ([weekStart, val]) => ({
      weekStartKey: weekStart,
      label: formatShortDayLabel(weekStart),
      focusedSeconds: val.seconds,
      sessionCount: val.count,
    })
  );

  const activeDaysInPeriod = dailySeries.filter((d) => d.focusedSeconds >= MIN_DAILY_STREAK_SECONDS).length;
  const averageFocusedSecondsPerActiveDay =
    activeDaysInPeriod > 0 ? Math.round(totalFocusedSeconds / activeDaysInPeriod) : 0;

  const periodComparisonPercent =
    previousFocusedSeconds > 0
      ? Math.round(((totalFocusedSeconds - previousFocusedSeconds) / previousFocusedSeconds) * 100)
      : null;

  const subjectBreakdown: SubjectAnalyticsSummary[] = Array.from(subjectMap.values())
    .filter((item) => item.periodSeconds > 0 || item.weeklySeconds > 0 || !item.meta.archived)
    .map((item) => {
      const sharePercent =
        totalFocusedSeconds > 0 ? Math.round((item.periodSeconds / totalFocusedSeconds) * 100) : 0;
      const averageSessionSeconds =
        item.sessionCount > 0 ? Math.round(item.periodSeconds / item.sessionCount) : 0;

      let goalCompletionPercent: number | null = null;
      if (range === 'today' && item.meta.dailyGoalMinutes && item.meta.dailyGoalMinutes > 0) {
        goalCompletionPercent = Math.min(
          100,
          Math.round((item.todaySeconds / (item.meta.dailyGoalMinutes * 60)) * 100)
        );
      } else if (item.meta.weeklyGoalMinutes && item.meta.weeklyGoalMinutes > 0) {
        goalCompletionPercent = Math.min(
          100,
          Math.round((item.weeklySeconds / (item.meta.weeklyGoalMinutes * 60)) * 100)
        );
      } else if (item.meta.dailyGoalMinutes && item.meta.dailyGoalMinutes > 0) {
        const scaledTarget = item.meta.dailyGoalMinutes * 60 * bounds.dayCount;
        goalCompletionPercent =
          scaledTarget > 0 ? Math.min(100, Math.round((item.periodSeconds / scaledTarget) * 100)) : null;
      }

      return {
        subjectId: item.meta.id,
        subjectName: item.meta.name,
        colorToken: item.meta.colorToken || 'teal',
        archived: Boolean(item.meta.archived),
        periodFocusedSeconds: item.periodSeconds,
        todayFocusedSeconds: item.todaySeconds,
        weeklyFocusedSeconds: item.weeklySeconds,
        monthlyFocusedSeconds: item.monthlySeconds,
        sharePercent,
        sessionCount: item.sessionCount,
        averageSessionSeconds,
        dailyGoalMinutes: item.meta.dailyGoalMinutes,
        weeklyGoalMinutes: item.meta.weeklyGoalMinutes,
        goalCompletionPercent,
      };
    })
    .sort((a, b) => b.periodFocusedSeconds - a.periodFocusedSeconds);

  // Streaks across all qualifying days (respecting subject filter if selected)
  const streak = computeStudyStreaks(validSessions, todayKey, timeZone);

  // Calendar heatmap: last 84 days (12 weeks) ending todayKey
  const heatmapStartKey = addDaysToDateKey(todayKey, -83);
  const heatmapKeys = getDateRangeKeys(heatmapStartKey, todayKey);
  const heatmap: HeatmapCell[] = heatmapKeys.map((dateKey) => {
    const secs = allSecondsByDay.get(dateKey) || 0;
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (secs >= 7200) level = 4; // 2h+
    else if (secs >= 3600) level = 3; // 1h+
    else if (secs >= 1500) level = 2; // 25m+
    else if (secs >= 60) level = 1; // >=1m
    return { dateKey, focusedSeconds: secs, level };
  });

  // Planner analytics (merge DailyTasks + non-imported StudyPlan tasks cleanly)
  const importedSourceIds = new Set(
    dailyTasks.map((t) => t.sourcePlanTaskId).filter((v): v is string => Boolean(v))
  );

  interface NormalizedTask {
    dateKey: string;
    deadlineKey?: string;
    estimatedMinutes: number;
    completed: boolean;
    subjectId: string;
  }

  const normalizedTasks: NormalizedTask[] = [];
  dailyTasks
    .filter((t) => t.status !== 'archived')
    .forEach((t) => {
      if (subjectFilterId && subjectFilterId !== 'all' && t.subjectId !== subjectFilterId) return;
      normalizedTasks.push({
        dateKey: t.plannedDate,
        deadlineKey: t.deadline,
        estimatedMinutes: t.estimatedMinutes || 0,
        completed: t.status === 'completed',
        subjectId: t.subjectId,
      });
    });

  if (activePlan) {
    const planSubjectId = createDeterministicSubjectId(activePlan.subject);
    if (!subjectFilterId || subjectFilterId === 'all' || planSubjectId === subjectFilterId) {
      activePlan.tasks.forEach((t) => {
        if (importedSourceIds.has(t.id)) return; // avoid double counting imported tasks
        normalizedTasks.push({
          dateKey: t.date,
          estimatedMinutes: t.durationMinutes || 0,
          completed: t.status === 'completed',
          subjectId: planSubjectId,
        });
      });
    }
  }

  const tasksInPeriod = normalizedTasks.filter(
    (t) => t.dateKey >= bounds.startKey && t.dateKey <= bounds.endKey
  );
  const totalPlannedTasks = tasksInPeriod.length;
  const completedTasks = tasksInPeriod.filter((t) => t.completed).length;
  const pendingTasks = tasksInPeriod.filter((t) => !t.completed).length;
  const overdueTasks = normalizedTasks.filter((t) => {
    if (t.completed) return false;
    const dueKey = t.deadlineKey || t.dateKey;
    return isValidDateKey(dueKey) && dueKey < todayKey;
  }).length;
  const completionRatePercent =
    totalPlannedTasks > 0 ? Math.round((completedTasks / totalPlannedTasks) * 100) : 0;
  const totalEstimatedMinutes = tasksInPeriod.reduce((sum, t) => sum + t.estimatedMinutes, 0);

  const todayTasks = normalizedTasks.filter((t) => t.dateKey === todayKey);
  const todayTotalTasks = todayTasks.length;
  const todayCompletedTasks = todayTasks.filter((t) => t.completed).length;
  const todayRemainingTasks = Math.max(0, todayTotalTasks - todayCompletedTasks);
  const todayEstimatedMinutes = todayTasks.reduce((sum, t) => sum + t.estimatedMinutes, 0);
  const todayActualFocusedSeconds = allSecondsByDay.get(todayKey) || 0;

  return {
    bounds,
    totalFocusedSeconds,
    previousFocusedSeconds,
    periodComparisonPercent,
    averageFocusedSecondsPerActiveDay,
    sessionCount,
    activeDaysInPeriod,
    dailySeries,
    weeklySeries,
    subjectBreakdown,
    streak,
    heatmap,
    planner: {
      totalPlannedTasks,
      completedTasks,
      pendingTasks,
      overdueTasks,
      completionRatePercent,
      totalEstimatedMinutes,
      actualFocusedSeconds: totalFocusedSeconds,
      todayTotalTasks,
      todayCompletedTasks,
      todayRemainingTasks,
      todayEstimatedMinutes,
      todayActualFocusedSeconds,
    },
  };
}
