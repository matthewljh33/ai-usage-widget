'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { UsageManager, retryDelayMs } = require('../src/main/usage');
const { parseRetryAfter } = require('../src/main/providers/http');

const MIN = 60 * 1000;

test('backoff doubles the interval per failure and caps at an hour', () => {
  assert.equal(retryDelayMs(5 * MIN, 1), 10 * MIN);
  assert.equal(retryDelayMs(5 * MIN, 2), 20 * MIN);
  assert.equal(retryDelayMs(5 * MIN, 3), 40 * MIN);
  assert.equal(retryDelayMs(5 * MIN, 4), 60 * MIN);
  assert.equal(retryDelayMs(5 * MIN, 9), 60 * MIN);
  assert.equal(retryDelayMs(5 * MIN, 1, 90 * MIN), 90 * MIN);
});

test('Retry-After is read as seconds or a date', () => {
  assert.equal(parseRetryAfter('120'), 120000);
  assert.equal(parseRetryAfter(new Date(10000 + 30000).toUTCString(), 10000), 30000);
  assert.equal(parseRetryAfter(null), 0);
});

function manager(refreshMinutes, accounts) {
  return new UsageManager({ getSettings: () => ({ refreshMinutes, accounts, alerts: { enabled: false } }), getSession: () => null, saveMeta: () => {} });
}

test('the Claude Code import never refreshes more often than every 5 minutes', () => {
  const m = manager(3, []);
  assert.equal(m.intervalMs({ provider: 'claude-code' }), 5 * MIN);
  assert.equal(m.intervalMs({ provider: 'claude-web' }), 3 * MIN);
  assert.equal(manager(15, []).intervalMs({ provider: 'claude-code' }), 15 * MIN);
});

test('an account in backoff is not due until its retry time', () => {
  const acc = { id: 'a', provider: 'claude-code', enabled: true };
  const m = manager(5, [acc]);
  const t = 1_000_000;
  assert.equal(m.nextAt(acc), 0);
  m.state.set('a', { status: 'error', failures: 1, lastTryAt: t, retryAt: t + 10 * MIN });
  assert.equal(m.nextAt(acc), t + 10 * MIN);
  m.state.set('a', { status: 'ok', failures: 0, lastTryAt: t, retryAt: null });
  assert.equal(m.nextAt(acc), t + 5 * MIN);
});
