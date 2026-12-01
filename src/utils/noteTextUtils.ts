import { NoteHighlight, NoteHighlightColor } from '../types';

export interface InlineToken {
  type: 'text' | 'bold' | 'italic' | 'code';
  text: string;
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string; startChar: number }
  | { type: 'paragraph'; text: string; startChar: number }
  | { type: 'list'; ordered: boolean; items: { text: string; startChar: number }[] }
  | { type: 'blockquote'; text: string; startChar: number }
  | { type: 'code'; language: string; text: string; startChar: number };

export interface ParsedNoteDocument {
  blocks: MarkdownBlock[];
  plainText: string;
}

/**
 * Tokenizes inline markdown (**bold**, *italic*, `code`) into flat text tokens
 * without introducing raw HTML. The concatenation of returned token.text values
 * preserves readable plain text for deterministic character offset anchoring.
 */
export function tokenizeInlineMarkdown(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: input.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      tokens.push({ type: 'bold', text: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`') && raw.length > 2) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('*') && raw.endsWith('*') && raw.length > 2) {
      tokens.push({ type: 'italic', text: raw.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', text: raw });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', text: input.slice(lastIndex) });
  }
  return tokens;
}

export function stripInlineSyntax(input: string): string {
  return tokenizeInlineMarkdown(input)
    .map((t) => t.text)
    .join('');
}

/**
 * Parses StudyNote Markdown into structured, XSS-free React blocks while tracking
 * exact cumulative visible character offsets (`plainText`) so highlights anchor
 * accurately across views and survive minor edits cleanly.
 */
export function parseMarkdownDocument(markdown: string): ParsedNoteDocument {
  const normalized = (markdown || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  const plainChunks: string[] = [];
  let cursor = 0;

  const pushPlain = (text: string): number => {
    const start = cursor;
    if (plainChunks.length > 0) {
      plainChunks.push('\n');
      cursor += 1;
    }
    const actualStart = cursor;
    plainChunks.push(text);
    cursor += text.length;
    return plainChunks.length === 1 ? start : actualStart;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code / formula block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i += 1;
      }
      const text = codeLines.join('\n');
      const startChar = pushPlain(text);
      blocks.push({ type: 'code', language, text, startChar });
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3;
      const visible = stripInlineSyntax(headingMatch[2]);
      const startChar = pushPlain(visible);
      blocks.push({ type: 'heading', level, text: headingMatch[2], startChar });
      i += 1;
      continue;
    }

    // Blockquote (> ...)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const joined = quoteLines.join(' ');
      const visible = stripInlineSyntax(joined);
      const startChar = pushPlain(visible);
      blocks.push({ type: 'blockquote', text: joined, startChar });
      continue;
    }

    // Unordered / Ordered Lists
    const isUnordered = /^[-*+]\s+/.test(trimmed);
    const isOrdered = /^\d+\.\s+/.test(trimmed);
    if (isUnordered || isOrdered) {
      const ordered = isOrdered;
      const items: { text: string; startChar: number }[] = [];
      while (i < lines.length) {
        const currentTrimmed = lines[i].trim();
        const matchItem = ordered
          ? /^\d+\.\s+(.+)$/.exec(currentTrimmed)
          : /^[-*+]\s+(.+)$/.exec(currentTrimmed);
        if (!matchItem) break;
        const itemRaw = matchItem[1];
        const visible = stripInlineSyntax(itemRaw);
        const startChar = pushPlain(visible);
        items.push({ text: itemRaw, startChar });
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    // Paragraph (contiguous non-special lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        /^(#{1,3})\s+/.test(cur) ||
        cur.startsWith('>') ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    const paraRaw = paraLines.join(' ');
    const visible = stripInlineSyntax(paraRaw);
    const startChar = pushPlain(visible);
    blocks.push({ type: 'paragraph', text: paraRaw, startChar });
  }

  return {
    blocks,
    plainText: plainChunks.join(''),
  };
}

export interface ResolvedHighlightSpan {
  highlight: NoteHighlight;
  start: number;
  end: number;
}

/**
 * Resolves a stored NoteHighlight against the current rendered plainText.
 * 1. Exact [startOffset, endOffset] match
 * 2. Context-anchored match (`contextBefore + selectedText + contextAfter`)
 * 3. Occurrence-indexed match or nearest exact substring fallback
 */
export function resolveHighlightSpan(
  plainText: string,
  highlight: NoteHighlight
): ResolvedHighlightSpan | null {
  const quote = (highlight.selectedText || '').trim();
  if (!quote || !plainText) return null;

  if (
    typeof highlight.startOffset === 'number' &&
    typeof highlight.endOffset === 'number' &&
    highlight.startOffset >= 0 &&
    highlight.endOffset <= plainText.length
  ) {
    const slice = plainText.slice(highlight.startOffset, highlight.endOffset);
    if (slice === highlight.selectedText || slice.trim() === quote) {
      return {
        highlight,
        start: highlight.startOffset,
        end: highlight.endOffset,
      };
    }
  }

  const before = highlight.contextBefore || '';
  const after = highlight.contextAfter || '';
  if (before || after) {
    const composite = `${before}${highlight.selectedText}${after}`;
    const compIdx = plainText.indexOf(composite);
    if (compIdx !== -1) {
      const start = compIdx + before.length;
      return {
        highlight,
        start,
        end: start + highlight.selectedText.length,
      };
    }
  }

  // Find all exact occurrences
  const occurrences: number[] = [];
  let searchFrom = 0;
  while (searchFrom < plainText.length) {
    const idx = plainText.indexOf(highlight.selectedText, searchFrom);
    if (idx === -1) break;
    occurrences.push(idx);
    searchFrom = idx + Math.max(1, highlight.selectedText.length);
  }

  if (occurrences.length === 0) {
    return null;
  }

  if (
    typeof highlight.occurrenceIndex === 'number' &&
    highlight.occurrenceIndex >= 0 &&
    highlight.occurrenceIndex < occurrences.length
  ) {
    const start = occurrences[highlight.occurrenceIndex];
    return {
      highlight,
      start,
      end: start + highlight.selectedText.length,
    };
  }

  if (typeof highlight.startOffset === 'number') {
    let best = occurrences[0];
    let bestDist = Math.abs(best - highlight.startOffset);
    for (const pos of occurrences) {
      const dist = Math.abs(pos - highlight.startOffset);
      if (dist < bestDist) {
        best = pos;
        bestDist = dist;
      }
    }
    return {
      highlight,
      start: best,
      end: best + highlight.selectedText.length,
    };
  }

  const first = occurrences[0];
  return {
    highlight,
    start: first,
    end: first + highlight.selectedText.length,
  };
}

export function computeOccurrenceIndex(
  fullText: string,
  selectedText: string,
  startOffset: number
): number {
  if (!fullText || !selectedText) return 0;
  let count = 0;
  let pos = 0;
  while (pos < startOffset) {
    const found = fullText.indexOf(selectedText, pos);
    if (found === -1 || found >= startOffset) break;
    count += 1;
    pos = found + Math.max(1, selectedText.length);
  }
  return count;
}

export function extractSurroundingContext(
  fullText: string,
  selectedText: string,
  startOffset?: number,
  radius: number = 420
): string {
  if (!fullText) return '';
  let anchor = typeof startOffset === 'number' && startOffset >= 0 ? startOffset : -1;
  if (anchor === -1 && selectedText) {
    anchor = fullText.indexOf(selectedText);
  }
  if (anchor === -1) {
    return fullText.slice(0, radius * 2);
  }
  const from = Math.max(0, anchor - radius);
  const to = Math.min(fullText.length, anchor + (selectedText?.length || 0) + radius);
  return fullText.slice(from, to);
}

export function countNoteWords(text: string): { words: number; readingMinutes: number } {
  const clean = (text || '').replace(/[`#*>\-_]/g, ' ').trim();
  if (!clean) return { words: 0, readingMinutes: 0 };
  const words = clean.split(/\s+/).filter(Boolean).length;
  const readingMinutes = Math.max(1, Math.ceil(words / 200));
  return { words, readingMinutes };
}

export const HIGHLIGHT_COLOR_STYLES: Record<
  NoteHighlightColor,
  {
    label: string;
    swatch: string;
    markClass: string;
    pdfOverlayClass: string;
    borderAccent: string;
  }
> = {
  amber: {
    label: 'Warm Amber',
    swatch: 'bg-amber-300 dark:bg-amber-500/70',
    markClass:
      'bg-amber-200/80 dark:bg-amber-500/30 text-slate-900 dark:text-amber-100 rounded-xs px-0.5 border-b border-amber-500/60',
    pdfOverlayClass: 'bg-amber-300/40 dark:bg-amber-400/30 border-b border-amber-500/70',
    borderAccent: 'border-amber-400 dark:border-amber-500',
  },
  teal: {
    label: 'Study Teal',
    swatch: 'bg-teal-300 dark:bg-teal-500/70',
    markClass:
      'bg-teal-200/75 dark:bg-teal-500/30 text-slate-900 dark:text-teal-100 rounded-xs px-0.5 border-b border-teal-600/60',
    pdfOverlayClass: 'bg-teal-300/35 dark:bg-teal-400/30 border-b border-teal-500/70',
    borderAccent: 'border-teal-500 dark:border-teal-400',
  },
  lime: {
    label: 'Fresh Lime',
    swatch: 'bg-lime-300 dark:bg-lime-500/70',
    markClass:
      'bg-lime-200/80 dark:bg-lime-500/30 text-slate-900 dark:text-lime-100 rounded-xs px-0.5 border-b border-lime-600/60',
    pdfOverlayClass: 'bg-lime-300/35 dark:bg-lime-400/30 border-b border-lime-500/70',
    borderAccent: 'border-lime-500 dark:border-lime-400',
  },
  rose: {
    label: 'Important Rose',
    swatch: 'bg-rose-300 dark:bg-rose-500/70',
    markClass:
      'bg-rose-200/80 dark:bg-rose-500/30 text-slate-900 dark:text-rose-100 rounded-xs px-0.5 border-b border-rose-500/60',
    pdfOverlayClass: 'bg-rose-300/35 dark:bg-rose-400/30 border-b border-rose-500/70',
    borderAccent: 'border-rose-500 dark:border-rose-400',
  },
  sky: {
    label: 'Sky Blue',
    swatch: 'bg-sky-300 dark:bg-sky-500/70',
    markClass:
      'bg-sky-200/80 dark:bg-sky-500/30 text-slate-900 dark:text-sky-100 rounded-xs px-0.5 border-b border-sky-500/60',
    pdfOverlayClass: 'bg-sky-300/35 dark:bg-sky-400/30 border-b border-sky-500/70',
    borderAccent: 'border-sky-500 dark:border-sky-400',
  },
};
