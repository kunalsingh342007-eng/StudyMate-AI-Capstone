import React, { useState, useEffect } from 'react';
import { Upload, FileText, X, AlertCircle, RefreshCw } from 'lucide-react';
import { StudyNote } from '../../types';
import { ApiClient } from '../../services/api/apiClient';

interface UploadPdfModalProps {
  open: boolean;
  availableSubjects: string[];
  defaultSubject?: string;
  onClose: () => void;
  onUploaded: (createdNote: StudyNote) => void;
}

const MAX_PDF_BYTES = 15 * 1024 * 1024;

export const UploadPdfModal: React.FC<UploadPdfModalProps> = ({
  open,
  availableSubjects,
  defaultSubject,
  onClose,
  onUploaded,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(defaultSubject || '');
  const [topic, setTopic] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [description, setDescription] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ percent: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setTitle('');
    setSubject(defaultSubject || availableSubjects[0] || '');
    setTopic('');
    setTagsText('');
    setDescription('');
    setUploadProgress(null);
    setError(null);
  }, [open, defaultSubject, availableSubjects]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleFilePicked = (picked: File | null) => {
    setError(null);
    if (!picked) {
      setFile(null);
      return;
    }
    if (picked.size === 0) {
      setError('Selected PDF file is empty.');
      return;
    }
    if (picked.size > MAX_PDF_BYTES) {
      setError('PDF exceeds the 15 MB upload limit.');
      return;
    }
    const isPdfName = picked.name.toLowerCase().endsWith('.pdf');
    const isPdfMime = !picked.type || picked.type === 'application/pdf';
    if (!isPdfName && !isPdfMime) {
      setError('Please select a valid .pdf file.');
      return;
    }
    setFile(picked);
    if (!title.trim()) {
      setTitle(picked.name.replace(/\.pdf$/i, ''));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a PDF file to upload.');
      return;
    }
    setUploading(true);
    setUploadProgress({ percent: 5, label: 'Preparing upload...' });
    setError(null);
    try {
      const noteId = `note-pdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const uploaded = await ApiClient.uploadNotePdf(file, noteId, setUploadProgress);
      const now = new Date().toISOString();
      const newNote: StudyNote = {
        id: noteId,
        title: title.trim() || uploaded.fileName.replace(/\.pdf$/i, ''),
        description: description.trim() || undefined,
        subject: subject.trim() || 'General Studies',
        topic: topic.trim() || undefined,
        content: '',
        tags: tagsText
          .split(',')
          .map((t) => t.trim().replace(/^#/, ''))
          .filter(Boolean),
        isPinned: false,
        isFavorite: false,
        isArchived: false,
        sourceType: 'pdf_upload',
        visibility: 'private',
        sharedWithUids: [],
        pdfMetadata: {
          fileId: uploaded.fileId,
          fileName: uploaded.fileName,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
          lastReadPage: 1,
          storageMode: uploaded.storageMode,
        },
        lastOpenedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      onUploaded(newNote);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF upload failed.');
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-label="Upload Study PDF"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E1D6] dark:border-[#1E2F47]">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-bold">Upload PDF to Notes</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-3 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <label className="block rounded-2xl border-2 border-dashed border-[#E5E1D6] dark:border-[#1E2F47] hover:border-teal-600 p-5 text-center cursor-pointer bg-[#F7F5EF] dark:bg-[#0A1628] transition-colors">
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
              className="sr-only"
            />
            <FileText className="w-7 h-7 text-teal-700 dark:text-teal-400 mx-auto mb-2" />
            {file ? (
              <div className="space-y-0.5">
                <p className="text-xs font-bold truncate">{file.name}</p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {(file.size / (1024 * 1024)).toFixed(2)} MB &middot; Click to replace
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-xs font-semibold">Click to choose a PDF file</p>
                <p className="text-[11px] text-slate-500">
                  Validated server-side (%PDF- signature, max 15 MB, private by default)
                </p>
              </div>
            )}
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Lecture 4: Virtual Memory"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Subject</label>
              <input
                type="text"
                list="upload-pdf-subjects"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Operating Systems"
                className={inputClass}
              />
              <datalist id="upload-pdf-subjects">
                {availableSubjects.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Topic</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Paging & TLB"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Tags</label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="exam, slides, unit-2"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Short Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional study context"
              className={inputClass}
            />
          </div>

          {uploading && uploadProgress && (
            <div className="space-y-1.5 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#0A1628] p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                <span>{uploadProgress.label}</span>
                <span className="tabular-nums">{uploadProgress.percent}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#E5E1D6] dark:bg-[#1E2F47] overflow-hidden">
                <div
                  className="h-full bg-teal-600 transition-all duration-200"
                  style={{ width: `${uploadProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-[#EFECE3] dark:hover:bg-[#16263D] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!file || uploading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {uploading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload & Open PDF</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
