import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Bold,
  Italic,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code2,
  Eye,
  Edit3,
  Columns2,
  Pin,
  Star,
  Archive,
  ArchiveRestore,
  Copy,
  Trash2,
  Share2,
  Sparkles,
  Check,
  AlertCircle,
  RefreshCw,
  Tag,
  X,
  Lock,
  Globe,
  Users,
  Highlighter,
} from 'lucide-react';
import { StudyNote, NoteHighlight, NoteHighlightColor } from '../../types';
import {
  parseMarkdownDocument,
  tokenizeInlineMarkdown,
  resolveHighlightSpan,
  computeOccurrenceIndex,
  extractSurroundingContext,
  countNoteWords,
  HIGHLIGHT_COLOR_STYLES,
} from '../../utils/noteTextUtils';
import { Badge } from '../ui/Common';
import { TextSelectionContext } from './SelectionToolbar';

interface RichNoteEditorProps {
  note: StudyNote;
  highlights: NoteHighlight[];
  availableSubjects: string[];
  readOnly: boolean;
  isPublicView?: boolean;
  onSave: (updated: StudyNote) => void;
  onDelete?: (note: StudyNote) => void;
  onDuplicate?: (note: StudyNote) => void;
  onTogglePin?: (note: StudyNote) => void;
  onToggleFavorite?: (note: StudyNote) => void;
  onToggleArchive?: (note: StudyNote) => void;
  onOpenShare?: () => void;
  onOpenStudyTools?: (plainText: string) => void;
  onSelectPassage: (selection: TextSelectionContext) => void;
  onClickHighlight: (highlight: NoteHighlight) => void;
}

type EditorMode = 'read' | 'split' | 'edit';

