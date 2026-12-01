import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { NoteVisibility } from '../src/types/index.js';

export const MAX_PDF_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export interface PdfShareTokenRecord {
  token: string;
  revoked: boolean;
  expiresAt?: string;
  createdAt: string;
}

export interface StoredPdfMetadata {
  fileId: string;
  ownerId: string;
  noteId?: string;
  originalName: string;
  mimeType: 'application/pdf';
  sizeBytes: number;
  sha256: string;
  visibility: NoteVisibility;
  sharedWithUids: string[];
  shareTokens: PdfShareTokenRecord[];
  createdAt: string;
  updatedAt: string;
}

let customStorageDir: string | null = null;

export function setPdfStorageDirForTests(dirPath: string | null) {
  customStorageDir = dirPath;
}

export function getPdfStorageBaseDir(): string {
  if (customStorageDir) {
    return path.resolve(customStorageDir);
  }
  if (process.env.PDF_STORAGE_DIR && process.env.PDF_STORAGE_DIR.trim()) {
    return path.resolve(process.env.PDF_STORAGE_DIR.trim());
  }
  if (process.env.VERCEL) {
    return path.resolve(os.tmpdir(), 'studymate_uploads');
  }
  const preferred = path.resolve(process.cwd(), '.studymate_uploads');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch {
    return path.resolve(os.tmpdir(), 'studymate_uploads');
  }
}

function ensureStorageDirs(): { filesDir: string; metaDir: string } {
  const base = getPdfStorageBaseDir();
  const filesDir = path.join(base, 'files');
  const metaDir = path.join(base, 'meta');
  fs.mkdirSync(filesDir, { recursive: true });
  fs.mkdirSync(metaDir, { recursive: true });
  return { filesDir, metaDir };
}

function assertSafeId(fileId: string): string {
  const trimmed = (fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(trimmed)) {
    throw new Error('Invalid PDF file identifier.');
  }
  return trimmed;
}

function resolveConfinedPath(dir: string, fileName: string): string {
  const base = path.resolve(dir);
  const resolved = path.resolve(base, fileName);
  if (!resolved.startsWith(base + path.sep)) {
    throw new Error('Unsafe storage path detected.');
  }
  return resolved;
}

export function sanitizePdfFilename(rawName?: string): string {
  const base = path.basename(String(rawName || 'study-document.pdf')).trim();
  const safe = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  const withExt = safe.toLowerCase().endsWith('.pdf') ? safe : `${safe || 'study-document'}.pdf`;
  return withExt.slice(0, 140);
}

export function validatePdfBuffer(
  buffer: Buffer,
  declaredMimeType?: string
): { ok: boolean; error?: string } {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, error: 'Uploaded PDF file is empty.' };
  }

  if (buffer.length > MAX_PDF_SIZE_BYTES) {
    return {
      ok: false,
      error: `PDF exceeds maximum allowed file size of ${Math.round(MAX_PDF_SIZE_BYTES / (1024 * 1024))} MB.`,
    };
  }

  if (
    declaredMimeType &&
    declaredMimeType !== 'application/pdf' &&
    declaredMimeType !== 'application/x-pdf' &&
    declaredMimeType !== 'application/octet-stream'
  ) {
    return { ok: false, error: 'Unsupported file type. Only PDF documents (.pdf) are allowed.' };
  }

  // Verify %PDF- header magic bytes within first 1024 bytes (standard allows leading whitespace/BOM edge cases, usually byte 0)
  const headerSlice = buffer.subarray(0, Math.min(1024, buffer.length)).toString('latin1');
  if (!headerSlice.includes('%PDF-')) {
    return {
      ok: false,
      error: 'Invalid PDF content. The uploaded file does not contain a valid %PDF- file signature.',
    };
  }

  // Basic minimum PDF structural sanity check (avoid fake 5-byte %PDF- stubs while allowing compact valid PDFs)
  if (buffer.length < 32) {
    return { ok: false, error: 'Uploaded PDF appears truncated or corrupted.' };
  }

  return { ok: true };
}

export function saveUploadedPdf(params: {
  ownerId: string;
  buffer: Buffer;
  originalName?: string;
  declaredMimeType?: string;
  noteId?: string;
  visibility?: NoteVisibility;
}): StoredPdfMetadata {
  const validation = validatePdfBuffer(params.buffer, params.declaredMimeType);
  if (!validation.ok) {
    throw new Error(validation.error || 'Invalid PDF file.');
  }

  const { filesDir, metaDir } = ensureStorageDirs();
  const fileId = `pdf_${crypto.randomUUID().replace(/-/g, '')}`;
  const safeName = sanitizePdfFilename(params.originalName);
  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const now = new Date().toISOString();

  const meta: StoredPdfMetadata = {
    fileId,
    ownerId: params.ownerId,
    noteId: params.noteId,
    originalName: safeName,
    mimeType: 'application/pdf',
    sizeBytes: params.buffer.length,
    sha256,
    visibility: params.visibility || 'private',
    sharedWithUids: [],
    shareTokens: [],
    createdAt: now,
    updatedAt: now,
  };

  const binaryPath = resolveConfinedPath(filesDir, `${fileId}.pdf`);
  const metaPath = resolveConfinedPath(metaDir, `${fileId}.json`);

  fs.writeFileSync(binaryPath, params.buffer);
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');

  return meta;
}

