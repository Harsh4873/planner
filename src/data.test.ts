import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeDay } from './data.ts';
test('normalizer drops malformed entries and fields', () => {
  assert.equal(normalizeDay({ date: '2026-02-30' }), null);
  const day = normalizeDay({ date: '2026-12-15', food: { meals: [null, { name: '' }, { name: 'Tea', kcal: '2', protein_g: 0, items: [1, 'milk'] }] }, goals: { items: [{ id: 'a', text: 'Walk', done: 'yes' }, { id: 2, text: 'Bad' }] }, health: { sleep: { hours: -2, bed: '25:00' }, steps: '3000', workouts: [{ type: 'Run', minutes: 30 }, {}] } });
  assert.deepEqual(day?.food?.meals, [{ name: 'Tea', time: undefined, kcal: undefined, protein_g: 0, carbs_g: undefined, fat_g: undefined, fiber_g: undefined, items: ['milk'] }]);
  assert.equal(day?.goals?.items.length, 1); assert.equal(day?.goals?.items[0].done, undefined);
  assert.equal(day?.health?.sleep?.hours, undefined); assert.equal(day?.health?.steps, undefined); assert.equal(day?.health?.workouts?.length, 1);
});

import { clearDayCache, importDays, loadDay } from './data.ts';
import { encryptJson } from './envelope.ts';

const date = '2099-01-01';
const secret = 'throwaway-loader-passphrase';
const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  },
});

function mockFetch(handler: (url: string) => unknown): void {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const result = handler(String(input));
    if (result instanceof Error) throw result;
    return { ok: result !== 404, status: result === 404 ? 404 : 200, json: async () => result } as Response;
  }) as typeof fetch;
  storage.clear();
  clearDayCache();
}

test('missing index yields no data', async () => {
  mockFetch(() => 404);
  assert.deepEqual(await loadDay(date, secret), { date });
});

test('missing day file yields no data', async () => {
  mockFetch((url) => url.endsWith('index.json') ? { v: 1, dates: [date] } : 404);
  assert.deepEqual(await loadDay(date, secret), { date });
});

test('network error yields no data', async () => {
  mockFetch(() => new Error('offline'));
  assert.deepEqual(await loadDay(date, secret), { date });
});

test('bad JSON response yields no data', async () => {
  mockFetch((url) => url.endsWith('index.json') ? { v: 1, dates: [date] } : 'bad JSON');
  assert.deepEqual(await loadDay(date, secret), { date });
});

test('junk sections yield no data', async () => {
  const encrypted = await encryptJson({ date, food: 'junk', health: 42 }, secret);
  mockFetch((url) => url.endsWith('index.json') ? { v: 1, dates: [date] } : encrypted);
  assert.deepEqual(await loadDay(date, secret), { date });
});

test('local sections override fetched sections independently', async () => {
  const encrypted = await encryptJson({ date, food: { meals: [{ name: 'Remote' }] }, goals: { items: [{ id: 'a', text: 'Remote goal' }] } }, secret);
  mockFetch((url) => url.endsWith('index.json') ? { v: 1, dates: [date] } : encrypted);
  importDays({ date, food: { meals: [{ name: 'Local' }] } });
  const day = await loadDay(date, secret);
  assert.equal(day.food?.meals[0].name, 'Local');
  assert.equal(day.goals?.items[0].text, 'Remote goal');
});

test('without a passphrase encrypted days are not fetched', async () => {
  let dayRequests = 0;
  mockFetch((url) => {
    if (url.endsWith('index.json')) return { v: 1, dates: [date] };
    dayRequests++;
    return 404;
  });
  assert.deepEqual(await loadDay(date, null), { date });
  assert.equal(dayRequests, 0);
});
