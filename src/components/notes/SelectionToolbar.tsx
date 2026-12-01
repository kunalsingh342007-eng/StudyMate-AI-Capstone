import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Languages,
  Lightbulb,
  FileText,
  Wand2,
  HelpCircle,
  MessageSquarePlus,
  Highlighter,
  X,
} from 'lucide-react';
import { NoteAIAction, NoteHighlightColor } from '../../types';
import { HIGHLIGHT_COLOR_STYLES } from '../../utils/noteTextUtils';

export interface TextSelectionContext {
  text: string;
  sourceType: 'note' | 'pdf';
  pageNumber?: number;
  startOffset?: number;
  endOffset?: number;
  contextBefore?: string;
  contextAfter?: string;
  occurrenceIndex?: number;
  surroundingContext: string;
  anchorRect: {
    top: number;
    left: number;
    bottom: number;
    width: number;
  };
}

interface SelectionToolbarProps {
  selection: TextSelectionContext | null;
  canHighlight: boolean;
  onAction: (action: NoteAIAction, selection: TextSelectionContext) => void;
  onHighlight: (color: NoteHighlightColor, selection: TextSelectionContext) => void;
  onDismiss: () => void;
}

const AI_ACTIONS: {
  id: NoteAIAction;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'explain', label: 'Explain', icon: Sparkles },
  { id: 'hinglish', label: 'Hinglish', icon: Languages },
  { id: 'example', label: 'Example', icon: Lightbulb },
  { id: 'summarize', label: 'Summarize', icon: FileText },
  { id: 'simplify', label: 'Simpler', icon: Wand2 },
  { id: 'practice_questions', label: 'Questions', icon: HelpCircle },
  { id: 'follow_up', label: 'Follow-up', icon: MessageSquarePlus },
];

const HIGHLIGHT_COLORS: NoteHighlightColor[] = ['amber', 'teal', 'lime', 'rose', 'sky'];

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  selection,
  canHighlight,
  onAction,
  onHighlight,
  onDismiss,
}) => {
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1200,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    const handleResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!selection) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selection, onDismiss]);

  if (!selection) return null;

  const isMobile = viewport.width < 640;
  const toolbarMaxWidth = Math.min(460, viewport.width - 24);
  const estimatedHeight = canHighlight ? 104 : 64;

  // Clamp coordinates strictly inside current viewport
  const centerX = selection.anchorRect.left + selection.anchorRect.width / 2;
  const clampedLeft = Math.max(
    12,
    Math.min(centerX - toolbarMaxWidth / 2, viewport.width - toolbarMaxWidth - 12)
  );
  const preferAbove = selection.anchorRect.top > estimatedHeight + 24;
  const rawTop = preferAbove
    ? selection.anchorRect.top - estimatedHeight - 10
    : selection.anchorRect.bottom + 10;
  const clampedTop = Math.max(12, Math.min(rawTop, viewport.height - estimatedHeight - 16));

  const positionStyle: React.CSSProperties = isMobile
    ? {
        position: 'fixed',
        left: '12px',
        right: '12px',
        bottom: '16px',
        zIndex: 60,
      }
    : {
        position: 'fixed',
        top: `${clampedTop}px`,
        left: `${clampedLeft}px`,
        width: `${toolbarMaxWidth}px`,
        zIndex: 60,
      };

  return (
    <div
      role="toolbar"
      aria-label="Ask AI or highlight selected passage"
      style={positionStyle}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] shadow-xl p-2.5 space-y-2 text-slate-900 dark:text-slate-100"
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-teal-700 dark:text-teal-400 truncate">
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            Ask AI about selection
            {selection.pageNumber ? ` · Page ${selection.pageNumber}` : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close selection toolbar"
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {AI_ACTIONS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onAction(id, selection)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#F7F5EF] dark:bg-[#16263D] hover:bg-teal-700 hover:text-white dark:hover:bg-teal-600 text-slate-800 dark:text-slate-200 border border-[#E5E1D6] dark:border-[#1E2F47] transition-colors cursor-pointer"
          >
            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {canHighlight && (
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E5E1D6] dark:border-[#1E2F47] px-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
            <Highlighter className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Highlight passage:</span>
          </span>
          <div className="flex items-center gap-1.5">
            {HIGHLIGHT_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => onHighlight(color, selection)}
                title={`Highlight ${HIGHLIGHT_COLOR_STYLES[color].label}`}
                aria-label={`Highlight ${HIGHLIGHT_COLOR_STYLES[color].label}`}
                className={`w-5 h-5 rounded-md border border-slate-300 dark:border-slate-600 transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer ${HIGHLIGHT_COLOR_STYLES[color].swatch}`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
