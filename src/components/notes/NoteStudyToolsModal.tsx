import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  X,
  RefreshCw,
  CheckSquare,
  Square,
  Layers,
  BookOpen,
  HelpCircle,
  Plus,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { NoteStudyPack, NoteStudyPackMode, Flashcard } from '../../types';
import { ApiClient } from '../../services/api/apiClient';
import { Badge } from '../ui/Common';

interface NoteStudyToolsModalProps {
  open: boolean;
  noteTitle: string;
  subject: string;
  contentForStudyTools: string;
  onClose: () => void;
  onAddFlashcards?: (cards: Omit<Flashcard, 'id'>[]) => void;
}

const MODES: {
  id: NoteStudyPackMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}[] = [
  { id: 'summary', label: 'Summary', icon: BookOpen, description: 'Concise revision overview' },
  { id: 'key_definitions', label: 'Key Definitions', icon: Sparkles, description: 'Exam-ready term glossary' },
  { id: 'revision_checklist', label: 'Checklist', icon: CheckSquare, description: 'Concept mastery steps' },
  { id: 'flashcards', label: 'Flashcards', icon: Layers, description: 'Active recall deck' },
  { id: 'practice_questions', label: 'Questions', icon: HelpCircle, description: 'Practice self-test' },
];

export const NoteStudyToolsModal: React.FC<NoteStudyToolsModalProps> = ({
  open,
  noteTitle,
  subject,
  contentForStudyTools,
  onClose,
  onAddFlashcards,
}) => {
  const [selectedMode, setSelectedMode] = useState<NoteStudyPackMode>('summary');
  const [packs, setPacks] = useState<Partial<Record<NoteStudyPackMode, NoteStudyPack>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const [flippedCards, setFlippedCards] = useState<Record<number, boolean>>({});
  const [revealedQuestions, setRevealedQuestions] = useState<Record<number, boolean>>({});
  const [flashcardsImported, setFlashcardsImported] = useState(false);

  useEffect(() => {
    setPacks({});
    setError(null);
    setCheckedItems({});
    setFlippedCards({});
    setRevealedQuestions({});
    setFlashcardsImported(false);
  }, [noteTitle, contentForStudyTools]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const generateMode = async (mode: NoteStudyPackMode, force = false) => {
    setSelectedMode(mode);
    if (!force && packs[mode]) return;

    const cleanContent = (contentForStudyTools || '').trim();
    if (cleanContent.length < 15) {
      setError('This document does not have enough selectable text to generate study tools yet.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await ApiClient.generateNoteStudyPack({
        mode,
        title: noteTitle || 'Study Note',
        subject: subject || 'General Studies',
        content: cleanContent.slice(0, 12000),
      });
      setPacks((prev) => ({ ...prev, [mode]: result }));
      if (mode === 'flashcards') setFlashcardsImported(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate study tools.');
    } finally {
      setLoading(false);
    }
  };

  const currentPack = packs[selectedMode];

  const handleImportFlashcards = () => {
    if (!currentPack?.flashcards?.length || !onAddFlashcards) return;
    const now = new Date().toISOString();
    const mapped: Omit<Flashcard, 'id'>[] = currentPack.flashcards.map((fc) => ({
      topic: subject || 'General Studies',
      subtopic: noteTitle || undefined,
      front: fc.front,
      back: fc.back,
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewDate: now,
      createdAt: now,
    }));
    onAddFlashcards(mapped);
    setFlashcardsImported(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-label="Study Tools for Note"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#E5E1D6] dark:border-[#1E2F47]">
          <div className="space-y-1 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-teal-700 dark:text-teal-400 font-mono">
              On-Demand Study Studio
            </span>
            <h2 className="text-lg font-bold truncate">{noteTitle || 'Untitled Study Material'}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close study tools"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-[#EFECE3] dark:hover:bg-[#16263D] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tool Mode Tabs */}
        <div className="flex items-center gap-2 px-6 py-3 border-b border-[#E5E1D6] dark:border-[#1E2F47] overflow-x-auto bg-[#F7F5EF] dark:bg-[#0A1628]">
          {MODES.map(({ id, label, icon: Icon }) => {
            const active = selectedMode === id;
            const ready = Boolean(packs[id]);
            return (
              <button
                key={id}
                type="button"
                disabled={loading}
                onClick={() => generateMode(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-600 dark:border-teal-600'
                    : 'bg-white dark:bg-[#0F1D32] text-slate-700 dark:text-slate-300 border-[#E5E1D6] dark:border-[#1E2F47] hover:bg-[#EFECE3] dark:hover:bg-[#16263D]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{label}</span>
                {ready && !active && (
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-600 dark:bg-teal-400" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {!currentPack && !loading && !error && (
            <div className="rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-6 text-center space-y-3">
              <Sparkles className="w-7 h-7 text-teal-700 dark:text-teal-400 mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold">
                  Generate {MODES.find((m) => m.id === selectedMode)?.label}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  Nothing is auto-generated until you request it. Click below to create study materials directly from your document.
                </p>
              </div>
              <button
                type="button"
                onClick={() => generateMode(selectedMode, true)}
                className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold cursor-pointer"
              >
                Generate Now
              </button>
            </div>
          )}

          {loading && (
            <div className="py-12 text-center space-y-3" aria-busy="true">
              <RefreshCw className="w-6 h-6 text-teal-700 dark:text-teal-400 animate-spin mx-auto" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Building your study materials from this document...
              </p>
            </div>
          )}

          {error && !loading && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => generateMode(selectedMode, true)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {currentPack && !loading && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="primary" size="sm">
                  {noteTitle || 'Study Pack'}
                </Badge>
                <button
                  type="button"
                  onClick={() => generateMode(selectedMode, true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate</span>
                </button>
              </div>

              {currentPack.summary && (
                <div className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-4 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                  {currentPack.summary}
                </div>
              )}

              {currentPack.keyDefinitions && currentPack.keyDefinitions.length > 0 && (
                <div className="grid grid-cols-1 gap-3">
                  {currentPack.keyDefinitions.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] p-3.5 space-y-1 bg-white dark:bg-[#16263D]"
                    >
                      <h4 className="text-xs sm:text-sm font-bold text-teal-800 dark:text-teal-300">
                        {item.term}
                      </h4>
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {item.definition}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {currentPack.revisionChecklist && currentPack.revisionChecklist.length > 0 && (
                <div className="space-y-2">
                  {currentPack.revisionChecklist.map((step, idx) => {
                    const checked = Boolean(checkedItems[idx]);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                        className="w-full text-left flex items-start gap-2.5 p-3 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] hover:bg-[#F7F5EF] dark:hover:bg-[#16263D] cursor-pointer"
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <span
                          className={`text-xs sm:text-sm ${
                            checked ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {step}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {currentPack.flashcards && currentPack.flashcards.length > 0 && (
                <div className="space-y-3">
                  {onAddFlashcards && (
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        disabled={flashcardsImported}
                        onClick={handleImportFlashcards}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {flashcardsImported
                            ? 'Added to Flashcards Deck'
                            : `Add ${currentPack.flashcards.length} Cards to StudyMate Flashcards`}
                        </span>
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {currentPack.flashcards.map((card, idx) => {
                      const flipped = Boolean(flippedCards[idx]);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setFlippedCards((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className="text-left rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-4 space-y-2 hover:border-teal-500 transition-colors cursor-pointer"
                        >
                          <span className="text-[10px] font-bold uppercase tracking-wider font-mono text-teal-700 dark:text-teal-400">
                            {flipped ? 'Answer' : `Card ${idx + 1} · Click to flip`}
                          </span>
                          <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                            {flipped ? card.back : card.front}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {currentPack.practiceQuestions && currentPack.practiceQuestions.length > 0 && (
                <div className="space-y-3">
                  {currentPack.practiceQuestions.map((q, idx) => {
                    const shown = Boolean(revealedQuestions[idx]);
                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-4 space-y-2"
                      >
                        <p className="text-xs sm:text-sm font-semibold">
                          Q{idx + 1}. {q.question}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          <span className="font-semibold">Hint:</span> {q.hint}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedQuestions((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          {shown ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          <span>{shown ? 'Hide Answer' : 'Show Answer'}</span>
                        </button>
                        {shown && (
                          <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 pt-2 border-t border-[#E5E1D6] dark:border-[#1E2F47]">
                            {q.answer}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
