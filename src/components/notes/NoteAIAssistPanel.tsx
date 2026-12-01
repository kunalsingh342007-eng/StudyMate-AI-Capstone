import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  BookOpen,
  BookmarkCheck,
  BookmarkPlus,
  Send,
  RefreshCw,
  X,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Highlighter,
  Check,
} from 'lucide-react';
import {
  NoteAIAction,
  NoteAIAssistResponse,
  NoteAIChatMessage,
  NoteHighlightColor,
} from '../../types';
import { Badge } from '../ui/Common';
import { TextSelectionContext } from './SelectionToolbar';

interface NoteAIAssistPanelProps {
  open: boolean;
  selection: TextSelectionContext | null;
  activeAction: NoteAIAction;
  loading: boolean;
  error: string | null;
  response: NoteAIAssistResponse | null;
  followUpHistory: NoteAIChatMessage[];
  isSaved: boolean;
  canHighlight: boolean;
  onClose: () => void;
  onRunAction: (action: NoteAIAction, followUpQuestion?: string) => void;
  onSaveExplanation: () => void;
  onHighlightSelection: (color: NoteHighlightColor, comment?: string) => void;
}

const ACTION_LABELS: Record<NoteAIAction, string> = {
  explain: 'Concept Explanation',
  hinglish: 'Hinglish Explanation',
  example: 'Worked Example',
  summarize: 'Passage Summary',
  simplify: 'Plain Language',
  practice_questions: 'Practice Questions',
  follow_up: 'Follow-up Tutor',
};

const QUICK_MODES: { id: NoteAIAction; label: string }[] = [
  { id: 'explain', label: 'Explain' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'example', label: 'Example' },
  { id: 'summarize', label: 'Summarize' },
  { id: 'simplify', label: 'Simpler' },
  { id: 'practice_questions', label: 'Questions' },
];

