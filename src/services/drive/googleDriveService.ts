import {
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
  linkWithPopup,
  onAuthStateChanged,
} from 'firebase/auth';
import { auth } from '../firebase/firebase';

export const DRIVE_PICKER_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
];

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  url?: string;
}

// Strictly in-memory token cache (never persisted to localStorage or sessionStorage)
let cachedDriveAccessToken: string | null = null;
let authWatcherRegistered = false;

function ensureAuthWatcher() {
  if (authWatcherRegistered || !auth) return;
  authWatcherRegistered = true;
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
    }
  });
}

export function getDriveAccessToken(): string | null {
  ensureAuthWatcher();
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export async function connectGoogleDriveWithPickerScopes(): Promise<string> {
  ensureAuthWatcher();
  if (!auth) {
    throw new Error('Authentication is not initialized in this browser session.');
  }

  const provider = new GoogleAuthProvider();
  DRIVE_PICKER_SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
  });

  const user = auth.currentUser;
  const hasGoogleProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === 'google.com')
  );

  try {
    let result;
    if (user && hasGoogleProvider) {
      result = await reauthenticateWithPopup(user, provider);
    } else if (user) {
      try {
        result = await linkWithPopup(user, provider);
      } catch (linkErr: unknown) {
        const code = (linkErr as { code?: string })?.code;
        if (code === 'auth/credential-already-in-use' || code === 'auth/provider-already-linked') {
          result = await signInWithPopup(auth, provider);
        } else {
          throw linkErr;
        }
      }
    } else {
      result = await signInWithPopup(auth, provider);
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google authorization succeeded, but no Drive access token was returned. Please try again and allow Drive file access.'
      );
    }
    cachedDriveAccessToken = credential.accessToken;
    return credential.accessToken;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google Drive authorization popup was closed before completing.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Your browser blocked the Google Drive sign-in popup. Please allow popups and try again.');
    }
    throw new Error(
      err instanceof Error
        ? err.message
        : 'Could not authorize Google Drive access. Check OAuth configuration.'
    );
  }
}

let gapiLoaderPromise: Promise<void> | null = null;

export function loadGooglePickerApi(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Picker is only available in a browser.'));
  }

  const win = window as unknown as {
    gapi?: { load: (api: string, opts: { callback: () => void; onerror?: () => void }) => void };
    google?: { picker?: unknown };
  };

  if (win.google?.picker) {
    return Promise.resolve();
  }

  if (gapiLoaderPromise) return gapiLoaderPromise;

  gapiLoaderPromise = new Promise<void>((resolve, reject) => {
    const initPicker = () => {
      if (!win.gapi?.load) {
        reject(new Error('Google API loader failed to initialize.'));
        return;
      }
      win.gapi.load('picker', {
        callback: () => resolve(),
        onerror: () => reject(new Error('Failed to load Google Picker widget.')),
      });
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]'
    );
    if (existingScript) {
      if (win.gapi) {
        initPicker();
      } else {
        existingScript.addEventListener('load', initPicker, { once: true });
        existingScript.addEventListener(
          'error',
          () => reject(new Error('Could not load Google API script.')),
          { once: true }
        );
      }
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = initPicker;
    script.onerror = () => {
      gapiLoaderPromise = null;
      reject(new Error('Network error loading Google Picker script.'));
    };
    document.head.appendChild(script);
  });

  return gapiLoaderPromise;
}

export async function openGoogleDrivePdfPicker(
  accessToken: string
): Promise<PickedDriveFile | null> {
  await loadGooglePickerApi();

  return new Promise<PickedDriveFile | null>((resolve, reject) => {
    const win = window as unknown as {
      google?: {
        picker: {
          PickerBuilder: new () => {
            addView: (view: unknown) => unknown;
            setOAuthToken: (token: string) => unknown;
            setCallback: (cb: (data: Record<string, unknown>) => void) => unknown;
            setOrigin: (origin: string) => unknown;
            build: () => { setVisible: (visible: boolean) => void };
          };
          DocsView: new (viewId: string) => {
            setMimeTypes: (mime: string) => unknown;
            setIncludeFolders: (inc: boolean) => unknown;
          };
          ViewId: { DOCS: string; PDFS: string };
          Action: { PICKED: string; CANCEL: string };
        };
      };
    };

    const pickerNs = win.google?.picker;
    if (!pickerNs) {
      reject(new Error('Google Picker failed to initialize in this browser.'));
      return;
    }

    const pickerOrigin =
      window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
        ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
        : window.location.origin;

    const docsView = new pickerNs.DocsView(pickerNs.ViewId.DOCS);
    docsView.setMimeTypes('application/pdf');
    docsView.setIncludeFolders(true);

    const builder = new pickerNs.PickerBuilder() as {
      addView: (view: unknown) => typeof builder;
      setOAuthToken: (token: string) => typeof builder;
      setCallback: (cb: (data: Record<string, unknown>) => void) => typeof builder;
      setOrigin: (origin: string) => typeof builder;
      build: () => { setVisible: (visible: boolean) => void };
    };

    const picker = builder
      .addView(docsView)
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setCallback((data: Record<string, unknown>) => {
        if (data.action === pickerNs.Action.PICKED) {
          const docs = (data.docs as Record<string, unknown>[] | undefined) || [];
          const picked = docs[0];
          if (!picked?.id) {
            resolve(null);
            return;
          }
          resolve({
            id: String(picked.id),
            name: String(picked.name || 'Drive Document.pdf'),
            mimeType: String(picked.mimeType || 'application/pdf'),
            sizeBytes: typeof picked.sizeBytes === 'number' ? picked.sizeBytes : undefined,
            url: typeof picked.url === 'string' ? picked.url : undefined,
          });
        } else if (data.action === pickerNs.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();

    picker.setVisible(true);
  });
}

export async function downloadDrivePdfAsFile(
  fileId: string,
  fileName: string,
  accessToken: string
): Promise<File> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401 || res.status === 403) {
    clearDriveAccessToken();
    throw new Error('Google Drive authorization expired or lacked access to this file. Please reconnect Google Drive.');
  }

  if (!res.ok) {
    throw new Error(`Could not download file from Google Drive (HTTP ${res.status}).`);
  }

  const blob = await res.blob();
  if (blob.size > 15 * 1024 * 1024) {
    throw new Error('Selected Drive PDF exceeds StudyMate’s 15 MB import limit. You can link it instead.');
  }

  const cleanName = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  return new File([blob], cleanName, { type: 'application/pdf' });
}
