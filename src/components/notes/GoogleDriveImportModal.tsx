import React, { useState, useEffect } from 'react';
import {
  FolderOpen,
  Link2,
  Download,
  X,
  AlertCircle,
  RefreshCw,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { StudyNote } from '../../types';
import { ApiClient } from '../../services/api/apiClient';
import {
  PickedDriveFile,
  connectGoogleDriveWithPickerScopes,
  downloadDrivePdfAsFile,
  getDriveAccessToken,
  openGoogleDrivePdfPicker,
} from '../../services/drive/googleDriveService';

interface GoogleDriveImportModalProps {
  open: boolean;
  availableSubjects: string[];
  defaultSubject?: string;
  onClose: () => void;
  onImported: (createdNote: StudyNote) => void;
}

export const GoogleDriveImportModal: React.FC<GoogleDriveImportModalProps> = ({
  open,
  availableSubjects,
  defaultSubject,
  onClose,
  onImported,
}) => {
  const [accessToken, setAccessToken] = useState<string | null>(() => getDriveAccessToken());
  const [pickedFile, setPickedFile] = useState<PickedDriveFile | null>(null);
  const [subject, setSubject] = useState(defaultSubject || '');
  const [importMode, setImportMode] = useState<'copy' | 'link'>('copy');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAccessToken(getDriveAccessToken());
    setPickedFile(null);
    setSubject(defaultSubject || availableSubjects[0] || '');
    setImportMode('copy');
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

  const handleConnectAndPick = async () => {
    setBusy(true);
    setError(null);
    try {
      let token = accessToken || getDriveAccessToken();
      if (!token) {
        token = await connectGoogleDriveWithPickerScopes();
        setAccessToken(token);
      }
      const picked = await openGoogleDrivePdfPicker(token);
      if (picked) {
        setPickedFile(picked);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to open Google Drive Picker.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      const token = await connectGoogleDriveWithPickerScopes();
      setAccessToken(token);
      const picked = await openGoogleDrivePdfPicker(token);
      if (picked) setPickedFile(picked);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google Drive authorization failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!pickedFile) return;
    setBusy(true);
    setError(null);
    const now = new Date().toISOString();
    const noteId = `note-drv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cleanTitle = pickedFile.name.replace(/\.pdf$/i, '');

    try {
      if (importMode === 'link') {
        const linkedNote: StudyNote = {
          id: noteId,
          title: cleanTitle,
          description: 'Linked Google Drive PDF',
          subject: subject.trim() || 'General Studies',
          content: '',
          tags: ['google-drive', 'pdf'],
          isPinned: false,
          isFavorite: false,
          isArchived: false,
          sourceType: 'pdf_drive',
          visibility: 'private',
          sharedWithUids: [],
          pdfMetadata: {
            fileName: pickedFile.name,
            mimeType: pickedFile.mimeType || 'application/pdf',
            sizeBytes: pickedFile.sizeBytes,
            driveFileId: pickedFile.id,
            driveWebViewLink:
              pickedFile.url || `https://drive.google.com/file/d/${pickedFile.id}/view`,
            storageMode: 'drive_link',
          },
          lastOpenedAt: now,
          createdAt: now,
          updatedAt: now,
        };
        onImported(linkedNote);
        onClose();
        return;
      }

      // Import copy into StudyMate server PDF store
      let token = accessToken || getDriveAccessToken();
      if (!token) {
        token = await connectGoogleDriveWithPickerScopes();
        setAccessToken(token);
      }

      const fileObj = await downloadDrivePdfAsFile(pickedFile.id, pickedFile.name, token);
      const uploaded = await ApiClient.uploadNotePdf(fileObj, noteId);

      const importedNote: StudyNote = {
        id: noteId,
        title: cleanTitle,
        description: 'Imported from Google Drive',
        subject: subject.trim() || 'General Studies',
        content: '',
        tags: ['google-drive', 'pdf'],
        isPinned: false,
        isFavorite: false,
        isArchived: false,
        sourceType: 'pdf_drive',
        visibility: 'private',
        sharedWithUids: [],
        pdfMetadata: {
          fileId: uploaded.fileId,
          fileName: uploaded.fileName,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
          driveFileId: pickedFile.id,
          driveWebViewLink:
            pickedFile.url || `https://drive.google.com/file/d/${pickedFile.id}/view`,
          lastReadPage: 1,
          storageMode: 'server',
        },
        lastOpenedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      onImported(importedNote);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not import the selected Google Drive PDF.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-label="Import PDF from Google Drive"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E1D6] dark:border-[#1E2F47]">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-bold">Import from Google Drive</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Drive dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-3 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-3.5 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
            <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            <span>
              StudyMate requests minimal Google Drive Picker access only for the specific PDF you choose. Your access token stays in memory for this session only.
            </span>
          </div>

          {!pickedFile ? (
            <div className="py-4 text-center space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleConnectAndPick}
                className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-xl bg-white dark:bg-[#16263D] border border-slate-300 dark:border-[#1E2F47] hover:bg-slate-50 dark:hover:bg-[#1E2F47] text-slate-900 dark:text-slate-100 text-xs sm:text-sm font-semibold shadow-2xs disabled:opacity-50 cursor-pointer"
              >
                {busy ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-teal-600" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>
                  {accessToken ? 'Open Google Drive Picker' : 'Sign in with Google & Pick PDF'}
                </span>
              </button>

              {accessToken && (
                <div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleReconnect}
                    className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    Switch Google account or refresh permission
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold truncate">{pickedFile.name}</span>
                  <button
                    type="button"
                    onClick={() => setPickedFile(null)}
                    className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer shrink-0"
                  >
                    Choose different file
                  </button>
                </div>
                {pickedFile.sizeBytes && (
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {(pickedFile.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Subject</label>
                <input
                  type="text"
                  list="drive-import-subjects"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject name"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D]"
                />
                <datalist id="drive-import-subjects">
                  {availableSubjects.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold">Import Preference</label>
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] cursor-pointer">
                  <input
                    type="radio"
                    name="drive-import-mode"
                    checked={importMode === 'copy'}
                    onChange={() => setImportMode('copy')}
                    className="mt-0.5 text-teal-600"
                  />
                  <div className="space-y-0.5">
                    <span className="flex items-center gap-1.5 text-xs font-bold">
                      <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                      <span>Import Private PDF Copy into StudyMate</span>
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Downloads the PDF copy (up to 15 MB) so you can read inline, highlight passages, and use Ask AI.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] cursor-pointer">
                  <input
                    type="radio"
                    name="drive-import-mode"
                    checked={importMode === 'link'}
                    onChange={() => setImportMode('link')}
                    className="mt-0.5 text-teal-600"
                  />
                  <div className="space-y-0.5">
                    <span className="flex items-center gap-1.5 text-xs font-bold">
                      <Link2 className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                      <span>Save Google Drive Link Only (No Copy)</span>
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Keeps the PDF in your Google Drive and adds a private shortcut in My Notes.
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmImport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {busy ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {busy
                      ? 'Importing...'
                      : importMode === 'copy'
                        ? 'Confirm & Import Copy'
                        : 'Save Drive Link'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
