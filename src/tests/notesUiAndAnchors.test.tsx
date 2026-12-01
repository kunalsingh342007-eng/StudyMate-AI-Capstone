import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import {
  parseMarkdownDocument,
  resolveHighlightSpan,
  computeOccurrenceIndex,
  extractSurroundingContext,
  countNoteWords,
} from '../utils/noteTextUtils';
import { RichNoteEditor } from '../components/notes/RichNoteEditor';
import { SelectionToolbar, TextSelectionContext } from '../components/notes/SelectionToolbar';
import { NoteAIAssistPanel } from '../components/notes/NoteAIAssistPanel';
import { NoteSharePublishModal } from '../components/notes/NoteSharePublishModal';
import { NotesPage } from '../pages/NotesPage';
import { NoteHighlight, SavedExplanation, StudyNote } from '../types';

const mockSaveNote = vi.fn((note: StudyNote) => note);
const mockDeleteNote = vi.fn();
const mockSaveSavedExplanation = vi.fn();
const mockShowToast = vi.fn();

const sampleNotes: StudyNote[] = [
  {
    id: 'note-ui-1',
    ownerId: 'user-1',
    title: 'Database Normalization',
    subject: 'DBMS',
    content: '# Normal Forms\n1NF eliminates repeating groups and 3NF removes transitive dependencies.',
    tags: ['dbms', 'sql'],
    sourceType: 'note',
    visibility: 'private',
    isPinned: false,
    isFavorite: false,
    isArchived: false,
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-02T10:00:00.000Z',
    lastOpenedAt: '2026-05-02T10:00:00.000Z',
  },
];

const sampleSavedExplanations: SavedExplanation[] = [
  {
    id: 'exp-ui-1',
    userId: 'user-1',
    noteId: 'note-ui-1',
    noteTitle: 'Database Normalization',
    subject: 'DBMS',
    sourceType: 'note',
    actionType: 'explain',
    selectedPassage: '3NF removes transitive dependencies.',
    fromDocument: '3NF removes transitive dependencies.',
    aiExplanation: 'Non-key attributes depend only on the primary key, preventing update anomalies.',
    keyTakeaways: ['No transitive dependencies'],
    createdAt: '2026-05-02T11:00:00.000Z',
    updatedAt: '2026-05-02T11:00:00.000Z',
  },
];

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { uid: 'user-1', email: 'student@example.edu', displayName: 'Aarav Sharma' },
    userProfile: { name: 'Aarav Sharma' },
  }),
}));

vi.mock('../context/ToastContext', () => ({
  useToast: () => ({
    showToast: mockShowToast,
  }),
}));

vi.mock('../hooks/useStorage', () => ({
  useStorage: () => ({
    notes: sampleNotes,
    noteHighlights: [],
    savedExplanations: sampleSavedExplanations,
    noteBookmarks: [],
    subjects: [{ id: 'sub-1', name: 'DBMS', archived: false }],
    activePlan: null,
    userProfile: { name: 'Aarav Sharma', subjects: ['DBMS'] },
    saveNote: mockSaveNote,
    deleteNote: mockDeleteNote,
    togglePinNote: vi.fn(),
    toggleFavoriteNote: vi.fn(),
    toggleArchiveNote: vi.fn(),
    duplicateNote: vi.fn((id: string) => sampleNotes.find((n) => n.id === id) || null),
    markNoteOpened: vi.fn(),
    updateNotePdfPage: vi.fn(),
    saveNoteHighlight: vi.fn((hl: NoteHighlight) => hl),
    deleteNoteHighlight: vi.fn(),
    saveSavedExplanation: mockSaveSavedExplanation,
    deleteSavedExplanation: vi.fn(),
    toggleNoteBookmarkLocal: vi.fn(() => true),
    saveFlashcard: vi.fn(),
  }),
}));

vi.mock('../services/api/apiClient', () => ({
  ApiClient: {
    getWorkspaceMyNotes: vi.fn(async () => []),
    getWorkspaceSharedNotes: vi.fn(async () => []),
    getWorkspacePublicNotes: vi.fn(async () => []),
    getWorkspaceBookmarks: vi.fn(async () => []),
    listShareLinks: vi.fn(async () => []),
    upsertWorkspaceNote: vi.fn(async (n: StudyNote) => n),
    shareWorkspaceNote: vi.fn(async () => ({ note: sampleNotes[0] })),
    syncPdfAccess: vi.fn(async () => ({})),
  },
}));

