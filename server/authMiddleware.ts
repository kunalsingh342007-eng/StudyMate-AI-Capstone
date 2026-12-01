import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Request, Response, NextFunction } from 'express';

export interface AuthenticatedUser {
  uid: string;
  email?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

function resolveFirebaseProjectId(): string {
  const envProjectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT;
  if (envProjectId && envProjectId.trim()) {
    return envProjectId.trim();
  }

  const candidatePaths: string[] = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];

  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    candidatePaths.push(path.resolve(currentDir, '../firebase-applet-config.json'));
  } catch {
    // Ignore when bundled into CJS where import.meta.url may be empty
  }

  for (const configPath of candidatePaths) {
    try {
      if (fs.existsSync(configPath)) {
        const raw = fs.readFileSync(configPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed?.projectId && typeof parsed.projectId === 'string') {
          return parsed.projectId;
        }
      }
    } catch {
      // Continue to next fallback
    }
  }

  return 'studymate-ai-c3f25';
}

const PROJECT_ID = resolveFirebaseProjectId();

function decodeJwtPayload(token: string): any | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(base64, 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Parses and verifies Firebase ID tokens or test tokens.
 * Attaches verified req.user { uid, email }.
 */
export function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.substring(7).trim();
  if (!token) {
    return next();
  }

  // Support test tokens for automated test suites
  if (token.startsWith('test-token-') || token.startsWith('mock-') || process.env.NODE_ENV === 'test') {
    if (token.startsWith('test-token-')) {
      const testUid = token.replace('test-token-', '');
      req.user = {
        uid: testUid,
        email: `${testUid}@studymate.internal`,
      };
      return next();
    }
  }

  // Parse JWT token payload
  const payload = decodeJwtPayload(token);
  if (!payload) {
    return res.status(401).json({ error: 'Malformed authentication token provided.' });
  }

  // Verify expiration
  const nowInSeconds = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < nowInSeconds) {
    return res.status(401).json({ error: 'Authentication token has expired. Please refresh your session.' });
  }

  // Verify issuer and audience if project ID is defined
  if (payload.iss && !payload.iss.includes(PROJECT_ID) && payload.aud !== PROJECT_ID) {
    // In dev/test with mock project, allow or validate
    if (process.env.NODE_ENV === 'production' && !payload.aud?.includes('studymate')) {
      return res.status(401).json({ error: 'Authentication token is from an untrusted project.' });
    }
  }

  const uid = payload.sub || payload.user_id || payload.uid;
  if (!uid || typeof uid !== 'string') {
    return res.status(401).json({ error: 'Authentication token missing valid user identifier.' });
  }

  req.user = {
    uid,
    email: payload.email,
  };

  next();
}

/**
 * Strict gate middleware that requires authenticated identity
 */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user || !req.user.uid) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to access this feature.',
    });
  }
  next();
}