export function getPdfMetadata(fileId: string): StoredPdfMetadata | null {
  try {
    const safeId = assertSafeId(fileId);
    const { metaDir } = ensureStorageDirs();
    const metaPath = resolveConfinedPath(metaDir, `${safeId}.json`);
    if (!fs.existsSync(metaPath)) return null;
    const raw = fs.readFileSync(metaPath, 'utf8');
    return JSON.parse(raw) as StoredPdfMetadata;
  } catch {
    return null;
  }
}

export function readPdfBytes(fileId: string): Buffer | null {
  try {
    const safeId = assertSafeId(fileId);
    const { filesDir } = ensureStorageDirs();
    const binaryPath = resolveConfinedPath(filesDir, `${safeId}.pdf`);
    if (!fs.existsSync(binaryPath)) return null;
    return fs.readFileSync(binaryPath);
  } catch {
    return null;
  }
}

export function isShareTokenValidForPdf(meta: StoredPdfMetadata, token?: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const clean = token.trim();
  if (!clean) return false;
  const record = (meta.shareTokens || []).find((t) => t.token === clean);
  if (!record || record.revoked) return false;
  if (record.expiresAt && new Date(record.expiresAt).getTime() < Date.now()) {
    return false;
  }
  return true;
}

export function canAccessPdf(
  meta: StoredPdfMetadata,
  requesterUid?: string,
  shareToken?: string
): boolean {
  if (meta.visibility === 'public') {
    return true;
  }
  if (requesterUid && meta.ownerId === requesterUid) {
    return true;
  }
  if (
    meta.visibility === 'shared' &&
    requesterUid &&
    Array.isArray(meta.sharedWithUids) &&
    meta.sharedWithUids.includes(requesterUid)
  ) {
    return true;
  }
  if (meta.visibility === 'shared' && isShareTokenValidForPdf(meta, shareToken)) {
    return true;
  }
  return false;
}

export function updatePdfAccessPolicy(
  fileId: string,
  ownerUid: string,
  patch: {
    visibility?: NoteVisibility;
    sharedWithUids?: string[];
    shareTokens?: PdfShareTokenRecord[];
    noteId?: string;
  }
): { ok: boolean; status: number; meta?: StoredPdfMetadata; error?: string } {
  const existing = getPdfMetadata(fileId);
  if (!existing) {
    return { ok: false, status: 404, error: 'PDF file not found.' };
  }
  if (existing.ownerId !== ownerUid) {
    return { ok: false, status: 403, error: 'Only the document owner can update PDF access settings.' };
  }

  const updated: StoredPdfMetadata = {
    ...existing,
    visibility: patch.visibility ?? existing.visibility,
    sharedWithUids: Array.isArray(patch.sharedWithUids)
      ? Array.from(new Set(patch.sharedWithUids.filter(Boolean))).slice(0, 50)
      : existing.sharedWithUids,
    shareTokens: Array.isArray(patch.shareTokens) ? patch.shareTokens : existing.shareTokens,
    noteId: patch.noteId ?? existing.noteId,
    updatedAt: new Date().toISOString(),
  };

  const { metaDir } = ensureStorageDirs();
  const metaPath = resolveConfinedPath(metaDir, `${existing.fileId}.json`);
  fs.writeFileSync(metaPath, JSON.stringify(updated, null, 2), 'utf8');
  return { ok: true, status: 200, meta: updated };
}

export function deleteStoredPdf(
  fileId: string,
  ownerUid: string
): { ok: boolean; status: number; error?: string } {
  const existing = getPdfMetadata(fileId);
  if (!existing) {
    return { ok: false, status: 404, error: 'PDF file not found.' };
  }
  if (existing.ownerId !== ownerUid) {
    return { ok: false, status: 403, error: 'Only the document owner can delete this PDF.' };
  }

  const { filesDir, metaDir } = ensureStorageDirs();
  const binaryPath = resolveConfinedPath(filesDir, `${existing.fileId}.pdf`);
  const metaPath = resolveConfinedPath(metaDir, `${existing.fileId}.json`);

  if (fs.existsSync(binaryPath)) fs.unlinkSync(binaryPath);
  if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);

  return { ok: true, status: 200 };
}

export const MAX_PDF_CHUNK_BYTES = Math.floor(2.5 * 1024 * 1024); // 2.5 MB per chunk (well under 4.5 MB serverless limit)
export const MAX_PDF_CHUNKS = 20;

export interface ChunkedPdfUploadManifest {
  uploadId: string;
  ownerId: string;
  fileName: string;
  totalSizeBytes: number;
  totalChunks: number;
  noteId?: string;
  createdAt: string;
}

function getStagingRoot(): string {
  const base = getPdfStorageBaseDir();
  const staging = path.join(base, 'staging');
  fs.mkdirSync(staging, { recursive: true });
  return staging;
}

