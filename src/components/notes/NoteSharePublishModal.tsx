import React, { useState, useEffect } from 'react';
import {
  Share2,
  Lock,
  Users,
  Globe,
  Link2,
  Copy,
  Check,
  Trash2,
  UserPlus,
  X,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import { StudyNote, NoteShareLink, NoteVisibility } from '../../types';
import { ApiClient } from '../../services/api/apiClient';
import { FirestoreService } from '../../services/firebase/firestoreService';
import { Badge } from '../ui/Common';

interface NoteSharePublishModalProps {
  open: boolean;
  note: StudyNote;
  onClose: () => void;
  onNoteUpdated: (updated: StudyNote) => void;
}

export const NoteSharePublishModal: React.FC<NoteSharePublishModalProps> = ({
  open,
  note,
  onClose,
  onNoteUpdated,
}) => {
  const [recipientEmail, setRecipientEmail] = useState('');
  const [links, setLinks] = useState<NoteShareLink[]>([]);
  const [expiresInDays, setExpiresInDays] = useState<string>('14');
  const [copyrightConfirmed, setCopyrightConfirmed] = useState<boolean>(
    Boolean(note.pdfMetadata?.copyrightConfirmed)
  );
  const [loadingAction, setLoadingAction] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const isPdf = (note.sourceType || 'note').startsWith('pdf');

  useEffect(() => {
    if (!open) return;
    setError(null);
    setStatusMessage(null);
    setCopyrightConfirmed(Boolean(note.pdfMetadata?.copyrightConfirmed));
    ApiClient.listShareLinks(note.id)
      .then(setLinks)
      .catch(() => setLinks([]));
  }, [open, note.id, note.pdfMetadata?.copyrightConfirmed]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const currentVisibility: NoteVisibility = note.visibility || 'private';

  const syncAfterChange = async (updated: StudyNote) => {
    onNoteUpdated(updated);
    if (updated.pdfMetadata?.storageMode === 'server' && updated.pdfMetadata.fileId) {
      await ApiClient.syncPdfAccess(updated.pdfMetadata.fileId, {
        visibility: updated.visibility || 'private',
        sharedWithUids: updated.sharedWithUids || [],
        noteId: updated.id,
      }).catch(() => {});
    }
  };

  const handleSetVisibility = async (target: NoteVisibility) => {
    if (target === 'public' && isPdf && !copyrightConfirmed) {
      setError('Please confirm ownership or sharing rights before publishing a PDF publicly.');
      return;
    }
    setLoadingAction(true);
    setError(null);
    setStatusMessage(null);
    try {
      await ApiClient.upsertWorkspaceNote(note).catch(() => {});
      const result = await ApiClient.shareWorkspaceNote(note.id, {
        visibility: target,
        copyrightConfirmed: target === 'public' ? copyrightConfirmed : undefined,
      });
      await syncAfterChange(result.note);
      setStatusMessage(
        target === 'public'
          ? 'Published to Public Notes Library (view-only).'
          : target === 'shared'
            ? 'Visibility set to Shared.'
            : 'Note is now Private.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update visibility.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleAddRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = recipientEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address of a registered StudyMate user.');
      return;
    }
    setLoadingAction(true);
    setError(null);
    setStatusMessage(null);
    try {
      await ApiClient.upsertWorkspaceNote(note).catch(() => {});
      // Also check Firestore SHA-256 lookup so cross-environment recipients resolve if registered
      const fsLookup = await FirestoreService.lookupUserByEmail(cleanEmail);
      const result = await ApiClient.shareWorkspaceNote(note.id, {
        visibility: currentVisibility === 'public' ? 'public' : 'shared',
        addRecipientEmail: fsLookup ? undefined : cleanEmail,
        addRecipientUid: fsLookup?.uid,
      });
      await syncAfterChange(result.note);
      setRecipientEmail('');
      setStatusMessage(
        `Granted view-only access${result.recipientAdded?.displayName ? ` to ${result.recipientAdded.displayName}` : ''}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share with this user.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleRemoveRecipient = async (uid: string) => {
    setLoadingAction(true);
    setError(null);
    try {
      const result = await ApiClient.shareWorkspaceNote(note.id, {
        visibility: currentVisibility,
        removeRecipientUid: uid,
      });
      await syncAfterChange(result.note);
      setStatusMessage('Recipient access revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke recipient access.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleCreateShareLink = async () => {
    setLoadingAction(true);
    setError(null);
    try {
      await ApiClient.upsertWorkspaceNote(note).catch(() => {});
      const days = expiresInDays === 'never' ? undefined : Number(expiresInDays);
      const created = await ApiClient.createShareLink(note.id, days);
      setLinks((prev) => [created, ...prev]);
      setStatusMessage('Created revocable view-only share link.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create share link.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleRevokeShareLink = async (token: string) => {
    setLoadingAction(true);
    setError(null);
    try {
      await ApiClient.revokeShareLink(token);
      setLinks((prev) =>
        prev.map((l) => (l.token === token ? { ...l, revoked: true } : l))
      );
      setStatusMessage('Share link revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke share link.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleCopyShareUrl = async (token: string) => {
    const url = `${window.location.origin}/notes?shareToken=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken(null), 2000);
    } catch {
      setStatusMessage(`Share URL: ${url}`);
    }
  };

  const activeLinks = links.filter((l) => !l.revoked);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-label="Share and Publish Study Note"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-2xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#E5E1D6] dark:border-[#1E2F47]">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Share2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-bold truncate">Share & Visibility Settings</h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{note.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share settings"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50 dark:bg-teal-950/30 p-3 text-xs text-teal-800 dark:text-teal-200"
            >
              {statusMessage}
            </div>
          )}

          {note.pdfMetadata?.storageMode === 'local_cache' && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              This PDF is currently stored locally on this browser because the serverless host could not retain multi-part chunks across containers. You can read and run AI tools privately here, or link the PDF from Google Drive to share it across devices.
            </div>
          )}

          {/* Access Level Switcher */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 font-mono">
                1. Access Scope
              </h3>
              <Badge variant="default" size="sm">
                Recipients: View-only
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={loadingAction}
                onClick={() => handleSetVisibility('private')}
                className={`p-3 rounded-xl border text-left space-y-1 cursor-pointer transition-colors ${
                  currentVisibility === 'private'
                    ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                    : 'border-[#E5E1D6] dark:border-[#1E2F47] hover:bg-[#F7F5EF] dark:hover:bg-[#16263D]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Lock className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  <span>Private</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Only you can view</p>
              </button>

              <button
                type="button"
                disabled={loadingAction}
                onClick={() => handleSetVisibility('shared')}
                className={`p-3 rounded-xl border text-left space-y-1 cursor-pointer transition-colors ${
                  currentVisibility === 'shared'
                    ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                    : 'border-[#E5E1D6] dark:border-[#1E2F47] hover:bg-[#F7F5EF] dark:hover:bg-[#16263D]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Users className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                  <span>Shared</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Invited users (view-only)
                </p>
              </button>

              <div
                className={`p-3 rounded-xl border text-left space-y-1 ${
                  currentVisibility === 'public'
                    ? 'border-lime-600 bg-lime-50/70 dark:bg-lime-950/20'
                    : 'border-[#E5E1D6] dark:border-[#1E2F47]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Globe className="w-3.5 h-3.5 text-lime-700 dark:text-lime-400" />
                  <span>Public Library</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {currentVisibility === 'public' ? 'Currently published' : 'Publish explicitly below'}
                </p>
              </div>
            </div>
          </section>

          {/* Share With Specific StudyMate Users (Privacy-preserving SHA-256 lookup) */}
          <section className="space-y-3 pt-2 border-t border-[#E5E1D6] dark:border-[#1E2F47]">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 font-mono">
                2. Share with Specific Students (View-only)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Looked up privately via hashed email. Shared recipients can read and save personal AI explanations, never edit your original note.
              </p>
            </div>

            <form onSubmit={handleAddRecipient} className="flex items-center gap-2">
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="classmate@university.edu"
                aria-label="Recipient email address"
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
              <button
                type="submit"
                disabled={loadingAction || !recipientEmail.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Invite</span>
              </button>
            </form>

            {note.sharedWithUids && note.sharedWithUids.length > 0 && (
              <div className="space-y-1.5">
                {note.sharedWithUids.map((uid) => (
                  <div
                    key={uid}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F7F5EF] dark:bg-[#16263D] text-xs"
                  >
                    <span className="font-mono text-[11px] truncate">
                      Recipient ID: {uid.slice(0, 12)}&hellip; (View-only)
                    </span>
                    <button
                      type="button"
                      disabled={loadingAction}
                      onClick={() => handleRemoveRecipient(uid)}
                      className="text-rose-600 dark:text-rose-400 hover:underline text-[11px] font-semibold cursor-pointer"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Revocable Share Links */}
          <section className="space-y-3 pt-2 border-t border-[#E5E1D6] dark:border-[#1E2F47]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 font-mono">
              3. Revocable Share Links
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(e.target.value)}
                aria-label="Share link expiration"
                className="px-3 py-2 text-xs rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D]"
              >
                <option value="7">Expires in 7 days</option>
                <option value="14">Expires in 14 days</option>
                <option value="30">Expires in 30 days</option>
                <option value="never">No expiration</option>
              </select>
              <button
                type="button"
                disabled={loadingAction}
                onClick={handleCreateShareLink}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] hover:bg-[#EFECE3] dark:hover:bg-[#1E2F47] text-xs font-semibold cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Create View-Only Link</span>
              </button>
            </div>

            {activeLinks.length > 0 && (
              <div className="space-y-2">
                {activeLinks.map((lnk) => (
                  <div
                    key={lnk.token}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] truncate">
                        /notes?shareToken={lnk.token.slice(0, 14)}&hellip;
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {lnk.expiresAt
                          ? `Expires ${new Date(lnk.expiresAt).toLocaleDateString()}`
                          : 'Active until revoked'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyShareUrl(lnk.token)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#0F1D32] border border-[#E5E1D6] dark:border-[#1E2F47] text-[11px] font-semibold cursor-pointer"
                      >
                        {copiedToken === lnk.token ? (
                          <>
                            <Check className="w-3 h-3 text-teal-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={loadingAction}
                        onClick={() => handleRevokeShareLink(lnk.token)}
                        aria-label="Revoke share link"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Explicit Publish to Public Library */}
          <section className="space-y-3 pt-2 border-t border-[#E5E1D6] dark:border-[#1E2F47]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 font-mono">
                4. Public Notes Library
              </h3>
            </div>

            {currentVisibility === 'public' ? (
              <div className="rounded-xl border border-lime-200 dark:border-lime-900/60 bg-lime-50/70 dark:bg-lime-950/20 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-lime-900 dark:text-lime-200">
                  This item is live in the Public Notes Library for read-only discovery and bookmarks.
                </p>
                <button
                  type="button"
                  disabled={loadingAction}
                  onClick={() => handleSetVisibility('private')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#0F1D32] border border-[#E5E1D6] dark:border-[#1E2F47] text-xs font-semibold cursor-pointer"
                >
                  Unpublish (Make Private)
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-[#E5E1D6] dark:border-[#1E2F47] bg-[#F7F5EF] dark:bg-[#16263D] p-3.5 space-y-3">
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Publishing makes your title, subject, tags, and content readable by any authenticated StudyMate user in the Public Library. Others cannot edit your note.
                </p>

                {isPdf && (
                  <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={copyrightConfirmed}
                      onChange={(e) => setCopyrightConfirmed(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <span>
                      I confirm I created this PDF or hold legal/open-license permission to share it publicly in StudyMate&apos;s library.
                    </span>
                  </label>
                )}

                <button
                  type="button"
                  disabled={loadingAction || (isPdf && !copyrightConfirmed)}
                  onClick={() => handleSetVisibility('public')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Publish to Public Library</span>
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