export const NoteAIAssistPanel: React.FC<NoteAIAssistPanelProps> = ({
  open,
  selection,
  activeAction,
  loading,
  error,
  response,
  followUpHistory,
  isSaved,
  canHighlight,
  onClose,
  onRunAction,
  onSaveExplanation,
  onHighlightSelection,
}) => {
  const [followUpInput, setFollowUpInput] = useState('');
  const [revealedQuestions, setRevealedQuestions] = useState<Record<number, boolean>>({});
  const [annotationComment, setAnnotationComment] = useState('');
  const [showCommentBox, setShowCommentBox] = useState(false);

  useEffect(() => {
    setRevealedQuestions({});
    setShowCommentBox(false);
    setAnnotationComment('');
  }, [selection?.text, response?.fromDocument]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !selection) return null;

  const handleFollowUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = followUpInput.trim();
    if (!trimmed || loading) return;
    onRunAction('follow_up', trimmed);
    setFollowUpInput('');
  };

  const panelBody = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-[#E5E1D6] dark:border-[#1E2F47] shrink-0">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="primary" size="sm">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>{ACTION_LABELS[activeAction]}</span>
            </Badge>
            <Badge variant="default" size="sm">
              {selection.sourceType === 'pdf'
                ? `PDF${selection.pageNumber ? ` · Page ${selection.pageNumber}` : ''}`
                : 'Study Note'}
            </Badge>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {selection.text}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI explanation panel"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-[#EFECE3] dark:hover:bg-[#16263D] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-[#E5E1D6] dark:border-[#1E2F47] overflow-x-auto shrink-0">
        {QUICK_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            disabled={loading}
            onClick={() => onRunAction(m.id)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 ${
              activeAction === m.id
                ? 'bg-teal-700 text-white dark:bg-teal-600'
                : 'bg-[#F7F5EF] dark:bg-[#16263D] text-slate-700 dark:text-slate-300 hover:bg-[#EFECE3] dark:hover:bg-[#1E2F47]'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Selected Passage / What the Document Says */}
        <section
          aria-label="What the document says"
          className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-3.5 space-y-1.5"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 font-mono">
            <BookOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <span>What the document says</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
            {response?.fromDocument || selection.text}
          </p>
        </section>

        {/* Loading State */}
        {loading && (
          <div className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] p-4 space-y-2.5" aria-busy="true">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-400">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Analyzing selected passage...</span>
            </div>
            <div className="h-3 rounded bg-[#EFECE3] dark:bg-[#16263D] w-5/6" />
            <div className="h-3 rounded bg-[#EFECE3] dark:bg-[#16263D] w-full" />
            <div className="h-3 rounded bg-[#EFECE3] dark:bg-[#16263D] w-4/6" />
          </div>
        )}

        {/* Error State */}
        {error && !loading && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3.5 space-y-2"
          >
            <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => onRunAction(activeAction)}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* AI Explanation */}
        {response && !loading && (
          <section
            aria-label="AI Explanation"
            className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/40 dark:bg-teal-950/20 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-teal-800 dark:text-teal-300 font-mono">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>AI Explanation</span>
              </span>
            </div>

            <div className="text-xs sm:text-[13px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
              {response.aiExplanation}
            </div>

            {response.keyTakeaways && response.keyTakeaways.length > 0 && (
              <div className="pt-2 border-t border-teal-200/70 dark:border-teal-900/50 space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Key Takeaways
                </h4>
                <ul className="space-y-1 list-disc pl-4 text-xs text-slate-700 dark:text-slate-300">
                  {response.keyTakeaways.map((point, idx) => (
                    <li key={idx}>{point}</li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              AI interpretation based on your selected text. Cross-check critical formulas or exam definitions with your primary textbook.
            </p>
          </section>
        )}

        {/* Practice Questions */}
        {response?.practiceQuestions && response.practiceQuestions.length > 0 && !loading && (
          <section aria-label="Practice Questions" className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-mono">
              Practice Questions
            </h4>
            <div className="space-y-2">
              {response.practiceQuestions.map((pq, idx) => {
                const openAns = Boolean(revealedQuestions[idx]);
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-3 space-y-2"
                  >
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Q{idx + 1}. {pq.question}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="font-semibold">Hint:</span> {pq.hint}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedQuestions((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      {openAns ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>{openAns ? 'Hide Answer' : 'Show Answer'}</span>
                    </button>
                    {openAns && (
                      <div className="text-xs text-slate-800 dark:text-slate-200 pt-1.5 border-t border-[#E5E1D6] dark:border-[#1E2F47]">
                        {pq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Multi-turn Follow-Up Chat History */}
        {followUpHistory.length > 0 && (
          <section aria-label="Follow-up conversation" className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-mono">
              Follow-up Thread
            </h4>
            <div className="space-y-2">
              {followUpHistory.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl p-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#EFECE3] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 ml-6'
                      : 'bg-white dark:bg-[#0A1628] border border-[#E5E1D6] dark:border-[#1E2F47] text-slate-800 dark:text-slate-200 mr-4'
                  }`}
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    {msg.role === 'user' ? 'You' : 'StudyMate AI'}
                  </span>
                  {msg.content}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Highlight with Personal Comment box */}
        {canHighlight && showCommentBox && (
          <div className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-3 space-y-2">
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
              Add study note or margin comment
            </label>
            <textarea
              rows={2}
              value={annotationComment}
              onChange={(e) => setAnnotationComment(e.target.value)}
              placeholder="Write your takeaway, exam reminder, or doubt..."
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCommentBox(false)}
                className="px-2.5 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-[#EFECE3] dark:hover:bg-[#1E2F47] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onHighlightSelection('amber', annotationComment.trim() || undefined);
                  setShowCommentBox(false);
                }}
                className="px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Highlight</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions & Follow-Up Form */}
      <div className="border-t border-[#E5E1D6] dark:border-[#1E2F47] p-3.5 space-y-2.5 shrink-0 bg-white dark:bg-[#0F1D32]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!response || loading}
            onClick={onSaveExplanation}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
              isSaved
                ? 'bg-lime-100 dark:bg-lime-950/40 text-lime-800 dark:text-lime-300 border border-lime-300 dark:border-lime-800'
                : 'bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
            <span>{isSaved ? 'Saved to Explanations' : 'Save Explanation'}</span>
          </button>

          {canHighlight && (
            <button
              type="button"
              onClick={() => setShowCommentBox((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] hover:bg-[#EFECE3] dark:hover:bg-[#1E2F47] text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <Highlighter className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Highlight + Note</span>
            </button>
          )}
        </div>

        <form onSubmit={handleFollowUpSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={followUpInput}
            onChange={(e) => setFollowUpInput(e.target.value)}
            placeholder="Ask a follow-up question on this passage..."
            aria-label="Ask a follow-up question"
            className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
          <button
            type="submit"
            disabled={!followUpInput.trim() || loading}
            aria-label="Send follow-up question"
            className="p-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Non-Blocking Right Docked Panel */}
      <aside
        aria-label="AI Passage Assistant"
        className="hidden lg:flex flex-col w-[390px] xl:w-[420px] shrink-0 rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] overflow-hidden shadow-lg max-h-[calc(100vh-140px)] sticky top-4"
      >
        {panelBody}
      </aside>

      {/* Mobile Non-Blocking Bottom Sheet */}
      <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/50">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="AI Passage Assistant"
          className="w-full max-h-[84vh] rounded-t-2xl border-t border-[#E5E1D6] dark:border-[#1E2F47] overflow-hidden shadow-2xl flex flex-col bg-white dark:bg-[#0F1D32]"
        >
          {panelBody}
        </div>
      </div>
    </>
  );
};
