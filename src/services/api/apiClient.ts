import {
  StudyPlanRequest,
  StudyPlan,
  ExplainRequest,
  TopicExplanation,
  QuizRequest,
  ClientQuiz,
  QuizAnswerRequest,
  QuizAnswerResponse,
  QuizSubmitRequest,
  QuizSubmitResponse,
  AdaptPlanRequest,
  AdaptedPlanResponse,
  ExplainMistakeRequest,
  MistakeExplanation,
  ParseSyllabusRequest,
  ParsedSyllabus,
  AIStatus,
  NoteAIAssistRequest,
  NoteAIAssistResponse,
  NoteStudyPack,
  NoteStudyPackMode,
  StudyNote,
  NoteVisibility,
  NoteShareLink,
  NoteReportReason,
  NoteReport,
  NoteHighlight,
  SavedExplanation,
  DiscoveredStudyResource,
} from '../../types';

import { auth } from '../firebase/firebase';
import { PdfLocalCache } from '../../utils/pdfLocalCache';

class ApiError extends Error {
  constructor(public message: string, public status?: number, public retryable: boolean = true) {
    super(message);
    this.name = 'ApiError';
  }
}

async function getAuthHeader(): Promise<Record<string, string>> {
  if (typeof window !== 'undefined' && auth?.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      if (token) {
        return { Authorization: `Bearer ${token}` };
      }
    } catch {
      // Continue gracefully if token cannot be fetched
    }
  }
  return {};
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 45000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const authHeaders = await getAuthHeader();
    const headers = {
      ...authHeaders,
      ...(options.headers || {}),
    };

    const response = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });
    clearTimeout(id);
    return response;
  } catch (error: any) {
    clearTimeout(id);
    if (error.name === 'AbortError') {
      throw new ApiError('The request timed out while generating your response. Please try again.', 408, true);
    }
    throw new ApiError(
      'Unable to connect to the StudyMate server. Please check your connection and try again.',
      0,
      true
    );
  }
}

const quizSessionTokens = new Map<string, string>();

async function parseErrorResponse(res: Response, fallbackMessage: string): Promise<string> {
  if (res.status === 413) {
    return 'This PDF request exceeded the serverless single-request size limit. Please retry chunked upload or import via Google Drive.';
  }
  try {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const err = await res.json();
      if (err?.error && typeof err.error === 'string') {
        return err.error;
      }
    } else {
      const text = await res.text();
      if (/FUNCTION_PAYLOAD_TOO_LARGE|Request Entity Too Large/i.test(text)) {
        return 'This PDF request exceeded the serverless single-request size limit. Please retry chunked upload or import via Google Drive.';
      }
      if (text && text.trim().length > 0 && !text.trim().startsWith('<')) {
        return text.trim().slice(0, 200);
      }
    }
  } catch {
    // Fall back to default message
  }
  return fallbackMessage;
}

