import { describe, it, expect } from 'vitest';
import {
  buildStudyAnalyticsReport,
  computeStudyStreaks,
  getAnalyticsPeriodBounds,
  getSessionFocusedSeconds,
} from '../services/analytics/studyAnalytics';
import { DailyTask, StudySessionRecord, StudySubject } from '../types';
import { addDaysToDateKey, diffCalendarDays, formatLocalDateKey } from '../utils/dateUtils';

describe('Study Analytics, Streaks & Timezone/Calendar Precision', () => {
  const refDate = new Date('2026-03-10T15:00:00.000Z'); // Around US DST spring-forward week
  const todayKey = formatLocalDateKey(refDate, 'America/New_York');

  const subjects: StudySubject[] = [
    {
      id: 'subj-math',
      name: 'Mathematics',
      colorToken: 'teal',
      archived: false,
      dailyGoalMinutes: 60,
      weeklyGoalMinutes: 300,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'subj-phys',
      name: 'Physics',
      colorToken: 'amber',
      archived: false,
      dailyGoalMinutes: 30,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ];

  it('computes accurate period bounds across month/year boundaries and custom ranges', () => {
    const jan1 = new Date('2026-01-01T12:00:00.000Z');
    const bounds7d = getAnalyticsPeriodBounds({
      range: '7d',
      referenceDate: jan1,
      timeZone: 'UTC',
    });
    expect(bounds7d.startKey).toBe('2025-12-26');
    expect(bounds7d.endKey).toBe('2026-01-01');
    expect(bounds7d.prevStartKey).toBe('2025-12-19');
    expect(bounds7d.prevEndKey).toBe('2025-12-25');
    expect(bounds7d.dayCount).toBe(7);

    // Reversed custom dates normalize automatically
    const customBounds = getAnalyticsPeriodBounds({
      range: 'custom',
      referenceDate: jan1,
      customStartKey: '2026-03-10',
      customEndKey: '2026-03-05',
      timeZone: 'UTC',
    });
    expect(customBounds.startKey).toBe('2026-03-05');
    expect(customBounds.endKey).toBe('2026-03-10');
    expect(customBounds.dayCount).toBe(6);

    // Calendar helper across DST boundary (US spring forward 2026-03-08) remains exactly 1 day per step
    expect(diffCalendarDays('2026-03-07', '2026-03-09')).toBe(2);
    expect(addDaysToDateKey('2026-03-07', 2)).toBe('2026-03-09');
  });

  it('aggregates subject-wise metrics, previous-period comparison, and excludes abandoned sessions', () => {
    const sessions: StudySessionRecord[] = [
      {
        id: 's1',
        topic: 'Integrals',
        subject: 'Mathematics',
        subjectId: 'subj-math',
        actualMinutes: 60,
        actualSeconds: 3600,
        date: todayKey,
        completedAt: '2026-03-10T14:00:00.000Z',
        completionStatus: 'completed',
      },
      {
        id: 's2',
        topic: 'Kinematics',
        subject: 'Physics',
        subjectId: 'subj-phys',
        actualMinutes: 30,
        actualSeconds: 1800,
        date: addDaysToDateKey(todayKey, -2),
        completedAt: '2026-03-08T14:00:00.000Z',
        completionStatus: 'stopped',
      },
      {
        id: 's-prev',
        topic: 'Series',
        subject: 'Mathematics',
        subjectId: 'subj-math',
        actualMinutes: 45,
        actualSeconds: 2700,
        date: addDaysToDateKey(todayKey, -8), // in previous 7d window
        completedAt: '2026-03-02T14:00:00.000Z',
        completionStatus: 'completed',
      },
      {
        id: 's-abandoned',
        topic: 'Noise',
        subject: 'Physics',
        subjectId: 'subj-phys',
        actualMinutes: 25,
        actualSeconds: 1500,
        date: todayKey,
        completedAt: '2026-03-10T10:00:00.000Z',
        completionStatus: 'abandoned',
      },
    ];

    expect(getSessionFocusedSeconds(sessions[3])).toBe(0);

    const report = buildStudyAnalyticsReport({
      sessions,
      subjects,
      dailyTasks: [],
      activePlan: null,
      range: '7d',
      referenceDate: refDate,
      timeZone: 'America/New_York',
    });

    // 3600 + 1800 = 5400s in current 7d window; 2700s in previous 7d window => +100%
    expect(report.totalFocusedSeconds).toBe(5400);
    expect(report.previousFocusedSeconds).toBe(2700);
    expect(report.periodComparisonPercent).toBe(100);
    expect(report.activeDaysInPeriod).toBe(2);
    expect(report.averageFocusedSecondsPerActiveDay).toBe(2700);
    expect(report.sessionCount).toBe(2);

    const mathSummary = report.subjectBreakdown.find((s) => s.subjectId === 'subj-math')!;
    expect(mathSummary.periodFocusedSeconds).toBe(3600);
    expect(mathSummary.sharePercent).toBe(67);
    // 60m out of 300m weekly goal = 20%
    expect(mathSummary.goalCompletionPercent).toBe(20);

    const physSummary = report.subjectBreakdown.find((s) => s.subjectId === 'subj-phys')!;
    expect(physSummary.periodFocusedSeconds).toBe(1800);
    expect(physSummary.sharePercent).toBe(33);
    expect(report.heatmap).toHaveLength(84);
  });

  it('computes current and longest streaks strictly requiring >= 60s per qualifying day', () => {
    const sessions: StudySessionRecord[] = [
      // Historical 4-day streak (days -14 to -11)
      ...[-14, -13, -12, -11].map((offset, idx) => ({
        id: `hist-${idx}`,
        topic: 'Algo',
        actualMinutes: 20,
        actualSeconds: 1200,
        date: addDaysToDateKey(todayKey, offset),
        completedAt: '2026-02-25T10:00:00Z',
      })),
      // Sub-60s session on day -3 must NOT count toward streak
      {
        id: 'tiny',
        topic: 'Tiny',
        actualMinutes: 0,
        actualSeconds: 45,
        date: addDaysToDateKey(todayKey, -3),
        completedAt: '2026-03-07T10:00:00Z',
      },
      // Active 2-day streak ending yesterday (-2 and -1)
      {
        id: 'cur-1',
        topic: 'Math',
        actualMinutes: 15,
        actualSeconds: 900,
        date: addDaysToDateKey(todayKey, -2),
        completedAt: '2026-03-08T10:00:00Z',
      },
      {
        id: 'cur-2',
        topic: 'Math',
        actualMinutes: 30,
        actualSeconds: 1800,
        date: addDaysToDateKey(todayKey, -1),
        completedAt: '2026-03-09T10:00:00Z',
      },
    ];

    const streak = computeStudyStreaks(sessions, todayKey, 'America/New_York');
    expect(streak.currentStreakDays).toBe(2);
    expect(streak.longestStreakDays).toBe(4);
    expect(streak.activeDaysCount).toBe(6);

    // Gap at yesterday resets current streak to 0
    const brokenStreak = computeStudyStreaks(
      sessions.filter((s) => s.id !== 'cur-2'),
      todayKey,
      'America/New_York'
    );
    expect(brokenStreak.currentStreakDays).toBe(0);
    expect(brokenStreak.longestStreakDays).toBe(4);
  });

  it('computes planner completion rates, overdue counts, and returns safe zero-states on empty/malformed data', () => {
    const emptyReport = buildStudyAnalyticsReport({
      sessions: [{ id: 'bad', topic: '', actualMinutes: NaN, completedAt: 'invalid' } as StudySessionRecord],
      subjects: [],
      dailyTasks: [],
      activePlan: null,
      range: '30d',
      referenceDate: refDate,
      timeZone: 'America/New_York',
    });

    expect(emptyReport.totalFocusedSeconds).toBe(0);
    expect(emptyReport.periodComparisonPercent).toBeNull();
    expect(emptyReport.streak.currentStreakDays).toBe(0);
    expect(emptyReport.planner.completionRatePercent).toBe(0);
    expect(emptyReport.dailySeries).toHaveLength(30);

    const tasks: DailyTask[] = [
      {
        id: 'dt-1',
        title: 'Task 1',
        subjectId: 'subj-math',
        subjectName: 'Mathematics',
        plannedDate: todayKey,
        estimatedMinutes: 60,
        priority: 'High',
        status: 'completed',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'dt-2',
        title: 'Task 2',
        subjectId: 'subj-math',
        subjectName: 'Mathematics',
        plannedDate: addDaysToDateKey(todayKey, -2),
        estimatedMinutes: 40,
        priority: 'Medium',
        status: 'pending',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const reportWithTasks = buildStudyAnalyticsReport({
      sessions: [],
      subjects,
      dailyTasks: tasks,
      activePlan: null,
      range: '7d',
      referenceDate: refDate,
      timeZone: 'America/New_York',
    });

    expect(reportWithTasks.planner.totalPlannedTasks).toBe(2);
    expect(reportWithTasks.planner.completedTasks).toBe(1);
    expect(reportWithTasks.planner.completionRatePercent).toBe(50);
    expect(reportWithTasks.planner.totalEstimatedMinutes).toBe(100);
    expect(reportWithTasks.planner.overdueTasks).toBe(1);
  });
});
