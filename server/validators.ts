import {
  StudyPlanRequest,
  ExplainRequest,
  QuizRequest,
  QuizAnswerRequest,
  QuizSubmitRequest,
  AdaptPlanRequest,
  ExplainMistakeRequest,
  ParseSyllabusRequest,
  StudyLevel,
  MistakeCategory,
  ConfidenceLevel,
  NoteAIAssistRequest,
  NoteAIAction,
  NoteStudyPackMode,
  NoteReportReason,
  NoteVisibility,
} from '../src/types/index.js';

export interface ValidationResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export const VALID_LEVELS: StudyLevel[] = ['Beginner', 'Intermediate', 'Advanced'];
const VALID_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function normalizeStudyLevel(level: any): StudyLevel | null {
  if (typeof level !== 'string') return null;
  const clean = level.trim().toLowerCase();
  if (clean === 'beginner' || clean === 'intermediate' || clean === 'advanced') {
    return (clean.charAt(0).toUpperCase() + clean.slice(1)) as StudyLevel;
  }
  if (
    clean.includes('advance') ||
    clean.includes('senior') ||
    clean.includes('postgrad') ||
    clean.includes('master') ||
    clean.includes('phd')
  ) {
    return 'Advanced';
  }
  if (
    clean.includes('begin') ||
    clean.includes('freshman') ||
    clean.includes('middle') ||
    clean.includes('intro')
  ) {
    return 'Beginner';
  }
  if (
    clean.includes('intermediate') ||
    clean.includes('junior') ||
    clean.includes('sophomore') ||
    clean.includes('medium')
  ) {
    return 'Intermediate';
  }
  return null;
}

export function validateStudyPlanInput(body: any): ValidationResult<StudyPlanRequest> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }

  const { subject, topics, examDate, dailyHours, level, weakTopics, preferredDays, learningGoal, timetable } = body;

  if (typeof subject !== 'string' || subject.trim().length === 0) {
    return { success: false, error: 'Subject is required and must be a non-empty string.' };
  }
  if (subject.trim().length > 150) {
    return { success: false, error: 'Subject must not exceed 150 characters.' };
  }

  if (typeof examDate !== 'string' || examDate.trim().length === 0) {
    return { success: false, error: 'Target exam date is required.' };
  }
  const parsedDate = new Date(examDate);
  if (isNaN(parsedDate.getTime())) {
    return { success: false, error: 'Target exam date must be a valid calendar date format (YYYY-MM-DD).' };
  }

  const parsedHours = Number(dailyHours);
  if (isNaN(parsedHours) || parsedHours < 0.5 || parsedHours > 16) {
    return { success: false, error: 'Daily study hours must be a number between 0.5 and 16 hours.' };
  }

  let parsedLevel: StudyLevel = 'Intermediate';
  if (level) {
    const normalized = normalizeStudyLevel(level);
    if (!normalized) {
      return { success: false, error: 'Study level must be one of: Beginner, Intermediate, Advanced.' };
    }
    parsedLevel = normalized;
  }

  let parsedTopics: string[] = [];
  if (Array.isArray(topics)) {
    parsedTopics = topics.map(t => String(t).trim()).filter(Boolean);
  } else if (typeof topics === 'string' && topics.trim().length > 0) {
    parsedTopics = topics.split(',').map(t => t.trim()).filter(Boolean);
  }

  if (parsedTopics.length === 0) {
    return { success: false, error: 'At least one syllabus topic is required to build a study schedule.' };
  }
  if (parsedTopics.length > 50) {
    return { success: false, error: 'Maximum 50 topics allowed per schedule generation request.' };
  }

  let parsedWeak: string[] = [];
  if (Array.isArray(weakTopics)) {
    parsedWeak = weakTopics.map(w => String(w).trim()).filter(Boolean);
  } else if (typeof weakTopics === 'string' && weakTopics.trim().length > 0) {
    parsedWeak = weakTopics.split(',').map(w => w.trim()).filter(Boolean);
  }

  let parsedDays: string[] = [...VALID_DAYS];
  if (Array.isArray(preferredDays) && preferredDays.length > 0) {
    const validPreferred = preferredDays.filter(d => VALID_DAYS.includes(d));
    if (validPreferred.length > 0) {
      parsedDays = validPreferred;
    }
  }

  const parsedGoal = typeof learningGoal === 'string' && learningGoal.trim()
    ? learningGoal.trim().slice(0, 300)
    : undefined;
  const parsedTimetable = typeof timetable === 'string' && timetable.trim()
    ? timetable.trim().slice(0, 1000)
    : undefined;

  return {
    success: true,
    data: {
      subject: subject.trim(),
      topics: parsedTopics,
      examDate: examDate.trim(),
      dailyHours: parsedHours,
      level: parsedLevel,
      weakTopics: parsedWeak,
      preferredDays: parsedDays,
      ...(parsedGoal ? { learningGoal: parsedGoal } : {}),
      ...(parsedTimetable ? { timetable: parsedTimetable } : {}),
    },
  };
}

