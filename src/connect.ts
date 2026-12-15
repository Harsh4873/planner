// Connection manager: Google Calendar events for the views, and Drive sync.

import type { DayKey, PlannerState } from './types.ts';
import { getState, replaceState, subscribe, update } from './store.ts';
import { normalizeState } from './state.ts';
import { hasValidToken, resolveClientId, signIn, signOut, tokenGetter } from './google.ts';
import {
  deleteEvent,
  fromGoogle,
  GoogleApiError,
  insertEvent,
  listCalendars,
  listEvents,
  patchEvent,
  toGoogleBody,
  type EventDraft,
  type GoogleCalendar,
  type ShownEvent,
} from './gcal.ts';
import { decideSync, download, findFile, upload } from './sync.ts';

export type GoogleStatus = 'no-client' | 'off' | 'reconnect' | 'on';

const CACHE_KEY = 'planner:gcal-cache';
const CAL_KEY = 'planner:gcal-calendars';

interface Cache {
  events: ShownEvent[];
  ranges: string[];
  fetchedAt: number;
}

let calendars: GoogleCalendar[] = readJson<GoogleCalendar[]>(CAL_KEY) ?? [];
let cache: Cache = readJson<Cache>(CACHE_KEY) ?? { events: [], ranges: [], fetchedAt: 0 };
let busy = false;
let lastError: string | null = null;
let syncNote: string | null = null;
const listeners = new Set<() => void>();

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full: the cache is optional */
  }
}

function emit(): void {
  for (const l of listeners) l();
}

export function onConnectChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function clientId(): string {
  return resolveClientId(getState().settings.google.clientId);
}

export function googleStatus(): GoogleStatus {
  const g = getState().settings.google;
  if (!clientId()) return 'no-client';
  if (!g.connected) return 'off';
  return hasValidToken() ? 'on' : 'reconnect';
}

export function connectInfo() {
  return { busy, lastError, syncNote, calendars, fetchedAt: cache.fetchedAt };
}

function token() {
  return tokenGetter(clientId());
}

function fail(e: unknown): void {
  lastError = e instanceof Error ? e.message : String(e);
  if (e instanceof GoogleApiError && e.status === 401) {
    signOut();
    lastError = 'Your Google session ended. Tap Reconnect.';
  }
}

async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
  busy = true;
  lastError = null;
  emit();
  try {
    return await fn();
  } catch (e) {
    fail(e);
    return undefined;
  } finally {
    busy = false;
    emit();
  }
}

/** Connect (from a click). Loads calendars and runs a first sync if it is on. */
export async function connectGoogle(): Promise<void> {
  await run(async () => {
    await signIn(clientId(), !getState().settings.google.connected);
    update((s) => {
      s.settings.google.connected = true;
    }, { touch: false });
    await refreshCalendars();
  });
  cache.ranges = [];
  emit();
  if (getState().settings.google.syncEnabled) await syncNow();
}

export function disconnectGoogle(): void {
  signOut();
  update((s) => {
    s.settings.google.connected = false;
  }, { touch: false });
  cache = { events: [], ranges: [], fetchedAt: 0 };
  writeJson(CACHE_KEY, cache);
  emit();
}

async function refreshCalendars(): Promise<void> {
  calendars = await listCalendars(token());
  writeJson(CAL_KEY, calendars);
  // Drop chosen calendars that no longer exist; keep the primary.
  const ids = new Set(calendars.map((c) => c.id));
  const primary = calendars.find((c) => c.primary)?.id ?? 'primary';
  update((s) => {
    const g = s.settings.google;
    g.calendarIds = g.calendarIds.map((id) => (id === 'primary' ? primary : id)).filter((id) => ids.has(id));
    if (!g.calendarIds.length) g.calendarIds = [primary];
    if (g.defaultCalendarId === 'primary' || !ids.has(g.defaultCalendarId)) g.defaultCalendarId = primary;
  }, { touch: false });
}

export function reloadCalendars(): Promise<void | undefined> {
  return run(refreshCalendars);
}

function calColor(id: string): string {
  return calendars.find((c) => c.id === id)?.backgroundColor ?? '#8ab4f8';
}

