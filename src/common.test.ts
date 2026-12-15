import assert from 'node:assert/strict';
import { test } from 'node:test';
import { num } from './views/common.ts';

test('formats whole numbers with en-US thousands separators', () => {
  assert.equal(num(8000), '8,000');
  assert.equal(num(2350), '2,350');
  assert.equal(num(-1500), '-1,500');
});

test('keeps one decimal place for fractional values', () => {
  assert.equal(num(1234.5), '1,234.5');
  assert.equal(num(12.25), '12.3');
});
