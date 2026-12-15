import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATUS, statusLine } from './status.ts';

test('placeholder reports coming soon', () => {
  assert.equal(STATUS.state, 'coming-soon');
  assert.equal(statusLine(), 'Planner, coming soon');
});