export const RichNoteEditor: React.FC<RichNoteEditorProps> = ({
  note,
  highlights,
  availableSubjects,
  readOnly,
  isPublicView = false,
  onSave,
  onDelete,
  onDuplicate,
  onTogglePin,
  onToggleFavorite,
  onToggleArchive,
  onOpenShare,
  onOpenStudyTools,
  onSelectPassage,
  onClickHighlight,
}) => {
  const [mode, setMode] = useState<EditorMode>(() => (readOnly ? 'read' : 'read'));
  const [title, setTitle] = useState(note.title);
  const [description, setDescription] = useState(note.description || '');
  const [subject, setSubject] = useState(note.subject);
  const [topic, setTopic] = useState(note.topic || '');
  const [content, setContent] = useState(note.content);
  const [tags, setTags] = useState<string[]>(note.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('saved');
  const [lastSavedLabel, setLastSavedLabel] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const readContainerRef = useRef<HTMLDivElement | null>(null);
  const lastSyncedNoteId = useRef<string>(note.id);
  const isDirtyRef = useRef<boolean>(false);

  // Sync local editor draft ONLY when switching to a different note ID
  useEffect(() => {
    if (lastSyncedNoteId.current !== note.id) {
      lastSyncedNoteId.current = note.id;
      isDirtyRef.current = false;
      setTitle(note.title);
      setDescription(note.description || '');
      setSubject(note.subject);
      setTopic(note.topic || '');
      setContent(note.content);
      setTags(note.tags || []);
      setSaveState('saved');
      setConfirmDelete(false);
      setMode(readOnly ? 'read' : note.content.trim() ? 'read' : 'edit');
    }
  }, [note, readOnly]);

  useEffect(() => {
    if (readOnly && mode !== 'read') {
      setMode('read');
    }
  }, [readOnly, mode]);

  const parsedDoc = useMemo(() => parseMarkdownDocument(content), [content]);
  const stats = useMemo(() => countNoteWords(content), [content]);

  const resolvedHighlights = useMemo(() => {
    return highlights
      .filter((h) => h.noteId === note.id && h.sourceType === 'note')
      .map((hl) => resolveHighlightSpan(parsedDoc.plainText, hl))
      .filter((span): span is NonNullable<typeof span> => span !== null)
      .sort((a, b) => a.start - b.start);
  }, [highlights, note.id, parsedDoc.plainText]);

  const buildNotePayload = (): StudyNote => ({
    ...note,
    title: title.trim() || 'Untitled Study Note',
    description: description.trim() || undefined,
    subject: subject.trim() || 'General Studies',
    topic: topic.trim() || undefined,
    content,
    tags,
    updatedAt: new Date().toISOString(),
  });

  const performSave = () => {
    if (readOnly) return;
    if (!title.trim() && !content.trim()) return;
    setSaveState('saving');
    try {
      const payload = buildNotePayload();
      onSave(payload);
      isDirtyRef.current = false;
      setSaveState('saved');
      setLastSavedLabel(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    } catch {
      setSaveState('error');
    }
  };

  // Debounced autosave when editing
  useEffect(() => {
    if (readOnly || !isDirtyRef.current) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      performSave();
    }, 850);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, description, subject, topic, content, tags, readOnly]);

  const markDirty = () => {
    if (!readOnly) {
      isDirtyRef.current = true;
    }
  };

  const applyFormat = (prefix: string, suffix: string = '', placeholder: string = 'text') => {
    if (readOnly) return;
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || placeholder;
    const nextValue = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;
    setContent(nextValue);
    markDirty();

    requestAnimationFrame(() => {
      el.focus();
      const selStart = start + prefix.length;
      const selEnd = selStart + selected.length;
      el.setSelectionRange(selStart, selEnd);
    });
  };

  const applyLinePrefix = (linePrefix: string) => {
    if (readOnly) return;
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const lineStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndRaw = content.indexOf('\n', end);
    const lineEnd = lineEndRaw === -1 ? content.length : lineEndRaw;
    const selectedLines = content.slice(lineStart, lineEnd).split('\n');
    const prefixed = selectedLines
      .map((line, i) =>
        linePrefix === '1. '
          ? `${i + 1}. ${line.replace(/^\d+\.\s+/, '')}`
          : `${linePrefix}${line.replace(/^#{1,3}\s+|^[-*+]\s+|^>\s+/, '')}`
      )
      .join('\n');
    const nextValue = `${content.slice(0, lineStart)}${prefixed}${content.slice(lineEnd)}`;
    setContent(nextValue);
    markDirty();
    requestAnimationFrame(() => {
      el.focus();
    });
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly) return;
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        applyFormat('**', '**', 'bold text');
      } else if (key === 'i') {
        e.preventDefault();
        applyFormat('*', '*', 'italic text');
      } else if (key === 's') {
        e.preventDefault();
        performSave();
      }
    }
  };

  const handleAddTag = (raw: string) => {
    const clean = raw.replace(/^#/, '').trim();
    if (!clean || tags.includes(clean) || tags.length >= 15) return;
    setTags((prev) => [...prev, clean]);
    setTagInput('');
    markDirty();
  };

  const handleRemoveTag = (tagToRemove: string) => {
    if (readOnly) return;
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
    markDirty();
  };

  /**
   * Computes exact character offsets inside `parsedDoc.plainText` for user text selection
   * in the Read & Annotate pane so highlights and AI context anchor reliably.
   */
  const handleReadSelection = () => {
    const container = readContainerRef.current;
    if (!container || typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) return;

    const selectedText = sel.toString().trim();
    if (selectedText.length < 2) return;

    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;

    // Resolve block start & local text offset for precise anchoring
    let startOffset: number | undefined;
    let endOffset: number | undefined;

    const findBlockElement = (node: Node | null): HTMLElement | null => {
      let cur: Node | null = node;
      while (cur && cur !== container) {
        if (cur instanceof HTMLElement && cur.dataset.blockStart !== undefined) {
          return cur;
        }
        cur = cur.parentNode;
      }
      return null;
    };

    const startBlock = findBlockElement(range.startContainer);
    if (startBlock) {
      const blockStart = Number(startBlock.dataset.blockStart);
      if (Number.isFinite(blockStart)) {
        const preRange = document.createRange();
        preRange.selectNodeContents(startBlock);
        preRange.setEnd(range.startContainer, range.startOffset);
        const localStart = preRange.toString().length;
        const candidateStart = blockStart + localStart;
        const candidateSlice = parsedDoc.plainText.slice(
          candidateStart,
          candidateStart + selectedText.length
        );
        if (candidateSlice.trim() === selectedText) {
          startOffset = candidateStart;
          endOffset = candidateStart + selectedText.length;
        }
      }
    }

    if (startOffset === undefined) {
      const fallbackIdx = parsedDoc.plainText.indexOf(selectedText);
      if (fallbackIdx !== -1) {
        startOffset = fallbackIdx;
        endOffset = fallbackIdx + selectedText.length;
      }
    }

    const contextBefore =
      startOffset !== undefined
        ? parsedDoc.plainText.slice(Math.max(0, startOffset - 24), startOffset)
        : undefined;
    const contextAfter =
      endOffset !== undefined
        ? parsedDoc.plainText.slice(endOffset, Math.min(parsedDoc.plainText.length, endOffset + 24))
        : undefined;
    const occurrenceIndex =
      startOffset !== undefined
        ? computeOccurrenceIndex(parsedDoc.plainText, selectedText, startOffset)
        : undefined;

    onSelectPassage({
      text: selectedText,
      sourceType: 'note',
      startOffset,
      endOffset,
      contextBefore,
      contextAfter,
      occurrenceIndex,
      surroundingContext: extractSurroundingContext(parsedDoc.plainText, selectedText, startOffset),
      anchorRect: {
        top: rect.top,
        left: rect.left,
        bottom: rect.bottom,
        width: rect.width,
      },
    });
  };

  /**
   * Renders an inline markdown string along with any persistent highlights overlapping
   * `[blockStart, blockStart + visibleLength)` safely as React nodes (zero raw HTML).
   */
  const renderHighlightedInlineText = (rawText: string, blockStart: number) => {
    const tokens = tokenizeInlineMarkdown(rawText);
    let cursor = blockStart;

    return tokens.map((tok, tokIdx) => {
      const tokStart = cursor;
      const tokEnd = tokStart + tok.text.length;
      cursor = tokEnd;

      const wrapStyled = (node: React.ReactNode, key: string) => {
        if (tok.type === 'bold') {
          return (
            <strong key={key} className="font-bold text-slate-900 dark:text-slate-50">
              {node}
            </strong>
          );
        }
        if (tok.type === 'italic') {
          return (
            <em key={key} className="italic">
              {node}
            </em>
          );
        }
        if (tok.type === 'code') {
          return (
            <code
              key={key}
              className="px-1.5 py-0.5 rounded bg-[#EFECE3] dark:bg-[#16263D] font-mono text-[0.9em] text-teal-800 dark:text-teal-300"
            >
              {node}
            </code>
          );
        }
        return <React.Fragment key={key}>{node}</React.Fragment>;
      };

      const overlapping = resolvedHighlights.filter(
        (h) => h.end > tokStart && h.start < tokEnd
      );
      if (overlapping.length === 0) {
        return wrapStyled(tok.text, `tok-${tokIdx}`);
      }

      const pieces: React.ReactNode[] = [];
      let pos = tokStart;
      for (const span of overlapping) {
        const segStart = Math.max(tokStart, span.start);
        const segEnd = Math.min(tokEnd, span.end);
        if (segStart > pos) {
          pieces.push(
            <React.Fragment key={`plain-${pos}`}>
              {tok.text.slice(pos - tokStart, segStart - tokStart)}
            </React.Fragment>
          );
        }
        if (segEnd > segStart) {
          const style = HIGHLIGHT_COLOR_STYLES[span.highlight.color] || HIGHLIGHT_COLOR_STYLES.amber;
          pieces.push(
            <mark
              key={`hl-${span.highlight.id}-${segStart}`}
              onClick={(e) => {
                e.stopPropagation();
                onClickHighlight(span.highlight);
              }}
              title={span.highlight.comment || 'Click to view highlight & explanation'}
              className={`${style.markClass} cursor-pointer transition-opacity hover:opacity-85`}
            >
              {tok.text.slice(segStart - tokStart, segEnd - tokStart)}
            </mark>
          );
          pos = segEnd;
        }
      }
      if (pos < tokEnd) {
        pieces.push(
          <React.Fragment key={`tail-${pos}`}>
            {tok.text.slice(pos - tokStart)}
          </React.Fragment>
        );
      }
      return wrapStyled(pieces, `tok-${tokIdx}`);
    });
  };

  const visibilityBadge = () => {
    const v = note.visibility || 'private';
    if (v === 'public') {
      return (
        <Badge variant="success" size="sm">
          <Globe className="w-3 h-3" aria-hidden="true" />
          <span>Public Library</span>
        </Badge>
      );
    }
    if (v === 'shared') {
      return (
        <Badge variant="purple" size="sm">
          <Users className="w-3 h-3" aria-hidden="true" />
          <span>Shared</span>
        </Badge>
      );
    }
    return (
      <Badge variant="default" size="sm">
        <Lock className="w-3 h-3" aria-hidden="true" />
        <span>Private</span>
      </Badge>
    );
  };

  const subjectOptions = Array.from(
    new Set([...availableSubjects, subject].filter((s) => Boolean(s && s.trim())))
  );

  return (
    <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] shadow-2xs overflow-hidden flex flex-col">
      {/* Top Document Header */}
      <div className="p-5 sm:p-6 border-b border-[#E5E1D6] dark:border-[#1E2F47] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {visibilityBadge()}
            {readOnly && (
              <Badge variant="warning" size="sm">
                View-only
              </Badge>
            )}
            {note.isArchived && (
              <Badge variant="default" size="sm">
                Archived
              </Badge>
            )}
            {!readOnly && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {saveState === 'saving' && (
                  <>
                    <RefreshCw className="w-3 h-3 animate-spin text-teal-600" aria-hidden="true" />
                    <span>Saving...</span>
                  </>
                )}
                {saveState === 'saved' && (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                    <span>{lastSavedLabel ? `Saved ${lastSavedLabel}` : 'Saved'}</span>
                  </>
                )}
                {saveState === 'error' && (
                  <button
                    type="button"
                    onClick={performSave}
                    className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer"
                  >
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Save failed — Retry</span>
                  </button>
                )}
              </span>
            )}
          </div>

          {/* Primary Document Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            {!readOnly && (
              <div
                role="tablist"
                aria-label="Note view mode"
                className="inline-flex rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-0.5 mr-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'read'}
                  onClick={() => setMode('read')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    mode === 'read'
                      ? 'bg-white dark:bg-[#0F1D32] text-teal-700 dark:text-teal-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Read</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'split'}
                  onClick={() => setMode('split')}
                  className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    mode === 'split'
                      ? 'bg-white dark:bg-[#0F1D32] text-teal-700 dark:text-teal-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Split</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'edit'}
                  onClick={() => setMode('edit')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    mode === 'edit'
                      ? 'bg-white dark:bg-[#0F1D32] text-teal-700 dark:text-teal-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              </div>
            )}

            {onOpenStudyTools && (
              <button
                type="button"
                onClick={() => onOpenStudyTools(parsedDoc.plainText || content)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Study Tools</span>
              </button>
            )}

            {!readOnly && onOpenShare && (
              <button
                type="button"
                onClick={onOpenShare}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] hover:bg-[#EFECE3] dark:hover:bg-[#1E2F47] text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share</span>
              </button>
            )}

            {!readOnly && onTogglePin && (
              <button
                type="button"
                onClick={() => onTogglePin(note)}
                title={note.isPinned ? 'Unpin note' : 'Pin note'}
                aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
                className={`p-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] cursor-pointer ${
                  note.isPinned
                    ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-[#EFECE3] dark:hover:bg-[#16263D]'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
            )}

            {!readOnly && onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(note)}
                title={note.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}
                aria-label={note.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}
                className={`p-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] cursor-pointer ${
                  note.isFavorite
                    ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-500'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-[#EFECE3] dark:hover:bg-[#16263D]'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${note.isFavorite ? 'fill-amber-500' : ''}`} />
              </button>
            )}

            {!readOnly && onDuplicate && (
              <button
                type="button"
                onClick={() => onDuplicate(note)}
                title="Duplicate note"
                aria-label="Duplicate note"
                className="p-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] text-slate-600 dark:text-slate-300 hover:bg-[#EFECE3] dark:hover:bg-[#16263D] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            )}

            {!readOnly && onToggleArchive && (
              <button
                type="button"
                onClick={() => onToggleArchive(note)}
                title={note.isArchived ? 'Restore note from archive' : 'Archive note'}
                aria-label={note.isArchived ? 'Restore note' : 'Archive note'}
                className="p-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] text-slate-600 dark:text-slate-300 hover:bg-[#EFECE3] dark:hover:bg-[#16263D] cursor-pointer"
              >
                {note.isArchived ? (
                  <ArchiveRestore className="w-3.5 h-3.5" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {!readOnly && onDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete((v) => !v)}
                title="Delete note"
                aria-label="Delete note"
                className="p-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Inline Delete Confirmation */}
        {confirmDelete && !readOnly && onDelete && (
          <div
            role="alertdialog"
            aria-label="Confirm note deletion"
            className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3 flex flex-wrap items-center justify-between gap-3"
          >
            <p className="text-xs font-medium text-rose-800 dark:text-rose-200">
              Delete "{note.title}"? This removes the note and its annotations.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-[#0F1D32] border border-[#E5E1D6] dark:border-[#1E2F47] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onDelete(note)}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        )}

        {/* Title & Metadata Fields */}
        {readOnly || mode === 'read' ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-teal-700 dark:text-teal-400">{subject}</span>
              {topic && (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span>{topic}</span>
                </>
              )}
              {note.ownerDisplayName && isPublicView && (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span>By {note.ownerDisplayName}</span>
                </>
              )}
              <span aria-hidden="true">&middot;</span>
              <span className="tabular-nums">
                {stats.words} words &middot; {stats.readingMinutes} min read
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {title}
            </h2>

            {description && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {description}
              </p>
            )}

            {tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="text-[11px] font-mono text-teal-700 dark:text-teal-400 bg-[#F7F5EF] dark:bg-[#16263D] px-2 py-0.5 rounded border border-[#E5E1D6] dark:border-[#1E2F47]"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                markDirty();
              }}
              placeholder="Note title (e.g. Operating Systems — Deadlock Prevention)"
              aria-label="Note title"
              className="w-full text-lg sm:text-xl font-bold bg-transparent border-b border-[#E5E1D6] dark:border-[#1E2F47] pb-1.5 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-teal-600"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  list="studymate-subject-suggestions"
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    markDirty();
                  }}
                  placeholder="Subject name"
                  className="w-full px-3 py-1.5 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
                <datalist id="studymate-subject-suggestions">
                  {subjectOptions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Topic
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => {
                    setTopic(e.target.value);
                    markDirty();
                  }}
                  placeholder="Subtopic or chapter"
                  className="w-full px-3 py-1.5 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Short Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    markDirty();
                  }}
                  placeholder="Optional summary line"
                  className="w-full px-3 py-1.5 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>
            </div>

            {/* Tags Editor */}
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              {tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 text-[11px] font-mono bg-[#F7F5EF] dark:bg-[#16263D] text-teal-800 dark:text-teal-300 px-2 py-0.5 rounded border border-[#E5E1D6] dark:border-[#1E2F47]"
                >
                  #{t}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(t)}
                    aria-label={`Remove tag ${t}`}
                    className="hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleAddTag(tagInput);
                  }
                }}
                onBlur={() => {
                  if (tagInput.trim()) handleAddTag(tagInput);
                }}
                placeholder="Add tag + Enter"
                aria-label="Add note tag"
                className="px-2 py-0.5 text-xs bg-transparent text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none min-w-[120px]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Formatting Toolbar (only in Edit / Split modes) */}
      {!readOnly && (mode === 'edit' || mode === 'split') && (
        <div
          role="toolbar"
          aria-label="Markdown formatting toolbar"
          className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 border-b border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#0A1628]"
        >
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => applyLinePrefix('# ')}
              title="Heading 1"
              aria-label="Heading 1"
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <Heading1 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => applyLinePrefix('## ')}
              title="Heading 2"
              aria-label="Heading 2"
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <Heading2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => applyLinePrefix('### ')}
              title="Heading 3"
              aria-label="Heading 3"
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <Heading3 className="w-4 h-4" />
            </button>
            <span className="w-px h-4 bg-[#E5E1D6] dark:bg-[#1E2F47] mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={() => applyFormat('**', '**', 'bold concept')}
              title="Bold (Ctrl/Cmd+B)"
              aria-label="Bold"
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <Bold className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => applyFormat('*', '*', 'emphasis')}
              title="Italic (Ctrl/Cmd+I)"
              aria-label="Italic"
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <Italic className="w-4 h-4" />
            </button>
            <span className="w-px h-4 bg-[#E5E1D6] dark:bg-[#1E2F47] mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={() => applyLinePrefix('- ')}
              title="Bullet list"
              aria-label="Bullet list"
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => applyLinePrefix('1. ')}
              title="Numbered list"
              aria-label="Numbered list"
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <ListOrdered className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => applyLinePrefix('> ')}
              title="Callout / Quote"
              aria-label="Blockquote"
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <Quote className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => applyFormat('\n```\n', '\n```\n', 'formula or code')}
              title="Code or formula block"
              aria-label="Code or formula block"
              className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#16263D] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <Code2 className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={performSave}
            className="px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold cursor-pointer"
          >
            Save Now
          </button>
        </div>
      )}

      {/* Interactive Tip Banner in Read Mode */}
      {mode === 'read' && (
        <div className="px-5 py-2 bg-[#F7F5EF] dark:bg-[#0A1628] border-b border-[#E5E1D6] dark:border-[#1E2F47] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Highlighter className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <span>Highlight any sentence or formula below to ask AI or save a study annotation.</span>
          </span>
          {resolvedHighlights.length > 0 && (
            <span className="tabular-nums font-medium text-teal-700 dark:text-teal-400">
              {resolvedHighlights.length} highlight{resolvedHighlights.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`grid ${
          mode === 'split' && !readOnly ? 'grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E5E1D6] dark:divide-[#1E2F47]' : 'grid-cols-1'
        }`}
      >
        {/* Markdown Source Editor */}
        {!readOnly && (mode === 'edit' || mode === 'split') && (
          <div className="p-4 sm:p-5">
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                markDirty();
              }}
              onKeyDown={handleTextareaKeyDown}
              rows={18}
              aria-label="Note content editor"
              placeholder="Write your study notes using headings (#), bullet lists (-), bold (**term**), or ``` code/formula blocks..."
              className="w-full min-h-[380px] bg-transparent text-sm leading-relaxed font-mono text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none resize-y"
            />
          </div>
        )}

        {/* Rendered Safe React Note View (supports text selection & persistent highlights) */}
        {(mode === 'read' || mode === 'split') && (
          <div
            ref={readContainerRef}
            data-note-rendered-root="true"
            onMouseUp={handleReadSelection}
            onKeyUp={handleReadSelection}
            onTouchEnd={() => {
              window.setTimeout(handleReadSelection, 40);
            }}
            className="p-5 sm:p-7 space-y-4 text-slate-800 dark:text-slate-200 selection:bg-teal-200 dark:selection:bg-teal-700/70 min-h-[360px]"
          >
            {parsedDoc.blocks.length === 0 ? (
              <p className="text-sm text-slate-400 italic">
                This note is currently empty.{!readOnly ? ' Switch to Edit mode to begin writing.' : ''}
              </p>
            ) : (
              parsedDoc.blocks.map((block, bIdx) => {
                if (block.type === 'heading') {
                  const TagName = block.level === 1 ? 'h2' : block.level === 2 ? 'h3' : 'h4';
                  const headingClasses =
                    block.level === 1
                      ? 'text-xl font-bold text-slate-900 dark:text-slate-50 pt-2'
                      : block.level === 2
                        ? 'text-lg font-bold text-slate-900 dark:text-slate-100 pt-1'
                        : 'text-base font-bold text-slate-800 dark:text-slate-200';
                  return (
                    <TagName
                      key={bIdx}
                      data-block-start={block.startChar}
                      className={headingClasses}
                    >
                      {renderHighlightedInlineText(block.text, block.startChar)}
                    </TagName>
                  );
                }

                if (block.type === 'code') {
                  return (
                    <pre
                      key={bIdx}
                      data-block-start={block.startChar}
                      className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#0A1628] p-4 overflow-x-auto text-xs sm:text-[13px] font-mono leading-relaxed text-slate-900 dark:text-teal-200"
                    >
                      {block.language && (
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                          {block.language}
                        </span>
                      )}
                      <code>{block.text}</code>
                    </pre>
                  );
                }

                if (block.type === 'blockquote') {
                  return (
                    <blockquote
                      key={bIdx}
                      data-block-start={block.startChar}
                      className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] px-4 py-3 text-sm italic text-slate-700 dark:text-slate-300"
                    >
                      {renderHighlightedInlineText(block.text, block.startChar)}
                    </blockquote>
                  );
                }

                if (block.type === 'list') {
                  const ListTag = block.ordered ? 'ol' : 'ul';
                  return (
                    <ListTag
                      key={bIdx}
                      className={`space-y-1.5 pl-5 text-sm leading-relaxed ${
                        block.ordered ? 'list-decimal' : 'list-disc'
                      }`}
                    >
                      {block.items.map((item, iIdx) => (
                        <li key={iIdx} data-block-start={item.startChar}>
                          {renderHighlightedInlineText(item.text, item.startChar)}
                        </li>
                      ))}
                    </ListTag>
                  );
                }

                return (
                  <p
                    key={bIdx}
                    data-block-start={block.startChar}
                    className="text-sm leading-7 text-slate-800 dark:text-slate-200"
                  >
                    {renderHighlightedInlineText(block.text, block.startChar)}
                  </p>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
