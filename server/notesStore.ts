import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  NoteFeedbackRecord,
  NoteHighlight,
  NoteReport,
  NoteReportReason,
  NoteShareLink,
  NoteVisibility,
  SavedExplanation,
  StudyNote,
} from '../src/types/index.js';
import { getPdfStorageBaseDir, updatePdfAccessPolicy } from './pdfStore.js';

interface UserDirectoryEntry {
  uid: string;
  displayName: string;
  emailHash: string;
  updatedAt: string;
}

interface NotesWorkspaceState {
  notes: Record<string, StudyNote>;
  highlights: Record<string, NoteHighlight>;
  savedExplanations: Record<string, SavedExplanation>;
  shareLinks: Record<string, NoteShareLink>;
  bookmarks: Record<string, string[]>; // uid -> noteId[]
  feedback: Record<string, Record<string, NoteFeedbackRecord>>; // noteId -> uid -> vote
  reports: Record<string, NoteReport>;
  userDirectory: Record<string, UserDirectoryEntry>; // emailHash -> entry
}

const EMPTY_STATE: NotesWorkspaceState = {
  notes: {},
  highlights: {},
  savedExplanations: {},
  shareLinks: {},
  bookmarks: {},
  feedback: {},
  reports: {},
  userDirectory: {},
};

let memoryState: NotesWorkspaceState | null = null;

function getStateFilePath(): string {
  const base = getPdfStorageBaseDir();
  fs.mkdirSync(base, { recursive: true });
  return path.join(base, 'notes-workspace.json');
}

function loadState(): NotesWorkspaceState {
  if (memoryState) return memoryState;
  try {
    const filePath = getStateFilePath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      memoryState = {
        ...structuredClone(EMPTY_STATE),
        ...parsed,
      };
      return memoryState!;
    }
  } catch {
    // Initialize fresh state if corrupted or unreadable
  }
  memoryState = structuredClone(EMPTY_STATE);
  return memoryState;
}

function persistState(state: NotesWorkspaceState) {
  memoryState = state;
  try {
    const filePath = getStateFilePath();
    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Non-fatal in ephemeral read-only contexts; in-memory state stays active
  }
}

export function resetNotesWorkspaceStoreForTests() {
  memoryState = structuredClone(EMPTY_STATE);
  try {
    const filePath = getStateFilePath();
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore
  }
}

