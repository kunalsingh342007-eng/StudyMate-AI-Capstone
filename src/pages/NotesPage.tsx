import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FileText,
  Plus,
  Search,
  Upload,
  Globe,
  Users,
  Bookmark,
  BookmarkCheck,
  Clock,
  Sparkles,
  Pin,
  Star,
  Archive,
  ThumbsUp,
  ThumbsDown,
  Flag,
  Trash2,
  ArrowUpRight,
  BookOpen,
  FileSpreadsheet,
  SlidersHorizontal,
  FolderOpen,
  X,
} from 'lucide-react';
import { useStorage } from '../hooks/useStorage';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiClient } from '../services/api/apiClient';
import { FirestoreService } from '../services/firebase/firestoreService';
import {
  StudyNote,
  NoteHighlight,
  NoteHighlightColor,
  NoteAIAction,
  NoteAIAssistResponse,
  NoteAIChatMessage,
  SavedExplanation,
  Flashcard,
} from '../types';
import { PageHeader, StudioPanel, EmptyState, Badge } from '../components/ui/Common';
import { RichNoteEditor } from '../components/notes/RichNoteEditor';
import { PdfStudyViewer } from '../components/notes/PdfStudyViewer';
import { SelectionToolbar, TextSelectionContext } from '../components/notes/SelectionToolbar';
import { NoteAIAssistPanel } from '../components/notes/NoteAIAssistPanel';
import { NoteStudyToolsModal } from '../components/notes/NoteStudyToolsModal';
import { NoteSharePublishModal } from '../components/notes/NoteSharePublishModal';
import { UploadPdfModal } from '../components/notes/UploadPdfModal';
import { DiscoverMaterialsModal } from '../components/notes/DiscoverMaterialsModal';
import { GoogleDriveImportModal } from '../components/notes/GoogleDriveImportModal';
import { ReportNoteModal } from '../components/notes/ReportNoteModal';
import { HighlightsSidebar } from '../components/notes/HighlightsSidebar';
import { parseMarkdownDocument, extractSurroundingContext } from '../utils/noteTextUtils';

type WorkspaceTab = 'my' | 'shared' | 'public' | 'saved_explanations' | 'recent';
type SortMode = 'updated' | 'opened' | 'title' | 'helpful';

