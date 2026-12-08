import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backoffDelayMs } from '../../src/crawler/backoff.js';

const max = () => 0.999999;

test('first attempt does not wait', () => {
  assert.equal(backoffDelayMs(0), 0);
});

test('cap doubles with each retry', () => {
  assert.equal(backoffDelayMs(1, { random: max }), 1999);
  assert.equal(backoffDelayMs(2, { random: max }), 3999);
  assert.equal(backoffDelayMs(3, { random: max }), 7999);
});

test('never exceeds maxMs', () => {
  assert.equal(backoffDelayMs(20, { random: max }), 29999);
});

test('jitter spreads delays between 0 and the cap', () => {
  assert.equal(backoffDelayMs(3, { random: () => 0 }), 0);
  assert.equal(backoffDelayMs(3, { random: () => 0.5 }), 4000);
});