/** Events from Google for the days shown. Uses the cache, fetching when needed. */
export function googleEventsOn(day: DayKey): ShownEvent[] {
  if (!getState().settings.google.connected) return [];
  const chosen = new Set(getState().settings.google.calendarIds);
  return cache.events.filter((e) => e.date === day && e.calendarId !== null && chosen.has(e.calendarId));
}

const inflight = new Set<string>();

/** Make sure [from, toExclusive) is loaded. Safe to call on every render. */
export function ensureRange(from: DayKey, toExclusive: DayKey, force = false): void {
  const key = `${from}|${toExclusive}|${getState().settings.google.calendarIds.join(',')}`;
  if (googleStatus() !== 'on') return;
  if (!force && (cache.ranges.includes(key) || inflight.has(key))) return;
  inflight.add(key);
  void run(async () => {
    const g = getState().settings.google;
    const fresh: ShownEvent[] = [];
    for (const id of g.calendarIds) {
      const items = await listEvents(token(), id, from, toExclusive);
      for (const e of items) fresh.push(...fromGoogle(e, id, calColor(id)));
    }
    cache.events = cache.events.filter((e) => e.date < from || e.date >= toExclusive).concat(fresh);
    cache.ranges = [...cache.ranges.filter((r) => r !== key), key].slice(-12);
    cache.fetchedAt = Date.now();
    writeJson(CACHE_KEY, cache);
  }).finally(() => inflight.delete(key));
}

export function invalidateRanges(): void {
  cache.ranges = [];
  emit();
}

function tz(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export async function createGoogleEvent(d: EventDraft): Promise<boolean> {
  const r = await run(() => insertEvent(token(), getState().settings.google.defaultCalendarId, toGoogleBody(d, tz())));
  invalidateRanges();
  return r !== undefined;
}

export async function updateGoogleEvent(calendarId: string, id: string, d: EventDraft): Promise<boolean> {
  const body = toGoogleBody({ ...d, repeat: null }, tz());
  const r = await run(() => patchEvent(token(), calendarId, id, body));
  invalidateRanges();
  return r !== undefined;
}

export async function deleteGoogleEvent(calendarId: string, id: string): Promise<boolean> {
  let ok = false;
  await run(async () => {
    await deleteEvent(token(), calendarId, id);
    ok = true;
  });
  cache.events = cache.events.filter((e) => !(e.id === id && e.calendarId === calendarId));
  invalidateRanges();
  return ok;
}

// ---- Drive sync ---------------------------------------------------------

let fileId: string | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncing = false;

export async function syncNow(): Promise<void> {
  if (syncing || googleStatus() !== 'on') return;
  syncing = true;
  await run(async () => {
    fileId = fileId ?? (await findFile(token()));
    const local = getState();
    const remoteRaw = fileId ? await download(token(), fileId) : null;
    const remote = remoteRaw ? normalizeState(remoteRaw) : null;
    const action = decideSync(local, remote, local.settings.google.lastSyncedVersion);
    if (action === 'pull' && remote) {
      // Keep this device's Google settings; take everything else from Drive.
      const google = { ...local.settings.google };
      remote.settings.google = google;
      replaceState(remote);
      syncNote = 'Pulled the newer copy from Google Drive.';
    } else if (action === 'push') {
      // The Google settings belong to this device, so the client ID stays out of the copy.
      const copy: PlannerState = { ...local, settings: { ...local.settings, google: { ...local.settings.google, clientId: '' } } };
      fileId = await upload(token(), copy, fileId);
      syncNote = 'Saved this device to Google Drive.';
    } else {
      syncNote = 'Already up to date.';
    }
    const version = getState().updatedAt;
    update((s) => {
      s.settings.google.lastSyncAt = Date.now();
      s.settings.google.lastSyncedVersion = version;
    }, { touch: false });
  });
  syncing = false;
}

// Push local changes a few seconds after they happen.
subscribe((s) => {
  const g = s.settings.google;
  if (!g.syncEnabled || !g.connected || g.lastSyncedVersion === s.updatedAt) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    if (hasValidToken()) void syncNow();
  }, 4000);
});
