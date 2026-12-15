// The live planner document: kept in localStorage, changed only through
// `update`, and announced to the views after every change.

import type { PlannerState } from './types.ts';
import { defaultState } from './defaults.ts';
import { normalizeState } from './state.ts';

const KEY = 'planner:state';
const BACKUP_KEY = 'planner:backup';

type Listener = (s: PlannerState) => void;
const listeners = new Set<Listener>();

function load(): PlannerState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizeState(JSON.parse(raw));
  } catch (e) {
    console.warn('Planner: saved data could not be read, starting fresh.', e);
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) localStorage.setItem(`${BACKUP_KEY}:unreadable`, raw);
    } catch {
      /* ignore */
    }
  }
  return defaultState();
}

let state: PlannerState = load();
let saveError: string | null = null;

export function getState(): PlannerState {
  return state;
}

export function lastSaveError(): string | null {
  return saveError;
}

function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    saveError = null;
  } catch (e) {
    saveError = e instanceof Error ? e.message : 'Saving failed';
  }
}

function emit(): void {
  for (const l of listeners) l(state);
}

/**
 * Change the document. `touch: false` is for bookkeeping that is not a user
 * change (sync markers); `silent` skips the redraw (typing in a note).
 */
export function update(fn: (s: PlannerState) => void, opts: { touch?: boolean; silent?: boolean } = {}): void {
  fn(state);
  if (opts.touch !== false) state.updatedAt = Date.now();
  persist();
  if (!opts.silent) emit();
}

/** Replace the whole document (import, sync pull, reset). */
export function replaceState(next: PlannerState, keepBackup = true): void {
  if (keepBackup) {
    try {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }
  state = next;
  persist();
  emit();
}

export function previousBackup(): PlannerState | null {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

// Another tab changed the planner: follow it.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try {
    state = normalizeState(JSON.parse(e.newValue));
    emit();
  } catch {
    /* ignore a half-written value */
  }
});
