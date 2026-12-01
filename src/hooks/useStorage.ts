import { useState, useEffect, useCallback } from 'react';
import { StorageService } from '../services/storage/storageService';
import { auth } from '../services/firebase/firebase';
import { PdfLocalCache } from '../utils/pdfLocalCache';
import { FirestoreService } from '../services/firebase/firestoreService';
import { ApiClient } from '../services/api/apiClient';
import {
  StudyPlan,
  UserPreferences,
  StudyProgress,
  QuizResult,
  TopicMastery,
  QuestionMistake,
  SpacedReviewItem,
  StudySessionRecord,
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
} from '../types';

export function useStorage() {
  const [activePlan, setActivePlanState] = useState<StudyPlan | null>(() => StorageService.getActivePlan());
  const [savedPlans, setSavedPlansState] = useState<StudyPlan[]>(() => StorageService.getSavedPlans());
  const [preferences, setPreferencesState] = useState<UserPreferences>(() => StorageService.getPreferences());
  const [progress, setProgressState] = useState<StudyProgress>(() => StorageService.getProgress());
  const [quizHistory, setQuizHistoryState] = useState<QuizResult[]>(() => StorageService.getQuizHistory());
  const [masteries, setMasteriesState] = useState<Record<string, TopicMastery>>(() => StorageService.getMasteries());
  const [mistakes, setMistakesState] = useState<QuestionMistake[]>(() => StorageService.getMistakes());
  const [spacedReviews, setSpacedReviewsState] = useState<SpacedReviewItem[]>(() => StorageService.getSpacedReviews());
  const [studySessions, setStudySessionsState] = useState<StudySessionRecord[]>(() => StorageService.getStudySessions());
  const [subjects, setSubjectsState] = useState<StudySubject[]>(() => StorageService.getSubjects());
  const [dailyTasks, setDailyTasksState] = useState<DailyTask[]>(() => StorageService.getDailyTasks());
  const [activeTimerState, setActiveTimerStateValue] = useState<ActiveTimerState | null>(() =>
    StorageService.getActiveTimerState()
  );
  const [syllabus, setSyllabusState] = useState<SyllabusStructure | null>(() => StorageService.getSyllabus());
  const [materials, setMaterialsState] = useState<StudyMaterial[]>(() => StorageService.getMaterials());
  const [flashcards, setFlashcardsState] = useState<Flashcard[]>(() => StorageService.getFlashcards());
  const [pyqAnalyses, setPyqAnalysesState] = useState<PYQAnalysisResult[]>(() => StorageService.getPYQAnalyses());
  const [mockExams, setMockExamsState] = useState<MockExamSession[]>(() => StorageService.getMockExams());
  const [tutorMessages, setTutorMessagesState] = useState<TutorMessage[]>(() => StorageService.getTutorMessages());
  const [notes, setNotesState] = useState<StudyNote[]>(() => StorageService.getNotes());
  const [noteHighlights, setNoteHighlightsState] = useState<NoteHighlight[]>(() => StorageService.getNoteHighlights());
  const [savedExplanations, setSavedExplanationsState] = useState<SavedExplanation[]>(() =>
    StorageService.getSavedExplanations()
  );
  const [noteBookmarks, setNoteBookmarksState] = useState<string[]>(() => StorageService.getNoteBookmarks());
  const [userProfile, setUserProfileState] = useState<UserProfile>(() => StorageService.getUserProfile());

  const syncFromStorage = useCallback(() => {
    setActivePlanState(StorageService.getActivePlan());
    setSavedPlansState(StorageService.getSavedPlans());
    setPreferencesState(StorageService.getPreferences());
    setProgressState(StorageService.getProgress());
    setQuizHistoryState(StorageService.getQuizHistory());
    setMasteriesState(StorageService.getMasteries());
    setMistakesState(StorageService.getMistakes());
    setSpacedReviewsState(StorageService.getSpacedReviews());
    setStudySessionsState(StorageService.getStudySessions());
    setSubjectsState(StorageService.getSubjects());
    setDailyTasksState(StorageService.getDailyTasks());
    setActiveTimerStateValue(StorageService.getActiveTimerState());
    setSyllabusState(StorageService.getSyllabus());
    setMaterialsState(StorageService.getMaterials());
    setFlashcardsState(StorageService.getFlashcards());
    setPyqAnalysesState(StorageService.getPYQAnalyses());
    setMockExamsState(StorageService.getMockExams());
    setTutorMessagesState(StorageService.getTutorMessages());
    setNotesState(StorageService.getNotes());
    setNoteHighlightsState(StorageService.getNoteHighlights());
    setSavedExplanationsState(StorageService.getSavedExplanations());
    setNoteBookmarksState(StorageService.getNoteBookmarks());
    setUserProfileState(StorageService.getUserProfile());
  }, []);

  useEffect(() => {
    syncFromStorage();

    const handleStorageChange = () => {
      syncFromStorage();
    };

    window.addEventListener('studymate_storage_change', handleStorageChange);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('studymate_storage_change', handleStorageChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [syncFromStorage]);

  const setActivePlan = useCallback((plan: StudyPlan) => {
    StorageService.setActivePlan(plan);
    const uid = auth?.currentUser?.uid;
    if (uid) {
      FirestoreService.saveStudyPlan(uid, plan).catch(() => {});
    }
  }, []);

  const addTaskToActivePlan = useCallback(
    (taskInput: {
      topic: string;
      subtopic?: string;
      date?: string;
      durationMinutes?: number;
      priority?: 'High' | 'Medium' | 'Low';
      learningObjective?: string;
      subjectName?: string;
    }) => {
      const updatedPlan = StorageService.addTaskToActivePlan(taskInput);
      const uid = auth?.currentUser?.uid;
      if (uid && updatedPlan) {
        FirestoreService.saveStudyPlan(uid, updatedPlan).catch(() => {});
      }
      return updatedPlan;
    },
    []
  );

  const updateTaskStatus = useCallback((taskId: string, status: 'pending' | 'completed' | 'missed', reason?: string) => {
    const updated = StorageService.updateTaskStatus(taskId, status, reason);
    const uid = auth?.currentUser?.uid;
    if (uid && updated) {
      FirestoreService.saveStudyPlan(uid, updated).catch(() => {});
    }
    return updated;
  }, []);

  const updateTaskNotes = useCallback((taskId: string, notes: string) => {
    const updated = StorageService.updateTaskNotes(taskId, notes);
    const uid = auth?.currentUser?.uid;
    if (uid && updated) {
      FirestoreService.saveStudyPlan(uid, updated).catch(() => {});
    }
    return updated;
  }, []);

  const saveQuizResult = useCallback((result: QuizResult) => {
    StorageService.saveQuizResult(result);
  }, []);

  const updatePreferences = useCallback((prefs: Partial<UserPreferences>) => {
    return StorageService.setPreferences(prefs);
  }, []);

  const deletePlan = useCallback((id: string) => {
    StorageService.deletePlan(id);
    const uid = auth?.currentUser?.uid;
    if (uid) {
      FirestoreService.deleteStudyPlan(uid, id).catch(() => {});
    }
  }, []);

  const resolveMistake = useCallback((id: string) => {
    StorageService.resolveMistake(id);
  }, []);

  const completeSpacedReview = useCallback((id: string, quality?: 'poor' | 'fair' | 'good') => {
    StorageService.completeSpacedReview(id, quality);
  }, []);

  const logStudySession = useCallback((session: Omit<StudySessionRecord, 'id' | 'completedAt'>) => {
    const saved = StorageService.logStudySession(session);
    const uid = auth?.currentUser?.uid;
    if (uid && saved) {
      FirestoreService.saveStudySession(uid, saved).catch(() => {});
    }
    return saved;
  }, []);

  const saveSubject = useCallback(
    (input: {
      id?: string;
      name: string;
      colorToken?: StudySubject['colorToken'];
      icon?: string;
      dailyGoalMinutes?: number;
      weeklyGoalMinutes?: number;
      courseOrSemester?: string;
      archived?: boolean;
    }) => {
      const saved = StorageService.saveSubject(input);
      const uid = auth?.currentUser?.uid;
      if (uid && saved) {
        const updatedProfile = StorageService.getUserProfile();
        FirestoreService.saveSubject(uid, saved).catch(() => {});
        FirestoreService.saveUserProfile(uid, { subjects: updatedProfile.subjects }).catch(() => {});
      }
      return saved;
    },
    []
  );

  const archiveSubject = useCallback((subjectId: string, archived: boolean = true) => {
    const updated = StorageService.archiveSubject(subjectId, archived);
    const uid = auth?.currentUser?.uid;
    if (uid && updated) {
      const updatedProfile = StorageService.getUserProfile();
      FirestoreService.saveSubject(uid, updated).catch(() => {});
      FirestoreService.saveUserProfile(uid, { subjects: updatedProfile.subjects }).catch(() => {});
    }
    return updated;
  }, []);

  const createDailyTask = useCallback(
    (input: {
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
    }) => {
      const created = StorageService.createDailyTask(input);
      const uid = auth?.currentUser?.uid;
      if (uid && created) {
        FirestoreService.saveDailyTask(uid, created).catch(() => {});
        const ensured = StorageService.getSubjects().find((s) => s.id === created.subjectId);
        if (ensured) {
          FirestoreService.saveSubject(uid, ensured).catch(() => {});
        }
      }
      return created;
    },
    []
  );

  const updateDailyTask = useCallback(
    (taskId: string, patch: Partial<Omit<DailyTask, 'id' | 'createdAt'>>) => {
      const updated = StorageService.updateDailyTask(taskId, patch);
      const uid = auth?.currentUser?.uid;
      if (uid && updated) {
        FirestoreService.saveDailyTask(uid, updated).catch(() => {});
      }
      return updated;
    },
    []
  );

  const deleteDailyTask = useCallback((taskId: string) => {
    StorageService.deleteDailyTask(taskId);
    const uid = auth?.currentUser?.uid;
    if (uid) {
      FirestoreService.deleteDailyTask(uid, taskId).catch(() => {});
    }
  }, []);

  const importTasksFromStudyPlan = useCallback((plan: StudyPlan, taskIds?: string[]) => {
    const res = StorageService.importTasksFromStudyPlan(plan, taskIds);
    const uid = auth?.currentUser?.uid;
    if (uid && res.added.length > 0) {
      Promise.all(
        res.added.map((t) => FirestoreService.saveDailyTask(uid, t).catch(() => {}))
      ).catch(() => {});
    }
    return res;
  }, []);

  const saveActiveTimerState = useCallback((state: ActiveTimerState | null) => {
    StorageService.saveActiveTimerState(state);
  }, []);

  const saveSyllabus = useCallback((syl: SyllabusStructure) => {
    StorageService.saveSyllabus(syl);
  }, []);

  const saveMaterial = useCallback((mat: StudyMaterial) => {
    StorageService.saveMaterial(mat);
  }, []);

  const deleteMaterial = useCallback((id: string) => {
    StorageService.deleteMaterial(id);
  }, []);

  const saveFlashcard = useCallback((card: Flashcard) => {
    StorageService.saveFlashcard(card);
  }, []);

  const reviewFlashcard = useCallback((cardId: string, rating: FlashcardRating) => {
    return StorageService.reviewFlashcard(cardId, rating);
  }, []);

  const deleteFlashcard = useCallback((cardId: string) => {
    StorageService.deleteFlashcard(cardId);
  }, []);

  const savePYQAnalysis = useCallback((res: PYQAnalysisResult) => {
    StorageService.savePYQAnalysis(res);
  }, []);

  const saveMockExam = useCallback((session: MockExamSession) => {
    StorageService.saveMockExam(session);
  }, []);

  const saveTutorMessage = useCallback((msg: TutorMessage) => {
    StorageService.saveTutorMessage(msg);
  }, []);

  const clearTutorChat = useCallback(() => {
    StorageService.clearTutorChat();
  }, []);

  const saveNote = useCallback((note: StudyNote) => {
    const uid = auth?.currentUser?.uid;
    const profile = StorageService.getUserProfile();
    const displayName =
      profile.preferredName ||
      profile.name ||
      auth?.currentUser?.displayName ||
      auth?.currentUser?.email?.split('@')[0] ||
      'Student';
    const enriched: StudyNote = {
      ...note,
      ownerId: note.ownerId || uid || 'local',
      ownerDisplayName: note.ownerDisplayName || displayName,
    };
    const saved = StorageService.saveNote(enriched);
    if (uid) {
      FirestoreService.saveNote(uid, saved).catch(() => {});
      ApiClient.upsertWorkspaceNote(saved).catch(() => {});
    }
    return saved;
  }, []);

  const deleteNote = useCallback((id: string) => {
    const target = StorageService.getNotes().find((n) => n.id === id);
    StorageService.deleteNote(id);
    const uid = auth?.currentUser?.uid;
    if (target?.pdfMetadata?.fileId) {
      PdfLocalCache.deletePdfBytes(target.pdfMetadata.fileId).catch(() => {});
    }
    if (uid) {
      FirestoreService.deleteNote(uid, id).catch(() => {});
      ApiClient.deleteWorkspaceNote(id).catch(() => {});
      if (target?.pdfMetadata?.storageMode === 'server' && target.pdfMetadata.fileId) {
        ApiClient.deleteStoredPdf(target.pdfMetadata.fileId).catch(() => {});
      }
    }
  }, []);

  const syncSingleNoteRemote = useCallback((updated: StudyNote | null) => {
    const uid = auth?.currentUser?.uid;
    if (uid && updated) {
      FirestoreService.saveNote(uid, updated).catch(() => {});
      ApiClient.upsertWorkspaceNote(updated).catch(() => {});
    }
  }, []);

  const togglePinNote = useCallback(
    (id: string) => {
      const updated = StorageService.togglePinNote(id);
      syncSingleNoteRemote(updated);
      return updated;
    },
    [syncSingleNoteRemote]
  );

  const toggleFavoriteNote = useCallback(
    (id: string) => {
      const updated = StorageService.toggleFavoriteNote(id);
      syncSingleNoteRemote(updated);
      return updated;
    },
    [syncSingleNoteRemote]
  );

  const toggleArchiveNote = useCallback(
    (id: string, archived?: boolean) => {
      const updated = StorageService.toggleArchiveNote(id, archived);
      syncSingleNoteRemote(updated);
      return updated;
    },
    [syncSingleNoteRemote]
  );

  const duplicateNote = useCallback(
    (id: string) => {
      const copy = StorageService.duplicateNote(id);
      syncSingleNoteRemote(copy);
      return copy;
    },
    [syncSingleNoteRemote]
  );

  const markNoteOpened = useCallback(
    (id: string) => {
      const updated = StorageService.markNoteOpened(id);
      syncSingleNoteRemote(updated);
      return updated;
    },
    [syncSingleNoteRemote]
  );

  const updateNotePdfPage = useCallback(
    (id: string, pageNumber: number, pageCount?: number, isScanned?: boolean) => {
      const updated = StorageService.updateNotePdfPage(id, pageNumber, pageCount, isScanned);
      syncSingleNoteRemote(updated);
      return updated;
    },
    [syncSingleNoteRemote]
  );

  const saveNoteHighlight = useCallback((highlight: NoteHighlight) => {
    const uid = auth?.currentUser?.uid;
    const saved = StorageService.saveNoteHighlight({
      ...highlight,
      userId: highlight.userId || uid || 'local',
    });
    if (uid) {
      FirestoreService.saveNoteHighlight(uid, saved).catch(() => {});
      ApiClient.upsertWorkspaceHighlight(saved).catch(() => {});
    }
    return saved;
  }, []);

  const deleteNoteHighlight = useCallback((highlightId: string) => {
    StorageService.deleteNoteHighlight(highlightId);
    const uid = auth?.currentUser?.uid;
    if (uid) {
      FirestoreService.deleteNoteHighlight(uid, highlightId).catch(() => {});
      ApiClient.deleteWorkspaceHighlight(highlightId).catch(() => {});
    }
  }, []);

  const saveSavedExplanation = useCallback((item: SavedExplanation) => {
    const uid = auth?.currentUser?.uid;
    const saved = StorageService.saveSavedExplanation({
      ...item,
      userId: item.userId || uid || 'local',
    });
    if (uid) {
      FirestoreService.saveExplanation(uid, saved).catch(() => {});
      ApiClient.upsertWorkspaceSavedExplanation(saved).catch(() => {});
    }
    return saved;
  }, []);

  const deleteSavedExplanation = useCallback((id: string) => {
    StorageService.deleteSavedExplanation(id);
    const uid = auth?.currentUser?.uid;
    if (uid) {
      FirestoreService.deleteSavedExplanation(uid, id).catch(() => {});
      ApiClient.deleteWorkspaceSavedExplanation(id).catch(() => {});
    }
  }, []);

  const setNoteBookmarks = useCallback((ids: string[]) => {
    StorageService.setNoteBookmarks(ids);
  }, []);

  const toggleNoteBookmarkLocal = useCallback((noteId: string) => {
    return StorageService.toggleNoteBookmarkLocal(noteId);
  }, []);

  const saveUserProfile = useCallback((profile: Partial<UserProfile>) => {
    const updated = StorageService.saveUserProfile(profile);
    const uid = auth?.currentUser?.uid;
    if (uid) {
      FirestoreService.saveUserProfile(uid, profile).catch(() => {});
    }
    return updated;
  }, []);

  return {
    activePlan,
    savedPlans,
    preferences,
    progress,
    quizHistory,
    masteries,
    mistakes,
    spacedReviews,
    studySessions,
    subjects,
    dailyTasks,
    activeTimerState,
    syllabus,
    materials,
    flashcards,
    pyqAnalyses,
    latestPYQAnalysis: pyqAnalyses[0] || null,
    mockExams,
    tutorMessages,
    notes,
    noteHighlights,
    savedExplanations,
    noteBookmarks,
    userProfile,
    setActivePlan,
    addTaskToActivePlan,
    updateTaskStatus,
    updateTaskNotes,
    saveQuizResult,
    updatePreferences,
    deletePlan,
    resolveMistake,
    completeSpacedReview,
    logStudySession,
    saveSubject,
    archiveSubject,
    createDailyTask,
    updateDailyTask,
    deleteDailyTask,
    importTasksFromStudyPlan,
    saveActiveTimerState,
    saveSyllabus,
    saveMaterial,
    deleteMaterial,
    saveFlashcard,
    reviewFlashcard,
    deleteFlashcard,
    savePYQAnalysis,
    saveMockExam,
    saveTutorMessage,
    clearTutorChat,
    saveNote,
    deleteNote,
    togglePinNote,
    toggleFavoriteNote,
    toggleArchiveNote,
    duplicateNote,
    markNoteOpened,
    updateNotePdfPage,
    saveNoteHighlight,
    deleteNoteHighlight,
    saveSavedExplanation,
    deleteSavedExplanation,
    setNoteBookmarks,
    toggleNoteBookmarkLocal,
    saveUserProfile,
    exportDataJson: StorageService.exportDataJson,
    importDataJson: StorageService.importDataJson,
    refresh: syncFromStorage,
  };
}
