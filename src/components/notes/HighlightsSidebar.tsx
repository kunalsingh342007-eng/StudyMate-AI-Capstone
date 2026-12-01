import React, { useState } from 'react';
import { Highlighter, MessageSquare, Sparkles, Trash2, Edit3, Check } from 'lucide-react';
import { NoteHighlight, SavedExplanation } from '../../types';
import { HIGHLIGHT_COLOR_STYLES, resolveHighlightSpan } from '../../utils/noteTextUtils';

interface HighlightsSidebarProps {
  noteId: string;
  sourceKind: 'note' | 'pdf';
  notePlainText?: string;
  highlights: NoteHighlight[];
  savedExplanations: SavedExplanation[];
  onUpdateHighlight: (updated: NoteHighlight) => void;
  onDeleteHighlight: (id: string) => void;
  onOpenExplanation: (exp: SavedExplanation) => void;
  onAskAIHighlight: (highlight: NoteHighlight) => void;
}

export const HighlightsSidebar: React.FC<HighlightsSidebarProps> = ({
  noteId,
  sourceKind,
  notePlainText,
  highlights,
  savedExplanations,
  onUpdateHighlight,
  onDeleteHighlight,
  onOpenExplanation,
  onAskAIHighlight,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftComment, setDraftComment] = useState('');

  const scoped = highlights.filter((h) => h.noteId === noteId);
  if (scoped.length === 0) return null;

  return (
    <section
      aria-label="Highlights and Annotations"
      className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E1D6] dark:border-[#1E2F47]">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider font-mono text-slate-700 dark:text-slate-300">
          <Highlighter className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
          <span>Highlights &amp; Margin Notes ({scoped.length})</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {scoped.map((hl) => {
          const style = HIGHLIGHT_COLOR_STYLES[hl.color] || HIGHLIGHT_COLOR_STYLES.amber;
          const isUnanchored =
            sourceKind === 'note' &&
            typeof notePlainText === 'string' &&
            resolveHighlightSpan(notePlainText, hl) === null;
          const attachedExp = hl.savedExplanationId
            ? savedExplanations.find((e) => e.id === hl.savedExplanationId)
            : undefined;
          const isEditing = editingId === hl.id;

          return (
            <div
              key={hl.id}
              className={`rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-3 space-y-2`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  <span className={`w-2.5 h-2.5 rounded-xs ${style.swatch}`} aria-hidden="true" />
                  {hl.pageNumber ? (
                    <span className="tabular-nums font-mono">Page {hl.pageNumber}</span>
                  ) : (
                    <span>Passage</span>
                  )}
                  {isUnanchored && (
                    <span className="text-amber-700 dark:text-amber-400">
                      &middot; Quote preserved after edit
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onAskAIHighlight(hl)}
                    title="Ask AI about this highlight"
                    aria-label="Ask AI about this highlight"
                    className="p-1 rounded hover:bg-white dark:hover:bg-[#0F1D32] text-teal-700 dark:text-teal-400 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(hl.id);
                      setDraftComment(hl.comment || '');
                    }}
                    title="Edit comment"
                    aria-label="Edit highlight comment"
                    className="p-1 rounded hover:bg-white dark:hover:bg-[#0F1D32] text-slate-500 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteHighlight(hl.id)}
                    title="Delete highlight"
                    aria-label="Delete highlight"
                    className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p className="text-xs italic text-slate-800 dark:text-slate-200 line-clamp-3">
                &ldquo;{hl.selectedText}&rdquo;
              </p>

              {isEditing ? (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={draftComment}
                    onChange={(e) => setDraftComment(e.target.value)}
                    placeholder="Add personal note..."
                    className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateHighlight({
                        ...hl,
                        comment: draftComment.trim() || undefined,
                        updatedAt: new Date().toISOString(),
                      });
                      setEditingId(null);
                    }}
                    className="p-1.5 rounded-lg bg-teal-700 text-white cursor-pointer"
                    aria-label="Save comment"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                hl.comment && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 flex items-start gap-1.5 pt-1 border-t border-[#E5E1D6] dark:border-[#1E2F47]">
                    <MessageSquare className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                    <span>{hl.comment}</span>
                  </p>
                )
              )}

              {attachedExp && (
                <button
                  type="button"
                  onClick={() => onOpenExplanation(attachedExp)}
                  className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Open Saved AI Explanation &rarr;
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
