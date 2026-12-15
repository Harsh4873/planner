import assert from 'node:assert/strict';
import { test } from 'node:test';
import { macroSummary, TARGETS } from './macros.ts';

test('totals all recorded values', () => {
  assert.equal(macroSummary([{ name: 'A', kcal: 1000 }, { name: 'B', kcal: 900 }], 'kcal').eaten, 1900);
});

test('marks a total partial when a meal lacks that value', () => {
  assert.equal(macroSummary([{ name: 'A', protein_g: 90 }, { name: 'B' }], 'protein_g').partial, true);
});

test('remaining may be negative when over target', () => {
  assert.deepEqual(macroSummary([{ name: 'A', kcal: 2500 }], 'kcal'),
    { eaten: 2500, remaining: TARGETS.kcal - 2500, partial: false, target: TARGETS.kcal });
});

test('all missing yields no data', () => {
  assert.deepEqual(macroSummary([{ name: 'A' }], 'fiber_g'),
    { eaten: null, remaining: null, partial: false, target: TARGETS.fiber_g });
});
