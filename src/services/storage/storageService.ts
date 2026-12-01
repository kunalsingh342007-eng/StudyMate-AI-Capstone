import {
  StudyPlan,
  StudyTask,
  QuizResult,
  UserPreferences,
  StudyProgress,
  TopicMastery,
  QuestionMistake,
  SpacedReviewItem,
  StudySessionRecord,
  ConfidenceLevel,
  SyllabusStructure,
  StudyMaterial,
  Flashcard,
  FlashcardRating,
  PYQAnalysisResult,
  MockExamSession,
  TutorMessage,
  StudyNote,
  NoteHighlight,
  SavedExplanation,
  UserProfile,
  StudySubject,
  DailyTask,
  ActiveTimerState,
  TaskPriority,
} from '../../types';
import { MasteryEngine } from '../learning/masteryEngine';
import { FlashcardEngine } from '../learning/flashcardEngine';
import { formatLocalDateKey } from '../../utils/dateUtils';
import {
  createDeterministicSubjectId,
  extractActiveSubjectNames,
  pickSubjectColor,
  reconcileSubjectsWithProfileAndPlans,
} from '../subjects/subjectService';
import {
  computeStudyStreaks,
  getSessionFocusedSeconds,
} from '../analytics/studyAnalytics';
import { recoverPersistedTimerState } from '../timer/focusTimerEngine';

const STORAGE_KEYS = {
  ACTIVE_PLAN: 'studymate_active_plan',
  SAVED_PLANS: 'studymate_saved_plans',
  QUIZ_HISTORY: 'studymate_quiz_history',
  PREFERENCES: 'studymate_preferences',
  PROGRESS: 'studymate_progress',
  SAVED_EXPLANATIONS: 'studymate_saved_explanations',
  TOPIC_MASTERY: 'studymate_topic_mastery',
  MISTAKES: 'studymate_mistakes',
  SPACED_REVIEWS: 'studymate_spaced_reviews',
  STUDY_SESSIONS: 'studymate_study_sessions',
  SUBJECTS: 'studymate_subjects',
  DAILY_TASKS: 'studymate_daily_tasks',
  ACTIVE_TIMER: 'studymate_active_timer',
  SYLLABUS: 'studymate_syllabus',
  STUDY_MATERIALS: 'studymate_study_materials',
  FLASHCARDS: 'studymate_flashcards',
  PYQ_ANALYSES: 'studymate_pyq_analyses',
  MOCK_EXAMS: 'studymate_mock_exams',
  TUTOR_CHAT: 'studymate_tutor_chat',
  NOTES: 'studymate_notes',
  NOTE_HIGHLIGHTS: 'studymate_note_highlights',
  NOTE_BOOKMARKS: 'studymate_note_bookmarks',
  USER_PROFILE: 'studymate_user_profile',
  PROFILE_AVATAR: 'studymate_profile_avatar',
};

const DEFAULT_PREFERENCES: UserPreferences = {
  userName: 'Student',
  targetExamName: '',
  targetExamDate: '',
  dailyGoalHours: 2,
  highContrast: false,
  reducedMotion: false,
  fontSize: 'normal',
  soundEnabled: true,
};

const DEFAULT_PROGRESS: StudyProgress = {
  totalHoursStudied: 0,
  streakDays: 0,
  lastStudyDate: '',
  completedTasksCount: 0,
  totalTasksCount: 0,
  quizzesTaken: 0,
  averageQuizScore: 0,
  weakTopicsIdentified: [],
  masteredTopics: [],
};

const DEFAULT_USER_PROFILE: UserProfile = {
  id: 'user-default',
  name: 'Student',
  preferredName: '',
  email: '',
  avatarUrl: undefined,
  avatarRemoved: false,
  city: '',
  state: '',
  country: '',
  academicLevel: '',
  institution: '',
  degree: '',
  branch: '',
  currentYear: '',
  currentSemester: '',
  careerInterest: '',
  targetExam: '',
  targetExamDate: '',
  upcomingExams: [],
  bio: '',
  dailyGoalHours: 0,
  streakDays: 0,
  totalStudyMinutes: 0,
  quizzesCompleted: 0,
  onboardingCompleted: false,
  onboardingStep: 0,
  subjects: [],
  learningGoal: '',
  weakTopics: [],
  timetable: '',
  preferredStudyDays: [],
  preferredStudyTime: '',
  semesterResults: [],
  goals: [],
  skills: [],
  projects: [],
  certifications: [],
  experiences: [],
  socialLinks: {},
};

const SEED_NOTES: StudyNote[] = [
  {
    id: 'note-1',
    title: 'Dynamic Programming: Memoization vs Tabulation',
    subject: 'Computer Science Core',
    topic: 'Dynamic Programming',
    content: `# Dynamic Programming: Memoization vs Tabulation

## 1. Top-Down (Memoization)
- Recursion with an auxiliary cache (dictionary or lookup array).
- Solves subproblems on-demand only when needed.
- Intuitive to formulate directly from recurrence mathematical relations.
- Overhead: Recursive function call stack space O(N).

\`\`\`python
memo = {}
def fib(n):
    if n <= 1: return n
    if n not in memo:
        memo[n] = fib(n - 1) + fib(n - 2)
    return memo[n]
\`\`\`

## 2. Bottom-Up (Tabulation)
- Iteratively fills an N-dimensional table from base cases upward.
- Eliminates recursive stack overhead.
- Space optimization: can reduce space to O(1) when only prior states are retained!`,
    tags: ['Algorithms', 'DP', 'Complexity'],
    isPinned: true,
    createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: 'note-2',
    title: 'Operating Systems: CPU Scheduling Quick Cheatsheet',
    subject: 'Operating Systems',
    topic: 'Process Scheduling',
    content: `# CPU Scheduling Summary

### FCFS (First-Come, First-Served)
- Non-preemptive FIFO queue.
- Major pitfall: Convoy Effect where short burst jobs wait behind heavy CPU tasks.

### SJF / SRTF
- Proven minimal average waiting time.
- Requires predicting future burst time using exponential moving average:
  τ_{n+1} = α t_n + (1 - α) τ_n

### Round Robin (RR)
- Preemptive time quantum slicing.
- If quantum is huge -> degrades to FCFS.
- If quantum is tiny -> severe context switch overhead.`,
    tags: ['Operating Systems', 'Scheduling', 'Exam Prep'],
    isPinned: false,
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  {
    id: 'note-3',
    title: 'Database Systems: ACID Properties & Transactions',
    subject: 'Database Systems',
    topic: 'Transactions',
    content: `# ACID Properties in DBMS

1. **Atomicity**: All-or-nothing execution. Partial executions roll back to original state.
2. **Consistency**: Invariants and integrity constraints remain preserved across transactions.
3. **Isolation**: Concurrently executing transactions do not interfere; serializability is the gold standard.
4. **Durability**: Committed data persists across server reboot/crash via Write-Ahead Logging (WAL).`,
    tags: ['DBMS', 'ACID', 'Transactions'],
    isPinned: false,
    createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 4 * 86400000).toISOString(),
  },
];

let activeUserId: string | null = null;

function getScopedKey(baseKey: string): string {
  if (activeUserId) {
    return `${baseKey}_usr_${activeUserId}`;
  }
  return `${baseKey}_guest`;
}

function getItem(baseKey: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(getScopedKey(baseKey));
  } catch {
    return null;
  }
}

function setItem(baseKey: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(getScopedKey(baseKey), value);
  } catch (e) {
    console.error(`[StorageService] Failed to set storage item for key ${baseKey}`, e);
  }
}

function removeItem(baseKey: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(getScopedKey(baseKey));
  } catch (e) {
    console.error(`[StorageService] Failed to remove storage item for key ${baseKey}`, e);
  }
}

function notifyChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('studymate_storage_change'));
  }
}