export function hashEmailForLookup(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

export function canUserReadNote(note: StudyNote, uid: string, validShareNoteIds?: Set<string>): boolean {
  if (!note) return false;
  if (note.ownerId === uid) return true;
  if (note.visibility === 'public') return true;
  if (note.visibility === 'shared' && Array.isArray(note.sharedWithUids) && note.sharedWithUids.includes(uid)) {
    return true;
  }
  if (note.visibility === 'shared' && validShareNoteIds?.has(note.id)) {
    return true;
  }
  return false;
}

function syncPdfMetaPolicyFromNote(note: StudyNote, state: NotesWorkspaceState) {
  if (!note.pdfMetadata?.fileId || !note.ownerId) return;
  const noteTokens = Object.values(state.shareLinks)
    .filter((l) => l.noteId === note.id && l.ownerId === note.ownerId)
    .map((l) => ({
      token: l.token,
      revoked: l.revoked,
      expiresAt: l.expiresAt,
      createdAt: l.createdAt,
    }));

  updatePdfAccessPolicy(note.pdfMetadata.fileId, note.ownerId, {
    visibility: note.visibility || 'private',
    sharedWithUids: note.sharedWithUids || [],
    shareTokens: noteTokens,
    noteId: note.id,
  });
}

export const NotesWorkspaceStore = {
  registerUserForLookup(uid: string, email: string | undefined, displayName?: string) {
    if (!uid || !email || !email.includes('@')) return;
    const state = loadState();
    const emailHash = hashEmailForLookup(email);
    state.userDirectory[emailHash] = {
      uid,
      displayName: (displayName || email.split('@')[0] || 'Student').trim().slice(0, 80),
      emailHash,
      updatedAt: new Date().toISOString(),
    };
    persistState(state);
  },

  lookupRecipientByEmail(email: string): { uid: string; displayName: string } | null {
    const clean = (email || '').trim().toLowerCase();
    if (!clean || !clean.includes('@')) return null;
    const state = loadState();
    const entry = state.userDirectory[hashEmailForLookup(clean)];
    if (!entry) return null;
    return {
      uid: entry.uid,
      displayName: entry.displayName,
    };
  },

  listUserNotes(uid: string): StudyNote[] {
    const state = loadState();
    return Object.values(state.notes)
      .filter((n) => n.ownerId === uid)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  },

  listSharedWithMe(uid: string): StudyNote[] {
    const state = loadState();
    return Object.values(state.notes)
      .filter(
        (n) =>
          n.ownerId !== uid &&
          !n.isArchived &&
          n.visibility === 'shared' &&
          Array.isArray(n.sharedWithUids) &&
          n.sharedWithUids.includes(uid)
      )
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  },

  listPublicLibrary(filters?: {
    q?: string;
    subject?: string;
    sourceType?: string;
    author?: string;
    tag?: string;
  }): StudyNote[] {
    const state = loadState();
    const q = filters?.q?.trim().toLowerCase() || '';
    const subject = filters?.subject?.trim().toLowerCase() || '';
    const sourceType = filters?.sourceType?.trim() || '';
    const author = filters?.author?.trim().toLowerCase() || '';
    const tag = filters?.tag?.trim().toLowerCase() || '';

    return Object.values(state.notes)
      .filter((n) => n.visibility === 'public' && !n.isArchived)
      .filter((n) => {
        if (subject && subject !== 'all' && n.subject.toLowerCase() !== subject) return false;
        if (sourceType && sourceType !== 'all') {
          if (sourceType === 'pdf' && !(n.sourceType || '').startsWith('pdf')) return false;
          if (sourceType === 'note' && (n.sourceType || 'note') !== 'note') return false;
        }
        if (author && !(n.ownerDisplayName || '').toLowerCase().includes(author)) return false;
        if (tag && !n.tags.some((t) => t.toLowerCase() === tag)) return false;
        if (q) {
          const hay = `${n.title} ${n.description || ''} ${n.subject} ${n.ownerDisplayName || ''} ${n.tags.join(' ')} ${n.content}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.publishedAt || b.updatedAt).localeCompare(a.publishedAt || a.updatedAt));
  },

  getNoteById(noteId: string, requesterUid: string, shareToken?: string): {
    status: number;
    note?: StudyNote;
    error?: string;
  } {
    const state = loadState();
    const note = state.notes[noteId];
    if (!note) {
      return { status: 404, error: 'Note not found.' };
    }

    const validShareNoteIds = new Set<string>();
    if (shareToken) {
      const link = state.shareLinks[shareToken];
      if (
        link &&
        !link.revoked &&
        link.noteId === noteId &&
        (!link.expiresAt || new Date(link.expiresAt).getTime() >= Date.now())
      ) {
        validShareNoteIds.add(link.noteId);
      }
    }

    if (!canUserReadNote(note, requesterUid, validShareNoteIds)) {
      return { status: 403, error: 'You do not have permission to view this note.' };
    }

    return { status: 200, note };
  },

  upsertNote(ownerUid: string, ownerDisplayName: string | undefined, incoming: StudyNote): {
    status: number;
    note?: StudyNote;
    error?: string;
  } {
    const state = loadState();
    const existing = state.notes[incoming.id];

    if (existing && existing.ownerId && existing.ownerId !== ownerUid) {
      return {
        status: 403,
        error: 'Only the note owner can edit or overwrite this document.',
      };
    }

    const now = new Date().toISOString();
    const sanitized: StudyNote = {
      ...incoming,
      ownerId: ownerUid,
      ownerDisplayName: incoming.ownerDisplayName || ownerDisplayName || existing?.ownerDisplayName || 'Student',
      visibility: incoming.visibility || existing?.visibility || 'private',
      sharedWithUids: Array.isArray(incoming.sharedWithUids)
        ? Array.from(new Set(incoming.sharedWithUids.filter((u) => u && u !== ownerUid))).slice(0, 25)
        : existing?.sharedWithUids || [],
      sharedPermission: 'view',
      bookmarkCount: existing?.bookmarkCount ?? incoming.bookmarkCount ?? 0,
      helpfulCount: existing?.helpfulCount ?? incoming.helpfulCount ?? 0,
      notHelpfulCount: existing?.notHelpfulCount ?? incoming.notHelpfulCount ?? 0,
      publishedAt:
        incoming.visibility === 'public'
          ? existing?.publishedAt || incoming.publishedAt || now
          : undefined,
      createdAt: existing?.createdAt || incoming.createdAt || now,
      updatedAt: now,
    };

    state.notes[sanitized.id] = sanitized;
    persistState(state);
    syncPdfMetaPolicyFromNote(sanitized, state);
    return { status: 200, note: sanitized };
  },

  deleteNote(ownerUid: string, noteId: string): { status: number; error?: string } {
    const state = loadState();
    const existing = state.notes[noteId];
    if (!existing) {
      return { status: 404, error: 'Note not found.' };
    }
    if (existing.ownerId !== ownerUid) {
      return { status: 403, error: 'Only the note owner can delete this note.' };
    }
    delete state.notes[noteId];
    Object.values(state.shareLinks).forEach((l) => {
      if (l.noteId === noteId) {
        delete state.shareLinks[l.token];
      }
    });
    persistState(state);
    return { status: 200 };
  },

  updateSharing(
    ownerUid: string,
    noteId: string,
    payload: {
      visibility: NoteVisibility;
      addRecipientUid?: string;
      addRecipientEmail?: string;
      removeRecipientUid?: string;
      copyrightConfirmed?: boolean;
    }
  ): {
    status: number;
    note?: StudyNote;
    recipientAdded?: { uid: string; displayName: string };
    error?: string;
  } {
    const state = loadState();
    const existing = state.notes[noteId];
    if (!existing) {
      return { status: 404, error: 'Note not found.' };
    }
    if (existing.ownerId !== ownerUid) {
      return { status: 403, error: 'Only the note owner can manage sharing or publishing.' };
    }

    if (
      payload.visibility === 'public' &&
      (existing.sourceType || '').startsWith('pdf') &&
      !payload.copyrightConfirmed &&
      !existing.pdfMetadata?.copyrightConfirmed
    ) {
      return {
        status: 400,
        error: 'Please confirm you own or have permission to publicly share this PDF before publishing.',
      };
    }

    let nextSharedWith = [...(existing.sharedWithUids || [])];
    let recipientAdded: { uid: string; displayName: string } | undefined;

    if (payload.addRecipientEmail) {
      const found = this.lookupRecipientByEmail(payload.addRecipientEmail);
      if (!found) {
        return {
          status: 404,
          error: 'No StudyMate account was found for that email address.',
        };
      }
      if (found.uid === ownerUid) {
        return { status: 400, error: 'You already own this note.' };
      }
      if (!nextSharedWith.includes(found.uid)) {
        nextSharedWith.push(found.uid);
      }
      recipientAdded = found;
    }

    if (payload.addRecipientUid && payload.addRecipientUid !== ownerUid) {
      if (!nextSharedWith.includes(payload.addRecipientUid)) {
        nextSharedWith.push(payload.addRecipientUid);
      }
    }

    if (payload.removeRecipientUid) {
      nextSharedWith = nextSharedWith.filter((u) => u !== payload.removeRecipientUid);
    }

    const now = new Date().toISOString();
    const updated: StudyNote = {
      ...existing,
      visibility: payload.visibility,
      sharedWithUids: nextSharedWith.slice(0, 25),
      sharedPermission: 'view',
      pdfMetadata: existing.pdfMetadata
        ? {
            ...existing.pdfMetadata,
            copyrightConfirmed:
              payload.copyrightConfirmed ?? existing.pdfMetadata.copyrightConfirmed,
          }
        : undefined,
      publishedAt: payload.visibility === 'public' ? existing.publishedAt || now : undefined,
      updatedAt: now,
    };

    state.notes[noteId] = updated;
    persistState(state);
    syncPdfMetaPolicyFromNote(updated, state);
    return { status: 200, note: updated, recipientAdded };
  },

  createShareLink(ownerUid: string, noteId: string, expiresInDays?: number): {
    status: number;
    link?: NoteShareLink;
    error?: string;
  } {
    const state = loadState();
    const note = state.notes[noteId];
    if (!note) return { status: 404, error: 'Note not found.' };
    if (note.ownerId !== ownerUid) {
      return { status: 403, error: 'Only the note owner can create share links.' };
    }

    const token = crypto.randomBytes(24).toString('base64url');
    const now = new Date();
    const expiresAt =
      expiresInDays && expiresInDays > 0
        ? new Date(now.getTime() + expiresInDays * 86400000).toISOString()
        : undefined;

    const link: NoteShareLink = {
      token,
      noteId,
      ownerId: ownerUid,
      permission: 'view',
      revoked: false,
      expiresAt,
      createdAt: now.toISOString(),
    };

    if (note.visibility === 'private') {
      state.notes[noteId] = {
        ...note,
        visibility: 'shared',
        updatedAt: now.toISOString(),
      };
    }

    state.shareLinks[token] = link;
    persistState(state);
    syncPdfMetaPolicyFromNote(state.notes[noteId], state);
    return { status: 201, link };
  },

  listShareLinks(ownerUid: string, noteId: string): NoteShareLink[] {
    const state = loadState();
    return Object.values(state.shareLinks).filter(
      (l) => l.noteId === noteId && l.ownerId === ownerUid
    );
  },

  revokeShareLink(ownerUid: string, token: string): { status: number; error?: string } {
    const state = loadState();
    const link = state.shareLinks[token];
    if (!link) return { status: 404, error: 'Share link not found.' };
    if (link.ownerId !== ownerUid) {
      return { status: 403, error: 'Only the note owner can revoke this share link.' };
    }
    state.shareLinks[token] = { ...link, revoked: true };
    persistState(state);
    const note = state.notes[link.noteId];
    if (note) syncPdfMetaPolicyFromNote(note, state);
    return { status: 200 };
  },

  resolveShareLink(token: string, requesterUid?: string): {
    status: number;
    note?: StudyNote;
    link?: NoteShareLink;
    error?: string;
  } {
    const state = loadState();
    const link = state.shareLinks[token];
    if (!link || link.revoked) {
      return { status: 404, error: 'This share link is invalid or has been revoked.' };
    }
    if (link.expiresAt && new Date(link.expiresAt).getTime() < Date.now()) {
      return { status: 410, error: 'This share link has expired.' };
    }
    const note = state.notes[link.noteId];
    if (!note || (note.visibility !== 'shared' && note.visibility !== 'public')) {
      return { status: 403, error: 'This note is no longer shared.' };
    }
    // If requester is authenticated and different from owner, record view access in sharedWithUids if desired?
    // Keep share-link read-only without mutating ownership, unless accepted via explicit redeem.
    if (requesterUid && requesterUid !== note.ownerId && !note.sharedWithUids?.includes(requesterUid)) {
      note.sharedWithUids = [...(note.sharedWithUids || []), requesterUid].slice(0, 25);
      state.notes[note.id] = note;
      persistState(state);
      syncPdfMetaPolicyFromNote(note, state);
    }
    return { status: 200, note, link };
  },

  toggleBookmark(uid: string, noteId: string): {
    status: number;
    bookmarked?: boolean;
    bookmarkCount?: number;
    error?: string;
  } {
    const state = loadState();
    const note = state.notes[noteId];
    if (!note || note.visibility !== 'public') {
      return { status: 404, error: 'Public note not found.' };
    }
    const list = state.bookmarks[uid] || [];
    const exists = list.includes(noteId);
    const nextList = exists ? list.filter((id) => id !== noteId) : [noteId, ...list];
    state.bookmarks[uid] = nextList;
    const delta = exists ? -1 : 1;
    const nextCount = Math.max(0, (note.bookmarkCount || 0) + delta);
    state.notes[noteId] = { ...note, bookmarkCount: nextCount };
    persistState(state);
    return { status: 200, bookmarked: !exists, bookmarkCount: nextCount };
  },

  listBookmarkedNoteIds(uid: string): string[] {
    const state = loadState();
    return state.bookmarks[uid] || [];
  },

  submitFeedback(uid: string, noteId: string, vote: 'helpful' | 'not_helpful'): {
    status: number;
    helpfulCount?: number;
    notHelpfulCount?: number;
    error?: string;
  } {
    const state = loadState();
    const note = state.notes[noteId];
    if (!note || (note.visibility !== 'public' && note.visibility !== 'shared')) {
      return { status: 404, error: 'Shared or public note not found.' };
    }
    if (!state.feedback[noteId]) state.feedback[noteId] = {};
    state.feedback[noteId][uid] = {
      noteId,
      userId: uid,
      vote,
      updatedAt: new Date().toISOString(),
    };
    const votes = Object.values(state.feedback[noteId]);
    const helpfulCount = votes.filter((v) => v.vote === 'helpful').length;
    const notHelpfulCount = votes.filter((v) => v.vote === 'not_helpful').length;
    state.notes[noteId] = {
      ...note,
      helpfulCount,
      notHelpfulCount,
    };
    persistState(state);
    return { status: 200, helpfulCount, notHelpfulCount };
  },

  submitReport(
    reporterUid: string,
    noteId: string,
    reason: NoteReportReason,
    details?: string
  ): { status: number; report?: NoteReport; error?: string } {
    const state = loadState();
    const note = state.notes[noteId];
    if (!note || (note.visibility !== 'public' && note.visibility !== 'shared')) {
      return { status: 404, error: 'Note not found or not reportable.' };
    }
    const report: NoteReport = {
      id: `rep-${crypto.randomUUID().slice(0, 12)}`,
      noteId,
      noteTitle: note.title,
      reporterUid,
      reason,
      details: details?.trim().slice(0, 600),
      status: 'submitted',
      createdAt: new Date().toISOString(),
    };
    state.reports[report.id] = report;
    persistState(state);
    return { status: 201, report };
  },

  // User-scoped Highlights & Saved Explanations backup persistence
  listHighlights(uid: string, noteId?: string): NoteHighlight[] {
    const state = loadState();
    return Object.values(state.highlights)
      .filter((h) => h.userId === uid && (!noteId || h.noteId === noteId))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  upsertHighlight(uid: string, highlight: NoteHighlight): NoteHighlight {
    const state = loadState();
    const now = new Date().toISOString();
    const saved: NoteHighlight = {
      ...highlight,
      userId: uid,
      updatedAt: now,
      createdAt: highlight.createdAt || now,
    };
    state.highlights[saved.id] = saved;
    persistState(state);
    return saved;
  },

  deleteHighlight(uid: string, highlightId: string): { status: number; error?: string } {
    const state = loadState();
    const existing = state.highlights[highlightId];
    if (!existing) return { status: 404, error: 'Highlight not found.' };
    if (existing.userId !== uid) return { status: 403, error: 'Not authorized to remove this highlight.' };
    delete state.highlights[highlightId];
    persistState(state);
    return { status: 200 };
  },

  listSavedExplanations(uid: string): SavedExplanation[] {
    const state = loadState();
    return Object.values(state.savedExplanations)
      .filter((e) => e.userId === uid)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  upsertSavedExplanation(uid: string, item: SavedExplanation): SavedExplanation {
    const state = loadState();
    const now = new Date().toISOString();
    const saved: SavedExplanation = {
      ...item,
      userId: uid,
      updatedAt: now,
      createdAt: item.createdAt || now,
    };
    state.savedExplanations[saved.id] = saved;
    persistState(state);
    return saved;
  },

  deleteSavedExplanation(uid: string, id: string): { status: number; error?: string } {
    const state = loadState();
    const existing = state.savedExplanations[id];
    if (!existing) return { status: 404, error: 'Saved explanation not found.' };
    if (existing.userId !== uid) return { status: 403, error: 'Not authorized to delete this saved explanation.' };
    delete state.savedExplanations[id];
    persistState(state);
    return { status: 200 };
  },
};