export const ApiClient = {
  async getStatus(checkLive = false): Promise<AIStatus> {
    try {
      const endpoint = checkLive ? '/api/status?live=true' : '/api/status';
      const res = await fetchWithTimeout(endpoint, { method: 'GET' }, 12000);
      if (!res.ok) {
        const msg = await parseErrorResponse(res, 'Server status check returned an error.');
        return {
          isConfigured: false,
          provider: 'Google Gemini',
          model: 'gemini-4-hydrogen',
          status: 'error',
          message: msg,
        };
      }
      return await res.json();
    } catch {
      return {
        isConfigured: false,
        provider: 'Google Gemini',
        model: 'gemini-4-hydrogen',
        status: 'error',
        message: 'Could not reach server status endpoint.',
      };
    }
  },

  async generateStudyPlan(req: StudyPlanRequest): Promise<StudyPlan> {
    const res = await fetchWithTimeout('/api/study-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'We could not generate your study plan right now. Please try again.');
      throw new ApiError(msg, res.status);
    }

    return await res.json();
  },

  async explainTopic(req: ExplainRequest): Promise<TopicExplanation> {
    const res = await fetchWithTimeout('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'We could not explain this topic right now. Please try again.');
      throw new ApiError(msg, res.status);
    }

    return await res.json();
  },

  async generateQuiz(req: QuizRequest): Promise<ClientQuiz> {
    const res = await fetchWithTimeout('/api/quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'We could not generate your quiz right now. Please try again.');
      throw new ApiError(msg, res.status);
    }

    const quiz: ClientQuiz = await res.json();
    if (quiz?.id && quiz?.sessionToken) {
      quizSessionTokens.set(quiz.id, quiz.sessionToken);
    }
    return quiz;
  },

  async answerQuizQuestion(req: QuizAnswerRequest): Promise<QuizAnswerResponse> {
    const sessionToken = req.sessionToken || quizSessionTokens.get(req.quizId);
    const res = await fetchWithTimeout('/api/quiz/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sessionToken ? { ...req, sessionToken } : req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not verify your answer. Please try again.');
      throw new ApiError(msg, res.status);
    }

    return await res.json();
  },

  async submitQuiz(req: QuizSubmitRequest): Promise<QuizSubmitResponse> {
    const sessionToken = req.sessionToken || quizSessionTokens.get(req.quizId);
    const res = await fetchWithTimeout('/api/quiz/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sessionToken ? { ...req, sessionToken } : req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not score your quiz. Please try again.');
      throw new ApiError(msg, res.status);
    }

    return await res.json();
  },

  async adaptPlan(req: AdaptPlanRequest): Promise<AdaptedPlanResponse> {
    const res = await fetchWithTimeout('/api/adapt-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'We could not adapt your study plan right now. Please try again.');
      throw new ApiError(msg, res.status);
    }

    return await res.json();
  },

  async explainMistake(req: ExplainMistakeRequest): Promise<MistakeExplanation> {
    const res = await fetchWithTimeout('/api/explain-mistake', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'We could not analyze this mistake right now. Please try again.');
      throw new ApiError(msg, res.status);
    }

    return await res.json();
  },

  async parseSyllabus(req: ParseSyllabusRequest): Promise<ParsedSyllabus> {
    const res = await fetchWithTimeout('/api/parse-syllabus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'We could not parse your syllabus right now. Please try again.');
      throw new ApiError(msg, res.status);
    }

    return await res.json();
  },

  async noteAIAssist(req: NoteAIAssistRequest): Promise<NoteAIAssistResponse> {
    const res = await fetchWithTimeout('/api/notes/ai-assist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'We could not explain the selected passage right now. Please try again.');
      throw new ApiError(msg, res.status);
    }

    return await res.json();
  },

  async generateNoteStudyPack(req: {
    mode: NoteStudyPackMode;
    title: string;
    subject: string;
    content: string;
  }): Promise<NoteStudyPack> {
    const res = await fetchWithTimeout('/api/notes/study-pack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not generate study tools from this note right now.');
      throw new ApiError(msg, res.status);
    }

    return await res.json();
  },

  async uploadNotePdf(
    file: File,
    noteId?: string,
    onProgress?: (info: { percent: number; label: string }) => void
  ): Promise<{
    fileId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storageMode: 'server' | 'local_cache';
  }> {
    onProgress?.({ percent: 5, label: 'Validating PDF signature...' });
    const arrayBuffer = await file.arrayBuffer();
    const headerBytes = new Uint8Array(arrayBuffer.slice(0, Math.min(1024, arrayBuffer.byteLength)));
    const headerText = new TextDecoder('latin1').decode(headerBytes);
    if (!headerText.includes('%PDF-') || arrayBuffer.byteLength < 32) {
      throw new ApiError(
        'Invalid PDF content. The selected file does not contain a valid %PDF- file signature.',
        400,
        false
      );
    }

    const SINGLE_UPLOAD_THRESHOLD = 3 * 1024 * 1024; // Keep well under Vercel's 4.5 MB limit
    const CHUNK_SIZE = Math.floor(1.5 * 1024 * 1024); // 1.5 MB chunks

    const saveLocalFallback = async (): Promise<{
      fileId: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      storageMode: 'local_cache';
    }> => {
      const localId = `localpdf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await PdfLocalCache.savePdfBytes(localId, arrayBuffer);
      onProgress?.({ percent: 100, label: 'Saved to local browser storage' });
      return {
        fileId: localId,
        fileName: file.name,
        mimeType: 'application/pdf',
        sizeBytes: file.size,
        storageMode: 'local_cache',
      };
    };

    if (file.size <= SINGLE_UPLOAD_THRESHOLD) {
      onProgress?.({ percent: 35, label: 'Uploading PDF...' });
      const form = new FormData();
      form.append('file', file);
      if (noteId) form.append('noteId', noteId);

      const res = await fetchWithTimeout('/api/notes/pdf/upload', {
        method: 'POST',
        body: form,
      });

      if (res.status === 413) {
        return await saveLocalFallback();
      }
      if (!res.ok) {
        const msg = await parseErrorResponse(res, 'PDF upload failed. Please check the file and try again.');
        throw new ApiError(msg, res.status);
      }

      const data = await res.json();
      await PdfLocalCache.savePdfBytes(data.fileId, arrayBuffer);
      onProgress?.({ percent: 100, label: 'Upload complete' });
      return { ...data, storageMode: 'server' };
    }

    // Chunked upload for PDFs > 3 MB (up to 15 MB) so every request stays <= 1.5 MB
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    onProgress?.({ percent: 10, label: `Preparing ${totalChunks} upload chunks...` });

    const initRes = await fetchWithTimeout('/api/notes/pdf/upload/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        totalSizeBytes: file.size,
        totalChunks,
        noteId,
      }),
    });

    if (initRes.status === 413) {
      return await saveLocalFallback();
    }
    if (!initRes.ok) {
      const msg = await parseErrorResponse(initRes, 'Could not start chunked PDF upload.');
      throw new ApiError(msg, initRes.status);
    }

    const { uploadId } = (await initRes.json()) as { uploadId: string };

    for (let idx = 0; idx < totalChunks; idx++) {
      const start = idx * CHUNK_SIZE;
      const end = Math.min(file.size, start + CHUNK_SIZE);
      const slice = file.slice(start, end, 'application/pdf');
      const chunkForm = new FormData();
      chunkForm.append('uploadId', uploadId);
      chunkForm.append('chunkIndex', String(idx));
      chunkForm.append('chunk', slice, `chunk_${idx}.bin`);

      const pct = Math.round(15 + ((idx + 1) / totalChunks) * 75);
      onProgress?.({ percent: pct, label: `Uploading part ${idx + 1} of ${totalChunks}...` });

      const chunkRes = await fetchWithTimeout('/api/notes/pdf/upload/chunk', {
        method: 'POST',
        body: chunkForm,
      });

      // If serverless instance scaling separates /tmp between requests or hits 413, fall back cleanly to local browser cache
      if (chunkRes.status === 404 || chunkRes.status === 413) {
        return await saveLocalFallback();
      }
      if (!chunkRes.ok) {
        const msg = await parseErrorResponse(
          chunkRes,
          `Upload failed at part ${idx + 1} of ${totalChunks}.`
        );
        throw new ApiError(msg, chunkRes.status);
      }
    }

    onProgress?.({ percent: 94, label: 'Verifying & finalizing PDF...' });
    const completeRes = await fetchWithTimeout('/api/notes/pdf/upload/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId, noteId }),
    });

    if (completeRes.status === 404 || completeRes.status === 413) {
      return await saveLocalFallback();
    }
    if (!completeRes.ok) {
      const msg = await parseErrorResponse(completeRes, 'Could not finalize PDF upload.');
      throw new ApiError(msg, completeRes.status);
    }

    const data = await completeRes.json();
    await PdfLocalCache.savePdfBytes(data.fileId, arrayBuffer);
    onProgress?.({ percent: 100, label: 'Upload complete' });
    return { ...data, storageMode: 'server' };
  },

  async fetchNotePdfArrayBuffer(
    fileId: string,
    shareToken?: string,
    knownSizeBytes?: number
  ): Promise<ArrayBuffer> {
    if (fileId.startsWith('localpdf_')) {
      const cached = await PdfLocalCache.getPdfBytes(fileId);
      if (cached) return cached;
      throw new ApiError(
        'This local browser PDF copy is unavailable on this device. Re-upload or link via Google Drive.',
        404,
        false
      );
    }

    const headers: Record<string, string> = {};
    if (shareToken) headers['x-share-token'] = shareToken;

    let sizeBytes = knownSizeBytes;
    if (!sizeBytes) {
      try {
        const infoRes = await fetchWithTimeout(
          `/api/notes/pdf/${encodeURIComponent(fileId)}/info`,
          { method: 'GET', headers }
        );
        if (infoRes.ok) {
          const info = await infoRes.json();
          if (typeof info?.sizeBytes === 'number') {
            sizeBytes = info.sizeBytes;
          }
        }
      } catch {
        // Fall through to standard GET / local cache
      }
    }

    const CHUNK_DOWNLOAD_THRESHOLD = 3 * 1024 * 1024;
    const RANGE_CHUNK = 2 * 1024 * 1024;

    if (sizeBytes && sizeBytes > CHUNK_DOWNLOAD_THRESHOLD) {
      try {
        const assembled = new Uint8Array(sizeBytes);
        let offset = 0;
        while (offset < sizeBytes) {
          const end = Math.min(sizeBytes - 1, offset + RANGE_CHUNK - 1);
          const partRes = await fetchWithTimeout(`/api/notes/pdf/${encodeURIComponent(fileId)}`, {
            method: 'GET',
            headers: {
              ...headers,
              Range: `bytes=${offset}-${end}`,
            },
          });
          if (!partRes.ok) {
            throw new ApiError(
              await parseErrorResponse(partRes, 'Unable to load PDF document.'),
              partRes.status
            );
          }
          const partBuf = new Uint8Array(await partRes.arrayBuffer());
          assembled.set(partBuf, offset);
          offset += partBuf.byteLength;
          if (partBuf.byteLength === 0) break;
        }
        const buffer = assembled.buffer;
        await PdfLocalCache.savePdfBytes(fileId, buffer);
        return buffer;
      } catch (err) {
        const localFallback = await PdfLocalCache.getPdfBytes(fileId);
        if (localFallback) return localFallback;
        throw err;
      }
    }

    const res = await fetchWithTimeout(`/api/notes/pdf/${encodeURIComponent(fileId)}`, {
      method: 'GET',
      headers: shareToken ? { 'x-share-token': shareToken } : undefined,
    });

    if (!res.ok) {
      if (res.status === 404 || res.status === 413) {
        const localFallback = await PdfLocalCache.getPdfBytes(fileId);
        if (localFallback) return localFallback;
      }
      const msg = await parseErrorResponse(res, 'Unable to load PDF document.');
      throw new ApiError(msg, res.status);
    }

    const buf = await res.arrayBuffer();
    await PdfLocalCache.savePdfBytes(fileId, buf);
    return buf;
  },

  async syncPdfAccess(
    fileId: string,
    payload: { visibility?: NoteVisibility; sharedWithUids?: string[]; noteId?: string }
  ): Promise<void> {
    const res = await fetchWithTimeout(`/api/notes/pdf/${encodeURIComponent(fileId)}/access`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not update PDF access settings.');
      throw new ApiError(msg, res.status);
    }
  },

  async deleteStoredPdf(fileId: string): Promise<void> {
    const res = await fetchWithTimeout(`/api/notes/pdf/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 404) {
      const msg = await parseErrorResponse(res, 'Could not delete stored PDF file.');
      throw new ApiError(msg, res.status);
    }
  },

  async registerNotesDirectory(displayName?: string, email?: string): Promise<void> {
    await fetchWithTimeout('/api/notes/workspace/directory/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName, email }),
    }).catch(() => {});
  },

  async getMyWorkspaceNotes(): Promise<StudyNote[]> {
    const res = await fetchWithTimeout('/api/notes/workspace/my', { method: 'GET' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.notes) ? data.notes : [];
  },

  async getSharedWorkspaceNotes(): Promise<StudyNote[]> {
    const res = await fetchWithTimeout('/api/notes/workspace/shared', { method: 'GET' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.notes) ? data.notes : [];
  },

  async getPublicLibraryNotes(filters?: {
    q?: string;
    subject?: string;
    sourceType?: string;
    author?: string;
    tag?: string;
  }): Promise<StudyNote[]> {
    const params = new URLSearchParams();
    if (filters?.q) params.set('q', filters.q);
    if (filters?.subject) params.set('subject', filters.subject);
    if (filters?.sourceType) params.set('sourceType', filters.sourceType);
    if (filters?.author) params.set('author', filters.author);
    if (filters?.tag) params.set('tag', filters.tag);
    const qs = params.toString();
    const res = await fetchWithTimeout(`/api/notes/workspace/public${qs ? `?${qs}` : ''}`, {
      method: 'GET',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.notes) ? data.notes : [];
  },

  async upsertWorkspaceNote(note: StudyNote): Promise<StudyNote | null> {
    const res = await fetchWithTimeout(`/api/notes/workspace/items/${encodeURIComponent(note.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(note),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.note || null;
  },

  async deleteWorkspaceNote(noteId: string): Promise<void> {
    await fetchWithTimeout(`/api/notes/workspace/items/${encodeURIComponent(noteId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  },

  async shareWorkspaceNote(
    noteId: string,
    payload: {
      visibility: NoteVisibility;
      addRecipientUid?: string;
      addRecipientEmail?: string;
      removeRecipientUid?: string;
      copyrightConfirmed?: boolean;
    }
  ): Promise<{ note: StudyNote; recipientAdded?: { uid: string; displayName: string } }> {
    const res = await fetchWithTimeout(`/api/notes/workspace/items/${encodeURIComponent(noteId)}/share`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not update note sharing settings.');
      throw new ApiError(msg, res.status);
    }
    return await res.json();
  },

  async listShareLinks(noteId: string): Promise<NoteShareLink[]> {
    const res = await fetchWithTimeout(`/api/notes/workspace/items/${encodeURIComponent(noteId)}/share-links`, {
      method: 'GET',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.links) ? data.links : [];
  },

  async createShareLink(noteId: string, expiresInDays?: number): Promise<NoteShareLink> {
    const res = await fetchWithTimeout(`/api/notes/workspace/items/${encodeURIComponent(noteId)}/share-links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresInDays }),
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not create share link.');
      throw new ApiError(msg, res.status);
    }
    const data = await res.json();
    return data.link;
  },

  async revokeShareLink(token: string): Promise<void> {
    const res = await fetchWithTimeout(`/api/notes/workspace/share-links/${encodeURIComponent(token)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not revoke share link.');
      throw new ApiError(msg, res.status);
    }
  },

  async redeemShareLink(token: string): Promise<{ note: StudyNote; link: NoteShareLink }> {
    const res = await fetchWithTimeout(`/api/notes/workspace/share-links/${encodeURIComponent(token)}/redeem`, {
      method: 'POST',
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Invalid or expired share link.');
      throw new ApiError(msg, res.status);
    }
    return await res.json();
  },

  async getWorkspaceBookmarks(): Promise<string[]> {
    const res = await fetchWithTimeout('/api/notes/workspace/bookmarks', { method: 'GET' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.noteIds) ? data.noteIds : [];
  },

  async toggleWorkspaceBookmark(noteId: string): Promise<{ bookmarked: boolean; bookmarkCount: number }> {
    const res = await fetchWithTimeout(`/api/notes/workspace/items/${encodeURIComponent(noteId)}/bookmark`, {
      method: 'POST',
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not update bookmark.');
      throw new ApiError(msg, res.status);
    }
    return await res.json();
  },

  async submitWorkspaceFeedback(
    noteId: string,
    vote: 'helpful' | 'not_helpful'
  ): Promise<{ helpfulCount: number; notHelpfulCount: number }> {
    const res = await fetchWithTimeout(`/api/notes/workspace/items/${encodeURIComponent(noteId)}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vote }),
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not submit feedback.');
      throw new ApiError(msg, res.status);
    }
    return await res.json();
  },

  async submitWorkspaceReport(
    noteId: string,
    reason: NoteReportReason,
    details?: string
  ): Promise<NoteReport> {
    const res = await fetchWithTimeout(`/api/notes/workspace/items/${encodeURIComponent(noteId)}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, details }),
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not submit report.');
      throw new ApiError(msg, res.status);
    }
    const data = await res.json();
    return data.report;
  },

  async listWorkspaceHighlights(noteId?: string): Promise<NoteHighlight[]> {
    const qs = noteId ? `?noteId=${encodeURIComponent(noteId)}` : '';
    const res = await fetchWithTimeout(`/api/notes/workspace/highlights${qs}`, { method: 'GET' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.highlights) ? data.highlights : [];
  },

  async upsertWorkspaceHighlight(highlight: NoteHighlight): Promise<void> {
    await fetchWithTimeout(`/api/notes/workspace/highlights/${encodeURIComponent(highlight.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(highlight),
    }).catch(() => {});
  },

  async deleteWorkspaceHighlight(id: string): Promise<void> {
    await fetchWithTimeout(`/api/notes/workspace/highlights/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }).catch(() => {});
  },

  async listWorkspaceSavedExplanations(): Promise<SavedExplanation[]> {
    const res = await fetchWithTimeout('/api/notes/workspace/saved-explanations', { method: 'GET' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.explanations) ? data.explanations : [];
  },

  async upsertWorkspaceSavedExplanation(item: SavedExplanation): Promise<void> {
    await fetchWithTimeout(`/api/notes/workspace/saved-explanations/${encodeURIComponent(item.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    }).catch(() => {});
  },

  async deleteWorkspaceSavedExplanation(id: string): Promise<void> {
    await fetchWithTimeout(`/api/notes/workspace/saved-explanations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }).catch(() => {});
  },

  async discoverStudyMaterials(queryText: string): Promise<{
    resources: DiscoveredStudyResource[];
    providersChecked: string[];
  }> {
    const res = await fetchWithTimeout(`/api/notes/discover?q=${encodeURIComponent(queryText)}`, {
      method: 'GET',
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not search open-access academic resources.');
      throw new ApiError(msg, res.status);
    }
    return await res.json();
  },

  async importExternalPdf(url: string, fileName?: string): Promise<{
    fileId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    sourceUrl: string;
  }> {
    const res = await fetchWithTimeout('/api/notes/external/import-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, fileName }),
    });
    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Could not import PDF from this external URL.');
      throw new ApiError(msg, res.status);
    }
    return await res.json();
  },
};