export const NotesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { currentUser, userProfile: authProfile } = useAuth();
  const {
    notes,
    noteHighlights,
    savedExplanations,
    noteBookmarks,
    subjects: canonicalSubjects,
    activePlan,
    userProfile,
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
    toggleNoteBookmarkLocal,
    saveFlashcard,
  } = useStorage();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('my');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('All');
  const [selectedTag, setSelectedTag] = useState('All');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'note' | 'pdf'>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('updated');
  const [publicAuthorFilter, setPublicAuthorFilter] = useState('');

  const [sharedNotes, setSharedNotes] = useState<StudyNote[]>([]);
  const [publicNotes, setPublicNotes] = useState<StudyNote[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [redeemedNote, setRedeemedNote] = useState<StudyNote | null>(null);
  const [activeShareToken, setActiveShareToken] = useState<string | undefined>(undefined);
  const [userVotes, setUserVotes] = useState<Record<string, 'helpful' | 'not_helpful'>>({});

  const [activeNote, setActiveNote] = useState<StudyNote | null>(() => notes[0] || null);

  // Modals
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showDiscoverModal, setShowDiscoverModal] = useState(false);
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [studyToolsContent, setStudyToolsContent] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<StudyNote | null>(null);

  // Selection Toolbar + AI Passage Assistant State
  const [selectionCtx, setSelectionCtx] = useState<TextSelectionContext | null>(null);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiPanelSelection, setAiPanelSelection] = useState<TextSelectionContext | null>(null);
  const [aiAction, setAiAction] = useState<NoteAIAction>('explain');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResponse, setAiResponse] = useState<NoteAIAssistResponse | null>(null);
  const [aiHistory, setAiHistory] = useState<NoteAIChatMessage[]>([]);
  const [savedExplanationIdForPanel, setSavedExplanationIdForPanel] = useState<string | null>(null);

  const currentUid = currentUser?.uid || 'local';

  // Available subjects list synced with student's canonical subjects
  const availableSubjects = useMemo(() => {
    const names = [
      ...canonicalSubjects.filter((s) => !s.archived).map((s) => s.name),
      ...(userProfile.subjects || []),
      ...(activePlan?.subject ? [activePlan.subject] : []),
      ...notes.map((n) => n.subject),
    ].filter((s) => Boolean(s && s.trim()));
    return Array.from(new Set(names));
  }, [canonicalSubjects, userProfile.subjects, activePlan?.subject, notes]);

  // Redeem shareToken query param if present (/notes?shareToken=...)
  useEffect(() => {
    const token = searchParams.get('shareToken');
    if (!token || !currentUser) return;
    let cancelled = false;
    ApiClient.redeemShareLink(token)
      .then((res) => {
        if (cancelled || !res?.note) return;
        setRedeemedNote(res.note);
        setActiveShareToken(token);
        setActiveTab('shared');
        setActiveNote(res.note);
        showToast(`Opened shared material "${res.note.title}" (view-only)`, 'success');
        const next = new URLSearchParams(searchParams);
        next.delete('shareToken');
        setSearchParams(next, { replace: true });
      })
      .catch((err) => {
        if (!cancelled) {
          showToast(
            err instanceof Error ? err.message : 'This share link is invalid, expired, or revoked.',
            'error'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [searchParams, currentUser, setSearchParams, showToast]);

  // Load Shared With Me + Public Library from backend & Firestore
  const loadSharedAndPublic = useCallback(async () => {
    if (!currentUser) return;
    setLoadingRemote(true);
    try {
      const [wsShared, fsShared, wsPublic, fsPublic] = await Promise.all([
        ApiClient.getSharedWorkspaceNotes().catch(() => [] as StudyNote[]),
        FirestoreService.getSharedWithMeNotes(currentUser.uid).catch(() => [] as StudyNote[]),
        ApiClient.getPublicLibraryNotes().catch(() => [] as StudyNote[]),
        FirestoreService.getPublicLibraryNotes().catch(() => [] as StudyNote[]),
      ]);

      const sharedMap = new Map<string, StudyNote>();
      [...fsShared, ...wsShared].forEach((n) => {
        if (n.ownerId !== currentUser.uid) sharedMap.set(n.id, n);
      });
      if (redeemedNote) sharedMap.set(redeemedNote.id, redeemedNote);
      setSharedNotes(Array.from(sharedMap.values()));

      const publicMap = new Map<string, StudyNote>();
      [...fsPublic, ...wsPublic].forEach((n) => {
        if (n.visibility === 'public' && !n.isArchived) publicMap.set(n.id, n);
      });
      setPublicNotes(Array.from(publicMap.values()));
    } finally {
      setLoadingRemote(false);
    }
  }, [currentUser, redeemedNote]);

  useEffect(() => {
    if (activeTab === 'shared' || activeTab === 'public') {
      loadSharedAndPublic();
    }
  }, [activeTab, loadSharedAndPublic]);

  // Keep activeNote aligned with local note updates
  useEffect(() => {
    if (!activeNote) {
      if (activeTab === 'my' && notes.length > 0) {
        setActiveNote(notes[0]);
      }
      return;
    }
    const latestLocal = notes.find((n) => n.id === activeNote.id);
    if (latestLocal && latestLocal !== activeNote) {
      setActiveNote(latestLocal);
    }
  }, [notes, activeNote, activeTab]);

  // Dismiss selection popover when clicking empty background
  useEffect(() => {
    const clearIfCollapsed = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setSelectionCtx(null);
      }
    };
    document.addEventListener('mousedown', clearIfCollapsed);
    return () => document.removeEventListener('mousedown', clearIfCollapsed);
  }, []);

  const isOwnedNote = (note: StudyNote | null): boolean => {
    if (!note) return false;
    if (!currentUser) return !note.ownerId || note.ownerId === 'local';
    return !note.ownerId || note.ownerId === 'local' || note.ownerId === currentUser.uid;
  };

  const activeNoteIsReadOnly = activeNote
    ? !isOwnedNote(activeNote) || activeTab === 'public' || activeTab === 'shared'
    : false;

  const currentListSource = useMemo(() => {
    if (activeTab === 'shared') return sharedNotes;
    if (activeTab === 'public') return publicNotes;
    if (activeTab === 'recent') {
      const combined = new Map<string, StudyNote>();
      [...notes, ...sharedNotes, ...publicNotes].forEach((n) => {
        if (n.lastOpenedAt) combined.set(n.id, n);
      });
      return Array.from(combined.values()).sort((a, b) =>
        (b.lastOpenedAt || '').localeCompare(a.lastOpenedAt || '')
      );
    }
    return notes;
  }, [activeTab, notes, sharedNotes, publicNotes]);

  const filterSubjects = useMemo(
    () => ['All', ...Array.from(new Set(currentListSource.map((n) => n.subject).filter(Boolean)))],
    [currentListSource]
  );

  const filterTags = useMemo(() => {
    const all = currentListSource.flatMap((n) => n.tags || []);
    return ['All', ...Array.from(new Set(all))];
  }, [currentListSource]);

  const displayedNotes = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const authorQ = publicAuthorFilter.toLowerCase().trim();
    const filtered = currentListSource.filter((note) => {
      if (activeTab === 'my') {
        if (showArchived ? !note.isArchived : Boolean(note.isArchived)) return false;
        if (onlyFavorites && !note.isFavorite) return false;
      }
      if (selectedSubject !== 'All' && note.subject !== selectedSubject) return false;
      if (selectedTag !== 'All' && !(note.tags || []).includes(selectedTag)) return false;
      const isPdf = (note.sourceType || 'note').startsWith('pdf');
      if (sourceFilter === 'note' && isPdf) return false;
      if (sourceFilter === 'pdf' && !isPdf) return false;
      if (
        activeTab === 'public' &&
        authorQ &&
        !(note.ownerDisplayName || '').toLowerCase().includes(authorQ)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        (note.description || '').toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q) ||
        note.subject.toLowerCase().includes(q) ||
        (note.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });

    if (activeTab === 'recent') return filtered;

    return [...filtered].sort((a, b) => {
      if (activeTab === 'my') {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
      }
      if (sortMode === 'title') return a.title.localeCompare(b.title);
      if (sortMode === 'opened') {
        return (b.lastOpenedAt || b.updatedAt || '').localeCompare(a.lastOpenedAt || a.updatedAt || '');
      }
      if (sortMode === 'helpful') {
        return (b.helpfulCount || 0) - (a.helpfulCount || 0);
      }
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
  }, [
    currentListSource,
    activeTab,
    showArchived,
    onlyFavorites,
    selectedSubject,
    selectedTag,
    sourceFilter,
    publicAuthorFilter,
    searchQuery,
    sortMode,
  ]);

  const filteredSavedExplanations = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return savedExplanations.filter((item) => {
      if (selectedSubject !== 'All' && item.subject !== selectedSubject) return false;
      if (!q) return true;
      return (
        item.selectedPassage.toLowerCase().includes(q) ||
        item.noteTitle.toLowerCase().includes(q) ||
        item.aiExplanation.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q)
      );
    });
  }, [savedExplanations, searchQuery, selectedSubject]);

  const handleCreateNewNote = () => {
    const now = new Date().toISOString();
    const created: StudyNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ownerId: currentUid,
      ownerDisplayName:
        authProfile.preferredName || authProfile.name || currentUser?.displayName || 'Student',
      title: 'Untitled Study Note',
      subject:
        selectedSubject !== 'All'
          ? selectedSubject
          : availableSubjects[0] || 'General Studies',
      content: '# Key Concepts\n\n- Start writing your revision notes here...\n',
      tags: [],
      isPinned: false,
      isFavorite: false,
      isArchived: false,
      sourceType: 'note',
      visibility: 'private',
      sharedWithUids: [],
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const saved = saveNote(created);
    setActiveTab('my');
    setShowArchived(false);
    setActiveNote(saved);
    setSelectionCtx(null);
    showToast('Created new study note', 'success');
  };

  const handleOpenNote = (note: StudyNote) => {
    setActiveNote(note);
    setSelectionCtx(null);
    if (isOwnedNote(note)) {
      markNoteOpened(note.id);
    }
  };

  const handleDeleteNote = (target: StudyNote) => {
    deleteNote(target.id);
    if (activeNote?.id === target.id) {
      const next = displayedNotes.find((n) => n.id !== target.id) || null;
      setActiveNote(next);
    }
    showToast(`Deleted "${target.title}"`, 'info');
  };

  const handleDuplicateNote = (target: StudyNote) => {
    const copy = duplicateNote(target.id);
    if (copy) {
      setActiveNote(copy);
      showToast('Created private copy of note', 'success');
    }
  };

  // Run Contextual Passage AI Assist
  const runPassageAI = async (
    action: NoteAIAction,
    sel: TextSelectionContext,
    followUpQuestion?: string
  ) => {
    if (!activeNote) return;
    setSelectionCtx(null);
    setAiPanelSelection(sel);
    setAiPanelOpen(true);
    setAiAction(action);
    setAiLoading(true);
    setAiError(null);
    setSavedExplanationIdForPanel(null);

    const nextHistory = followUpQuestion
      ? [
          ...aiHistory,
          {
            id: `u-${Date.now()}`,
            role: 'user' as const,
            content: followUpQuestion,
            createdAt: new Date().toISOString(),
          },
        ]
      : [];

    if (!followUpQuestion) {
      setAiHistory([]);
    } else {
      setAiHistory(nextHistory);
    }

    try {
      const res = await ApiClient.noteAIAssist({
        action,
        selectedText: sel.text,
        surroundingContext: sel.surroundingContext,
        noteTitle: activeNote.title,
        subject: activeNote.subject,
        sourceType: sel.sourceType,
        pageNumber: sel.pageNumber,
        followUpQuestion,
        history: followUpQuestion
          ? aiHistory.map((m) => ({ role: m.role, content: m.content }))
          : undefined,
      });

      setAiResponse(res);
      if (followUpQuestion) {
        setAiHistory((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: res.aiExplanation,
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Could not explain this passage right now. Please try again.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleHighlightSelection = (
    color: NoteHighlightColor,
    sel: TextSelectionContext,
    comment?: string,
    attachedExplanationId?: string
  ) => {
    if (!activeNote) return;
    const now = new Date().toISOString();
    const hl: NoteHighlight = {
      id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      noteId: activeNote.id,
      userId: currentUid,
      sourceType: sel.sourceType,
      selectedText: sel.text,
      pageNumber: sel.pageNumber,
      startOffset: sel.startOffset,
      endOffset: sel.endOffset,
      contextBefore: sel.contextBefore,
      contextAfter: sel.contextAfter,
      occurrenceIndex: sel.occurrenceIndex,
      color,
      comment,
      savedExplanationId: attachedExplanationId,
      createdAt: now,
      updatedAt: now,
    };
    saveNoteHighlight(hl);
    setSelectionCtx(null);
    if (typeof window !== 'undefined') {
      window.getSelection()?.removeAllRanges();
    }
    showToast('Passage highlighted', 'success');
  };

  const handleSaveCurrentExplanation = () => {
    if (!activeNote || !aiPanelSelection || !aiResponse) return;
    const now = new Date().toISOString();
    const expId = savedExplanationIdForPanel || `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const record: SavedExplanation = {
      id: expId,
      userId: currentUid,
      noteId: activeNote.id,
      noteTitle: activeNote.title,
      subject: activeNote.subject,
      sourceType: aiPanelSelection.sourceType,
      pageNumber: aiPanelSelection.pageNumber,
      selectedPassage: aiPanelSelection.text,
      actionType: aiAction,
      fromDocument: aiResponse.fromDocument,
      aiExplanation: aiResponse.aiExplanation,
      keyTakeaways: aiResponse.keyTakeaways || [],
      practiceQuestions: aiResponse.practiceQuestions,
      followUpHistory: aiHistory.length > 0 ? aiHistory : undefined,
      createdAt: now,
      updatedAt: now,
    };
    saveSavedExplanation(record);
    setSavedExplanationIdForPanel(expId);

    // Link explanation to matching existing highlight if present
    const matchingHighlight = noteHighlights.find(
      (h) => h.noteId === activeNote.id && h.selectedText === aiPanelSelection.text
    );
    if (matchingHighlight) {
      saveNoteHighlight({
        ...matchingHighlight,
        savedExplanationId: expId,
        updatedAt: now,
      });
    }
    showToast('Saved to Saved Explanations', 'success');
  };

  const handleClickHighlight = (hl: NoteHighlight) => {
    if (!activeNote) return;
    if (hl.savedExplanationId) {
      const found = savedExplanations.find((e) => e.id === hl.savedExplanationId);
      if (found) {
        openSavedExplanationRecord(found);
        return;
      }
    }
    const baseText =
      hl.sourceType === 'note' ? parseMarkdownDocument(activeNote.content).plainText : hl.selectedText;
    const syntheticSelection: TextSelectionContext = {
      text: hl.selectedText,
      sourceType: hl.sourceType,
      pageNumber: hl.pageNumber,
      startOffset: hl.startOffset,
      endOffset: hl.endOffset,
      surroundingContext: extractSurroundingContext(baseText, hl.selectedText, hl.startOffset),
      anchorRect: { top: 120, left: 200, bottom: 140, width: 120 },
    };
    runPassageAI('explain', syntheticSelection);
  };

  const openSavedExplanationRecord = (exp: SavedExplanation) => {
    const targetNote =
      notes.find((n) => n.id === exp.noteId) ||
      sharedNotes.find((n) => n.id === exp.noteId) ||
      publicNotes.find((n) => n.id === exp.noteId);

    if (targetNote) {
      const jumpedNote =
        exp.sourceType === 'pdf' && exp.pageNumber && targetNote.pdfMetadata
          ? {
              ...targetNote,
              pdfMetadata: { ...targetNote.pdfMetadata, lastReadPage: exp.pageNumber },
            }
          : targetNote;
      setActiveTab(
        isOwnedNote(targetNote)
          ? 'my'
          : targetNote.visibility === 'public'
            ? 'public'
            : 'shared'
      );
      setActiveNote(jumpedNote);
    }

    setAiPanelSelection({
      text: exp.selectedPassage,
      sourceType: exp.sourceType,
      pageNumber: exp.pageNumber,
      surroundingContext: exp.fromDocument,
      anchorRect: { top: 120, left: 200, bottom: 140, width: 120 },
    });
    setAiAction(exp.actionType);
    setAiResponse({
      action: exp.actionType,
      fromDocument: exp.fromDocument,
      aiExplanation: exp.aiExplanation,
      keyTakeaways: exp.keyTakeaways,
      practiceQuestions: exp.practiceQuestions,
      groundingNote: 'Saved explanation grounded in your study passage.',
    });
    setAiHistory(exp.followUpHistory || []);
    setAiError(null);
    setAiLoading(false);
    setSavedExplanationIdForPanel(exp.id);
    setAiPanelOpen(true);
  };

  const handleBookmarkPublicNote = async (note: StudyNote) => {
    const nextLocal = toggleNoteBookmarkLocal(note.id);
    if (currentUser) {
      FirestoreService.setBookmark(currentUser.uid, note.id, nextLocal).catch(() => {});
      try {
        const res = await ApiClient.toggleWorkspaceBookmark(note.id);
        setPublicNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, bookmarkCount: res.bookmarkCount } : n))
        );
        if (activeNote?.id === note.id) {
          setActiveNote({ ...note, bookmarkCount: res.bookmarkCount });
        }
      } catch {
        // local bookmark still saved
      }
    }
    showToast(nextLocal ? 'Bookmarked to your study list' : 'Bookmark removed', 'info');
  };

  const handleVotePublicNote = async (note: StudyNote, vote: 'helpful' | 'not_helpful') => {
    setUserVotes((prev) => ({ ...prev, [note.id]: vote }));
    if (currentUser) {
      FirestoreService.saveNoteFeedback(currentUser.uid, {
        noteId: note.id,
        userId: currentUser.uid,
        vote,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }
    try {
      const counts = await ApiClient.submitWorkspaceFeedback(note.id, vote);
      setPublicNotes((prev) =>
        prev.map((n) =>
          n.id === note.id
            ? { ...n, helpfulCount: counts.helpfulCount, notHelpfulCount: counts.notHelpfulCount }
            : n
        )
      );
      if (activeNote?.id === note.id) {
        setActiveNote({
          ...note,
          helpfulCount: counts.helpfulCount,
          notHelpfulCount: counts.notHelpfulCount,
        });
      }
    } catch {
      // ignore transient feedback error
    }
  };

  const handleAddStudyToolsFlashcards = (cards: Omit<Flashcard, 'id'>[]) => {
    cards.forEach((c, idx) => {
      saveFlashcard({
        ...c,
        id: `fc-note-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      });
    });
    showToast(`Added ${cards.length} flashcards to your active recall deck`, 'success');
  };

  const handleImportExternalCopyFromViewer = async (url: string, fileName: string) => {
    try {
      const imported = await ApiClient.importExternalPdf(url, fileName);
      if (!activeNote) return;
      const updated = saveNote({
        ...activeNote,
        pdfMetadata: {
          ...activeNote.pdfMetadata,
          fileId: imported.fileId,
          fileName: imported.fileName,
          mimeType: imported.mimeType,
          sizeBytes: imported.sizeBytes,
          externalUrl: imported.sourceUrl,
          lastReadPage: 1,
          storageMode: 'server',
        },
      });
      setActiveNote(updated);
      showToast('Imported open-access PDF copy for inline reading & AI selection', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not import external PDF copy.',
        'error'
      );
    }
  };

  const activeNotePlainText = useMemo(() => {
    if (!activeNote || (activeNote.sourceType || 'note') !== 'note') return undefined;
    return parseMarkdownDocument(activeNote.content).plainText;
  }, [activeNote]);

  const tabItems: {
    id: WorkspaceTab;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'my', label: 'My Notes', count: notes.filter((n) => !n.isArchived).length, icon: FileText },
    { id: 'shared', label: 'Shared With Me', count: sharedNotes.length || undefined, icon: Users },
    { id: 'public', label: 'Public Library', count: publicNotes.length || undefined, icon: Globe },
    { id: 'saved_explanations', label: 'Saved Explanations', count: savedExplanations.length, icon: Sparkles },
    { id: 'recent', label: 'Recently Opened', icon: Clock },
  ];

  return (
    <div className="max-w-[1440px] mx-auto space-y-5">
      <PageHeader
        eyebrow="Knowledge Studio"
        title="Study Notes & Document Library"
        description="Write structured revision notes, read PDFs inline, highlight any passage for grounded AI explanations, and share materials safely."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowDiscoverModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] hover:bg-[#EFECE3] dark:hover:bg-[#16263D] text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>Discover PDFs</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDriveModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] hover:bg-[#EFECE3] dark:hover:bg-[#16263D] text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>Google Drive</span>
            </button>
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] hover:bg-[#EFECE3] dark:hover:bg-[#16263D] text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>Upload PDF</span>
            </button>
            <button
              type="button"
              onClick={handleCreateNewNote}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Note</span>
            </button>
          </div>
        }
      />

      {/* Workspace Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Notes workspace sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {tabItems.map(({ id, label, count, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(id);
                setSelectionCtx(null);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                active
                  ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-600 dark:border-teal-600'
                  : 'bg-white dark:bg-[#0F1D32] text-slate-700 dark:text-slate-300 border-[#E5E1D6] dark:border-[#1E2F47] hover:bg-[#EFECE3] dark:hover:bg-[#16263D]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{label}</span>
              {typeof count === 'number' && count > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded text-[11px] font-mono tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-[#F7F5EF] dark:bg-[#16263D] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Saved Explanations Vault View */}
      {activeTab === 'saved_explanations' ? (
        <div className="space-y-4">
          <StudioPanel className="p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved AI explanations, passages, or subjects..."
                aria-label="Search saved explanations"
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D]"
              />
            </div>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              aria-label="Filter saved explanations by subject"
              className="px-3 py-2 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D]"
            >
              <option value="All">All Subjects</option>
              {Array.from(new Set(savedExplanations.map((e) => e.subject))).map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </StudioPanel>

          {filteredSavedExplanations.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="w-6 h-6" />}
              title="No Saved Explanations Yet"
              description="Highlight any passage inside a note or PDF, ask AI to explain or simplify it, and click Save Explanation to keep it in your private revision vault."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSavedExplanations.map((exp) => (
                <StudioPanel key={exp.id} className="p-5 space-y-3 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="primary" size="sm">
                          {exp.subject}
                        </Badge>
                        <Badge variant="default" size="sm">
                          {exp.sourceType === 'pdf'
                            ? `PDF${exp.pageNumber ? ` · p.${exp.pageNumber}` : ''}`
                            : 'Study Note'}
                        </Badge>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteSavedExplanation(exp.id)}
                        aria-label="Delete saved explanation"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      From: {exp.noteTitle}
                    </p>

                    <blockquote className="rounded-xl bg-[#F7F5EF] dark:bg-[#16263D] border border-[#E5E1D6] dark:border-[#1E2F47] p-3 text-xs italic text-slate-700 dark:text-slate-300 line-clamp-3">
                      &ldquo;{exp.selectedPassage}&rdquo;
                    </blockquote>

                    <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200 line-clamp-4 whitespace-pre-wrap">
                      {exp.aiExplanation}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#E5E1D6] dark:border-[#1E2F47] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      Saved {new Date(exp.createdAt).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => openSavedExplanationRecord(exp)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      <span>Open Source &amp; Explanation</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </StudioPanel>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Main Notes / PDF Studio Layout: List + Document + Non-Blocking AI Panel */
        <div className="flex flex-col lg:flex-row gap-5 items-start">
          {/* Left Compact Sidebar List */}
          <aside className="w-full lg:w-[320px] xl:w-[340px] shrink-0 space-y-3">
            <StudioPanel className="p-3.5 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title, tags, or content..."
                  aria-label="Search documents"
                  className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  aria-label="Filter by subject"
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D]"
                >
                  {filterSubjects.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub === 'All' ? 'All Subjects' : sub}
                    </option>
                  ))}
                </select>

                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value as 'all' | 'note' | 'pdf')}
                  aria-label="Filter by source type"
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D]"
                >
                  <option value="all">Notes &amp; PDFs</option>
                  <option value="note">Text Notes Only</option>
                  <option value="pdf">PDFs Only</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={selectedTag}
                  onChange={(e) => setSelectedTag(e.target.value)}
                  aria-label="Filter by tag"
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D]"
                >
                  {filterTags.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag === 'All' ? 'All Tags' : `#${tag}`}
                    </option>
                  ))}
                </select>

                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  aria-label="Sort documents"
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D]"
                >
                  <option value="updated">Sort: Updated</option>
                  <option value="opened">Sort: Recently Opened</option>
                  <option value="title">Sort: Title A–Z</option>
                  {activeTab === 'public' && <option value="helpful">Sort: Most Helpful</option>}
                </select>
              </div>

              {activeTab === 'public' && (
                <input
                  type="text"
                  value={publicAuthorFilter}
                  onChange={(e) => setPublicAuthorFilter(e.target.value)}
                  placeholder="Filter by author display name..."
                  aria-label="Filter public notes by author"
                  className="w-full px-3 py-1.5 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D]"
                />
              )}

              {activeTab === 'my' && (
                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setOnlyFavorites((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer ${
                      onlyFavorites
                        ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 font-semibold'
                        : 'border-[#E5E1D6] dark:border-[#1E2F47] text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Star className="w-3 h-3" />
                    <span>Favorites</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowArchived((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer ${
                      showArchived
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300 font-semibold'
                        : 'border-[#E5E1D6] dark:border-[#1E2F47] text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Archive className="w-3 h-3" />
                    <span>{showArchived ? 'Viewing Archive' : 'Archived'}</span>
                  </button>
                </div>
              )}
            </StudioPanel>

            <div className="space-y-2 max-h-[calc(100vh-340px)] overflow-y-auto pr-1">
              {loadingRemote && displayedNotes.length === 0 && (
                <StudioPanel className="p-6 text-center text-xs text-slate-500">
                  Loading shared &amp; public study materials...
                </StudioPanel>
              )}

              {!loadingRemote && displayedNotes.length === 0 ? (
                <EmptyState
                  icon={<SlidersHorizontal className="w-5 h-5" />}
                  title={
                    activeTab === 'shared'
                      ? 'Nothing shared with you yet'
                      : activeTab === 'public'
                        ? 'No public materials match'
                        : activeTab === 'recent'
                          ? 'No recently opened items'
                          : 'No notes in this view'
                  }
                  description={
                    activeTab === 'my'
                      ? 'Create a study note, upload a PDF, or discover open-access academic papers.'
                      : 'Items shared with your account or published to the Public Library will appear here.'
                  }
                />
              ) : (
                displayedNotes.map((item) => {
                  const selected = activeNote?.id === item.id;
                  const isPdf = (item.sourceType || 'note').startsWith('pdf');
                  const isBookmarked = noteBookmarks.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenNote(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenNote(item);
                        }
                      }}
                      className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                        selected
                          ? 'bg-white dark:bg-[#0F1D32] border-teal-600 dark:border-teal-500 ring-2 ring-teal-600/15'
                          : 'bg-white dark:bg-[#0F1D32] hover:bg-[#F7F5EF] dark:hover:bg-[#16263D] border-[#E5E1D6] dark:border-[#1E2F47]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5 font-semibold text-teal-700 dark:text-teal-400 truncate">
                          {item.isPinned && <Pin className="w-3 h-3 text-amber-500 shrink-0" />}
                          {isPdf ? (
                            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">{item.subject}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.isFavorite && <Star className="w-3 h-3 text-amber-500 fill-amber-500" />}
                          {isBookmarked && <BookmarkCheck className="w-3.5 h-3.5 text-teal-600" />}
                        </div>
                      </div>

                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </h3>

                      <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                        {isPdf
                          ? item.description || item.pdfMetadata?.fileName || 'PDF study document'
                          : item.description || item.content.replace(/[#*`>_]/g, '') || 'Empty note'}
                      </p>

                      <div className="flex items-center justify-between pt-1.5 border-t border-[#E5E1D6] dark:border-[#1E2F47] text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          {item.ownerDisplayName && activeTab !== 'my'
                            ? `By ${item.ownerDisplayName}`
                            : new Date(item.updatedAt).toLocaleDateString()}
                        </span>
                        {activeTab === 'public' ? (
                          <span>
                            {item.helpfulCount || 0} helpful &middot; {item.bookmarkCount || 0} saved
                          </span>
                        ) : (
                          <span>{isPdf ? 'PDF' : 'Note'}</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Center Document Workspace */}
          <div className="flex-1 min-w-0 w-full space-y-4">
            {activeNote ? (
              <>
                {/* Public Library Community Bar */}
                {activeTab === 'public' && (
                  <StudioPanel className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <Badge variant="success" size="sm">
                        Public Library · Read-only
                      </Badge>
                      {activeNote.ownerDisplayName && (
                        <span>Shared by {activeNote.ownerDisplayName}</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleBookmarkPublicNote(activeNote)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                          noteBookmarks.includes(activeNote.id)
                            ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-600'
                            : 'bg-[#F7F5EF] dark:bg-[#16263D] border-[#E5E1D6] dark:border-[#1E2F47]'
                        }`}
                      >
                        {noteBookmarks.includes(activeNote.id) ? (
                          <BookmarkCheck className="w-3.5 h-3.5" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        <span className="tabular-nums">
                          Bookmark ({activeNote.bookmarkCount || 0})
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleVotePublicNote(activeNote, 'helpful')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                          userVotes[activeNote.id] === 'helpful'
                            ? 'border-teal-600 text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/30'
                            : 'border-[#E5E1D6] dark:border-[#1E2F47]'
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{activeNote.helpfulCount || 0}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleVotePublicNote(activeNote, 'not_helpful')}
                        aria-label="Mark not helpful"
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                          userVotes[activeNote.id] === 'not_helpful'
                            ? 'border-amber-600 text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30'
                            : 'border-[#E5E1D6] dark:border-[#1E2F47]'
                        }`}
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{activeNote.notHelpfulCount || 0}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setReportTarget(activeNote)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Report</span>
                      </button>
                    </div>
                  </StudioPanel>
                )}

                {(activeNote.sourceType || 'note').startsWith('pdf') ? (
                  <PdfStudyViewer
                    note={activeNote}
                    highlights={noteHighlights}
                    readOnly={activeNoteIsReadOnly}
                    shareToken={activeShareToken}
                    onUpdateReadingProgress={(page, pageCount, isScanned) => {
                      if (!activeNoteIsReadOnly) {
                        updateNotePdfPage(activeNote.id, page, pageCount, isScanned);
                      }
                    }}
                    onSelectPassage={(sel) => setSelectionCtx(sel)}
                    onClickHighlight={handleClickHighlight}
                    onOpenStudyTools={(txt) => setStudyToolsContent(txt)}
                    onOpenShare={() => setShowShareModal(true)}
                    onTogglePin={
                      activeNoteIsReadOnly ? undefined : (n) => togglePinNote(n.id)
                    }
                    onToggleFavorite={
                      activeNoteIsReadOnly ? undefined : (n) => toggleFavoriteNote(n.id)
                    }
                    onToggleArchive={
                      activeNoteIsReadOnly ? undefined : (n) => toggleArchiveNote(n.id)
                    }
                    onDelete={activeNoteIsReadOnly ? undefined : handleDeleteNote}
                    onImportExternalCopy={handleImportExternalCopyFromViewer}
                  />
                ) : (
                  <RichNoteEditor
                    note={activeNote}
                    highlights={noteHighlights}
                    availableSubjects={availableSubjects}
                    readOnly={activeNoteIsReadOnly}
                    isPublicView={activeTab === 'public'}
                    onSave={(updated) => {
                      const saved = saveNote(updated);
                      setActiveNote(saved);
                    }}
                    onDelete={activeNoteIsReadOnly ? undefined : handleDeleteNote}
                    onDuplicate={activeNoteIsReadOnly ? undefined : handleDuplicateNote}
                    onTogglePin={
                      activeNoteIsReadOnly ? undefined : (n) => togglePinNote(n.id)
                    }
                    onToggleFavorite={
                      activeNoteIsReadOnly ? undefined : (n) => toggleFavoriteNote(n.id)
                    }
                    onToggleArchive={
                      activeNoteIsReadOnly ? undefined : (n) => toggleArchiveNote(n.id)
                    }
                    onOpenShare={() => setShowShareModal(true)}
                    onOpenStudyTools={(plain) => setStudyToolsContent(plain)}
                    onSelectPassage={(sel) => setSelectionCtx(sel)}
                    onClickHighlight={handleClickHighlight}
                  />
                )}

                <HighlightsSidebar
                  noteId={activeNote.id}
                  sourceKind={
                    (activeNote.sourceType || 'note').startsWith('pdf') ? 'pdf' : 'note'
                  }
                  notePlainText={activeNotePlainText}
                  highlights={noteHighlights}
                  savedExplanations={savedExplanations}
                  onUpdateHighlight={(updatedHl) => saveNoteHighlight(updatedHl)}
                  onDeleteHighlight={(id) => deleteNoteHighlight(id)}
                  onOpenExplanation={openSavedExplanationRecord}
                  onAskAIHighlight={handleClickHighlight}
                />
              </>
            ) : (
              <EmptyState
                icon={<BookOpen className="w-6 h-6" />}
                title="Select or Create Study Material"
                description="Choose an item from the list on the left, create a structured study note, upload a PDF lecture, or discover open-access academic papers."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleCreateNewNote}
                      className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      + Create Study Note
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowUploadModal(true)}
                      className="px-4 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-xs font-semibold cursor-pointer"
                    >
                      Upload PDF
                    </button>
                  </div>
                }
              />
            )}
          </div>

          {/* Right Non-Blocking AI Passage Assistant */}
          <NoteAIAssistPanel
            open={aiPanelOpen}
            selection={aiPanelSelection}
            activeAction={aiAction}
            loading={aiLoading}
            error={aiError}
            response={aiResponse}
            followUpHistory={aiHistory}
            isSaved={Boolean(savedExplanationIdForPanel)}
            canHighlight={Boolean(activeNote)}
            onClose={() => setAiPanelOpen(false)}
            onRunAction={(action, followUp) => {
              if (!aiPanelSelection) return;
              runPassageAI(action, aiPanelSelection, followUp);
            }}
            onSaveExplanation={handleSaveCurrentExplanation}
            onHighlightSelection={(color, comment) => {
              if (!aiPanelSelection) return;
              handleHighlightSelection(
                color,
                aiPanelSelection,
                comment,
                savedExplanationIdForPanel || undefined
              );
            }}
          />
        </div>
      )}

      {/* Floating Contextual Text Selection Toolbar */}
      <SelectionToolbar
        selection={selectionCtx}
        canHighlight={Boolean(activeNote)}
        onAction={(action, sel) => runPassageAI(action, sel)}
        onHighlight={(color, sel) => handleHighlightSelection(color, sel)}
        onDismiss={() => setSelectionCtx(null)}
      />

      {/* Modals */}
      <UploadPdfModal
        open={showUploadModal}
        availableSubjects={availableSubjects}
        defaultSubject={selectedSubject !== 'All' ? selectedSubject : undefined}
        onClose={() => setShowUploadModal(false)}
        onUploaded={(created) => {
          const saved = saveNote(created);
          setActiveTab('my');
          setActiveNote(saved);
          showToast('PDF uploaded and ready for study', 'success');
        }}
      />

      <DiscoverMaterialsModal
        open={showDiscoverModal}
        defaultSubject={selectedSubject !== 'All' ? selectedSubject : undefined}
        onClose={() => setShowDiscoverModal(false)}
        onAddNote={(created) => {
          const saved = saveNote(created);
          setActiveTab('my');
          setActiveNote(saved);
          showToast('Added open-access study material to My Notes', 'success');
        }}
      />

      <GoogleDriveImportModal
        open={showDriveModal}
        availableSubjects={availableSubjects}
        defaultSubject={selectedSubject !== 'All' ? selectedSubject : undefined}
        onClose={() => setShowDriveModal(false)}
        onImported={(created) => {
          const saved = saveNote(created);
          setActiveTab('my');
          setActiveNote(saved);
          showToast('Added Google Drive PDF to My Notes', 'success');
        }}
      />

      {activeNote && (
        <>
          <NoteSharePublishModal
            open={showShareModal}
            note={activeNote}
            onClose={() => setShowShareModal(false)}
            onNoteUpdated={(updated) => {
              const saved = saveNote(updated);
              setActiveNote(saved);
            }}
          />

          <NoteStudyToolsModal
            open={studyToolsContent !== null}
            noteTitle={activeNote.title}
            subject={activeNote.subject}
            contentForStudyTools={studyToolsContent || ''}
            onClose={() => setStudyToolsContent(null)}
            onAddFlashcards={handleAddStudyToolsFlashcards}
          />
        </>
      )}

      {reportTarget && (
        <ReportNoteModal
          open={Boolean(reportTarget)}
          noteId={reportTarget.id}
          noteTitle={reportTarget.title}
          reporterUid={currentUid}
          onClose={() => setReportTarget(null)}
          onSubmitted={() => {
            showToast('Thank you. Your report has been recorded for review.', 'info');
          }}
        />
      )}
    </div>
  );
};
