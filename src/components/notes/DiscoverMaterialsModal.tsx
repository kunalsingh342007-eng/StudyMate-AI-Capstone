import React, { useState, useEffect } from 'react';
import {
  Search,
  Globe,
  ExternalLink,
  Download,
  X,
  RefreshCw,
  AlertCircle,
  BookOpen,
} from 'lucide-react';
import { DiscoveredStudyResource, StudyNote } from '../../types';
import { ApiClient } from '../../services/api/apiClient';
import { Badge } from '../ui/Common';

interface DiscoverMaterialsModalProps {
  open: boolean;
  defaultSubject?: string;
  onClose: () => void;
  onAddNote: (createdNote: StudyNote) => void;
}

export const DiscoverMaterialsModal: React.FC<DiscoverMaterialsModalProps> = ({
  open,
  defaultSubject,
  onClose,
  onAddNote,
}) => {
  const [queryText, setQueryText] = useState('');
  const [subject, setSubject] = useState(defaultSubject || '');
  const [resources, setResources] = useState<DiscoveredStudyResource[]>([]);
  const [providersChecked, setProvidersChecked] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubject(defaultSubject || '');
  }, [open, defaultSubject]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = queryText.trim();
    if (q.length < 2) return;
    setSearching(true);
    setError(null);
    try {
      const res = await ApiClient.discoverStudyMaterials(q);
      setResources(res.resources || []);
      setProvidersChecked(res.providersChecked || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleSaveExternalLink = (res: DiscoveredStudyResource) => {
    const now = new Date().toISOString();
    const targetUrl = res.pdfUrl || res.landingUrl || '';
    const note: StudyNote = {
      id: `note-ext-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: res.title,
      description: res.abstractSnippet || `${res.sourceProvider} open-access paper`,
      subject: subject.trim() || 'Research & Reading',
      topic: res.authors.slice(0, 2).join(', ') || undefined,
      content: [
        `# ${res.title}`,
        '',
        `**Source:** ${res.sourceProvider}${res.year ? ` (${res.year})` : ''}`,
        res.authors.length ? `**Authors:** ${res.authors.join(', ')}` : '',
        res.license ? `**License:** ${res.license}` : '',
        targetUrl ? `**External URL:** ${targetUrl}` : '',
        '',
        res.abstractSnippet ? `## Abstract\n${res.abstractSnippet}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      tags: [res.sourceProvider.toLowerCase(), 'open-access', ...(res.year ? [String(res.year)] : [])],
      isPinned: false,
      isFavorite: false,
      isArchived: false,
      sourceType: 'pdf_external',
      visibility: 'private',
      sharedWithUids: [],
      pdfMetadata: {
        fileName: `${res.title.slice(0, 48).replace(/[^a-zA-Z0-9._-]+/g, '_')}.pdf`,
        mimeType: 'application/pdf',
        externalUrl: targetUrl,
        storageMode: 'external_link',
      },
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    onAddNote(note);
    onClose();
  };

  const handleImportCopy = async (res: DiscoveredStudyResource) => {
    if (!res.pdfUrl) return;
    setImportingId(res.id);
    setError(null);
    try {
      const imported = await ApiClient.importExternalPdf(
        res.pdfUrl,
        `${res.title.slice(0, 60)}.pdf`
      );
      const now = new Date().toISOString();
      const note: StudyNote = {
        id: `note-extpdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: res.title,
        description: res.abstractSnippet || `${res.sourceProvider} open-access PDF copy`,
        subject: subject.trim() || 'Research & Reading',
        topic: res.authors.slice(0, 2).join(', ') || undefined,
        content: res.abstractSnippet || '',
        tags: [res.sourceProvider.toLowerCase(), 'open-access', 'pdf'],
        isPinned: false,
        isFavorite: false,
        isArchived: false,
        sourceType: 'pdf_external',
        visibility: 'private',
        sharedWithUids: [],
        pdfMetadata: {
          fileId: imported.fileId,
          fileName: imported.fileName,
          mimeType: imported.mimeType,
          sizeBytes: imported.sizeBytes,
          externalUrl: imported.sourceUrl,
          lastReadPage: 1,
          storageMode: 'server',
        },
        lastOpenedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      onAddNote(note);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not download this PDF directly. You can still save the external link.'
      );
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-label="Discover Open-Access Study Materials"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#E5E1D6] dark:border-[#1E2F47]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-bold">Discover Open-Access Study Materials</h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Searches official OpenAlex &amp; arXiv APIs for openly accessible papers and study PDFs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close discovery dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSearch}
          className="px-6 py-3.5 border-b border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#0A1628] flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search topic (e.g. dynamic programming, virtual memory, attention mechanism)"
              aria-label="Search open-access academic papers"
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          </div>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Save under subject..."
            aria-label="Target subject"
            className="sm:w-44 px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
          <button
            type="submit"
            disabled={searching || queryText.trim().length < 2}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
          >
            {searching ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>Search</span>
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-3 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {providersChecked.length > 0 && !searching && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Providers queried: {providersChecked.join(', ')} &middot; {resources.length} open-access result{resources.length === 1 ? '' : 's'}
            </p>
          )}

          {!searching && resources.length === 0 && (
            <div className="py-12 text-center space-y-2">
              <BookOpen className="w-7 h-7 text-teal-700 dark:text-teal-400 mx-auto" />
              <p className="text-xs sm:text-sm font-semibold">
                {providersChecked.length > 0
                  ? 'No open-access results matched this query.'
                  : 'Enter a topic above to search arXiv and OpenAlex.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Save any result as an external study link or import an open-access PDF copy directly into My Notes.
              </p>
            </div>
          )}

          {resources.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={item.sourceProvider === 'arXiv' ? 'primary' : 'purple'} size="sm">
                  {item.sourceProvider}
                </Badge>
                {item.year && (
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {item.year}
                  </span>
                )}
                {item.license && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    License: {item.license}
                  </span>
                )}
              </div>

              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {item.title}
              </h3>

              {item.authors.length > 0 && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {item.authors.join(', ')}
                </p>
              )}

              {item.abstractSnippet && (
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-3">
                  {item.abstractSnippet}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {item.pdfUrl && item.isOpenAccess && (
                  <button
                    type="button"
                    disabled={importingId === item.id}
                    onClick={() => handleImportCopy(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {importingId === item.id ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>Import Open-Access PDF</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleSaveExternalLink(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] hover:bg-[#EFECE3] dark:hover:bg-[#1E2F47] text-xs font-semibold cursor-pointer"
                >
                  <span>Save External Link</span>
                </button>

                {item.landingUrl && (
                  <a
                    href={item.landingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>View Source</span>
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
