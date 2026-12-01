import { StudyPlan, StudySubject, SubjectColorToken, UserProfile } from '../../types';

const PALETTE_ROTATION: SubjectColorToken[] = ['teal', 'sky', 'amber', 'lime', 'indigo', 'rose'];

export const SUBJECT_COLOR_CLASSES: Record<
  SubjectColorToken,
  { dot: string; badge: string; bar: string; ring: string; hex: string }
> = {
  teal: {
    dot: 'bg-teal-600 dark:bg-teal-400',
    badge: 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-800/60',
    bar: 'bg-teal-600 dark:bg-teal-400',
    ring: 'stroke-teal-600 dark:stroke-teal-400',
    hex: '#0D9488',
  },
  sky: {
    dot: 'bg-sky-600 dark:bg-sky-400',
    badge: 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800/60',
    bar: 'bg-sky-600 dark:bg-sky-400',
    ring: 'stroke-sky-600 dark:stroke-sky-400',
    hex: '#0284C7',
  },
  amber: {
    dot: 'bg-amber-500 dark:bg-amber-400',
    badge: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
    bar: 'bg-amber-500 dark:bg-amber-400',
    ring: 'stroke-amber-500 dark:stroke-amber-400',
    hex: '#D97706',
  },
  lime: {
    dot: 'bg-lime-600 dark:bg-lime-400',
    badge: 'bg-lime-50 dark:bg-lime-950/50 text-lime-800 dark:text-lime-300 border-lime-200 dark:border-lime-800/60',
    bar: 'bg-lime-600 dark:bg-lime-400',
    ring: 'stroke-lime-600 dark:stroke-lime-400',
    hex: '#65A30D',
  },
  indigo: {
    dot: 'bg-indigo-600 dark:bg-indigo-400',
    badge: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60',
    bar: 'bg-indigo-600 dark:bg-indigo-400',
    ring: 'stroke-indigo-600 dark:stroke-indigo-400',
    hex: '#4F46E5',
  },
  rose: {
    dot: 'bg-rose-600 dark:bg-rose-400',
    badge: 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/60',
    bar: 'bg-rose-600 dark:bg-rose-400',
    ring: 'stroke-rose-600 dark:stroke-rose-400',
    hex: '#E11D48',
  },
  slate: {
    dot: 'bg-slate-500 dark:bg-slate-400',
    badge: 'bg-[#EFECE3] dark:bg-[#16263D] text-slate-700 dark:text-slate-300 border-[#E5E1D6] dark:border-[#1E2F47]',
    bar: 'bg-slate-500 dark:bg-slate-400',
    ring: 'stroke-slate-500 dark:stroke-slate-400',
    hex: '#64748B',
  },
};

export function createDeterministicSubjectId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `subj-${slug || 'general'}`;
}

export function pickSubjectColor(index: number): SubjectColorToken {
  return PALETTE_ROTATION[Math.abs(index) % PALETTE_ROTATION.length];
}

/**
 * Reconciles structured StudySubject records with existing UserProfile.subjects strings
 * and StudyPlan subjects so there is one canonical subject registry.
 */
export function reconcileSubjectsWithProfileAndPlans(params: {
  existingSubjects: StudySubject[];
  userProfile: UserProfile;
  savedPlans: StudyPlan[];
  userId?: string;
}): StudySubject[] {
  const { existingSubjects, userProfile, savedPlans, userId } = params;
  const byId = new Map<string, StudySubject>();
  const byLowerName = new Map<string, StudySubject>();

  existingSubjects.forEach((subj) => {
    if (!subj || !subj.name?.trim()) return;
    const normalized: StudySubject = {
      ...subj,
      id: subj.id || createDeterministicSubjectId(subj.name),
      name: subj.name.trim(),
      colorToken: subj.colorToken || 'teal',
      archived: Boolean(subj.archived),
    };
    byId.set(normalized.id, normalized);
    byLowerName.set(normalized.name.toLowerCase(), normalized);
  });

  const nowIso = new Date().toISOString();
  const candidateNames = [
    ...(Array.isArray(userProfile.subjects) ? userProfile.subjects : []),
    ...savedPlans.map((p) => p.subject).filter(Boolean),
  ];

  let nextIdx = existingSubjects.length;
  candidateNames.forEach((rawName) => {
    const cleanName = typeof rawName === 'string' ? rawName.trim() : '';
    if (!cleanName) return;
    if (byLowerName.has(cleanName.toLowerCase())) return;

    const baseId = createDeterministicSubjectId(cleanName);
    const id = byId.has(baseId) ? `${baseId}-${nextIdx + 1}` : baseId;
    const created: StudySubject = {
      id,
      userId,
      name: cleanName,
      colorToken: pickSubjectColor(nextIdx++),
      courseOrSemester: userProfile.currentSemester || userProfile.branch || undefined,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    byId.set(id, created);
    byLowerName.set(cleanName.toLowerCase(), created);
  });

  return Array.from(byId.values());
}

/**
 * Extracts active non-archived subject names to keep UserProfile.subjects synchronized.
 */
export function extractActiveSubjectNames(subjects: StudySubject[]): string[] {
  return subjects
    .filter((s) => !s.archived && s.name.trim())
    .map((s) => s.name.trim());
}
