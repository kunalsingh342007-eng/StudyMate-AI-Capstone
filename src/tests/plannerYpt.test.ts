import { describe, it, expect, beforeEach } from 'vitest';
import { StorageService } from '../services/storage/storageService';
import { StudyPlan } from '../types';
import { createIdleTimerState, finalizeFocusTimerSession, startTimer } from '../services/timer/focusTimerEngine';
import { formatLocalDateKey } from '../utils/dateUtils';
import { buildStudyAnalyticsReport } from '../services/analytics/studyAnalytics';

describe('Canonical Subjects & Daily Study Planner', () => {
  beforeEach(() => {
    localStorage.clear();
    StorageService.setActiveUser('planner-test-user');
  });

  it('creates, updates, and archives subjects while syncing UserProfile.subjects and preserving historical sessions', () => {
    const math = StorageService.saveSubject({
      name: 'Linear Algebra',
      colorToken: 'teal',
      dailyGoalMinutes: 60,
      weeklyGoalMinutes: 300,
    });
    const chem = StorageService.saveSubject({
      name: 'Organic Chemistry',
      colorToken: 'amber',
    });

    expect(StorageService.getSubjects().length).toBe(2);
    expect(StorageService.getUserProfile().subjects).toEqual(['Linear Algebra', 'Organic Chemistry']);

    // Rename subject
    const renamed = StorageService.saveSubject({
      id: math.id,
      name: 'Linear Algebra II',
      dailyGoalMinutes: 90,
    });
    expect(renamed.id).toBe(math.id);
    expect(renamed.name).toBe('Linear Algebra II');
    expect(StorageService.getUserProfile().subjects).toContain('Linear Algebra II');

    // Log a session against Chemistry, then archive Chemistry
    StorageService.logStudySession({
      topic: 'Alkene Reactions',
      subject: chem.name,
      subjectId: chem.id,
      actualMinutes: 30,
      actualSeconds: 1800,
      date: formatLocalDateKey(new Date()),
      clientSessionKey: 'skey-chem-1',
    });

    const archived = StorageService.archiveSubject(chem.id, true);
    expect(archived?.archived).toBe(true);

    // Profile active subjects excludes archived, while historical sessions remain intact
    expect(StorageService.getUserProfile().subjects).toEqual(['Linear Algebra II']);
    expect(StorageService.getStudySessions()).toHaveLength(1);
    expect(StorageService.getStudySessions()[0].subjectId).toBe(chem.id);

    // Restore archived subject
    StorageService.archiveSubject(chem.id, false);
    expect(StorageService.getUserProfile().subjects).toContain('Organic Chemistry');
  });

  it('creates, edits, completes, archives, and deletes DailyTasks while preserving historical focus sessions', () => {
    const today = formatLocalDateKey(new Date());
    const task = StorageService.createDailyTask({
      title: 'Solve Eigenvalue Proofs',
      subjectName: 'Linear Algebra',
      plannedDate: today,
      estimatedMinutes: 45,
      priority: 'High',
    });

    expect(task.status).toBe('pending');
    expect(task.subjectName).toBe('Linear Algebra');

    // Edit title and duration
    const updated = StorageService.updateDailyTask(task.id, {
      title: 'Solve 10 Eigenvalue Proofs',
      estimatedMinutes: 60,
    });
    expect(updated?.title).toBe('Solve 10 Eigenvalue Proofs');
    expect(updated?.estimatedMinutes).toBe(60);

    // Complete and reopen
    const completed = StorageService.updateDailyTask(task.id, { status: 'completed' });
    expect(completed?.status).toBe('completed');
    expect(completed?.completedAt).toBeDefined();

    const reopened = StorageService.updateDailyTask(task.id, { status: 'pending' });
    expect(reopened?.status).toBe('pending');
    expect(reopened?.completedAt).toBeUndefined();

    // Start focus timer linked to task -> logging focus session MUST NOT auto-complete the task
    const startMs = Date.now();
    const timer = startTimer(
      createIdleTimerState({
        subjectId: task.subjectId,
        subjectName: task.subjectName,
        taskId: task.id,
        taskTitle: task.title,
        config: { sessionType: 'pomodoro', focusMinutes: 25 },
        nowMs: startMs,
      }),
      startMs
    );
    const finalized = finalizeFocusTimerSession({
      state: timer,
      reason: 'completed',
      nowMs: startMs + 25 * 60 * 1000,
    });
    expect(finalized.session).not.toBeNull();
    StorageService.logStudySession(finalized.session!);

    // Task remains pending until student manually completes it
    const afterFocusTask = StorageService.getDailyTasks().find((t) => t.id === task.id);
    expect(afterFocusTask?.status).toBe('pending');

    // Deleting the task preserves the historical StudySessionRecord
    StorageService.deleteDailyTask(task.id);
    expect(StorageService.getDailyTasks().find((t) => t.id === task.id)).toBeUndefined();
    const sessions = StorageService.getStudySessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].taskId).toBe(task.id);
    expect(sessions[0].actualSeconds).toBe(1500);
  });

  it('imports StudyPlan tasks into DailyTasks without duplicates and without double-counting analytics', () => {
    const today = formatLocalDateKey(new Date());
    const plan: StudyPlan = {
      id: 'plan-dsa',
      subject: 'Algorithms',
      examDate: '2026-09-01',
      dailyHours: 2,
      level: 'Intermediate',
      topics: ['Graphs', 'Dynamic Programming'],
      weakTopics: ['Dynamic Programming'],
      preferredDays: ['Monday', 'Wednesday'],
      totalDays: 10,
      totalStudyHours: 20,
      assumptions: [],
      createdAt: new Date().toISOString(),
      tasks: [
        {
          id: 'pt-1',
          day: 'Day 1',
          date: today,
          topic: 'Shortest Paths',
          subtopic: 'Dijkstra & Bellman-Ford',
          durationMinutes: 50,
          priority: 'High',
          difficulty: 'Intermediate',
          learningObjective: 'Implement Dijkstra',
          revisionTask: 'Review priority queue relaxation',
          practiceRecommendation: 'Solve 3 graph problems',
          status: 'pending',
        },
        {
          id: 'pt-2',
          day: 'Day 2',
          date: '2025-01-01', // intentionally in the past to verify overdue detection
          topic: 'Knapsack DP',
          subtopic: '0/1 Knapsack',
          durationMinutes: 40,
          priority: 'Medium',
          difficulty: 'Intermediate',
          learningObjective: 'Write tabulation',
          revisionTask: 'Review transition table',
          practiceRecommendation: 'Solve 2 DP problems',
          status: 'pending',
        },
      ],
    };

    const firstImport = StorageService.importTasksFromStudyPlan(plan);
    expect(firstImport.added).toHaveLength(2);
    expect(firstImport.skippedCount).toBe(0);

    // Repeating import skips already-imported tasks cleanly
    const secondImport = StorageService.importTasksFromStudyPlan(plan);
    expect(secondImport.added).toHaveLength(0);
    expect(secondImport.skippedCount).toBe(2);
    expect(StorageService.getDailyTasks()).toHaveLength(2);

    // Overdue detection & deduplication in analytics
    const report = buildStudyAnalyticsReport({
      sessions: [],
      subjects: StorageService.getSubjects(),
      dailyTasks: StorageService.getDailyTasks(),
      activePlan: plan,
      range: 'today',
    });
    expect(report.planner.todayTotalTasks).toBe(1);
    expect(report.planner.overdueTasks).toBe(1);
  });
});