export function validateExplainInput(body: any): ValidationResult<ExplainRequest> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }

  const { topic, level, subjectContext } = body;

  if (typeof topic !== 'string' || topic.trim().length === 0) {
    return { success: false, error: 'Topic is required and must be a non-empty string.' };
  }
  if (topic.trim().length > 200) {
    return { success: false, error: 'Topic must not exceed 200 characters.' };
  }

  let parsedLevel: StudyLevel = 'Intermediate';
  if (level) {
    const normalized = normalizeStudyLevel(level);
    if (!normalized) {
      return { success: false, error: 'Study level must be one of: Beginner, Intermediate, Advanced.' };
    }
    parsedLevel = normalized;
  }

  let parsedContext: string | undefined = undefined;
  if (subjectContext) {
    if (typeof subjectContext !== 'string') {
      return { success: false, error: 'Subject context must be a string if provided.' };
    }
    parsedContext = subjectContext.trim().substring(0, 150);
  }

  return {
    success: true,
    data: {
      topic: topic.trim(),
      level: parsedLevel,
      subjectContext: parsedContext,
    },
  };
}

export function validateQuizInput(body: any): ValidationResult<QuizRequest> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }

  const { subject, topic, difficulty, questionCount } = body;

  if (typeof topic !== 'string' || topic.trim().length === 0) {
    return { success: false, error: 'Topic is required for quiz generation.' };
  }
  if (topic.trim().length > 200) {
    return { success: false, error: 'Topic must not exceed 200 characters.' };
  }

  let parsedDiff: StudyLevel = 'Intermediate';
  if (difficulty) {
    const normalized = normalizeStudyLevel(difficulty);
    if (!normalized) {
      return { success: false, error: 'Difficulty must be one of: Beginner, Intermediate, Advanced.' };
    }
    parsedDiff = normalized;
  }

  let count = 4;
  if (questionCount !== undefined) {
    const num = Number(questionCount);
    if (isNaN(num) || num < 3 || num > 10) {
      return { success: false, error: 'Question count must be an integer between 3 and 10.' };
    }
    count = Math.floor(num);
  }

  return {
    success: true,
    data: {
      subject: typeof subject === 'string' && subject.trim() ? subject.trim().substring(0, 150) : 'General Studies',
      topic: topic.trim(),
      difficulty: parsedDiff,
      questionCount: count,
    },
  };
}

export function validateQuizAnswerInput(body: any): ValidationResult<QuizAnswerRequest> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }

  const { quizId, questionId, selectedAnswer, sessionToken } = body;

  if (typeof quizId !== 'string' || quizId.trim().length === 0) {
    return { success: false, error: 'Quiz ID is required and must be a valid string.' };
  }

  if (typeof questionId !== 'string' || questionId.trim().length === 0) {
    return { success: false, error: 'Question ID is required and must be a valid string.' };
  }

  if (typeof selectedAnswer !== 'string' || selectedAnswer.trim().length === 0) {
    return { success: false, error: 'Selected answer is required.' };
  }

  return {
    success: true,
    data: {
      quizId: quizId.trim(),
      questionId: questionId.trim(),
      selectedAnswer: selectedAnswer.trim(),
      sessionToken: typeof sessionToken === 'string' && sessionToken.trim().length > 0 ? sessionToken.trim() : undefined,
    },
  };
}

export function validateQuizSubmitInput(body: any): ValidationResult<QuizSubmitRequest> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }

  const { quizId, userAnswers, confidenceMap, sessionToken } = body;

  if (typeof quizId !== 'string' || quizId.trim().length === 0) {
    return { success: false, error: 'Quiz ID is required and must be a valid string.' };
  }

  if (!userAnswers || typeof userAnswers !== 'object' || Array.isArray(userAnswers)) {
    return { success: false, error: 'User answers must be an object mapping question IDs to selected options.' };
  }

  // Ensure userAnswers values are strings
  const sanitizedAnswers: { [key: string]: string } = {};
  for (const [qId, ans] of Object.entries(userAnswers)) {
    if (typeof ans === 'string') {
      sanitizedAnswers[qId] = ans.trim();
    }
  }

  let sanitizedConfidence: { [key: string]: ConfidenceLevel } | undefined = undefined;
  if (confidenceMap && typeof confidenceMap === 'object' && !Array.isArray(confidenceMap)) {
    sanitizedConfidence = {};
    const validConf: ConfidenceLevel[] = ['Low', 'Medium', 'High'];
    for (const [qId, conf] of Object.entries(confidenceMap)) {
      if (typeof conf === 'string' && validConf.includes(conf as ConfidenceLevel)) {
        sanitizedConfidence[qId] = conf as ConfidenceLevel;
      }
    }
  }

  return {
    success: true,
    data: {
      quizId: quizId.trim(),
      userAnswers: sanitizedAnswers,
      confidenceMap: sanitizedConfidence,
      sessionToken: typeof sessionToken === 'string' && sessionToken.trim().length > 0 ? sessionToken.trim() : undefined,
    },
  };
}

