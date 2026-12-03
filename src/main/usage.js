'use strict';

const { EventEmitter } = require('events');
const { getProvider } = require('./providers');
const { AuthError, HttpError } = require('./providers/http');
const log = require('./log');

const MAX_BACKOFF_MINUTES = 60;
// How often the timer looks for accounts that are due. Each account keeps its own schedule.
const TICK_MS = 30 * 1000;
// Opening the detail panel refreshes accounts whose numbers are at least this old.
const PANEL_REFRESH_MS = 60 * 1000;

/**
 * Wait before the next try after `failures` failures in a row (1 = first failure):
 * the normal interval doubled each time, capped at an hour, and never shorter than the
 * service's own Retry-After.
 */
function retryDelayMs(intervalMs, failures, retryAfterMs = 0) {
  const doubled = intervalMs * 2 ** Math.max(0, Math.min(failures, 10));
  return Math.max(Math.min(doubled, MAX_BACKOFF_MINUTES * 60 * 1000), retryAfterMs || 0);
}

/**
 * Keeps the latest usage of every account and refreshes each one on its own schedule.
 * Emits 'change' with the full state, and 'alert' when a limit crosses a threshold.
 *
 * state per account:
 *   { status: 'idle'|'loading'|'ok'|'login'|'error', usage, error, updatedAt, failures,
 *     lastTryAt, retryAt }
 * retryAt is set while backing off after a failure; otherwise the next refresh is
 * lastTryAt + the refresh interval, so a changed interval applies right away.
 */
class UsageManager extends EventEmitter {
  constructor({ getSettings, getSession, saveMeta }) {
    super();
    this.getSettings = getSettings;
    this.getSession = getSession;
    this.saveMeta = saveMeta;
    this.state = new Map();
    this.inFlight = new Set();
    this.timer = null;
    this.alerted = new Map();
  }

  snapshot() {
    const out = {};
    for (const [id, s] of this.state) out[id] = Object.assign({}, s);
    return out;
  }

  _set(id, patch) {
    const prev = this.state.get(id) || { status: 'idle', usage: null, error: null, updatedAt: null, failures: 0, lastTryAt: 0, retryAt: null };
    this.state.set(id, Object.assign({}, prev, patch));
    this.emit('change', this.snapshot());
  }

  forget(id) {
    this.state.delete(id);
    for (const key of this.alerted.keys()) if (key.startsWith(id + ':')) this.alerted.delete(key);
    this.emit('change', this.snapshot());
  }

  /** The account's normal gap between refreshes: the user's choice, or the service's minimum. */
  intervalMs(account) {
    const provider = getProvider(account.provider);
    const chosen = Number(this.getSettings().refreshMinutes) || 5;
    const floor = (provider && provider.minRefreshMinutes) || 0;
    return Math.max(chosen, floor) * 60 * 1000;
  }

  /** When this account may be asked again, by the timer or by the panel opening. */
  nextAt(account) {
    const s = this.state.get(account.id);
    if (!s || !s.lastTryAt) return 0;
    if (s.retryAt) return s.retryAt;
    return s.lastTryAt + this.intervalMs(account);
  }

  /** Refresh one account now. Called directly after a login or when an account is switched on. */
  async refreshAccount(account) {
    if (this.inFlight.has(account.id)) return;
    const provider = getProvider(account.provider);
    if (!provider) {
      this._set(account.id, { status: 'error', error: `알 수 없는 서비스: ${account.provider}` });
      return;
    }
    this.inFlight.add(account.id);
    this._set(account.id, { status: 'loading', lastTryAt: Date.now() });
    try {
      const ctx = { account };
      if (provider.kind === 'web') ctx.session = this.getSession(account);
      const { usage, meta } = await provider.fetchUsage(ctx);
      const kept = meta ? Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined)) : {};
      if (Object.keys(kept).length) this.saveMeta(account.id, kept);
      // saveMeta may have dropped the account (the same login was already added).
      if (!this.isKnown(account.id)) return;
      this._set(account.id, { status: 'ok', usage, error: null, updatedAt: Date.now(), failures: 0, retryAt: null });
      this._checkAlerts(account, usage);
    } catch (err) {
      const prev = this.state.get(account.id) || {};
      const failures = (prev.failures || 0) + 1;
      if (err instanceof AuthError) {
        if (failures === 1) log.warn('usage:', account.provider, 'needs login');
        // Nothing to back off from: try again at the normal interval in case the login came back.
        this._set(account.id, { status: 'login', error: err.message, failures, retryAt: null });
      } else {
        const delay = retryDelayMs(this.intervalMs(account), failures, err.retryAfterMs);
        log.warn('usage:', account.provider, err instanceof HttpError ? `HTTP ${err.status}` : (err.message || String(err)),
          `· fail #${failures}, next try in ${Math.round(delay / 60000)} min`);
        // Keep the last good numbers on screen; the widget marks them as stale.
        this._set(account.id, { status: 'error', error: err.message || String(err), failures, retryAt: Date.now() + delay });
      }
    } finally {
      this.inFlight.delete(account.id);
    }
  }

  isKnown(id) {
    return this.getSettings().accounts.some((a) => a.id === id);
  }

  _enabled() {
    const { accounts } = this.getSettings();
    const enabled = accounts.filter((a) => a.enabled);
    for (const id of this.state.keys()) {
      if (!enabled.some((a) => a.id === id)) this.state.delete(id);
    }
    return enabled;
  }

  /** Refresh every account that is due. Never bypasses a backoff. */
  async refreshDue(now = Date.now()) {
    const due = this._enabled().filter((a) => now >= this.nextAt(a));
    await Promise.all(due.map((a) => this.refreshAccount(a)));
  }

  /** Same as the timer, kept for the IPC "refresh" call. */
  refreshAll() {
    return this.refreshDue();
  }

  /**
   * The detail panel opened: refresh numbers older than a minute, but stay inside each
   * account's own limits (backoff, and the Claude Code import's 5-minute floor).
   */
  refreshIfStale() {
    const now = Date.now();
    const due = this._enabled().filter((a) => {
      const s = this.state.get(a.id);
      if (!s || !s.lastTryAt) return true;
      if (s.retryAt) return now >= s.retryAt;
      const provider = getProvider(a.provider);
      const floor = ((provider && provider.minRefreshMinutes) || 0) * 60 * 1000;
      return now - s.lastTryAt >= Math.max(PANEL_REFRESH_MS, floor);
    });
    due.forEach((a) => this.refreshAccount(a));
  }

  start() {
    this.stop();
    const tick = async () => {
      try {
        await this.refreshDue();
      } catch (err) {
        log.warn('usage: tick', err);
      }
      this.timer = setTimeout(tick, TICK_MS);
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

module.exports = { UsageManager, retryDelayMs, MAX_BACKOFF_MINUTES };