export const StorageService = {
  // --- User Account Isolation & Context ---
  setActiveUser(uid: string | null): void {
    if (activeUserId === uid) return;
    activeUserId = uid;
    notifyChange();
  },

  getActiveUser(): string | null {
    return activeUserId;
  },

  clearActiveUserData(): void {
    if (typeof localStorage === 'undefined') return;
    Object.values(STORAGE_KEYS).forEach((baseKey) => {
      removeItem(baseKey);
    });
    notifyChange();
  },

  hasLegacyData(): boolean {
    if (typeof localStorage === 'undefined') return false;
    return !!localStorage.getItem(STORAGE_KEYS.ACTIVE_PLAN) || !!localStorage.getItem(STORAGE_KEYS.NOTES);
  },

  migrateLegacyDataToActiveUser(uid: string): boolean {
    if (!uid || typeof localStorage === 'undefined') return false;
    let migratedCount = 0;
    Object.values(STORAGE_KEYS).forEach((baseKey) => {
      const legacyVal = localStorage.getItem(baseKey);
      const targetKey = `${baseKey}_usr_${uid}`;
      if (legacyVal && !localStorage.getItem(targetKey)) {
        localStorage.setItem(targetKey, legacyVal);
        migratedCount++;
      }
    });
    notifyChange();
    return migratedCount > 0;
  },

  // --- Active Plan ---
  getActivePlan(): StudyPlan | null {
    try {
      const data = getItem(STORAGE_KEYS.ACTIVE_PLAN);
      return data ? JSON.parse(data) : null;
    } catch (e) {
      console.error('Failed to load active plan from storage', e);
      return null;
    }
  },

  setActivePlan(plan: StudyPlan): void {
    try {
      setItem(STORAGE_KEYS.ACTIVE_PLAN, JSON.stringify(plan));
      // Also add/update in saved plans list
      this.savePlanToList(plan);
      this.recalculateProgress();
      notifyChange();
    } catch (e) {
      console.error('Failed to save active plan', e);
    }
  },

  // --- Saved Plans List ---
  getSavedPlans(): StudyPlan[] {
    try {
      const data = getItem(STORAGE_KEYS.SAVED_PLANS);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  savePlanToList(plan: StudyPlan): void {
    try {
      const current = this.getSavedPlans();
      const existingIdx = current.findIndex((p) => p.id === plan.id);
      if (existingIdx >= 0) {
        current[existingIdx] = plan;
      } else {
        current.unshift(plan);
      }
      setItem(STORAGE_KEYS.SAVED_PLANS, JSON.stringify(current));
    } catch (e) {
      console.error('Failed to update saved plans list', e);
    }
  },

  deletePlan(planId: string): void {
    try {
      const current = this.getSavedPlans().filter((p) => p.id !== planId);
      setItem(STORAGE_KEYS.SAVED_PLANS, JSON.stringify(current));

      const active = this.getActivePlan();
      if (active && active.id === planId) {
        if (current.length > 0) {
          setItem(STORAGE_KEYS.ACTIVE_PLAN, JSON.stringify(current[0]));
        } else {
          removeItem(STORAGE_KEYS.ACTIVE_PLAN);
        }
      }
      this.recalculateProgress();
      notifyChange();
    } catch (e) {
      console.error('Failed to delete plan', e);
    }
  },

  replaceSavedPlans(plans: StudyPlan[]): void {
    try {
      setItem(STORAGE_KEYS.SAVED_PLANS, JSON.stringify(plans));
      const active = this.getActivePlan();
      if (plans.length > 0 && (!active || !plans.some((p) => p.id === active.id))) {
        setItem(STORAGE_KEYS.ACTIVE_PLAN, JSON.stringify(plans[0]));
      } else if (plans.length === 0) {
        removeItem(STORAGE_KEYS.ACTIVE_PLAN);
      }
      this.recalculateProgress();
      notifyChange();
    } catch (e) {
      console.error('Failed to replace saved plans', e);
    }
  },

  addTaskToActivePlan(taskInput: {
    topic: string;
    subtopic?: string;
    date?: string;
    durationMinutes?: number;
    priority?: 'High' | 'Medium' | 'Low';
    learningObjective?: string;
    subjectName?: string;
  }): StudyPlan {
    const todayStr = new Date().toISOString().split('T')[0];
    const targetDate = taskInput.date || todayStr;
    const weekdayName = (() => {
      const parsed = new Date(`${targetDate}T12:00:00`);
      return Number.isNaN(parsed.getTime())
        ? 'Today'
        : parsed.toLocaleDateString(undefined, { weekday: 'long' });
    })();

    const newTask: StudyTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: targetDate,
      day: targetDate === todayStr ? `Today (${weekdayName})` : weekdayName,
      topic: taskInput.topic.trim(),
      subtopic: (taskInput.subtopic || 'Focused study session').trim(),
      durationMinutes: Math.max(10, Math.min(360, Number(taskInput.durationMinutes) || 45)),
      priority: taskInput.priority || 'Medium',
      difficulty: 'Intermediate',
      learningObjective: (taskInput.learningObjective || `Review and practice ${taskInput.topic.trim()}`).trim(),
      revisionTask: 'Summarize key concepts in your own words at the end of the session.',
      practiceRecommendation: 'Complete active recall questions after reviewing.',
      status: 'pending',
    };

    const existing = this.getActivePlan();
    if (existing) {
      const updatedTopics = existing.topics.includes(newTask.topic)
        ? existing.topics
        : [...existing.topics, newTask.topic];
      const updatedTasks = [...existing.tasks, newTask];
      const totalStudyHours = Math.round((updatedTasks.reduce((sum, t) => sum + t.durationMinutes, 0) / 60) * 10) / 10;
      const updatedPlan: StudyPlan = {
        ...existing,
        topics: updatedTopics,
        tasks: updatedTasks,
        totalStudyHours,
      };
      this.setActivePlan(updatedPlan);
      return updatedPlan;
    }

    const profile = this.getUserProfile();
    const subjectName =
      taskInput.subjectName?.trim() ||
      profile.subjects?.[0] ||
      newTask.topic;
    const newPlan: StudyPlan = {
      id: `plan-manual-${Date.now()}`,
      createdAt: new Date().toISOString(),
      subject: subjectName,
      examDate: profile.targetExamDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      dailyHours: profile.dailyGoalHours || Math.round((newTask.durationMinutes / 60) * 10) / 10,
      level: 'Intermediate',
      topics: [newTask.topic],
      weakTopics: profile.weakTopics || [],
      preferredDays:
        profile.preferredStudyDays && profile.preferredStudyDays.length > 0
          ? profile.preferredStudyDays
          : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      tasks: [newTask],
      totalDays: 1,
      totalStudyHours: Math.round((newTask.durationMinutes / 60) * 10) / 10,
      assumptions: ['Created directly by student.'],
      isManual: true,
    };
    this.setActivePlan(newPlan);
    return newPlan;
  },

  // --- Task Updates ---
  updateTaskStatus(taskId: string, status: 'pending' | 'completed' | 'missed', missedReason?: string): StudyPlan | null {
    const active = this.getActivePlan();
    if (!active) return null;

    const taskIndex = active.tasks.findIndex((t) => t.id === taskId);
    if (taskIndex === -1) return active;

    const updatedTask: StudyTask = {
      ...active.tasks[taskIndex],
      status,
      completedAt: status === 'completed' ? new Date().toISOString() : undefined,
      missedReason: status === 'missed' ? missedReason : undefined,
    };

    active.tasks[taskIndex] = updatedTask;
    this.setActivePlan(active);
    return active;
  },

  updateTaskNotes(taskId: string, notes: string): StudyPlan | null {
    const active = this.getActivePlan();
    if (!active) return null;

    const taskIndex = active.tasks.findIndex((t) => t.id === taskId);
    if (taskIndex === -1) return active;

    active.tasks[taskIndex] = {
      ...active.tasks[taskIndex],
      notes,
    };

    this.setActivePlan(active);
    return active;
  },

  // --- Quiz History ---
  getQuizHistory(): QuizResult[] {
    try {
      const data = getItem(STORAGE_KEYS.QUIZ_HISTORY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  saveQuizResult(result: QuizResult): void {
    try {
      const history = this.getQuizHistory();
      history.unshift(result);
      // Keep last 50 results
      const capped = history.slice(0, 50);
      setItem(STORAGE_KEYS.QUIZ_HISTORY, JSON.stringify(capped));

      // --- Connect Quiz Performance to Mastery Engine ---
      const topicName = result.topic.trim();
      const existingMasteries = this.getMasteries();
      const prevMastery = existingMasteries[topicName] || {
        topic: topicName,
        subject: result.subject,
        score: 0,
        level: 'Weak' as const,
        totalQuestions: 0,
        correctQuestions: 0,
        accuracy: 0,
        lastTestedAt: result.completedAt,
        attemptsCount: 0,
        trend: [],
      };

      const newTotalQuestions = prevMastery.totalQuestions + result.totalQuestions;
      const newCorrectQuestions = prevMastery.correctQuestions + result.score;
      const newTrend = [...(prevMastery.trend || []), result.percentage].slice(-5);

      // Collect confidence ratings from review questions if provided
      const confidenceRatings: { level: ConfidenceLevel; isCorrect: boolean }[] = [];
      if (result.reviewQuestions) {
        result.reviewQuestions.forEach((rq) => {
          if (rq.confidence) {
            confidenceRatings.push({ level: rq.confidence, isCorrect: rq.isCorrect });
          }
        });
      }

      // Check logged study minutes for this topic
      const studySessions = this.getStudySessions();
      const topicMinutes = studySessions
        .filter((s) => s.topic.toLowerCase() === topicName.toLowerCase())
        .reduce((sum, s) => sum + s.actualMinutes, 0);

      const calculated = MasteryEngine.calculateMasteryScore({
        totalQuestions: newTotalQuestions,
        correctQuestions: newCorrectQuestions,
        recentTrend: newTrend,
        studyMinutes: topicMinutes,
        confidenceRatings,
      });

      const updatedMastery: TopicMastery = {
        ...prevMastery,
        score: calculated.score,
        level: calculated.level,
        accuracy: calculated.accuracy,
        totalQuestions: newTotalQuestions,
        correctQuestions: newCorrectQuestions,
        lastTestedAt: result.completedAt,
        attemptsCount: prevMastery.attemptsCount + 1,
        trend: newTrend,
        totalStudyMinutes: topicMinutes,
      };

      this.saveMastery(updatedMastery);

      // --- Process Review Questions for Mistakes & Spaced Repetition ---
      if (result.reviewQuestions && result.reviewQuestions.length > 0) {
        result.reviewQuestions.forEach((rq) => {
          if (!rq.isCorrect) {
            // Record mistake
            const mistake: QuestionMistake = {
              id: `mistake-${Date.now()}-${rq.id}`,
              quizId: result.quizId,
              questionId: rq.id,
              topic: topicName,
              questionText: rq.question,
              selectedAnswer: rq.selectedAnswer,
              correctAnswer: rq.correctAnswer,
              explanation: rq.explanation,
              mistakeCategory: 'Conceptual',
              confidence: rq.confidence || 'Medium',
              timestamp: result.completedAt,
              resolved: false,
            };
            this.saveMistake(mistake);

            // Schedule spaced repetition due tomorrow (1-day reset for missed concept)
            const nextReview = MasteryEngine.calculateNextReview(0, 'poor');
            this.saveSpacedReview({
              id: `review-${Date.now()}-${rq.id}`,
              topic: topicName,
              concept: rq.question.length > 50 ? rq.question.slice(0, 47) + '...' : rq.question,
              subject: result.subject,
              estimatedMinutes: 5,
              reviewCount: 0,
              intervalDays: nextReview.intervalDays,
              nextReviewAt: nextReview.nextReviewAt,
              dueStatus: 'due',
              priority: 'High',
              reason: `Missed in ${result.difficulty} quiz. Rapid review consolidates corrected logic.`,
              associatedMistakeId: mistake.id,
            });
          } else {
            // Correct answer: advance spaced repetition if an existing review item exists
            const existingReviews = this.getSpacedReviews();
            const matchingReview = existingReviews.find(
              (r) => r.topic.toLowerCase() === topicName.toLowerCase() && r.dueStatus === 'due'
            );
            if (matchingReview) {
              const quality = rq.confidence === 'High' ? 'good' : 'fair';
              this.completeSpacedReview(matchingReview.id, quality);
            }
          }
        });
      }

      this.recalculateProgress();
      notifyChange();
    } catch (e) {
      console.error('Failed to save quiz result', e);
    }
  },

  // --- Topic Mastery Management ---
  getMasteries(): Record<string, TopicMastery> {
    try {
      const data = getItem(STORAGE_KEYS.TOPIC_MASTERY);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  },

  getMastery(topic: string): TopicMastery | null {
    const all = this.getMasteries();
    return all[topic] || null;
  },

  saveMastery(topicMastery: TopicMastery): void {
    try {
      const all = this.getMasteries();
      all[topicMastery.topic] = topicMastery;
      setItem(STORAGE_KEYS.TOPIC_MASTERY, JSON.stringify(all));
      this.recalculateProgress();
      notifyChange();
    } catch (e) {
      console.error('Failed to save mastery', e);
    }
  },

  // --- Mistake Analysis & Tracking ---
  getMistakes(): QuestionMistake[] {
    try {
      const data = getItem(STORAGE_KEYS.MISTAKES);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  saveMistake(mistake: QuestionMistake): void {
    try {
      const current = this.getMistakes();
      current.unshift(mistake);
      setItem(STORAGE_KEYS.MISTAKES, JSON.stringify(current.slice(0, 100)));
      notifyChange();
    } catch (e) {
      console.error('Failed to save mistake', e);
    }
  },

  resolveMistake(mistakeId: string): void {
    try {
      const current = this.getMistakes();
      const idx = current.findIndex((m) => m.id === mistakeId);
      if (idx !== -1) {
        current[idx].resolved = true;
        current[idx].resolvedAt = new Date().toISOString();
        setItem(STORAGE_KEYS.MISTAKES, JSON.stringify(current));
        notifyChange();
      }
    } catch (e) {
      console.error('Failed to resolve mistake', e);
    }
  },

  updateMistakeExplanation(mistakeId: string, explanation: any): void {
    try {
      const current = this.getMistakes();
      const idx = current.findIndex((m) => m.id === mistakeId);
      if (idx !== -1) {
        current[idx].aiExplanation = explanation;
        setItem(STORAGE_KEYS.MISTAKES, JSON.stringify(current));
        notifyChange();
      }
    } catch (e) {
      console.error('Failed to update mistake explanation', e);
    }
  },

  // --- Spaced Repetition Reviews ---
  getSpacedReviews(): SpacedReviewItem[] {
    try {
      const data = getItem(STORAGE_KEYS.SPACED_REVIEWS);
      const items: SpacedReviewItem[] = data ? JSON.parse(data) : [];
      const todayStr = new Date().toISOString().split('T')[0];

      // Update due statuses dynamically
      return items.map((item) => {
        let status: 'due' | 'upcoming' | 'overdue' = 'upcoming';
        if (item.nextReviewAt < todayStr) {
          status = 'overdue';
        } else if (item.nextReviewAt === todayStr) {
          status = 'due';
        }
        return { ...item, dueStatus: status };
      });
    } catch (e) {
      return [];
    }
  },

  saveSpacedReview(item: SpacedReviewItem): void {
    try {
      const current = this.getSpacedReviews();
      const existingIdx = current.findIndex(
        (r) => r.topic.toLowerCase() === item.topic.toLowerCase() && r.concept === item.concept
      );
      if (existingIdx !== -1) {
        current[existingIdx] = item;
      } else {
        current.unshift(item);
      }
      setItem(STORAGE_KEYS.SPACED_REVIEWS, JSON.stringify(current.slice(0, 100)));
      notifyChange();
    } catch (e) {
      console.error('Failed to save spaced review item', e);
    }
  },

  completeSpacedReview(itemId: string, quality: 'poor' | 'fair' | 'good' = 'good'): void {
    try {
      const current = this.getSpacedReviews();
      const idx = current.findIndex((r) => r.id === itemId);
      if (idx !== -1) {
        const item = current[idx];
        const nextReview = MasteryEngine.calculateNextReview(item.reviewCount + 1, quality);
        current[idx] = {
          ...item,
          reviewCount: item.reviewCount + 1,
          intervalDays: nextReview.intervalDays,
          lastReviewedAt: new Date().toISOString().split('T')[0],
          nextReviewAt: nextReview.nextReviewAt,
          dueStatus: 'upcoming',
        };
        setItem(STORAGE_KEYS.SPACED_REVIEWS, JSON.stringify(current));

        // If this review was tied to a mistake, mark the mistake resolved on good performance
        if (item.associatedMistakeId && quality === 'good') {
          this.resolveMistake(item.associatedMistakeId);
        }

        notifyChange();
      }
    } catch (e) {
      console.error('Failed to complete spaced review', e);
    }
  },

  // --- Actual Study Sessions Logging ---
  getStudySessions(): StudySessionRecord[] {
    try {
      const data = getItem(STORAGE_KEYS.STUDY_SESSIONS);
      if (!data) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  },

  replaceStudySessions(sessions: StudySessionRecord[]): void {
    try {
      const sorted = [...sessions]
        .filter((s) => s && typeof s.id === 'string')
        .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''))
        .slice(0, 500);
      setItem(STORAGE_KEYS.STUDY_SESSIONS, JSON.stringify(sorted));
      this.recalculateProgress();
      notifyChange();
    } catch (e) {
      console.error('Failed to replace study sessions', e);
    }
  },

  logStudySession(session: Omit<StudySessionRecord, 'id' | 'completedAt'>): StudySessionRecord {
    const current = this.getStudySessions();

    // Idempotency check: prevent duplicate submission for the same clientSessionKey
    if (session.clientSessionKey) {
      const duplicate = current.find((s) => s.clientSessionKey === session.clientSessionKey);
      if (duplicate) {
        return duplicate;
      }
    }

    const actualSeconds =
      typeof session.actualSeconds === 'number' && Number.isFinite(session.actualSeconds)
        ? Math.max(0, Math.floor(session.actualSeconds))
        : Math.max(0, Math.round((session.actualMinutes || 0) * 60));
    const actualMinutes = Math.max(1, Math.round(actualSeconds / 60));

    const record: StudySessionRecord = {
      ...session,
      userId: session.userId || activeUserId || undefined,
      actualSeconds,
      actualMinutes: session.actualMinutes > 0 ? session.actualMinutes : actualMinutes,
      date: session.date || formatLocalDateKey(new Date()),
      id: session.clientSessionKey ? `session-${session.clientSessionKey}` : `session-${Date.now()}`,
      completedAt: new Date().toISOString(),
    };

    try {
      current.unshift(record);
      setItem(STORAGE_KEYS.STUDY_SESSIONS, JSON.stringify(current.slice(0, 500)));

      // Boost mastery for this topic if mastery record exists
      const topicName = session.topic.trim();
      const existingMastery = this.getMastery(topicName);
      if (existingMastery) {
        const newMinutes = (existingMastery.totalStudyMinutes || 0) + record.actualMinutes;
        const recomputed = MasteryEngine.calculateMasteryScore({
          totalQuestions: existingMastery.totalQuestions,
          correctQuestions: existingMastery.correctQuestions,
          recentTrend: existingMastery.trend,
          studyMinutes: newMinutes,
        });

        this.saveMastery({
          ...existingMastery,
          score: recomputed.score,
          level: recomputed.level,
          totalStudyMinutes: newMinutes,
        });
      }

      this.recalculateProgress();
      notifyChange();
    } catch (e) {
      console.error('Failed to log study session', e);
    }

    return record;
  },

  // --- Canonical Study Subjects (Synced with UserProfile.subjects & StudyPlans) ---
  getSubjects(): StudySubject[] {
    try {
      const raw = getItem(STORAGE_KEYS.SUBJECTS);
      const existing: StudySubject[] = raw ? JSON.parse(raw) : [];
      const profile = this.getUserProfile();
      const plans = this.getSavedPlans();
      const reconciled = reconcileSubjectsWithProfileAndPlans({
        existingSubjects: Array.isArray(existing) ? existing : [],
        userProfile: profile,
        savedPlans: plans,
        userId: activeUserId || undefined,
      });
      if (
        reconciled.length !== (Array.isArray(existing) ? existing.length : 0) &&
        typeof localStorage !== 'undefined'
      ) {
        setItem(STORAGE_KEYS.SUBJECTS, JSON.stringify(reconciled));
      }
      return reconciled;
    } catch {
      return [];
    }
  },

  replaceSubjects(subjects: StudySubject[]): void {
    try {
      setItem(STORAGE_KEYS.SUBJECTS, JSON.stringify(subjects));
      const activeNames = extractActiveSubjectNames(subjects);
      const profile = this.getUserProfile();
      setItem(
        STORAGE_KEYS.USER_PROFILE,
        JSON.stringify({ ...profile, subjects: activeNames })
      );
      notifyChange();
    } catch (e) {
      console.error('Failed to replace subjects', e);
    }
  },

  saveSubject(input: {
    id?: string;
    name: string;
    colorToken?: StudySubject['colorToken'];
    icon?: string;
    dailyGoalMinutes?: number;
    weeklyGoalMinutes?: number;
    courseOrSemester?: string;
    archived?: boolean;
  }): StudySubject {
    const cleanName = input.name.trim();
    const list = this.getSubjects();
    const nowIso = new Date().toISOString();

    const existingIdx = list.findIndex(
      (s) =>
        (input.id && s.id === input.id) ||
        s.name.toLowerCase() === cleanName.toLowerCase()
    );

    let saved: StudySubject;
    if (existingIdx !== -1) {
      const prev = list[existingIdx];
      saved = {
        ...prev,
        name: cleanName || prev.name,
        colorToken: input.colorToken ?? prev.colorToken ?? 'teal',
        icon: input.icon !== undefined ? input.icon : prev.icon,
        dailyGoalMinutes:
          input.dailyGoalMinutes !== undefined ? input.dailyGoalMinutes : prev.dailyGoalMinutes,
        weeklyGoalMinutes:
          input.weeklyGoalMinutes !== undefined ? input.weeklyGoalMinutes : prev.weeklyGoalMinutes,
        courseOrSemester:
          input.courseOrSemester !== undefined ? input.courseOrSemester : prev.courseOrSemester,
        archived: input.archived !== undefined ? input.archived : prev.archived,
        updatedAt: nowIso,
      };
      list[existingIdx] = saved;
    } else {
      const baseId = input.id || createDeterministicSubjectId(cleanName);
      const uniqueId = list.some((s) => s.id === baseId) ? `${baseId}-${list.length + 1}` : baseId;
      saved = {
        id: uniqueId,
        userId: activeUserId || undefined,
        name: cleanName,
        colorToken: input.colorToken || pickSubjectColor(list.length),
        icon: input.icon,
        dailyGoalMinutes: input.dailyGoalMinutes,
        weeklyGoalMinutes: input.weeklyGoalMinutes,
        courseOrSemester: input.courseOrSemester,
        archived: Boolean(input.archived),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      list.push(saved);
    }

    this.replaceSubjects(list);
    return saved;
  },

  archiveSubject(subjectId: string, archived: boolean = true): StudySubject | null {
    const list = this.getSubjects();
    const idx = list.findIndex((s) => s.id === subjectId);
    if (idx === -1) return null;
    list[idx] = {
      ...list[idx],
      archived,
      updatedAt: new Date().toISOString(),
    };
    this.replaceSubjects(list);
    return list[idx];
  },

  // --- Daily Study Planner Tasks ---
  getDailyTasks(): DailyTask[] {
    try {
      const raw = getItem(STORAGE_KEYS.DAILY_TASKS);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  replaceDailyTasks(tasks: DailyTask[]): void {
    try {
      setItem(STORAGE_KEYS.DAILY_TASKS, JSON.stringify(tasks));
      this.recalculateProgress();
      notifyChange();
    } catch (e) {
      console.error('Failed to replace daily tasks', e);
    }
  },

  createDailyTask(input: {
    title: string;
    description?: string;
    topic?: string;
    subjectId?: string;
    subjectName: string;
    plannedDate?: string;
    deadline?: string;
    estimatedMinutes?: number;
    priority?: TaskPriority;
    sourcePlanId?: string;
    sourcePlanTaskId?: string;
  }): DailyTask {
    const tasks = this.getDailyTasks();

    // Prevent duplicate import if sourcePlanTaskId is already tracked (non-deleted)
    if (input.sourcePlanTaskId) {
      const existing = tasks.find((t) => t.sourcePlanTaskId === input.sourcePlanTaskId);
      if (existing) return existing;
    }

    const ensuredSubject = this.saveSubject({ name: input.subjectName.trim() || 'General Study' });
    const nowIso = new Date().toISOString();
    const todayStr = formatLocalDateKey(new Date());

    const task: DailyTask = {
      id: `dtask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: activeUserId || undefined,
      title: input.title.trim(),
      description: input.description?.trim() || undefined,
      topic: input.topic?.trim() || input.title.trim(),
      subjectId: input.subjectId || ensuredSubject.id,
      subjectName: ensuredSubject.name,
      plannedDate: input.plannedDate || todayStr,
      deadline: input.deadline?.trim() || undefined,
      estimatedMinutes: Math.max(5, Math.min(480, Number(input.estimatedMinutes) || 30)),
      priority: input.priority || 'Medium',
      status: 'pending',
      sourcePlanId: input.sourcePlanId,
      sourcePlanTaskId: input.sourcePlanTaskId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    tasks.unshift(task);
    this.replaceDailyTasks(tasks);
    return task;
  },

  updateDailyTask(
    taskId: string,
    patch: Partial<Omit<DailyTask, 'id' | 'createdAt'>>
  ): DailyTask | null {
    const tasks = this.getDailyTasks();
    const idx = tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) return null;

    const current = tasks[idx];
    let subjectId = patch.subjectId ?? current.subjectId;
    let subjectName = patch.subjectName ?? current.subjectName;
    if (patch.subjectName && patch.subjectName.trim() !== current.subjectName) {
      const ensured = this.saveSubject({ name: patch.subjectName.trim() });
      subjectId = ensured.id;
      subjectName = ensured.name;
    }

    const nextStatus = patch.status ?? current.status;
    const completedAt =
      nextStatus === 'completed'
        ? current.completedAt || new Date().toISOString()
        : nextStatus === 'pending'
        ? undefined
        : current.completedAt;

    const updated: DailyTask = {
      ...current,
      ...patch,
      subjectId,
      subjectName,
      completedAt,
      updatedAt: new Date().toISOString(),
    };
    tasks[idx] = updated;
    this.replaceDailyTasks(tasks);
    return updated;
  },

  deleteDailyTask(taskId: string): void {
    // Deletes the task without deleting historical study sessions referencing taskId
    const next = this.getDailyTasks().filter((t) => t.id !== taskId);
    this.replaceDailyTasks(next);
  },

  importTasksFromStudyPlan(plan: StudyPlan, taskIds?: string[]): { added: DailyTask[]; skippedCount: number } {
    const existing = this.getDailyTasks();
    const existingSourceIds = new Set(
      existing.map((t) => t.sourcePlanTaskId).filter((v): v is string => Boolean(v))
    );
    const ensuredSubject = this.saveSubject({ name: plan.subject });
    const nowIso = new Date().toISOString();
    const selectedSet = taskIds ? new Set(taskIds) : null;

    const added: DailyTask[] = [];
    let skippedCount = 0;

    plan.tasks.forEach((pt) => {
      if (selectedSet && !selectedSet.has(pt.id)) return;
      if (existingSourceIds.has(pt.id)) {
        skippedCount += 1;
        return;
      }
      const created: DailyTask = {
        id: `dtask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId: activeUserId || undefined,
        title: pt.topic,
        description: pt.subtopic || pt.learningObjective,
        topic: pt.topic,
        subjectId: ensuredSubject.id,
        subjectName: ensuredSubject.name,
        plannedDate: pt.date || formatLocalDateKey(new Date()),
        estimatedMinutes: Math.max(5, Math.min(480, Number(pt.durationMinutes) || 45)),
        priority: pt.priority || 'Medium',
        status: pt.status === 'completed' ? 'completed' : 'pending',
        completedAt: pt.completedAt,
        sourcePlanId: plan.id,
        sourcePlanTaskId: pt.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      added.push(created);
      existingSourceIds.add(pt.id);
    });

    if (added.length > 0) {
      this.replaceDailyTasks([...added, ...existing]);
    }
    return { added, skippedCount };
  },

  // --- Active Focus Timer State Persistence ---
  getActiveTimerState(): ActiveTimerState | null {
    try {
      const raw = getItem(STORAGE_KEYS.ACTIVE_TIMER);
      if (!raw) return null;
      return recoverPersistedTimerState(JSON.parse(raw));
    } catch {
      return null;
    }
  },

  saveActiveTimerState(state: ActiveTimerState | null): void {
    try {
      if (!state) {
        removeItem(STORAGE_KEYS.ACTIVE_TIMER);
      } else {
        setItem(STORAGE_KEYS.ACTIVE_TIMER, JSON.stringify(state));
      }
      notifyChange();
    } catch (e) {
      console.error('Failed to save active timer state', e);
    }
  },

  // --- Preferences ---
  getPreferences(): UserPreferences {
    try {
      const data = getItem(STORAGE_KEYS.PREFERENCES);
      return data ? { ...DEFAULT_PREFERENCES, ...JSON.parse(data) } : DEFAULT_PREFERENCES;
    } catch (e) {
      return DEFAULT_PREFERENCES;
    }
  },

  setPreferences(prefs: Partial<UserPreferences>): UserPreferences {
    try {
      const current = this.getPreferences();
      const updated = { ...current, ...prefs };
      setItem(STORAGE_KEYS.PREFERENCES, JSON.stringify(updated));
      notifyChange();
      return updated;
    } catch (e) {
      console.error('Failed to save preferences', e);
      return DEFAULT_PREFERENCES;
    }
  },

  // --- Progress & Analytics ---
  getProgress(): StudyProgress {
    try {
      const data = getItem(STORAGE_KEYS.PROGRESS);
      return data ? { ...DEFAULT_PROGRESS, ...JSON.parse(data) } : this.recalculateProgress();
    } catch (e) {
      return DEFAULT_PROGRESS;
    }
  },

  recalculateProgress(): StudyProgress {
    const activePlan = this.getActivePlan();
    const dailyTasks = this.getDailyTasks();
    const quizHistory = this.getQuizHistory();
    const studySessions = this.getStudySessions();
    const todayStr = formatLocalDateKey(new Date());

    // Avoid double-counting tasks that were imported from activePlan
    const importedSourceIds = new Set(
      dailyTasks.map((t) => t.sourcePlanTaskId).filter((v): v is string => Boolean(v))
    );
    // Avoid double-counting focus time for tasks that have dedicated logged sessions
    const sessionTaskIds = new Set(
      studySessions.map((s) => s.taskId).filter((v): v is string => Boolean(v))
    );

    let totalCompletedHours = 0;
    let completedCount = 0;
    let totalCount = 0;

    if (activePlan) {
      activePlan.tasks.forEach((t) => {
        if (importedSourceIds.has(t.id)) return;
        totalCount += 1;
        if (t.status === 'completed') {
          completedCount += 1;
          if (!sessionTaskIds.has(t.id)) {
            totalCompletedHours += t.durationMinutes / 60;
          }
        }
      });
    }

    dailyTasks
      .filter((t) => t.status !== 'archived')
      .forEach((t) => {
        totalCount += 1;
        if (t.status === 'completed') {
          completedCount += 1;
          if (!sessionTaskIds.has(t.id)) {
            totalCompletedHours += t.estimatedMinutes / 60;
          }
        }
      });

    // Include ALL valid focus study sessions using canonical focused seconds
    const sessionHours = studySessions.reduce(
      (sum, s) => sum + getSessionFocusedSeconds(s) / 3600,
      0
    );
    totalCompletedHours += sessionHours;

    // Quiz statistics
    const quizzesTaken = quizHistory.length;
    const avgScore = quizzesTaken > 0
      ? Math.round(quizHistory.reduce((acc, q) => acc + q.percentage, 0) / quizzesTaken)
      : 0;

    // Identify weak vs mastered from quiz history and study plan
    const topicScores: { [topic: string]: { total: number; count: number } } = {};
    quizHistory.forEach((q) => {
      if (!topicScores[q.topic]) {
        topicScores[q.topic] = { total: 0, count: 0 };
      }
      topicScores[q.topic].total += q.percentage;
      topicScores[q.topic].count += 1;
    });

    const weakSet = new Set<string>(activePlan?.weakTopics || []);
    const masteredSet = new Set<string>();

    Object.entries(topicScores).forEach(([topic, stat]) => {
      const average = stat.total / stat.count;
      if (average < 70) {
        weakSet.add(topic);
      } else if (average >= 85) {
        masteredSet.add(topic);
      }
    });

    const currentProg = (() => {
      try {
        const d = getItem(STORAGE_KEYS.PROGRESS);
        return d ? JSON.parse(d) : DEFAULT_PROGRESS;
      } catch {
        return DEFAULT_PROGRESS;
      }
    })();

    const sessionStreak = computeStudyStreaks(studySessions, todayStr);
    const hasAnyActivity = completedCount > 0 || quizzesTaken > 0 || studySessions.length > 0;

    // Combine session-based streak with completed task/quiz activity truthfulness
    let streak = sessionStreak.currentStreakDays;
    let lastStudyDate = sessionStreak.currentStreakDays > 0 ? todayStr : '';
    if (streak === 0 && hasAnyActivity) {
      streak = currentProg.streakDays > 0 ? currentProg.streakDays : 1;
      lastStudyDate = todayStr;
      if (currentProg.lastStudyDate && currentProg.lastStudyDate !== todayStr) {
        const lastDate = new Date(currentProg.lastStudyDate);
        const todayDate = new Date(todayStr);
        const diffDays = Math.floor((todayDate.getTime() - lastDate.getTime()) / (1000 * 3600 * 24));
        if (diffDays === 1) {
          if (completedCount > (currentProg.completedTasksCount || 0) || quizzesTaken > (currentProg.quizzesTaken || 0)) {
            streak += 1;
          }
        } else if (diffDays > 1) {
          streak = 1;
        }
      }
    }

    const newProgress: StudyProgress = {
      totalHoursStudied: Math.round(totalCompletedHours * 10) / 10,
      streakDays: streak,
      lastStudyDate,
      completedTasksCount: completedCount,
      totalTasksCount: totalCount,
      quizzesTaken,
      averageQuizScore: avgScore,
      weakTopicsIdentified: Array.from(weakSet),
      masteredTopics: Array.from(masteredSet),
    };

    try {
      setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(newProgress));
    } catch (e) {
      // ignore
    }

    return newProgress;
  },

  // --- Seed Initial Sample Data for Showcase / Guest Demo ---
  seedSampleDataIfEmpty(force: boolean = false): void {
    if (typeof window === 'undefined') return;
    // Under User Data Isolation: NEVER automatically seed fake study plans, fake quiz history,
    // or fake masteries for an authenticated student's account.
    if (!force && activeUserId) {
      return;
    }
    if (!this.getActivePlan()) {
      const today = new Date();
      const sampleTasks: StudyTask[] = [
        {
          id: 'task-1',
          date: today.toISOString().split('T')[0],
          day: 'Today (Day 1)',
          topic: 'Algorithms: Dynamic Programming',
          subtopic: 'Overlapping Subproblems & Memoization',
          durationMinutes: 75,
          priority: 'High',
          difficulty: 'Intermediate',
          learningObjective: 'Master top-down memoization patterns on 1D recurrence relations.',
          revisionTask: 'Review recursion stack diagrams and state transition formulas.',
          practiceRecommendation: 'Solve Fibonacci Memoized and Climbing Stairs on problem sheet.',
          status: 'pending',
        },
        {
          id: 'task-2',
          date: new Date(today.getTime() + 86400000).toISOString().split('T')[0],
          day: 'Tomorrow (Day 2)',
          topic: 'System Design: Distributed Caching',
          subtopic: 'Redis, Memcached & Cache Invalidation Strategies',
          durationMinutes: 60,
          priority: 'High',
          difficulty: 'Advanced',
          learningObjective: 'Understand Write-Through, Write-Behind, and Cache-Aside architectures.',
          revisionTask: 'Recall LRU eviction policy complexity and TTL implementations.',
          practiceRecommendation: 'Draft high-level architecture diagram for high-throughput feed caching.',
          status: 'pending',
        },
        {
          id: 'task-3',
          date: new Date(today.getTime() + 172800000).toISOString().split('T')[0],
          day: 'Day 3',
          topic: 'Database Systems: Indexing',
          subtopic: 'B-Trees vs LSM Trees in Relational & NoSQL Stores',
          durationMinutes: 60,
          priority: 'Medium',
          difficulty: 'Intermediate',
          learningObjective: 'Analyze I/O complexity of clustered vs unclustered indexes.',
          revisionTask: 'Self-test on query execution plans with EXPLAIN ANALYZE.',
          practiceRecommendation: 'Benchmark composite index order on sample table with 1M rows.',
          status: 'pending',
        },
        {
          id: 'task-4',
          date: new Date(today.getTime() + 259200000).toISOString().split('T')[0],
          day: 'Day 4',
          topic: 'Computer Networks: HTTP/3 & QUIC',
          subtopic: 'UDP Transport, Head-of-Line Blocking, and 0-RTT Handshakes',
          durationMinutes: 45,
          priority: 'Medium',
          difficulty: 'Intermediate',
          learningObjective: 'Understand connection migration and TLS 1.3 handshake mechanics.',
          revisionTask: '15-min flashcard review on TCP vs QUIC flow control differences.',
          practiceRecommendation: 'Inspect Wireshark traces of a QUIC connection in browser.',
          status: 'pending',
        },
      ];

      const samplePlan: StudyPlan = {
        id: 'plan-sample-1',
        createdAt: new Date().toISOString(),
        subject: 'Computer Science Core & Engineering',
        examDate: new Date(today.getTime() + 30 * 86400000).toISOString().split('T')[0],
        dailyHours: 2.5,
        level: 'Intermediate',
        topics: ['Dynamic Programming', 'Distributed Caching', 'Database Indexing', 'HTTP/3 & QUIC'],
        weakTopics: ['Dynamic Programming'],
        preferredDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        tasks: sampleTasks,
        totalDays: 4,
        totalStudyHours: 4.0,
        assumptions: [
          'Assumes 2.5 hours average focus block per study day.',
          'Dynamic Programming weighted first as primary high-priority area.',
        ],
        isDemoFallback: false,
      };

      this.setActivePlan(samplePlan);

      // Seed a sample quiz result for realistic dashboard charts
      this.saveQuizResult({
        id: 'quiz-sample-1',
        quizId: 'quiz-sample-1',
        subject: 'Computer Science Core',
        topic: 'Data Structures & Algorithms',
        difficulty: 'Intermediate',
        score: 4,
        totalQuestions: 4,
        percentage: 100,
        userAnswers: { q1: 'O(log N)', q2: 'Queue', q3: 'O(N^2)', q4: 'All of the above' },
        completedAt: new Date(today.getTime() - 86400000).toISOString(),
        improvementRecommendation: 'Excellent grasp of asymptotic bounds and FIFO principles! Continue with Graph algorithms.',
      });

      // Seed Phase 2 learning intelligence: Topic Masteries
      this.saveMastery({
        topic: 'Data Structures & Algorithms',
        subject: 'Computer Science Core',
        score: 85,
        level: 'Mastered',
        totalQuestions: 8,
        correctQuestions: 7,
        accuracy: 88,
        lastTestedAt: new Date(today.getTime() - 86400000).toISOString(),
        attemptsCount: 2,
        trend: [75, 100],
        totalStudyMinutes: 90,
      });

      this.saveMastery({
        topic: 'Dynamic Programming',
        subject: 'Computer Science Core',
        score: 38,
        level: 'Weak',
        totalQuestions: 6,
        correctQuestions: 2,
        accuracy: 33,
        lastTestedAt: new Date(today.getTime() - 172800000).toISOString(),
        attemptsCount: 1,
        trend: [33],
        totalStudyMinutes: 45,
      });

      this.saveMastery({
        topic: 'Distributed Caching',
        subject: 'Computer Science Core',
        score: 62,
        level: 'Needs Practice',
        totalQuestions: 5,
        correctQuestions: 3,
        accuracy: 60,
        lastTestedAt: new Date(today.getTime() - 259200000).toISOString(),
        attemptsCount: 1,
        trend: [60],
        totalStudyMinutes: 60,
      });

      // Seed Spaced Review Item due today
      this.saveSpacedReview({
        id: 'review-sample-1',
        topic: 'Dynamic Programming',
        concept: '1D State Transitions & Memoization Arrays',
        subject: 'Computer Science Core',
        estimatedMinutes: 5,
        reviewCount: 1,
        intervalDays: 1,
        lastReviewedAt: new Date(today.getTime() - 86400000).toISOString().split('T')[0],
        nextReviewAt: today.toISOString().split('T')[0],
        dueStatus: 'due',
        priority: 'High',
        reason: 'Optimal substructure verification due for spaced consolidation.',
      });

      // Seed a sample mistake for mistake analysis drill
      this.saveMistake({
        id: 'mistake-sample-1',
        quizId: 'quiz-prev-dp',
        questionId: 'q-dp-fib',
        topic: 'Dynamic Programming',
        questionText: 'What is the auxiliary space complexity of bottom-up tabular Fibonacci without space optimization?',
        selectedAnswer: 'O(1)',
        correctAnswer: 'O(N)',
        explanation: 'A 1D table of size N stores all prior subproblems, consuming linear O(N) space unless only the last 2 states are retained.',
        mistakeCategory: 'Conceptual',
        confidence: 'High',
        timestamp: new Date(today.getTime() - 172800000).toISOString(),
        resolved: false,
      });

      // Seed initial practical study session
      this.logStudySession({
        topic: 'Dynamic Programming',
        subject: 'Computer Science Core',
        actualMinutes: 45,
        date: today.toISOString().split('T')[0],
        notes: 'Constructed recursive call trees and identified overlapping subproblems for Fibonacci and Coin Change.',
        confidenceRating: 'Medium',
      });

      // Seed initial structured course syllabus
      this.saveSyllabus({
        id: 'syllabus-cs-core',
        subject: 'Data Structures & Algorithms',
        targetExamName: 'Semester Finals / Tech Interview Exam',
        examDate: new Date(today.getTime() + 30 * 86400000).toISOString().split('T')[0],
        totalEstimatedHours: 42,
        createdAt: today.toISOString(),
        updatedAt: today.toISOString(),
        units: [
          {
            id: 'unit-1',
            unitNumber: 1,
            title: 'Linear Data Structures',
            topics: [
              {
                id: 'top-1',
                name: 'Arrays & Dynamic Sizing',
                subtopics: ['Prefix Sums', 'Sliding Window', 'Two Pointers'],
                importance: 'High',
                examRelevance: 5,
                estimatedHours: 6,
                dependencies: [],
              },
              {
                id: 'top-2',
                name: 'Linked Lists',
                subtopics: ['Singly Linked List', 'Doubly Linked List', 'Fast & Slow Pointers Cycle Detection'],
                importance: 'Medium',
                examRelevance: 4,
                estimatedHours: 5,
                dependencies: ['Arrays'],
              },
              {
                id: 'top-3',
                name: 'Stacks & Queues',
                subtopics: ['Monotonic Stack', 'Circular Queue', 'Min Stack Implementation'],
                importance: 'High',
                examRelevance: 4,
                estimatedHours: 4,
                dependencies: ['Arrays', 'Linked Lists'],
              },
            ],
          },
          {
            id: 'unit-2',
            unitNumber: 2,
            title: 'Hierarchical & Graph Structures',
            topics: [
              {
                id: 'top-4',
                name: 'Binary Trees & BSTs',
                subtopics: ['Inorder/Preorder/Postorder', 'Lowest Common Ancestor', 'BST Validations'],
                importance: 'High',
                examRelevance: 5,
                estimatedHours: 8,
                dependencies: ['Recursion'],
              },
              {
                id: 'top-5',
                name: 'Graph Traversal & Shortest Path',
                subtopics: ['BFS & DFS', 'Dijkstra Algorithm', 'Topological Sorting & Kahn Algorithm'],
                importance: 'High',
                examRelevance: 5,
                estimatedHours: 10,
                dependencies: ['Binary Trees', 'Queues'],
              },
            ],
          },
        ],
      });

      // Seed sample study material
      this.saveMaterial({
        id: 'mat-os-unit2',
        title: 'Operating Systems Unit 2: Process Scheduling & Synchronization',
        subject: 'Operating Systems',
        unitOrTopic: 'Unit 2: Process Management',
        sourceType: 'notes',
        content: `Operating Systems Unit 2: Process Scheduling & Synchronization
Process scheduling algorithms determine which process in the ready queue is allocated CPU time:
1. FCFS (First-Come, First-Served): Non-preemptive. Suffers from Convoy Effect where short jobs wait behind long jobs. Average waiting time is often high.
2. SJF (Shortest Job First): Provably optimal minimum average waiting time. Preemptive SJF is Shortest Remaining Time First (SRTF). Cannot easily know future CPU burst time.
3. Round Robin (RR): Preemptive using a time quantum q. If q is too large, degrades to FCFS. If q is too small, context switch overhead dominates.
4. Priority Scheduling: Each process has a priority. Low-priority processes may suffer from Starvation (indefinite blocking). Solution is Aging (gradually increasing priority of waiting processes).
Critical Section Problem requires: Mutual Exclusion, Progress, and Bounded Waiting.
Peterson's Solution achieves mutual exclusion for 2 processes using flag array and turn variable.`,
        summary: 'Comprehensive notes covering CPU burst scheduling algorithms (FCFS, SJF, RR, Priority) and Critical Section synchronization conditions (Mutual Exclusion, Progress, Bounded Waiting).',
        extractedConcepts: [
          {
            name: 'Convoy Effect',
            definition: 'When multiple short processes wait behind a single CPU-heavy process in non-preemptive FCFS scheduling.',
            syllabusTopic: 'Process Scheduling',
          },
          {
            name: 'Aging',
            definition: 'Technique of gradually increasing process priority over time to prevent starvation in priority scheduling.',
            syllabusTopic: 'Priority Scheduling',
          },
          {
            name: 'Critical Section Requirements',
            definition: 'The three mandatory conditions for concurrency solutions: Mutual Exclusion, Progress, and Bounded Waiting.',
            formula: 'Mutual Exclusion + Progress + Bounded Waiting',
            syllabusTopic: 'Process Synchronization',
          },
        ],
        revisionNotes: [
          'SJF gives provably minimal average waiting time.',
          'Small time quantum in Round Robin increases context-switch overhead.',
          'Aging is the primary antidote to starvation in priority queues.',
          'Critical section demands Mutual Exclusion, Progress, and Bounded Waiting.',
        ],
        suggestedSyllabusTopics: ['Process Scheduling', 'CPU Burst', 'Process Synchronization'],
        createdAt: today.toISOString(),
      });

      // Seed initial intelligent flashcards
      this.saveFlashcard({
        id: 'card-1',
        subject: 'Operating Systems',
        topic: 'Process Scheduling',
        front: 'What is the primary drawback of First-Come First-Served (FCFS) scheduling?',
        back: 'The Convoy Effect: short processes suffer long average waiting times behind CPU-intensive jobs.',
        hint: 'Think about vehicles stuck behind a slow truck on a single lane.',
        intervalDays: 1,
        repetitions: 1,
        easeFactor: 2.5,
        nextReviewDate: today.toISOString().split('T')[0],
        dueStatus: 'due',
        createdAt: today.toISOString(),
      });

      this.saveFlashcard({
        id: 'card-2',
        subject: 'Data Structures',
        topic: 'Trees & BSTs',
        front: 'What is the relationship between BST inorder traversal and key ordering?',
        back: 'An inorder traversal (Left -> Root -> Right) of a valid Binary Search Tree visits keys in strictly ascending sorted order.',
        hint: 'L-N-R visits all values strictly less before root, then greater.',
        intervalDays: 3,
        repetitions: 2,
        easeFactor: 2.6,
        nextReviewDate: new Date(today.getTime() + 86400000).toISOString().split('T')[0],
        dueStatus: 'upcoming',
        createdAt: today.toISOString(),
      });

      // Seed Past Year Question Paper (PYQ) analysis
      this.savePYQAnalysis({
        id: 'pyq-cs-2025',
        subject: 'Computer Science Core',
        examName: 'Midterm & Finals Past 5 Years',
        totalQuestionsAnalyzed: 45,
        analyzedAt: today.toISOString(),
        topicFrequencies: [
          {
            topic: 'Binary Trees & BSTs',
            count: 12,
            percentage: 27,
            priority: 'High',
            repeatedConcepts: ['BST Search Time', 'Inorder Successor', 'LCA'],
            averageMarks: 8,
          },
          {
            topic: 'Graph Traversal',
            count: 9,
            percentage: 20,
            priority: 'High',
            repeatedConcepts: ['Cycle Detection', 'Dijkstra Complexity', 'Topological Sort'],
            averageMarks: 10,
          },
          {
            topic: 'Process Scheduling',
            count: 8,
            percentage: 18,
            priority: 'High',
            repeatedConcepts: ['Round Robin Gantt Chart', 'Average Waiting Time', 'Starvation vs Deadlock'],
            averageMarks: 7,
          },
          {
            topic: 'Dynamic Programming',
            count: 6,
            percentage: 13,
            priority: 'Medium',
            repeatedConcepts: ['Memoization vs Tabulation', '0/1 Knapsack'],
            averageMarks: 12,
          },
          {
            topic: 'Linked Lists',
            count: 5,
            percentage: 11,
            priority: 'Low',
            repeatedConcepts: ['Reverse Linked List', 'Detect Loop'],
            averageMarks: 5,
          },
        ],
        highPriorityTopics: ['Binary Trees & BSTs', 'Graph Traversal', 'Process Scheduling'],
        yearTrends: [
          { year: '2024', topTopics: ['Graph Traversal', 'BSTs', 'Round Robin'] },
          { year: '2023', topTopics: ['BSTs', 'Dynamic Programming', 'Dijkstra'] },
        ],
      });

      // Seed initial notes if empty
      if (!getItem(STORAGE_KEYS.NOTES)) {
        setItem(STORAGE_KEYS.NOTES, JSON.stringify(SEED_NOTES));
      }

      // Seed initial user profile if empty
      if (!getItem(STORAGE_KEYS.USER_PROFILE)) {
        setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(DEFAULT_USER_PROFILE));
      }
    }
  },

  // --- Syllabus Intelligence ---
  getSyllabus(): SyllabusStructure | null {
    try {
      const data = getItem(STORAGE_KEYS.SYLLABUS);
      return data ? JSON.parse(data) : null;
    } catch (e) {
      return null;
    }
  },

  saveSyllabus(syllabus: SyllabusStructure): void {
    try {
      setItem(STORAGE_KEYS.SYLLABUS, JSON.stringify(syllabus));
      notifyChange();
    } catch (e) {
      console.error('Failed to save syllabus', e);
    }
  },

  // --- Study Materials ---
  getMaterials(): StudyMaterial[] {
    try {
      const data = getItem(STORAGE_KEYS.STUDY_MATERIALS);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  saveMaterial(material: StudyMaterial): void {
    try {
      const current = this.getMaterials();
      const idx = current.findIndex((m) => m.id === material.id);
      if (idx !== -1) {
        current[idx] = material;
      } else {
        current.unshift(material);
      }
      setItem(STORAGE_KEYS.STUDY_MATERIALS, JSON.stringify(current));
      notifyChange();
    } catch (e) {
      console.error('Failed to save study material', e);
    }
  },

  deleteMaterial(id: string): void {
    try {
      const current = this.getMaterials().filter((m) => m.id !== id);
      setItem(STORAGE_KEYS.STUDY_MATERIALS, JSON.stringify(current));
      notifyChange();
    } catch (e) {
      console.error('Failed to delete study material', e);
    }
  },

  // --- Intelligent Flashcards ---
  getFlashcards(): Flashcard[] {
    try {
      const data = getItem(STORAGE_KEYS.FLASHCARDS);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  saveFlashcard(card: Flashcard): void {
    try {
      const current = this.getFlashcards();
      const idx = current.findIndex((c) => c.id === card.id);
      if (idx !== -1) {
        current[idx] = card;
      } else {
        current.unshift(card);
      }
      setItem(STORAGE_KEYS.FLASHCARDS, JSON.stringify(current));
      notifyChange();
    } catch (e) {
      console.error('Failed to save flashcard', e);
    }
  },

  reviewFlashcard(cardId: string, rating: FlashcardRating): Flashcard | null {
    try {
      const current = this.getFlashcards();
      const idx = current.findIndex((c) => c.id === cardId);
      if (idx === -1) return null;

      const card = current[idx];
      const updatedTiming = FlashcardEngine.calculateNextReview(card, rating);
      const updatedCard: Flashcard = {
        ...card,
        ...updatedTiming,
        lastReviewedDate: new Date().toISOString().split('T')[0],
      };

      current[idx] = updatedCard;
      setItem(STORAGE_KEYS.FLASHCARDS, JSON.stringify(current));
      notifyChange();
      return updatedCard;
    } catch (e) {
      console.error('Failed to review flashcard', e);
      return null;
    }
  },

  deleteFlashcard(cardId: string): void {
    try {
      const current = this.getFlashcards().filter((c) => c.id !== cardId);
      setItem(STORAGE_KEYS.FLASHCARDS, JSON.stringify(current));
      notifyChange();
    } catch (e) {
      console.error('Failed to delete flashcard', e);
    }
  },

  // --- PYQ Analyses ---
  getPYQAnalyses(): PYQAnalysisResult[] {
    try {
      const data = getItem(STORAGE_KEYS.PYQ_ANALYSES);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  getLatestPYQAnalysis(): PYQAnalysisResult | null {
    const list = this.getPYQAnalyses();
    return list.length > 0 ? list[0] : null;
  },

  savePYQAnalysis(analysis: PYQAnalysisResult): void {
    try {
      const current = this.getPYQAnalyses();
      current.unshift(analysis);
      setItem(STORAGE_KEYS.PYQ_ANALYSES, JSON.stringify(current.slice(0, 20)));
      notifyChange();
    } catch (e) {
      console.error('Failed to save PYQ analysis', e);
    }
  },

  // --- Mock Exam Sessions ---
  getMockExams(): MockExamSession[] {
    try {
      const data = getItem(STORAGE_KEYS.MOCK_EXAMS);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  saveMockExam(session: MockExamSession): void {
    try {
      const current = this.getMockExams();
      const idx = current.findIndex((m) => m.id === session.id);
      if (idx !== -1) {
        current[idx] = session;
      } else {
        current.unshift(session);
      }
      setItem(STORAGE_KEYS.MOCK_EXAMS, JSON.stringify(current.slice(0, 30)));
      notifyChange();
    } catch (e) {
      console.error('Failed to save mock exam', e);
    }
  },

  // --- Contextual AI Tutor Chat ---
  getTutorMessages(): TutorMessage[] {
    try {
      const data = getItem(STORAGE_KEYS.TUTOR_CHAT);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  saveTutorMessage(msg: TutorMessage): void {
    try {
      const current = this.getTutorMessages();
      current.push(msg);
      setItem(STORAGE_KEYS.TUTOR_CHAT, JSON.stringify(current.slice(-50)));
      notifyChange();
    } catch (e) {
      console.error('Failed to save tutor message', e);
    }
  },

  clearTutorChat(): void {
    try {
      removeItem(STORAGE_KEYS.TUTOR_CHAT);
      notifyChange();
    } catch (e) {
      // ignore
    }
  },

  // --- Study Notes, Highlights, Saved Explanations & Bookmarks ---
  getNotes(): StudyNote[] {
    try {
      const data = getItem(STORAGE_KEYS.NOTES);
      const raw: StudyNote[] = data ? JSON.parse(data) : [];
      if (!Array.isArray(raw)) return [];
      return raw.map((note) => ({
        ...note,
        sourceType: note.sourceType || 'note',
        visibility: note.visibility || 'private',
        sharedWithUids: Array.isArray(note.sharedWithUids) ? note.sharedWithUids : [],
        tags: Array.isArray(note.tags) ? note.tags : [],
        isPinned: Boolean(note.isPinned),
        isFavorite: Boolean(note.isFavorite),
        isArchived: Boolean(note.isArchived),
      }));
    } catch (e) {
      return [];
    }
  },

  replaceNotes(notes: StudyNote[]): void {
    try {
      setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
      notifyChange();
    } catch (e) {
      console.error('Failed to replace study notes', e);
    }
  },

  saveNote(note: StudyNote): StudyNote {
    const now = new Date().toISOString();
    const normalized: StudyNote = {
      ...note,
      ownerId: note.ownerId || activeUserId || 'local',
      sourceType: note.sourceType || 'note',
      visibility: note.visibility || 'private',
      sharedWithUids: Array.isArray(note.sharedWithUids) ? note.sharedWithUids : [],
      tags: Array.isArray(note.tags) ? note.tags : [],
      isPinned: Boolean(note.isPinned),
      isFavorite: Boolean(note.isFavorite),
      isArchived: Boolean(note.isArchived),
      createdAt: note.createdAt || now,
      updatedAt: now,
    };
    try {
      const notes = this.getNotes();
      const existingIdx = notes.findIndex((n) => n.id === normalized.id);
      if (existingIdx !== -1) {
        notes[existingIdx] = normalized;
      } else {
        notes.unshift(normalized);
      }
      setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
      notifyChange();
    } catch (e) {
      console.error('Failed to save study note', e);
    }
    return normalized;
  },

  deleteNote(id: string): void {
    try {
      const notes = this.getNotes().filter((n) => n.id !== id);
      setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
      // Also clean up local highlights linked strictly to deleted note
      const highlights = this.getNoteHighlights().filter((h) => h.noteId !== id);
      setItem(STORAGE_KEYS.NOTE_HIGHLIGHTS, JSON.stringify(highlights));
      notifyChange();
    } catch (e) {
      console.error('Failed to delete note', e);
    }
  },

  togglePinNote(id: string): StudyNote | null {
    try {
      let updated: StudyNote | null = null;
      const notes = this.getNotes().map((n) => {
        if (n.id !== id) return n;
        updated = { ...n, isPinned: !n.isPinned, updatedAt: new Date().toISOString() };
        return updated;
      });
      setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
      notifyChange();
      return updated;
    } catch (e) {
      console.error('Failed to toggle pin on note', e);
      return null;
    }
  },

  toggleFavoriteNote(id: string): StudyNote | null {
    try {
      let updated: StudyNote | null = null;
      const notes = this.getNotes().map((n) => {
        if (n.id !== id) return n;
        updated = { ...n, isFavorite: !n.isFavorite, updatedAt: new Date().toISOString() };
        return updated;
      });
      setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
      notifyChange();
      return updated;
    } catch (e) {
      console.error('Failed to toggle favorite on note', e);
      return null;
    }
  },

  toggleArchiveNote(id: string, archived?: boolean): StudyNote | null {
    try {
      let updated: StudyNote | null = null;
      const notes = this.getNotes().map((n) => {
        if (n.id !== id) return n;
        const nextArchived = typeof archived === 'boolean' ? archived : !n.isArchived;
        updated = {
          ...n,
          isArchived: nextArchived,
          isPinned: nextArchived ? false : n.isPinned,
          updatedAt: new Date().toISOString(),
        };
        return updated;
      });
      setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
      notifyChange();
      return updated;
    } catch (e) {
      console.error('Failed to toggle archive on note', e);
      return null;
    }
  },

  duplicateNote(id: string): StudyNote | null {
    try {
      const original = this.getNotes().find((n) => n.id === id);
      if (!original) return null;
      const now = new Date().toISOString();
      const copy: StudyNote = {
        ...original,
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: `${original.title} (Copy)`,
        visibility: 'private',
        sharedWithUids: [],
        publishedAt: undefined,
        bookmarkCount: 0,
        helpfulCount: 0,
        notHelpfulCount: 0,
        isPinned: false,
        isArchived: false,
        lastOpenedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      return this.saveNote(copy);
    } catch (e) {
      console.error('Failed to duplicate note', e);
      return null;
    }
  },

  markNoteOpened(id: string): StudyNote | null {
    try {
      let updated: StudyNote | null = null;
      const now = new Date().toISOString();
      const notes = this.getNotes().map((n) => {
        if (n.id !== id) return n;
        updated = { ...n, lastOpenedAt: now };
        return updated;
      });
      if (updated) {
        setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
        notifyChange();
      }
      return updated;
    } catch {
      return null;
    }
  },

  updateNotePdfPage(
    id: string,
    pageNumber: number,
    pageCount?: number,
    isScanned?: boolean
  ): StudyNote | null {
    try {
      let updated: StudyNote | null = null;
      const now = new Date().toISOString();
      const notes = this.getNotes().map((n) => {
        if (n.id !== id || !n.pdfMetadata) return n;
        updated = {
          ...n,
          lastOpenedAt: now,
          pdfMetadata: {
            ...n.pdfMetadata,
            lastReadPage: Math.max(1, pageNumber),
            ...(typeof pageCount === 'number' && pageCount > 0 ? { pageCount } : {}),
            ...(typeof isScanned === 'boolean' ? { isScanned } : {}),
          },
        };
        return updated;
      });
      if (updated) {
        setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
        notifyChange();
      }
      return updated;
    } catch {
      return null;
    }
  },

  getNoteHighlights(noteId?: string): NoteHighlight[] {
    try {
      const data = getItem(STORAGE_KEYS.NOTE_HIGHLIGHTS);
      const list: NoteHighlight[] = data ? JSON.parse(data) : [];
      if (!Array.isArray(list)) return [];
      return noteId ? list.filter((h) => h.noteId === noteId) : list;
    } catch {
      return [];
    }
  },

  replaceNoteHighlights(highlights: NoteHighlight[]): void {
    try {
      setItem(STORAGE_KEYS.NOTE_HIGHLIGHTS, JSON.stringify(highlights));
      notifyChange();
    } catch (e) {
      console.error('Failed to replace note highlights', e);
    }
  },

  saveNoteHighlight(highlight: NoteHighlight): NoteHighlight {
    const now = new Date().toISOString();
    const normalized: NoteHighlight = {
      ...highlight,
      userId: highlight.userId || activeUserId || 'local',
      createdAt: highlight.createdAt || now,
      updatedAt: now,
    };
    try {
      const list = this.getNoteHighlights();
      const idx = list.findIndex((h) => h.id === normalized.id);
      if (idx !== -1) {
        list[idx] = normalized;
      } else {
        list.unshift(normalized);
      }
      setItem(STORAGE_KEYS.NOTE_HIGHLIGHTS, JSON.stringify(list));
      notifyChange();
    } catch (e) {
      console.error('Failed to save highlight', e);
    }
    return normalized;
  },

  deleteNoteHighlight(highlightId: string): void {
    try {
      const next = this.getNoteHighlights().filter((h) => h.id !== highlightId);
      setItem(STORAGE_KEYS.NOTE_HIGHLIGHTS, JSON.stringify(next));
      notifyChange();
    } catch (e) {
      console.error('Failed to delete highlight', e);
    }
  },

  getSavedExplanations(noteId?: string): SavedExplanation[] {
    try {
      const data = getItem(STORAGE_KEYS.SAVED_EXPLANATIONS);
      const list: SavedExplanation[] = data ? JSON.parse(data) : [];
      if (!Array.isArray(list)) return [];
      const sorted = [...list].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      return noteId ? sorted.filter((e) => e.noteId === noteId) : sorted;
    } catch {
      return [];
    }
  },

  replaceSavedExplanations(items: SavedExplanation[]): void {
    try {
      setItem(STORAGE_KEYS.SAVED_EXPLANATIONS, JSON.stringify(items));
      notifyChange();
    } catch (e) {
      console.error('Failed to replace saved explanations', e);
    }
  },

  saveSavedExplanation(item: SavedExplanation): SavedExplanation {
    const now = new Date().toISOString();
    const normalized: SavedExplanation = {
      ...item,
      userId: item.userId || activeUserId || 'local',
      createdAt: item.createdAt || now,
      updatedAt: now,
    };
    try {
      const list = this.getSavedExplanations();
      const idx = list.findIndex((x) => x.id === normalized.id);
      if (idx !== -1) {
        list[idx] = normalized;
      } else {
        list.unshift(normalized);
      }
      setItem(STORAGE_KEYS.SAVED_EXPLANATIONS, JSON.stringify(list));
      notifyChange();
    } catch (e) {
      console.error('Failed to save explanation', e);
    }
    return normalized;
  },

  deleteSavedExplanation(id: string): void {
    try {
      const next = this.getSavedExplanations().filter((x) => x.id !== id);
      setItem(STORAGE_KEYS.SAVED_EXPLANATIONS, JSON.stringify(next));
      notifyChange();
    } catch (e) {
      console.error('Failed to delete saved explanation', e);
    }
  },

  getNoteBookmarks(): string[] {
    try {
      const data = getItem(STORAGE_KEYS.NOTE_BOOKMARKS);
      const parsed = data ? JSON.parse(data) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  setNoteBookmarks(noteIds: string[]): void {
    try {
      const unique = Array.from(new Set(noteIds.filter(Boolean)));
      setItem(STORAGE_KEYS.NOTE_BOOKMARKS, JSON.stringify(unique));
      notifyChange();
    } catch {
      // ignore
    }
  },

  toggleNoteBookmarkLocal(noteId: string): boolean {
    const current = new Set(this.getNoteBookmarks());
    let nextState = false;
    if (current.has(noteId)) {
      current.delete(noteId);
      nextState = false;
    } else {
      current.add(noteId);
      nextState = true;
    }
    this.setNoteBookmarks(Array.from(current));
    return nextState;
  },

  // --- Student Profile ---
  getUserProfile(): UserProfile {
    try {
      const data = getItem(STORAGE_KEYS.USER_PROFILE);
      const avatar = getItem(STORAGE_KEYS.PROFILE_AVATAR);
      if (data) {
        const parsed = JSON.parse(data) as Partial<UserProfile>;
        const merged: UserProfile = {
          ...DEFAULT_USER_PROFILE,
          ...parsed,
        };
        if (avatar && !merged.avatarRemoved) {
          merged.avatarUrl = avatar;
        }
        return merged;
      }
      return {
        ...DEFAULT_USER_PROFILE,
        ...(avatar ? { avatarUrl: avatar } : {}),
      };
    } catch (e) {
      return DEFAULT_USER_PROFILE;
    }
  },

  saveUserProfile(profile: Partial<UserProfile>): UserProfile {
    try {
      const current = this.getUserProfile();
      const definedPatch: Partial<UserProfile> = {};
      (Object.keys(profile) as (keyof UserProfile)[]).forEach((key) => {
        if (profile[key] !== undefined) {
          (definedPatch as Record<string, unknown>)[key] = profile[key];
        }
      });
      const updated: UserProfile = { ...current, ...definedPatch };
      setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(updated));
      notifyChange();
      return updated;
    } catch (e) {
      console.error('Failed to save user profile', e);
      return DEFAULT_USER_PROFILE;
    }
  },

  getProfileAvatar(): string | null {
    try {
      return getItem(STORAGE_KEYS.PROFILE_AVATAR);
    } catch {
      return null;
    }
  },

  saveProfileAvatar(dataUrl: string): void {
    try {
      setItem(STORAGE_KEYS.PROFILE_AVATAR, dataUrl);
      const current = this.getUserProfile();
      const updated: UserProfile = {
        ...current,
        avatarUrl: dataUrl,
        avatarRemoved: false,
      };
      setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(updated));
      notifyChange();
    } catch (e) {
      console.error('Failed to save profile avatar', e);
      throw new Error('Could not store profile picture in browser storage.');
    }
  },

  removeProfileAvatar(): void {
    try {
      removeItem(STORAGE_KEYS.PROFILE_AVATAR);
      const current = this.getUserProfile();
      const updated: UserProfile = {
        ...current,
        avatarUrl: undefined,
        avatarRemoved: true,
      };
      setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(updated));
      notifyChange();
    } catch (e) {
      console.error('Failed to remove profile avatar', e);
    }
  },

  clearAllData(): void {
    Object.values(STORAGE_KEYS).forEach((k) => removeItem(k));
    notifyChange();
  },

  exportDataJson(): string {
    const backup: Record<string, any> = {};
    Object.entries(STORAGE_KEYS).forEach(([name, key]) => {
      try {
        const item = getItem(key);
        if (item) backup[name] = JSON.parse(item);
      } catch (e) {
        // ignore
      }
    });
    return JSON.stringify(backup, null, 2);
  },

  importDataJson(jsonString: string): boolean {
    try {
      const data = JSON.parse(jsonString);
      if (data.ACTIVE_PLAN) setItem(STORAGE_KEYS.ACTIVE_PLAN, JSON.stringify(data.ACTIVE_PLAN));
      if (data.SAVED_PLANS) setItem(STORAGE_KEYS.SAVED_PLANS, JSON.stringify(data.SAVED_PLANS));
      if (data.QUIZ_HISTORY) setItem(STORAGE_KEYS.QUIZ_HISTORY, JSON.stringify(data.QUIZ_HISTORY));
      if (data.PREFERENCES) setItem(STORAGE_KEYS.PREFERENCES, JSON.stringify(data.PREFERENCES));
      if (data.PROGRESS) setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(data.PROGRESS));
      if (data.TOPIC_MASTERY) setItem(STORAGE_KEYS.TOPIC_MASTERY, JSON.stringify(data.TOPIC_MASTERY));
      if (data.MISTAKES) setItem(STORAGE_KEYS.MISTAKES, JSON.stringify(data.MISTAKES));
      if (data.SPACED_REVIEWS) setItem(STORAGE_KEYS.SPACED_REVIEWS, JSON.stringify(data.SPACED_REVIEWS));
      if (data.STUDY_SESSIONS) setItem(STORAGE_KEYS.STUDY_SESSIONS, JSON.stringify(data.STUDY_SESSIONS));
      if (data.SUBJECTS) setItem(STORAGE_KEYS.SUBJECTS, JSON.stringify(data.SUBJECTS));
      if (data.DAILY_TASKS) setItem(STORAGE_KEYS.DAILY_TASKS, JSON.stringify(data.DAILY_TASKS));
      if (data.SYLLABUS) setItem(STORAGE_KEYS.SYLLABUS, JSON.stringify(data.SYLLABUS));
      if (data.STUDY_MATERIALS) setItem(STORAGE_KEYS.STUDY_MATERIALS, JSON.stringify(data.STUDY_MATERIALS));
      if (data.FLASHCARDS) setItem(STORAGE_KEYS.FLASHCARDS, JSON.stringify(data.FLASHCARDS));
      if (data.PYQ_ANALYSES) setItem(STORAGE_KEYS.PYQ_ANALYSES, JSON.stringify(data.PYQ_ANALYSES));
      if (data.MOCK_EXAMS) setItem(STORAGE_KEYS.MOCK_EXAMS, JSON.stringify(data.MOCK_EXAMS));
      if (data.TUTOR_CHAT) setItem(STORAGE_KEYS.TUTOR_CHAT, JSON.stringify(data.TUTOR_CHAT));
      if (data.NOTES) setItem(STORAGE_KEYS.NOTES, JSON.stringify(data.NOTES));
      if (data.NOTE_HIGHLIGHTS) setItem(STORAGE_KEYS.NOTE_HIGHLIGHTS, JSON.stringify(data.NOTE_HIGHLIGHTS));
      if (data.SAVED_EXPLANATIONS) setItem(STORAGE_KEYS.SAVED_EXPLANATIONS, JSON.stringify(data.SAVED_EXPLANATIONS));
      if (data.NOTE_BOOKMARKS) setItem(STORAGE_KEYS.NOTE_BOOKMARKS, JSON.stringify(data.NOTE_BOOKMARKS));
      if (data.USER_PROFILE) setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(data.USER_PROFILE));
      if (typeof data.PROFILE_AVATAR === 'string') setItem(STORAGE_KEYS.PROFILE_AVATAR, data.PROFILE_AVATAR);
      this.recalculateProgress();
      notifyChange();
      return true;
    } catch (e) {
      console.error('Failed to import backup JSON', e);
      return false;
    }
  },
};