export function validateAdaptPlanInput(body: any): ValidationResult<AdaptPlanRequest> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }

  const { planId, currentPlan, missedTaskId, missedReason, extraTimeAvailableMinutes } = body;

  if (!currentPlan || typeof currentPlan !== 'object' || !Array.isArray(currentPlan.tasks)) {
    return { success: false, error: 'Current study plan with tasks array is required for adaptive rescheduling.' };
  }

  if (typeof missedTaskId !== 'string' || missedTaskId.trim().length === 0) {
    return { success: false, error: 'Missed task ID is required.' };
  }

  const taskExists = currentPlan.tasks.some((t: any) => t && t.id === missedTaskId);
  if (!taskExists) {
    return { success: false, error: 'The specified missedTaskId was not found in the current study plan.' };
  }

  let extraMins = 0;
  if (extraTimeAvailableMinutes !== undefined) {
    const num = Number(extraTimeAvailableMinutes);
    if (!isNaN(num) && num >= 0 && num <= 600) {
      extraMins = Math.floor(num);
    }
  }

  return {
    success: true,
    data: {
      planId: String(planId || currentPlan.id || 'plan-default'),
      currentPlan,
      missedTaskId: missedTaskId.trim(),
      missedReason: typeof missedReason === 'string' ? missedReason.trim().substring(0, 300) : 'Schedule conflict',
      extraTimeAvailableMinutes: extraMins,
    },
  };
}

export function validateExplainMistakeInput(body: any): ValidationResult<ExplainMistakeRequest> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }

  const { topic, question, selectedAnswer, correctAnswer, difficulty, confidence, mistakeCategory } = body;

  if (typeof topic !== 'string' || topic.trim().length === 0) {
    return { success: false, error: 'Topic is required for mistake diagnosis.' };
  }
  if (typeof question !== 'string' || question.trim().length === 0) {
    return { success: false, error: 'Question text is required.' };
  }
  if (typeof selectedAnswer !== 'string' || selectedAnswer.trim().length === 0) {
    return { success: false, error: 'Student selected answer is required.' };
  }
  if (typeof correctAnswer !== 'string' || correctAnswer.trim().length === 0) {
    return { success: false, error: 'Correct answer is required.' };
  }

  const validDiff: StudyLevel[] = ['Beginner', 'Intermediate', 'Advanced'];
  const validConf: ConfidenceLevel[] = ['Low', 'Medium', 'High'];
  const validCat: MistakeCategory[] = [
    'Conceptual',
    'Calculation',
    'Syntax',
    'Misreading',
    'Recall',
    'Careless',
  ];

  return {
    success: true,
    data: {
      topic: topic.trim().substring(0, 200),
      question: question.trim().substring(0, 500),
      selectedAnswer: selectedAnswer.trim().substring(0, 300),
      correctAnswer: correctAnswer.trim().substring(0, 300),
      difficulty: difficulty && validDiff.includes(difficulty) ? difficulty : 'Intermediate',
      confidence: confidence && validConf.includes(confidence) ? confidence : undefined,
      mistakeCategory: mistakeCategory && validCat.includes(mistakeCategory) ? mistakeCategory : 'Conceptual',
    },
  };
}

export function validateParseSyllabusInput(body: any): ValidationResult<ParseSyllabusRequest> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }

  const { rawText, targetExamName } = body;

  if (typeof rawText !== 'string' || rawText.trim().length < 5) {
    return { success: false, error: 'Syllabus text is required (minimum 5 characters).' };
  }
  if (rawText.trim().length > 10000) {
    return { success: false, error: 'Syllabus text exceeds maximum length of 10,000 characters.' };
  }

  return {
    success: true,
    data: {
      rawText: rawText.trim(),
      targetExamName: typeof targetExamName === 'string' ? targetExamName.trim().substring(0, 150) : undefined,
    },
  };
}

const VALID_NOTE_AI_ACTIONS: NoteAIAction[] = [
  'explain',
  'hinglish',
  'example',
  'summarize',
  'simplify',
  'practice_questions',
  'follow_up',
];

