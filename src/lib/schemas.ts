import { z } from 'zod';

export const StudyLevelSchema = z.enum(['Beginner', 'Intermediate', 'Advanced']);
export const TaskPrioritySchema = z.enum(['High', 'Medium', 'Low']);
export const TaskStatusSchema = z.enum(['pending', 'completed', 'missed']);

export const StudyTaskSchema = z.object({
  id: z.string().default(() => Math.random().toString(36).substring(2, 9)),
  date: z.string(),
  day: z.string(),
  topic: z.string(),
  subtopic: z.string(),
  durationMinutes: z.number().min(10).max(480),
  priority: TaskPrioritySchema,
  difficulty: StudyLevelSchema,
  learningObjective: z.string(),
  revisionTask: z.string(),
  practiceRecommendation: z.string(),
  status: TaskStatusSchema.default('pending'),
  notes: z.string().optional(),
  completedAt: z.string().optional(),
  missedReason: z.string().optional(),
});

export const StudyPlanOutputSchema = z.object({
  tasks: z.array(StudyTaskSchema),
  totalDays: z.number(),
  totalStudyHours: z.number(),
  assumptions: z.array(z.string()),
});

export const StepByStepSchema = z.object({
  stepNumber: z.number(),
  title: z.string(),
  description: z.string(),
});

export const CommonMistakeSchema = z.object({
  mistake: z.string(),
  whyItHappens: z.string(),
  howToAvoid: z.string(),
});

export const PracticeQuestionSchema = z.object({
  question: z.string(),
  hint: z.string(),
  answer: z.string(),
});

export const TopicExplanationSchema = z.object({
  simpleExplanation: z.string(),
  realWorldAnalogy: z.string(),
  stepByStepExplanation: z.array(StepByStepSchema),
  example: z.object({
    title: z.string(),
    codeOrFormula: z.string().optional().default(''),
    explanation: z.string(),
  }),
  commonMistakes: z.array(CommonMistakeSchema),
  quickRevisionNotes: z.array(z.string()),
  practiceQuestions: z.array(PracticeQuestionSchema),
});

export const QuizQuestionSchema = z.object({
  id: z.string().default(() => Math.random().toString(36).substring(2, 9)),
  question: z.string(),
  options: z.array(z.string()).length(4),
  correctAnswer: z.string(),
  explanation: z.string(),
});

export const QuizOutputSchema = z.object({
  questions: z.array(QuizQuestionSchema),
});

export const AdaptedPlanResponseSchema = z.object({
  updatedTasks: z.array(StudyTaskSchema),
  redistributionSummary: z.string(),
  priorityOrder: z.array(z.string()),
  encouragementMessage: z.string(),
});

export const ConfidenceLevelSchema = z.enum(['Low', 'Medium', 'High']);

export const MistakeCategorySchema = z.enum([
  'Conceptual',
  'Calculation',
  'Syntax',
  'Misreading',
  'Recall',
  'Careless',
]);

export const MistakeExplanationSchema = z.object({
  whatWasMisunderstood: z.string(),
  whySelectedWasWrong: z.string(),
  whyCorrectWorks: z.string(),
  simpleExample: z.string(),
  keyTakeaway: z.string(),
  followUpQuestion: z.object({
    question: z.string(),
    options: z.array(z.string()).length(4),
    correctAnswer: z.string(),
    explanation: z.string(),
  }).optional(),
});

export const ParsedSyllabusTopicSchema = z.object({
  name: z.string(),
  subtopics: z.array(z.string()).default([]),
  estimatedHours: z.number().min(0.5).max(100).default(3),
  difficulty: StudyLevelSchema.default('Intermediate'),
  keyObjectives: z.array(z.string()).optional().default([]),
});

export const ParsedSyllabusSchema = z.object({
  subject: z.string(),
  targetExamName: z.string().optional().default('Final Exam'),
  topics: z.array(ParsedSyllabusTopicSchema).min(1),
  totalEstimatedHours: z.number().min(1),
});

export const NoteAIAssistOutputSchema = z.object({
  fromDocument: z.string().min(1),
  aiExplanation: z.string().min(1),
  keyTakeaways: z.array(z.string()).default([]),
  practiceQuestions: z
    .array(
      z.object({
        question: z.string(),
        hint: z.string(),
        answer: z.string(),
      })
    )
    .optional(),
  suggestedFollowUps: z.array(z.string()).optional().default([]),
  groundingNote: z.string().optional().default('AI-generated explanation based on your selected passage.'),
});

export const NoteStudyPackOutputSchema = z.object({
  summary: z.string().optional(),
  keyDefinitions: z
    .array(
      z.object({
        term: z.string(),
        definition: z.string(),
      })
    )
    .optional(),
  revisionChecklist: z.array(z.string()).optional(),
  flashcards: z
    .array(
      z.object({
        front: z.string(),
        back: z.string(),
        hint: z.string().optional(),
      })
    )
    .optional(),
  practiceQuestions: z
    .array(
      z.object({
        question: z.string(),
        hint: z.string(),
        answer: z.string(),
      })
    )
    .optional(),
});

