'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, sanitize } = require('../src/main/store');

test('sanitize fills defaults and rejects bad values', () => {
  const s = sanitize({ ui: { layout: 'nope', size: 'xl' }, refreshMinutes: 7, accounts: [{ id: 'a', provider: 'claude-web' }, { bad: true }] });
  assert.equal(s.ui.layout, 'bar');
  assert.equal(s.ui.size, 'm');
  assert.equal(s.refreshMinutes, 5);
  assert.equal(sanitize({ refreshMinutes: 1 }).refreshMinutes, 5);
  assert.equal(sanitize({ refreshMinutes: 3 }).refreshMinutes, 3);
  assert.equal(s.accounts.length, 1);
  assert.equal(s.accounts[0].enabled, true);
  assert.deepEqual(s.alerts.thresholds, [80, 95]);
});

test('Store persists updates and survives a corrupt file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiuw-'));
  const st = new Store(dir);
  st.update({ ui: { layout: 'card' }, alerts: { thresholds: [95, 50] } });
  const again = new Store(dir);
  assert.equal(again.get().ui.layout, 'card');
  assert.deepEqual(again.get().alerts.thresholds, [50, 95]);
  fs.writeFileSync(path.join(dir, 'settings.json'), '{not json');
  assert.equal(new Store(dir).get().ui.layout, 'bar');
});