vi.mock('../services/firebase/firestoreService', () => ({
  FirestoreService: {
    lookupUserByEmail: vi.fn(async () => null),
    setBookmark: vi.fn(async () => {}),
    saveNoteFeedback: vi.fn(async () => {}),
  },
}));

describe('Note Text Offsets & Edit-Resilient Highlight Anchoring', () => {
  it('computes deterministic plainText spans and re-anchors highlights after surrounding edits', () => {
    const original = '# Sorting\nQuicksort uses **divide and conquer** to partition arrays around a pivot.';
    const parsed = parseMarkdownDocument(original);

    expect(parsed.plainText).toContain('divide and conquer');
    const target = 'divide and conquer';
    const startOffset = parsed.plainText.indexOf(target);
    const endOffset = startOffset + target.length;

    const hl: NoteHighlight = {
      id: 'hl-test-1',
      userId: 'user-1',
      noteId: 'note-1',
      sourceType: 'note',
      selectedText: target,
      startOffset,
      endOffset,
      contextBefore: parsed.plainText.slice(Math.max(0, startOffset - 12), startOffset),
      contextAfter: parsed.plainText.slice(endOffset, endOffset + 12),
      occurrenceIndex: computeOccurrenceIndex(parsed.plainText, target, startOffset),
      color: 'amber',
      createdAt: '2026-05-01T00:00:00.000Z',
      updatedAt: '2026-05-01T00:00:00.000Z',
    };

    // Exact match before editing
    const exact = resolveHighlightSpan(parsed.plainText, hl);
    expect(exact?.start).toBe(startOffset);
    expect(exact?.end).toBe(endOffset);

    // Insert a brand-new paragraph above, shifting offsets forward
    const edited =
      '# Sorting\nIntroductory revision note added at top.\n\nQuicksort uses **divide and conquer** to partition arrays around a pivot.';
    const editedParsed = parseMarkdownDocument(edited);
    const reanchored = resolveHighlightSpan(editedParsed.plainText, hl);
    expect(reanchored).not.toBeNull();
    expect(editedParsed.plainText.slice(reanchored!.start, reanchored!.end)).toBe(target);

    // If passage is completely deleted, resolveHighlightSpan returns null safely
    const replaced = parseMarkdownDocument('# Sorting\nMergesort runs in O(n log n) worst-case time.');
    expect(resolveHighlightSpan(replaced.plainText, hl)).toBeNull();

    // Verify helper utilities
    expect(extractSurroundingContext(parsed.plainText, target, startOffset, 15)).toContain(target);
    expect(countNoteWords(original).words).toBeGreaterThan(5);
  });
});

