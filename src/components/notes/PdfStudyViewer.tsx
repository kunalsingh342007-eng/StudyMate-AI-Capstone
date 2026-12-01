import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Search,
  ListTree,
  Sparkles,
  Share2,
  Pin,
  Star,
  Archive,
  ArchiveRestore,
  Trash2,
  ExternalLink,
  AlertTriangle,
  FileWarning,
  RefreshCw,
  BookOpen,
  Lock,
  Globe,
  Users,
  X,
} from 'lucide-react';
import { StudyNote, NoteHighlight } from '../../types';
import { ApiClient } from '../../services/api/apiClient';
import {
  computeOccurrenceIndex,
  extractSurroundingContext,
  HIGHLIGHT_COLOR_STYLES,
} from '../../utils/noteTextUtils';
import { Badge } from '../ui/Common';
import { TextSelectionContext } from './SelectionToolbar';

// Configure worker safely in browser builds (avoid breaking Node/Vitest environments)
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
  } catch {
    // Worker URL fallback handled gracefully
  }
}

interface PdfStudyViewerProps {
  note: StudyNote;
  highlights: NoteHighlight[];
  readOnly: boolean;
  shareToken?: string;
  onUpdateReadingProgress: (page: number, pageCount?: number, isScanned?: boolean) => void;
  onSelectPassage: (selection: TextSelectionContext) => void;
  onClickHighlight: (highlight: NoteHighlight) => void;
  onOpenStudyTools?: (extractedText: string) => void;
  onOpenShare?: () => void;
  onTogglePin?: (note: StudyNote) => void;
  onToggleFavorite?: (note: StudyNote) => void;
  onToggleArchive?: (note: StudyNote) => void;
  onDelete?: (note: StudyNote) => void;
  onImportExternalCopy?: (url: string, fileName: string) => void;
}

interface OutlineEntry {
  title: string;
  pageNumber: number | null;
}

