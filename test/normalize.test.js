'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fromClaude, fromCodex, pickClaudeOrg, prettyPlan } = require('../src/main/providers/normalize');

test('Claude usage: five_hour, seven_day and model extras', () => {
  const out = fromClaude({
    five_hour: { utilization: 42, resets_at: '2026-11-30T10:00:00Z' },
    seven_day: { utilization: 68.4, resets_at: '2026-12-03T00:00:00Z' },
    seven_day_sonnet: { utilization: 12, resets_at: null },
    seven_day_opus: null,
    extra_usage: { is_enabled: false }
  });
  assert.deepEqual(out.fiveHour, { usedPercent: 42, resetsAt: Date.parse('2026-11-30T10:00:00Z') });
  assert.equal(out.weekly.usedPercent, 68.4);
  assert.equal(out.extras.length, 1);
  assert.equal(out.extras[0].key, 'seven_day_sonnet');
  assert.equal(out.extras[0].resetsAt, null);
});

test('Claude usage: missing weekly still works, utilization over 100 kept', () => {
  const out = fromClaude({ five_hour: { utilization: 104 } });
  assert.equal(out.fiveHour.usedPercent, 104);
  assert.equal(out.weekly, null);
});

test('Claude usage: no windows throws', () => {
  assert.throws(() => fromClaude({}), /5시간\/주간/);
  assert.throws(() => fromClaude(null));
});

test('Codex usage: windows picked by length, reset_at in seconds', () => {
  const out = fromCodex({
    plan_type: 'plus',
    rate_limit: {
      primary_window: { used_percent: 23, limit_window_seconds: 18000, reset_at: 1796100000 },
      secondary_window: { used_percent: 93, limit_window_seconds: 604800, reset_after_seconds: 3600 }
    }
  }, 1_000_000);
  assert.deepEqual(out.fiveHour, { usedPercent: 23, resetsAt: 1796100000 * 1000 });
  assert.deepEqual(out.weekly, { usedPercent: 93, resetsAt: 1_000_000 + 3600 * 1000 });
  assert.equal(out.plan, 'plus');
});

test('Codex usage: swapped windows are still sorted by length', () => {
  const out = fromCodex({
    rate_limit: {
      primary_window: { used_percent: 50, limit_window_seconds: 604800 },
      secondary_window: { used_percent: 10, limit_window_seconds: 18000 }
    }
  });
  assert.equal(out.fiveHour.usedPercent, 10);
  assert.equal(out.weekly.usedPercent, 50);
});

test('Codex usage: camelCase fields and no window length', () => {
  const out = fromCodex({ rateLimit: { primary: { usedPercent: 5 }, secondary: { usedPercent: 6 } } });
  assert.equal(out.fiveHour.usedPercent, 5);
  assert.equal(out.weekly.usedPercent, 6);
});

test('Codex usage: only weekly window (e.g. a plan without a 5-hour limit)', () => {
  const out = fromCodex({ rate_limit: { primary_window: { used_percent: 30, limit_window_seconds: 604800 }, secondary_window: null } });
  assert.equal(out.fiveHour, null);
  assert.equal(out.weekly.usedPercent, 30);
});

test('Codex usage: additional limits become extras', () => {
  const out = fromCodex({
    rate_limit: { primary_window: { used_percent: 1, limit_window_seconds: 18000 } },
    additional_rate_limits: [{ limit_name: 'GPT-5-Codex-Mini', rate_limit: { primary_window: { used_percent: 7, reset_at: 10 } } }]
  });
  assert.equal(out.extras.length, 1);
  assert.equal(out.extras[0].label, 'GPT-5-Codex-Mini');
  assert.equal(out.extras[0].resetsAt, 10000);
});

test('Codex usage: no rate_limit throws', () => {
  assert.throws(() => fromCodex({ detail: { code: 'deactivated_workspace' } }));
});

test('pickClaudeOrg prefers the paid chat organization', () => {
  const picked = pickClaudeOrg([
    { uuid: 'api-org', capabilities: ['api'] },
    { uuid: 'max-org', capabilities: ['chat', 'claude_max'] },
    { uuid: 'free-org', capabilities: ['chat'] }
  ]);
  assert.deepEqual(picked, { id: 'max-org', plan: 'Max' });
  assert.equal(pickClaudeOrg([]), null);
});

test('prettyPlan', () => {
  assert.equal(prettyPlan('plus'), 'Plus');
  assert.equal(prettyPlan(null), null);
  assert.equal(prettyPlan('weird'), 'weird');
});