describe('Notes Studio UI Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('RichNoteEditor switches modes, inserts markdown formatting, and enforces View-only readOnly behavior', () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <RichNoteEditor
        note={sampleNotes[0]}
        highlights={[]}
        availableSubjects={['DBMS']}
        readOnly={false}
        onSave={onSave}
        onSelectPassage={vi.fn()}
        onClickHighlight={vi.fn()}
      />
    );

    // Switch to Edit mode
    fireEvent.click(screen.getByRole('tab', { name: /Edit/i }));
    const editorArea = screen.getByLabelText('Note content editor') as HTMLTextAreaElement;
    expect(editorArea).toBeDefined();

    // Formatting toolbar button inserts bold syntax
    fireEvent.click(screen.getByTitle(/Bold/i));
    expect(editorArea.value).toContain('**');

    // Read-only view hides Edit/Delete and shows View-only badge
    rerender(
      <RichNoteEditor
        note={sampleNotes[0]}
        highlights={[]}
        availableSubjects={['DBMS']}
        readOnly={true}
        onSave={onSave}
        onSelectPassage={vi.fn()}
        onClickHighlight={vi.fn()}
      />
    );

    expect(screen.getByText('View-only')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Edit$/i })).toBeNull();
  });

  it('SelectionToolbar displays all 7 AI actions and highlight swatches, and NoteAIAssistPanel separates document passage vs AI explanation', () => {
    const selection: TextSelectionContext = {
      text: '3NF removes transitive dependencies.',
      sourceType: 'note',
      surroundingContext: '1NF eliminates repeating groups and 3NF removes transitive dependencies.',
      anchorRect: { top: 200, left: 300, bottom: 220, width: 140 },
    };

    const onAction = vi.fn();
    const onHighlight = vi.fn();
    render(
      <SelectionToolbar
        selection={selection}
        canHighlight={true}
        onAction={onAction}
        onHighlight={onHighlight}
        onDismiss={vi.fn()}
      />
    );

    ['Explain', 'Hinglish', 'Example', 'Summarize', 'Simpler', 'Questions', 'Follow-up'].forEach((label) => {
      expect(screen.getByRole('button', { name: label })).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hinglish' }));
    expect(onAction).toHaveBeenCalledWith('hinglish', selection);

    fireEvent.click(screen.getByRole('button', { name: 'Highlight Study Teal' }));
    expect(onHighlight).toHaveBeenCalledWith('teal', selection);

    const onSaveExp = vi.fn();
    render(
      <NoteAIAssistPanel
        open={true}
        selection={selection}
        activeAction="explain"
        loading={false}
        error={null}
        response={{
          action: 'explain',
          fromDocument: 'Passage states 3NF removes transitive dependencies.',
          aiExplanation: 'Transitive dependency occurs when A -> B -> C where C is non-key.',
          keyTakeaways: ['Every non-key attribute depends directly on the primary key.'],
          groundingNote: 'Grounded in selected text.',
        }}
        followUpHistory={[]}
        isSaved={false}
        canHighlight={true}
        onClose={vi.fn()}
        onRunAction={vi.fn()}
        onSaveExplanation={onSaveExp}
        onHighlightSelection={vi.fn()}
      />
    );

    expect(screen.getAllByRole('region', { name: 'What the document says' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Passage states 3NF removes transitive dependencies.').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Transitive dependency occurs/i).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getAllByRole('button', { name: /Save Explanation/i })[0]);
    expect(onSaveExp).toHaveBeenCalledTimes(1);
  });

  it('NoteSharePublishModal blocks public PDF publishing until copyright confirmation is checked', () => {
    const pdfNote: StudyNote = {
      ...sampleNotes[0],
      id: 'pdf-share-1',
      sourceType: 'pdf_upload',
      pdfMetadata: {
        fileId: 'pdf_abc12345',
        fileName: 'Lecture.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        storageMode: 'server',
      },
    };

    render(
      <NoteSharePublishModal
        open={true}
        note={pdfNote}
        onClose={vi.fn()}
        onNoteUpdated={vi.fn()}
      />
    );

    const publishBtn = screen.getByRole('button', { name: /Publish to Public Library/i }) as HTMLButtonElement;
    expect(publishBtn.disabled).toBe(true);

    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    expect(publishBtn.disabled).toBe(false);
  });

  it('NotesPage renders all 5 workspace tabs, studio source buttons, and Saved Explanations view', () => {
    render(
      <BrowserRouter>
        <NotesPage />
      </BrowserRouter>
    );

    // 5 required workspace tabs
    expect(screen.getByRole('tab', { name: /My Notes/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /Shared With Me/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /Public Library/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /Saved Explanations/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /Recently Opened/i })).toBeDefined();

    // Top studio actions
    expect(screen.getByRole('button', { name: /Discover PDFs/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Google Drive/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Upload PDF/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /New Note/i })).toBeDefined();

    // Create a new note triggers saveNote
    fireEvent.click(screen.getByRole('button', { name: /New Note/i }));
    expect(mockSaveNote).toHaveBeenCalledTimes(1);

    // Switch to Saved Explanations tab and confirm saved item displays
    fireEvent.click(screen.getByRole('tab', { name: /Saved Explanations/i }));
    expect(screen.getByText(/3NF removes transitive dependencies/i)).toBeDefined();
  });
});
