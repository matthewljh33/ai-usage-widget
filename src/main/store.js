'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  version: 1,
  accounts: [],
  ui: {
    layout: 'bar',
    size: 'm',
    position: null,
    expanded: false,
    alwaysOnTop: true,
    motion: true,
    // macOS only: lowest 5-hour remaining % next to the menu bar icon.
    menuBarPercent: true
  },
  refreshMinutes: 5,
  alerts: { enabled: true, thresholds: [80, 95] },
  launchAtLogin: false
};

const LAYOUTS = ['bar', 'icons', 'numbers', 'compact', 'card', 'vertical'];
const SIZES = ['s', 'm', 'l'];
// No 1- or 2-minute choice: the services start answering 429 when asked that often.
const REFRESH_CHOICES = [3, 5, 10, 15, 30];

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge(base, patch) {
  const out = clone(base);
  if (!isObject(patch)) return out;
  for (const [k, v] of Object.entries(patch)) {
    if (isObject(v) && isObject(out[k])) out[k] = deepMerge(out[k], v);
    else out[k] = clone(v);
  }
  return out;
}

/** Repairs anything a hand-edited or older settings file may get wrong. */
function sanitize(s) {
  const out = deepMerge(DEFAULTS, s);
  if (!LAYOUTS.includes(out.ui.layout)) out.ui.layout = DEFAULTS.ui.layout;
  if (!SIZES.includes(out.ui.size)) out.ui.size = DEFAULTS.ui.size;
  out.ui.motion = out.ui.motion !== false;
  out.ui.menuBarPercent = out.ui.menuBarPercent !== false;
  if (!REFRESH_CHOICES.includes(Number(out.refreshMinutes))) out.refreshMinutes = DEFAULTS.refreshMinutes;
  out.refreshMinutes = Number(out.refreshMinutes);
  if (!Array.isArray(out.accounts)) out.accounts = [];
  out.accounts = out.accounts
    .filter((a) => a && typeof a.id === 'string' && typeof a.provider === 'string')
    .map((a) => ({
      id: a.id,
      provider: a.provider,
      label: typeof a.label === 'string' ? a.label.slice(0, 40) : '',
      enabled: a.enabled !== false,
      meta: isObject(a.meta) ? a.meta : {}
    }));
  const th = Array.isArray(out.alerts.thresholds) ? out.alerts.thresholds : DEFAULTS.alerts.thresholds;
  out.alerts.thresholds = th.map(Number).filter((n) => n > 0 && n <= 100).sort((a, b) => a - b);
  return out;
}

class Store {
  constructor(dir) {
    this.file = path.join(dir, 'settings.json');
    this.data = sanitize(this._read());
  }

  _read() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return {};
    }
  }

  get() {
    return clone(this.data);
  }

  update(patch) {
    this.data = sanitize(deepMerge(this.data, patch));
    this.save();
    return this.get();
  }

  setAccounts(accounts) {
    this.data = sanitize(Object.assign({}, this.data, { accounts }));
    this.save();
    return this.get();
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Store, sanitize, deepMerge, DEFAULTS, LAYOUTS, SIZES, REFRESH_CHOICES };