export function validateNoteAIAssistInput(body: any): ValidationResult<NoteAIAssistRequest> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }

  const {
    action,
    selectedText,
    surroundingContext,
    noteTitle,
    subject,
    sourceType,
    pageNumber,
    followUpQuestion,
    history,
  } = body;

  const cleanAction: NoteAIAction = VALID_NOTE_AI_ACTIONS.includes(action) ? action : 'explain';

  if (typeof selectedText !== 'string' || selectedText.trim().length < 2) {
    return { success: false, error: 'Please highlight at least a few characters of text to ask AI.' };
  }
  if (selectedText.trim().length > 4000) {
    return { success: false, error: 'Selected passage is too long (maximum 4,000 characters).' };
  }

  if (cleanAction === 'follow_up' && (typeof followUpQuestion !== 'string' || !followUpQuestion.trim())) {
    return { success: false, error: 'Please enter a follow-up question.' };
  }

  const sanitizedHistory: { role: 'user' | 'assistant'; content: string }[] = Array.isArray(history)
    ? history
        .slice(-8)
        .filter(
          (m) =>
            m &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string' &&
            m.content.trim().length > 0
        )
        .map((m) => ({
          role: m.role,
          content: m.content.trim().slice(0, 1200),
        }))
    : [];

  return {
    success: true,
    data: {
      action: cleanAction,
      selectedText: selectedText.trim(),
      surroundingContext:
        typeof surroundingContext === 'string' && surroundingContext.trim()
          ? surroundingContext.trim().slice(0, 2000)
          : undefined,
      noteTitle: typeof noteTitle === 'string' && noteTitle.trim() ? noteTitle.trim().slice(0, 200) : 'Study Note',
      subject: typeof subject === 'string' && subject.trim() ? subject.trim().slice(0, 120) : 'General Studies',
      sourceType: sourceType === 'pdf' ? 'pdf' : 'note',
      pageNumber:
        typeof pageNumber === 'number' && Number.isFinite(pageNumber) && pageNumber >= 1
          ? Math.floor(pageNumber)
          : undefined,
      followUpQuestion:
        typeof followUpQuestion === 'string' && followUpQuestion.trim()
          ? followUpQuestion.trim().slice(0, 1000)
          : undefined,
      history: sanitizedHistory,
    },
  };
}

const VALID_STUDY_PACK_MODES: NoteStudyPackMode[] = [
  'summary',
  'flashcards',
  'practice_questions',
  'key_definitions',
  'revision_checklist',
];

export function validateNoteStudyPackInput(body: any): ValidationResult<{
  mode: NoteStudyPackMode;
  title: string;
  subject: string;
  content: string;
}> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }
  const { mode, title, subject, content } = body;
  if (!VALID_STUDY_PACK_MODES.includes(mode)) {
    return { success: false, error: 'Unsupported study tool mode requested.' };
  }
  if (typeof content !== 'string' || content.trim().length < 20) {
    return { success: false, error: 'Note or document needs at least 20 characters of text before generating study tools.' };
  }
  return {
    success: true,
    data: {
      mode,
      title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 200) : 'Study Note',
      subject: typeof subject === 'string' && subject.trim() ? subject.trim().slice(0, 120) : 'General Studies',
      content: content.trim().slice(0, 12000),
    },
  };
}

export function validateNoteSharingInput(body: any): ValidationResult<{
  visibility: NoteVisibility;
  addRecipientUid?: string;
  addRecipientEmail?: string;
  removeRecipientUid?: string;
  copyrightConfirmed?: boolean;
}> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }
  const { visibility, addRecipientUid, addRecipientEmail, removeRecipientUid, copyrightConfirmed } = body;
  if (visibility !== 'private' && visibility !== 'shared' && visibility !== 'public') {
    return { success: false, error: 'Visibility must be private, shared, or public.' };
  }
  return {
    success: true,
    data: {
      visibility,
      addRecipientUid: typeof addRecipientUid === 'string' && addRecipientUid.trim() ? addRecipientUid.trim() : undefined,
      addRecipientEmail:
        typeof addRecipientEmail === 'string' && addRecipientEmail.trim()
          ? addRecipientEmail.trim().toLowerCase()
          : undefined,
      removeRecipientUid:
        typeof removeRecipientUid === 'string' && removeRecipientUid.trim()
          ? removeRecipientUid.trim()
          : undefined,
      copyrightConfirmed: Boolean(copyrightConfirmed),
    },
  };
}

const VALID_REPORT_REASONS: NoteReportReason[] = [
  'inaccurate',
  'copyright',
  'spam',
  'inappropriate',
  'other',
];

export function validateNoteReportInput(body: any): ValidationResult<{
  reason: NoteReportReason;
  details?: string;
}> {
  if (!body || typeof body !== 'object') {
    return { success: false, error: 'Request body must be a valid JSON object.' };
  }
  const { reason, details } = body;
  if (!VALID_REPORT_REASONS.includes(reason)) {
    return { success: false, error: 'Please select a valid report reason.' };
  }
  return {
    success: true,
    data: {
      reason,
      details: typeof details === 'string' && details.trim() ? details.trim().slice(0, 600) : undefined,
    },
  };
}

