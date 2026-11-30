'use strict';

const { EventEmitter } = require('events');
const { getProvider } = require('./providers');
const { AuthError } = require('./providers/http');
const log = require('./log');

const MAX_BACKOFF_MINUTES = 30;
// Always live: the services do not push updates, so poll every minute. Faster polling of
// these unofficial endpoints risks the account being flagged as automated.
const LIVE_MINUTES = 1;

/**
 * Keeps the latest usage of every account and refreshes it on a timer.
 * Emits 'change' with the full state, and 'alert' when a limit crosses a threshold.
 *
 * state per account:
 *   { status: 'idle'|'loading'|'ok'|'login'|'error', usage, error, updatedAt, failures }
 */
class UsageManager extends EventEmitter {
  constructor({ getSettings, getSession, saveMeta }) {
    super();
    this.getSettings = getSettings;
    this.getSession = getSession;
    this.saveMeta = saveMeta;
    this.state = new Map();
    this.timer = null;
    this.alerted = new Map();
  }

  snapshot() {
    const out = {};
    for (const [id, s] of this.state) out[id] = Object.assign({}, s);
    return out;
  }

  _set(id, patch) {
    const prev = this.state.get(id) || { status: 'idle', usage: null, error: null, updatedAt: null, failures: 0 };
    this.state.set(id, Object.assign({}, prev, patch));
    this.emit('change', this.snapshot());
  }

  forget(id) {
    this.state.delete(id);
    for (const key of this.alerted.keys()) if (key.startsWith(id + ':')) this.alerted.delete(key);
    this.emit('change', this.snapshot());
  }

  async refreshAccount(account) {
    const provider = getProvider(account.provider);
    if (!provider) {
      this._set(account.id, { status: 'error', error: `알 수 없는 서비스: ${account.provider}` });
      return;
    }
    this._set(account.id, { status: 'loading' });
    try {
      const ctx = { account };
      if (provider.kind === 'web') ctx.session = this.getSession(account);
      const { usage, meta } = await provider.fetchUsage(ctx);
      if (meta && Object.keys(meta).length) this.saveMeta(account.id, meta);
      this._set(account.id, { status: 'ok', usage, error: null, updatedAt: Date.now(), failures: 0 });
      this._checkAlerts(account, usage);
    } catch (err) {
      const prev = this.state.get(account.id) || {};
      if (!prev.failures) log.warn('usage:', account.provider, err instanceof AuthError ? 'needs login' : err);
      if (err instanceof AuthError) {
        this._set(account.id, { status: 'login', error: err.message, failures: (prev.failures || 0) + 1 });
      } else {
        // Keep the last good numbers on screen; the widget marks them as stale.
        this._set(account.id, { status: 'error', error: err.message || String(err), failures: (prev.failures || 0) + 1 });
      }
    }
  }

  async refreshAll() {
    const { accounts } = this.getSettings();
    const enabled = accounts.filter((a) => a.enabled);
    for (const id of this.state.keys()) {
      if (!enabled.some((a) => a.id === id)) this.state.delete(id);
    }
    await Promise.all(enabled.map((a) => this.refreshAccount(a)));
    this.emit('change', this.snapshot());
  }

  /** Back off when every account keeps failing, so an outage does not hammer the services. */
  _nextDelayMs() {
    const base = LIVE_MINUTES;
    const fails = [...this.state.values()].map((s) => s.failures || 0);
    const allFailing = fails.length > 0 && fails.every((f) => f > 0);
    const minutes = allFailing ? Math.min(base * 2 ** Math.min(Math.min(...fails), 4), MAX_BACKOFF_MINUTES) : base;
    return minutes * 60 * 1000;
  }

  /** Refresh now unless the last refresh was very recent (e.g. when the detail panel opens). */
  refreshIfStale(minAgeMs = 15000) {
    if (Date.now() - (this.lastRefreshAt || 0) < minAgeMs) return;
    this.start();
  }

  start() {
    this.stop();
    this.lastRefreshAt = Date.now();
    const tick = async () => {
      this.lastRefreshAt = Date.now();
      await this.refreshAll();
      this.timer = setTimeout(tick, this._nextDelayMs());
    };
    tick();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  _checkAlerts(account, usage) {
    const { alerts } = this.getSettings();
    if (!alerts.enabled) return;
    const windows = [
      ['fiveHour', '5시간', usage.fiveHour],
      ['weekly', '주간', usage.weekly]
    ];
    for (const [key, label, w] of windows) {
      if (!w) continue;
      const crossed = alerts.thresholds.filter((t) => w.usedPercent >= t);
      if (!crossed.length) continue;
      const level = crossed[crossed.length - 1];
      const alertKey = `${account.id}:${key}:${w.resetsAt || 'none'}`;
      if ((this.alerted.get(alertKey) || 0) >= level) continue;
      this.alerted.set(alertKey, level);
      this.emit('alert', { account, windowLabel: label, usedPercent: w.usedPercent, resetsAt: w.resetsAt, level });
    }
  }
}

module.exports = { UsageManager };