function getSafeUploadDir(uploadId: string): string {
  const safeId = assertSafeId(uploadId);
  return resolveConfinedPath(getStagingRoot(), safeId);
}

export function initChunkedPdfUpload(params: {
  ownerId: string;
  fileName?: string;
  totalSizeBytes: number;
  totalChunks: number;
  noteId?: string;
}): { ok: boolean; status: number; manifest?: ChunkedPdfUploadManifest; error?: string } {
  if (!Number.isFinite(params.totalSizeBytes) || params.totalSizeBytes <= 0) {
    return { ok: false, status: 400, error: 'PDF file is empty.' };
  }
  if (params.totalSizeBytes > MAX_PDF_SIZE_BYTES) {
    return {
      ok: false,
      status: 400,
      error: `PDF exceeds maximum allowed file size of ${Math.round(MAX_PDF_SIZE_BYTES / (1024 * 1024))} MB.`,
    };
  }
  if (
    !Number.isInteger(params.totalChunks) ||
    params.totalChunks < 1 ||
    params.totalChunks > MAX_PDF_CHUNKS
  ) {
    return { ok: false, status: 400, error: 'Invalid chunk count for PDF upload.' };
  }

  const uploadId = `up_${crypto.randomUUID().replace(/-/g, '')}`;
  const uploadDir = getSafeUploadDir(uploadId);
  fs.mkdirSync(uploadDir, { recursive: true });

  const manifest: ChunkedPdfUploadManifest = {
    uploadId,
    ownerId: params.ownerId,
    fileName: sanitizePdfFilename(params.fileName),
    totalSizeBytes: Math.floor(params.totalSizeBytes),
    totalChunks: params.totalChunks,
    noteId: params.noteId,
    createdAt: new Date().toISOString(),
  };

  fs.writeFileSync(resolveConfinedPath(uploadDir, 'manifest.json'), JSON.stringify(manifest), 'utf8');
  return { ok: true, status: 201, manifest };
}

export function savePdfUploadChunk(params: {
  uploadId: string;
  ownerId: string;
  chunkIndex: number;
  buffer: Buffer;
}): { ok: boolean; status: number; error?: string } {
  let uploadDir: string;
  try {
    uploadDir = getSafeUploadDir(params.uploadId);
  } catch {
    return { ok: false, status: 400, error: 'Invalid upload identifier.' };
  }

  const manifestPath = resolveConfinedPath(uploadDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, status: 404, error: 'Upload session not found or expired on this server instance.' };
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ChunkedPdfUploadManifest;
  if (manifest.ownerId !== params.ownerId) {
    return { ok: false, status: 403, error: 'Not authorized to upload chunks for this session.' };
  }

  if (!Number.isInteger(params.chunkIndex) || params.chunkIndex < 0 || params.chunkIndex >= manifest.totalChunks) {
    return { ok: false, status: 400, error: 'Invalid chunk index.' };
  }

  if (!Buffer.isBuffer(params.buffer) || params.buffer.length === 0 || params.buffer.length > MAX_PDF_CHUNK_BYTES) {
    return { ok: false, status: 400, error: 'Invalid PDF chunk size.' };
  }

  const chunkPath = resolveConfinedPath(uploadDir, `chunk_${params.chunkIndex}.bin`);
  fs.writeFileSync(chunkPath, params.buffer);
  return { ok: true, status: 200 };
}

export function completeChunkedPdfUpload(params: {
  uploadId: string;
  ownerId: string;
  noteId?: string;
}): { ok: boolean; status: number; meta?: StoredPdfMetadata; error?: string } {
  let uploadDir: string;
  try {
    uploadDir = getSafeUploadDir(params.uploadId);
  } catch {
    return { ok: false, status: 400, error: 'Invalid upload identifier.' };
  }

  const manifestPath = resolveConfinedPath(uploadDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, status: 404, error: 'Upload session not found or expired on this server instance.' };
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ChunkedPdfUploadManifest;
  if (manifest.ownerId !== params.ownerId) {
    return { ok: false, status: 403, error: 'Not authorized to finalize this upload.' };
  }

  try {
    const buffers: Buffer[] = [];
    for (let i = 0; i < manifest.totalChunks; i++) {
      const chunkPath = resolveConfinedPath(uploadDir, `chunk_${i}.bin`);
      if (!fs.existsSync(chunkPath)) {
        return { ok: false, status: 400, error: `Missing PDF upload chunk ${i + 1} of ${manifest.totalChunks}.` };
      }
      buffers.push(fs.readFileSync(chunkPath));
    }

    const assembled = Buffer.concat(buffers);
    const meta = saveUploadedPdf({
      ownerId: params.ownerId,
      buffer: assembled,
      originalName: manifest.fileName,
      declaredMimeType: 'application/pdf',
      noteId: params.noteId ?? manifest.noteId,
      visibility: 'private',
    });

    return { ok: true, status: 201, meta };
  } catch (err: any) {
    return { ok: false, status: 400, error: err?.message || 'Assembled PDF failed validation.' };
  } finally {
    try {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
}

