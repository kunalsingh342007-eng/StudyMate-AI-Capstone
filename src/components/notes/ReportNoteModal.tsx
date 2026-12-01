import React, { useState, useEffect } from 'react';
import { Flag, X, AlertCircle, Check } from 'lucide-react';
import { NoteReportReason } from '../../types';
import { ApiClient } from '../../services/api/apiClient';
import { FirestoreService } from '../../services/firebase/firestoreService';

interface ReportNoteModalProps {
  open: boolean;
  noteId: string;
  noteTitle: string;
  reporterUid: string;
  onClose: () => void;
  onSubmitted: () => void;
}

const REASONS: { id: NoteReportReason; label: string }[] = [
  { id: 'copyright', label: 'Copyright or unauthorized textbook scan' },
  { id: 'inaccurate', label: 'Factually incorrect or misleading study material' },
  { id: 'spam', label: 'Spam or promotional content' },
  { id: 'inappropriate', label: 'Abusive or inappropriate content' },
  { id: 'other', label: 'Other issue' },
];

export const ReportNoteModal: React.FC<ReportNoteModalProps> = ({
  open,
  noteId,
  noteTitle,
  reporterUid,
  onClose,
  onSubmitted,
}) => {
  const [reason, setReason] = useState<NoteReportReason>('copyright_infringement');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDetails('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const report = await ApiClient.submitWorkspaceReport(noteId, reason, details.trim() || undefined);
      await FirestoreService.submitNoteReport({
        ...report,
        reporterUid,
      }).catch(() => {});
      onSubmitted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-label="Report Public Note"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E1D6] dark:border-[#1E2F47]">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-rose-600" />
            <h2 className="text-sm font-bold">Report Public Material</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Reporting: <span className="font-semibold text-slate-900 dark:text-slate-100">{noteTitle}</span>
          </p>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-3 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold">Reason</label>
            {REASONS.map((r) => (
              <label
                key={r.id}
                className="flex items-center gap-2 text-xs cursor-pointer p-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] hover:bg-[#F7F5EF] dark:hover:bg-[#16263D]"
              >
                <input
                  type="radio"
                  name="note-report-reason"
                  checked={reason === r.id}
                  onChange={() => setReason(r.id)}
                  className="text-teal-600"
                />
                <span>{r.label}</span>
              </label>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Additional Details (Optional)</label>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Provide page number or context..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{submitting ? 'Submitting...' : 'Submit Report'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