export const PdfStudyViewer: React.FC<PdfStudyViewerProps> = ({
  note,
  highlights,
  readOnly,
  shareToken,
  onUpdateReadingProgress,
  onSelectPassage,
  onClickHighlight,
  onOpenStudyTools,
  onOpenShare,
  onTogglePin,
  onToggleFavorite,
  onToggleArchive,
  onDelete,
  onImportExternalCopy,
}) => {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(note.pdfMetadata?.pageCount || 1);
  const [currentPage, setCurrentPage] = useState<number>(note.pdfMetadata?.lastReadPage || 1);
  const [pageInput, setPageInput] = useState<string>(String(note.pdfMetadata?.lastReadPage || 1));
  const [zoom, setZoom] = useState<number>(1.15);
  const [fitWidthMode, setFitWidthMode] = useState<boolean>(true);
  const [isScannedPdf, setIsScannedPdf] = useState<boolean>(Boolean(note.pdfMetadata?.isScanned));
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
  const [showOutline, setShowOutline] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchMatches, setSearchMatches] = useState<number[]>([]);
  const [searchCursor, setSearchCursor] = useState(0);
  const [searching, setSearching] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pagePlainText, setPagePlainText] = useState('');
  const [extractedFullSample, setExtractedFullSample] = useState('');

  const viewerRootRef = useRef<HTMLDivElement | null>(null);
  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const textLayerTaskRef = useRef<pdfjsLib.TextLayer | null>(null);
  const pageTextCacheRef = useRef<Map<number, string>>(new Map());

  const pageHighlights = useMemo(
    () =>
      highlights.filter(
        (h) => h.noteId === note.id && h.sourceType === 'pdf' && h.pageNumber === currentPage
      ),
    [highlights, note.id, currentPage]
  );

  // Load PDF bytes whenever note or file reference changes
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;
    pageTextCacheRef.current.clear();
    setConfirmDelete(false);
    setOutline([]);
    setSearchMatches([]);
    setExtractedFullSample('');

    const loadDocument = async () => {
      const meta = note.pdfMetadata;
      if (!meta) {
        setLoadError('PDF metadata is missing for this item.');
        return;
      }

      if (meta.storageMode === 'drive_link' && !meta.fileId) {
        setPdfDoc(null);
        setLoadError(
          'This item is linked to Google Drive. Open it directly in Drive or import a PDF copy into StudyMate for inline reading and AI selection.'
        );
        return;
      }

      setLoadingPdf(true);
      setLoadError(null);
      try {
        let buffer: ArrayBuffer;
        if ((meta.storageMode === 'server' || meta.storageMode === 'local_cache') && meta.fileId) {
          buffer = await ApiClient.fetchNotePdfArrayBuffer(meta.fileId, shareToken, meta.sizeBytes);
        } else if (meta.externalUrl) {
          const res = await fetch(meta.externalUrl);
          if (!res.ok) {
            throw new Error('Could not stream remote PDF directly from the publisher.');
          }
          buffer = await res.arrayBuffer();
        } else {
          throw new Error('No PDF file location was found.');
        }

        if (cancelled) return;
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        setPdfDoc(loadedDoc);
        const total = loadedDoc.numPages || 1;
        setNumPages(total);
        const startPage = Math.max(1, Math.min(total, meta.lastReadPage || 1));
        setCurrentPage(startPage);
        setPageInput(String(startPage));

        // Sample first up to 5 pages for scanned-PDF detection & Study Tools context
        const sampleLimit = Math.min(total, 5);
        let totalChars = 0;
        const sampleChunks: string[] = [];
        for (let p = 1; p <= sampleLimit; p++) {
          try {
            const page = await loadedDoc.getPage(p);
            const tc = await page.getTextContent();
            const text = tc.items
              .map((item) => ('str' in item ? item.str : ''))
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim();
            pageTextCacheRef.current.set(p, text);
            totalChars += text.length;
            if (text) sampleChunks.push(`[Page ${p}]\n${text}`);
          } catch {
            // ignore page sample failure
          }
        }
        if (cancelled) return;

        const scanned = totalChars < 25;
        setIsScannedPdf(scanned);
        setExtractedFullSample(sampleChunks.join('\n\n'));
        onUpdateReadingProgress(startPage, total, scanned);

        // Load PDF outline/TOC if available
        try {
          const rawOutline = await loadedDoc.getOutline();
          if (rawOutline && rawOutline.length > 0 && !cancelled) {
            const entries: OutlineEntry[] = [];
            for (const item of rawOutline.slice(0, 40)) {
              let destPage: number | null = null;
              try {
                if (typeof item.dest === 'string') {
                  const dest = await loadedDoc.getDestination(item.dest);
                  if (dest && dest[0]) {
                    const idx = await loadedDoc.getPageIndex(dest[0]);
                    destPage = idx + 1;
                  }
                } else if (Array.isArray(item.dest) && item.dest[0]) {
                  const idx = await loadedDoc.getPageIndex(item.dest[0]);
                  destPage = idx + 1;
                }
              } catch {
                destPage = null;
              }
              entries.push({ title: item.title || 'Section', pageNumber: destPage });
            }
            setOutline(entries);
          }
        } catch {
          // Outline optional
        }
      } catch (err) {
        if (!cancelled) {
          setPdfDoc(null);
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Could not render this PDF directly in the browser.'
          );
        }
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    };

    loadDocument();

    return () => {
      cancelled = true;
      if (loadedDoc) {
        loadedDoc.cleanup().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id, note.pdfMetadata?.fileId, note.pdfMetadata?.externalUrl, shareToken]);

  // Render active page Canvas + TextLayer + Highlight tinting
  const renderCurrentPage = useCallback(async () => {
    if (!pdfDoc || !canvasRef.current || !textLayerRef.current) return;

    if (renderTaskRef.current) {
      renderTaskRef.current.cancel();
      renderTaskRef.current = null;
    }
    if (textLayerTaskRef.current) {
      textLayerTaskRef.current.cancel();
      textLayerTaskRef.current = null;
    }

    try {
      const page = await pdfDoc.getPage(currentPage);
      const baseViewport = page.getViewport({ scale: 1 });
      let targetScale = zoom;
      if (fitWidthMode && stageWrapperRef.current) {
        const availableWidth = Math.max(300, stageWrapperRef.current.clientWidth - 36);
        targetScale = Math.max(0.5, Math.min(2.4, availableWidth / baseViewport.width));
      }

      const viewport = page.getViewport({ scale: targetScale });
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const renderTask = page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      });
      renderTaskRef.current = renderTask;
      await renderTask.promise;

      // Render selectable PDF.js TextLayer
      const textLayerEl = textLayerRef.current;
      textLayerEl.innerHTML = '';
      textLayerEl.style.width = `${Math.floor(viewport.width)}px`;
      textLayerEl.style.height = `${Math.floor(viewport.height)}px`;
      textLayerEl.style.setProperty('--total-scale-factor', String(viewport.scale));

      const textContent = await page.getTextContent();
      const textLayer = new pdfjsLib.TextLayer({
        textContentSource: textContent,
        container: textLayerEl,
        viewport,
      });
      textLayerTaskRef.current = textLayer;
      await textLayer.render();

      const extracted = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      pageTextCacheRef.current.set(currentPage, extracted);
      setPagePlainText(extracted);

      // Apply visual highlight overlays across matching TextLayer spans
      if (pageHighlights.length > 0) {
        const spans = Array.from(textLayerEl.querySelectorAll('span')) as HTMLSpanElement[];
        const spanRanges: { el: HTMLSpanElement; start: number; end: number; text: string }[] = [];
        let cursor = 0;
        for (const sp of spans) {
          const t = sp.textContent || '';
          if (!t) continue;
          spanRanges.push({ el: sp, start: cursor, end: cursor + t.length, text: t });
          cursor += t.length;
        }
        const combined = spanRanges.map((r) => r.text).join('');
        const combinedNormalized = combined.replace(/\s+/g, ' ');

        for (const hl of pageHighlights) {
          const needle = hl.selectedText.trim();
          if (!needle) continue;
          const style = HIGHLIGHT_COLOR_STYLES[hl.color] || HIGHLIGHT_COLOR_STYLES.amber;
          let idx = combined.indexOf(needle);
          if (idx === -1) {
            const normIdx = combinedNormalized.indexOf(needle.replace(/\s+/g, ' '));
            if (normIdx !== -1) idx = normIdx;
          }
          if (idx !== -1) {
            const matchEnd = idx + needle.length;
            for (const sr of spanRanges) {
              if (sr.end > idx && sr.start < matchEnd) {
                sr.el.className = `${sr.el.className} ${style.pdfOverlayClass} cursor-pointer`.trim();
                sr.el.title = hl.comment || 'Click to inspect highlight & AI explanation';
                sr.el.onclick = (ev) => {
                  ev.stopPropagation();
                  onClickHighlight(hl);
                };
              }
            }
          } else {
            // Fallback token match on partial spans
            const words = needle.split(/\s+/).filter((w) => w.length >= 4).slice(0, 4);
            for (const sr of spanRanges) {
              if (words.some((w) => sr.text.includes(w))) {
                sr.el.className = `${sr.el.className} ${style.pdfOverlayClass} cursor-pointer`.trim();
                sr.el.title = hl.comment || hl.selectedText;
                sr.el.onclick = (ev) => {
                  ev.stopPropagation();
                  onClickHighlight(hl);
                };
              }
            }
          }
        }
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
        console.warn('[PdfStudyViewer] Page render warning:', err);
      }
    }
  }, [pdfDoc, currentPage, zoom, fitWidthMode, pageHighlights, onClickHighlight]);

  useEffect(() => {
    renderCurrentPage();
  }, [renderCurrentPage]);

  useEffect(() => {
    if (!fitWidthMode) return;
    const handleResize = () => {
      renderCurrentPage();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [fitWidthMode, renderCurrentPage]);

  const goToPage = (target: number) => {
    const clamped = Math.max(1, Math.min(numPages, target));
    setCurrentPage(clamped);
    setPageInput(String(clamped));
    onUpdateReadingProgress(clamped, numPages, isScannedPdf);
  };

  const handleTextLayerSelection = () => {
    const layer = textLayerRef.current;
    if (!layer || typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!layer.contains(range.commonAncestorContainer)) return;

    const selectedText = sel.toString().replace(/\s+/g, ' ').trim();
    if (selectedText.length < 2) return;

    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;

    const fullPageText = pageTextCacheRef.current.get(currentPage) || pagePlainText;
    const foundAt = fullPageText.indexOf(selectedText);
    const startOffset = foundAt !== -1 ? foundAt : undefined;
    const endOffset = foundAt !== -1 ? foundAt + selectedText.length : undefined;

    onSelectPassage({
      text: selectedText,
      sourceType: 'pdf',
      pageNumber: currentPage,
      startOffset,
      endOffset,
      contextBefore:
        startOffset !== undefined
          ? fullPageText.slice(Math.max(0, startOffset - 24), startOffset)
          : undefined,
      contextAfter:
        endOffset !== undefined
          ? fullPageText.slice(endOffset, Math.min(fullPageText.length, endOffset + 24))
          : undefined,
      occurrenceIndex:
        startOffset !== undefined
          ? computeOccurrenceIndex(fullPageText, selectedText, startOffset)
          : undefined,
      surroundingContext: extractSurroundingContext(fullPageText, selectedText, startOffset),
      anchorRect: {
        top: rect.top,
        left: rect.left,
        bottom: rect.bottom,
        width: rect.width,
      },
    });
  };

  const handleSearchPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim().toLowerCase();
    if (!q || !pdfDoc) return;
    setSearching(true);
    const hits: number[] = [];
    try {
      for (let p = 1; p <= numPages; p++) {
        let txt = pageTextCacheRef.current.get(p);
        if (txt === undefined) {
          const page = await pdfDoc.getPage(p);
          const tc = await page.getTextContent();
          txt = tc.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ')
            .replace(/\s+/g, ' ');
          pageTextCacheRef.current.set(p, txt);
        }
        if (txt.toLowerCase().includes(q)) {
          hits.push(p);
        }
      }
      setSearchMatches(hits);
      setSearchCursor(0);
      if (hits.length > 0) {
        goToPage(hits[0]);
      }
    } finally {
      setSearching(false);
    }
  };

  const toggleFullscreen = async () => {
    if (!viewerRootRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await viewerRootRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const gatherStudyTextForModal = async (): Promise<string> => {
    if (extractedFullSample) return extractedFullSample;
    if (!pdfDoc) return pagePlainText || note.content || '';
    const chunks: string[] = [];
    const cap = Math.min(pdfDoc.numPages, 12);
    for (let p = 1; p <= cap; p++) {
      let txt = pageTextCacheRef.current.get(p);
      if (!txt) {
        const pg = await pdfDoc.getPage(p);
        const tc = await pg.getTextContent();
        txt = tc.items.map((item) => ('str' in item ? item.str : '')).join(' ').trim();
        pageTextCacheRef.current.set(p, txt);
      }
      if (txt) chunks.push(`[Page ${p}]\n${txt}`);
    }
    return chunks.join('\n\n');
  };

  const visibility = note.visibility || 'private';

  return (
    <div
      ref={viewerRootRef}
      className={`bg-white dark:bg-[#0F1D32] rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] shadow-2xs overflow-hidden flex flex-col ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none' : ''
      }`}
    >
      {/* Document Info + Top Action Bar */}
      <div className="p-4 sm:p-5 border-b border-[#E5E1D6] dark:border-[#1E2F47] space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {visibility === 'public' ? (
                <Badge variant="success" size="sm">
                  <Globe className="w-3 h-3" />
                  <span>Public Library</span>
                </Badge>
              ) : visibility === 'shared' ? (
                <Badge variant="purple" size="sm">
                  <Users className="w-3 h-3" />
                  <span>Shared</span>
                </Badge>
              ) : (
                <Badge variant="default" size="sm">
                  <Lock className="w-3 h-3" />
                  <span>Private</span>
                </Badge>
              )}
              <Badge variant="primary" size="sm">
                PDF Document
              </Badge>
              {readOnly && (
                <Badge variant="warning" size="sm">
                  View-only
                </Badge>
              )}
              <span className="font-semibold text-teal-700 dark:text-teal-400">{note.subject}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
              {note.title}
            </h2>
            {note.pdfMetadata?.fileName && (
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {note.pdfMetadata.fileName}
                {note.pdfMetadata.sizeBytes
                  ? ` · ${(note.pdfMetadata.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
                  : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {onOpenStudyTools && !isScannedPdf && (
              <button
                type="button"
                onClick={async () => {
                  const text = await gatherStudyTextForModal();
                  onOpenStudyTools(text);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Study Tools</span>
              </button>
            )}

            {!readOnly && onOpenShare && (
              <button
                type="button"
                onClick={onOpenShare}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] hover:bg-[#EFECE3] dark:hover:bg-[#1E2F47] text-xs font-semibold cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            )}

            {!readOnly && onTogglePin && (
              <button
                type="button"
                onClick={() => onTogglePin(note)}
                aria-label={note.isPinned ? 'Unpin PDF' : 'Pin PDF'}
                className={`p-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] cursor-pointer ${
                  note.isPinned ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/30' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
            )}

            {!readOnly && onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(note)}
                aria-label={note.isFavorite ? 'Remove favorite' : 'Favorite PDF'}
                className={`p-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] cursor-pointer ${
                  note.isFavorite ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/30' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${note.isFavorite ? 'fill-amber-500' : ''}`} />
              </button>
            )}

            {!readOnly && onToggleArchive && (
              <button
                type="button"
                onClick={() => onToggleArchive(note)}
                aria-label={note.isArchived ? 'Restore PDF' : 'Archive PDF'}
                className="p-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {note.isArchived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
              </button>
            )}

            {!readOnly && onDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete((v) => !v)}
                aria-label="Delete PDF"
                className="p-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {confirmDelete && !readOnly && onDelete && (
          <div
            role="alertdialog"
            className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="text-xs font-medium text-rose-800 dark:text-rose-200">
              Delete "{note.title}" and its stored PDF file?
            </span>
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
      </div>

      {/* PDF Reader Control Bar */}
      {pdfDoc && (
        <div className="px-4 py-2.5 border-b border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#0A1628] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - 1)}
              aria-label="Previous PDF page"
              className="p-1.5 rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number(pageInput);
                if (Number.isFinite(parsed)) goToPage(parsed);
              }}
              className="inline-flex items-center gap-1 text-xs tabular-nums"
            >
              <input
                type="text"
                inputMode="numeric"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                aria-label="Current page number"
                className="w-12 text-center py-1 rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-xs font-semibold"
              />
              <span className="text-slate-500 dark:text-slate-400">/ {numPages}</span>
            </form>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => goToPage(currentPage + 1)}
              aria-label="Next PDF page"
              className="p-1.5 rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setFitWidthMode(false);
                setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))));
              }}
              aria-label="Zoom out"
              className="p-1.5 rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFitWidthMode((v) => !v)}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold tabular-nums cursor-pointer ${
                fitWidthMode
                  ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-600'
                  : 'bg-white dark:bg-[#0F1D32] border-[#E5E1D6] dark:border-[#1E2F47]'
              }`}
            >
              {fitWidthMode ? 'Fit Width' : `${Math.round(zoom * 100)}%`}
            </button>
            <button
              type="button"
              onClick={() => {
                setFitWidthMode(false);
                setZoom((z) => Math.min(2.6, Number((z + 0.15).toFixed(2))));
              }}
              aria-label="Zoom in"
              className="p-1.5 rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            {outline.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOutline((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                  showOutline
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white dark:bg-[#0F1D32] border-[#E5E1D6] dark:border-[#1E2F47]'
                }`}
              >
                <ListTree className="w-3.5 h-3.5" />
                <span>Contents</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSearch((v) => !v)}
              aria-label="Search PDF text"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                showSearch
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white dark:bg-[#0F1D32] border-[#E5E1D6] dark:border-[#1E2F47]'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Find</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen PDF viewer'}
              className="p-1.5 rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      )}

      {/* Search Bar inside PDF */}
      {showSearch && pdfDoc && (
        <form
          onSubmit={handleSearchPdf}
          className="px-4 py-2 border-b border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] flex flex-wrap items-center gap-2"
        >
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search text across PDF pages..."
            aria-label="Search text inside PDF"
            className="flex-1 min-w-[180px] px-2.5 py-1 text-xs rounded-lg border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
          <button
            type="submit"
            disabled={searching || !searchTerm.trim()}
            className="px-3 py-1 rounded-lg bg-teal-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {searching ? 'Searching...' : 'Find'}
          </button>
          {searchMatches.length > 0 && (
            <div className="flex items-center gap-1.5 text-xs tabular-nums">
              <span className="text-slate-600 dark:text-slate-300">
                Match {searchCursor + 1} of {searchMatches.length} (p.{searchMatches[searchCursor]})
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = (searchCursor + 1) % searchMatches.length;
                  setSearchCursor(next);
                  goToPage(searchMatches[next]);
                }}
                className="px-2 py-0.5 rounded border border-[#E5E1D6] dark:border-[#1E2F47] cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowSearch(false)}
            aria-label="Close PDF search"
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Scanned / Image-Only PDF Honest Notice */}
      {pdfDoc && isScannedPdf && (
        <div
          role="status"
          className="px-4 py-3 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200"
        >
          <FileWarning className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <span>
            This PDF appears to be scanned or image-only with little or no selectable text. Text selection and AI passage explanations require OCR or a text-based PDF.
          </span>
        </div>
      )}

      {/* PDF Stage + Optional Outline Drawer */}
      <div className="flex flex-1 min-h-[460px] bg-[#EFECE3]/60 dark:bg-[#07101E]">
        {showOutline && outline.length > 0 && (
          <aside
            aria-label="PDF Document Outline"
            className="w-64 shrink-0 border-r border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] p-3 overflow-y-auto max-h-[680px] space-y-1"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-2 pb-1">
              Table of Contents
            </div>
            {outline.map((item, idx) => (
              <button
                key={idx}
                type="button"
                disabled={!item.pageNumber}
                onClick={() => item.pageNumber && goToPage(item.pageNumber)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#F7F5EF] dark:hover:bg-[#16263D] flex items-center justify-between gap-2 disabled:opacity-50 cursor-pointer"
              >
                <span className="truncate">{item.title}</span>
                {item.pageNumber && (
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                    {item.pageNumber}
                  </span>
                )}
              </button>
            ))}
          </aside>
        )}

        <div
          ref={stageWrapperRef}
          className="flex-1 overflow-auto p-4 sm:p-6 flex flex-col items-center justify-start max-h-[740px]"
        >
          {loadingPdf && (
            <div className="py-16 text-center space-y-2.5">
              <RefreshCw className="w-6 h-6 animate-spin text-teal-700 dark:text-teal-400 mx-auto" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Loading PDF pages & selectable text layer...
              </p>
            </div>
          )}

          {loadError && !loadingPdf && (
            <div className="max-w-lg my-8 rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] p-6 text-center space-y-4">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-600 flex items-center justify-center mx-auto">
                {note.pdfMetadata?.storageMode === 'drive_link' ? (
                  <BookOpen className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold">
                  {note.pdfMetadata?.storageMode === 'drive_link'
                    ? 'Linked Google Drive Document'
                    : 'Inline PDF Preview Unavailable'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {loadError}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {(note.pdfMetadata?.driveWebViewLink || note.pdfMetadata?.externalUrl) && (
                  <a
                    href={note.pdfMetadata?.driveWebViewLink || note.pdfMetadata?.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Original Link</span>
                  </a>
                )}
                {!readOnly &&
                  note.pdfMetadata?.storageMode === 'external_link' &&
                  note.pdfMetadata?.externalUrl &&
                  onImportExternalCopy && (
                    <button
                      type="button"
                      onClick={() =>
                        onImportExternalCopy(
                          note.pdfMetadata!.externalUrl!,
                          note.pdfMetadata!.fileName || `${note.title}.pdf`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-xs font-semibold cursor-pointer"
                    >
                      <span>Import Open-Access Copy to StudyMate</span>
                    </button>
                  )}
              </div>
            </div>
          )}

          {pdfDoc && !loadingPdf && !loadError && (
            <div className="studymate-pdf-page relative bg-white shadow-lg border border-[#E5E1D6] dark:border-[#1E2F47]">
              <canvas ref={canvasRef} className="block" />
              <div
                ref={textLayerRef}
                className="textLayer"
                onMouseUp={handleTextLayerSelection}
                onKeyUp={handleTextLayerSelection}
                onTouchEnd={() => {
                  window.setTimeout(handleTextLayerSelection, 50);
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
