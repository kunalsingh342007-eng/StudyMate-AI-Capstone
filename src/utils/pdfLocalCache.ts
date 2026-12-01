const DB_NAME = 'studymate_pdf_cache_v1';
const STORE_NAME = 'pdfs';

function openPdfCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export const PdfLocalCache = {
  async savePdfBytes(fileId: string, bytes: ArrayBuffer): Promise<void> {
    if (!fileId || !bytes || bytes.byteLength === 0) return;
    const db = await openPdfCacheDb();
    if (!db) return;

    // Clone buffer so external transfers (e.g. pdf.js worker) never detach stored bytes
    const copy = bytes.slice(0);
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(copy, fileId);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  },

  async getPdfBytes(fileId: string): Promise<ArrayBuffer | null> {
    if (!fileId) return null;
    const db = await openPdfCacheDb();
    if (!db) return null;

    return await new Promise<ArrayBuffer | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(fileId);
        req.onsuccess = () => {
          const val = req.result;
          db.close();
          if (val instanceof ArrayBuffer) {
            resolve(val.slice(0));
          } else {
            resolve(null);
          }
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
  },

  async deletePdfBytes(fileId: string): Promise<void> {
    if (!fileId) return;
    const db = await openPdfCacheDb();
    if (!db) return;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(fileId);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  },
};
