// Google sign-in for the browser, with Google Identity Services' token client.
// The access token lives only in this tab's memory and session storage.

export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
].join(' ');

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  callback: (r: TokenResponse) => void;
  error_callback?: (e: { type: string; message?: string }) => void;
  requestAccessToken: (opts?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
            include_granted_scopes?: boolean;
          }) => TokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

const BUILD_CLIENT_ID = (import.meta.env?.VITE_GOOGLE_CLIENT_ID ?? '').trim();
const CLIENT_ID_KEY = 'planner:gclientid';
const SESSION_KEY = 'planner:google-read-token';

export function resolveClientId(typed = ''): string {
  if (typed.trim()) return typed.trim();
  try {
    return localStorage.getItem(CLIENT_ID_KEY)?.trim() || BUILD_CLIENT_ID;
  } catch {
    return BUILD_CLIENT_ID;
  }
}

export function saveClientId(clientId: string): void {
  const trimmed = clientId.trim();
  if (trimmed !== resolveClientId()) signOut();
  if (trimmed) localStorage.setItem(CLIENT_ID_KEY, trimmed);
  else localStorage.removeItem(CLIENT_ID_KEY);
}

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error('Could not load Google sign-in. Check your connection.'));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

let token: { value: string; expiresAt: number } | null = (() => {
  try {
    sessionStorage.removeItem('planner:google-token');
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw) as { value: string; expiresAt: number };
    return t.expiresAt > Date.now() + 60_000 ? t : null;
  } catch {
    return null;
  }
})();

export function hasValidToken(): boolean {
  return token !== null && token.expiresAt > Date.now() + 60_000;
}

let client: TokenClient | null = null;
let clientFor = '';
let pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null;

async function getClient(clientId: string): Promise<TokenClient> {
  await loadScript();
  if (client && clientFor === clientId) return client;
  const g = window.google;
  if (!g) throw new Error('Google sign-in did not load.');
  client = g.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES,
    include_granted_scopes: false,
    callback: (r) => {
      const p = pending;
      pending = null;
      if (!p) return;
      if (r.error || !r.access_token) {
        p.reject(new Error(r.error_description || r.error || 'Google sign-in was cancelled.'));
        return;
      }
      token = { value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 };
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(token));
      } catch {
        /* private mode: keep it in memory */
      }
      p.resolve(r.access_token);
    },
    error_callback: (e) => {
      const p = pending;
      pending = null;
      p?.reject(new Error(e.type === 'popup_closed' ? 'The Google window was closed.' : e.message || 'Google sign-in failed.'));
    },
  });
  clientFor = clientId;
  return client;
}

/**
 * Ask Google for an access token. Must run from a click the first time,
 * because it opens Google's window.
 */
export async function signIn(clientId = resolveClientId(), consent = false): Promise<string> {
  if (!clientId) throw new Error('Add your Google OAuth client ID in Calendar first.');
  const c = await getClient(clientId);
  return new Promise<string>((resolve, reject) => {
    pending = { resolve, reject };
    c.requestAccessToken({ prompt: consent ? 'consent' : '' });
  });
}

/** Token getter for API calls. Sign-in must start from a user action. */
export function tokenGetter(): () => Promise<string> {
  return async () => {
    if (!hasValidToken()) throw new Error('Connect Google Calendar to continue.');
    return token!.value;
  };
}

export function signOut(): void {
  const t = token?.value;
  token = null;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
  if (t && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(t);
}
