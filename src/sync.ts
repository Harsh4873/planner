// Optional backup and sync through the owner's own Google Drive app folder
// (hidden, only this app can see it). One file: planner.json.

import type { PlannerState } from './types.ts';
import type { TokenGetter } from './gcal.ts';
import { GoogleApiError } from './gcal.ts';

export type SyncAction = 'push' | 'pull' | 'none';

/**
 * Decide which way to sync.
 * - Nothing remote yet: push.
 * - Remote changed since our last sync and local did not: pull.
 * - Local changed and remote did not: push.
 * - Both changed: the newer one wins (the other is kept as a local backup by the caller).
 */
export function decideSync(local: { updatedAt: number }, remote: { updatedAt: number } | null, lastSynced: number | null): SyncAction {
  if (!remote) return 'push';
  if (remote.updatedAt === local.updatedAt) return 'none';
  const remoteChanged = lastSynced === null || remote.updatedAt !== lastSynced;
  const localChanged = lastSynced === null || local.updatedAt !== lastSynced;
  if (remoteChanged && !localChanged) return 'pull';
  if (localChanged && !remoteChanged) return 'push';
  return remote.updatedAt > local.updatedAt ? 'pull' : 'push';
}

const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FILE_NAME = 'planner.json';

async function authed(token: TokenGetter, url: string, init: RequestInit = {}): Promise<Response> {
  const t = await token();
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${t}`, ...(init.headers ?? {}) } });
  if (!res.ok) {
    let msg = `Google Drive answered ${res.status}`;
    try {
      const j = await res.json();
      if (j?.error?.message) msg = j.error.message;
    } catch {
      /* keep */
    }
    throw new GoogleApiError(res.status, msg);
  }
  return res;
}

export async function findFile(token: TokenGetter): Promise<string | null> {
  const q = new URLSearchParams({ spaces: 'appDataFolder', q: `name='${FILE_NAME}'`, fields: 'files(id,modifiedTime)', pageSize: '10' });
  const r = await authed(token, `${DRIVE}/files?${q}`);
  const j = (await r.json()) as { files?: { id: string }[] };
  return j.files?.[0]?.id ?? null;
}

export async function download(token: TokenGetter, fileId: string): Promise<unknown> {
  const r = await authed(token, `${DRIVE}/files/${encodeURIComponent(fileId)}?alt=media`);
  return r.json();
}

export async function upload(token: TokenGetter, state: PlannerState, fileId: string | null): Promise<string> {
  const boundary = `planner${Math.random().toString(36).slice(2)}`;
  const meta = fileId ? {} : { name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(state)}\r\n--${boundary}--`;
  const url = fileId
    ? `${UPLOAD}/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id`
    : `${UPLOAD}/files?uploadType=multipart&fields=id`;
  const r = await authed(token, url, {
    method: fileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  const j = (await r.json()) as { id: string };
  return j.id;
}
