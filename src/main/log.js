'use strict';

/**
 * Small file log so problems on someone else's PC can be diagnosed.
 * Writes to <userData>/logs/main.log, keeps one older file (main.old.log).
 * Never log cookies, tokens or full URLs with query strings.
 */

const fs = require('fs');
const path = require('path');

const MAX_BYTES = 1024 * 1024;
let file = null;

function init(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, 'main.log');
    if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) {
      fs.renameSync(file, path.join(dir, 'main.old.log'));
    }
  } catch {
    file = null;
  }
}

function fmt(v) {
  if (v instanceof Error) return v.stack || `${v.name}: ${v.message}`;
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function write(level, args) {
  const line = `${new Date().toISOString()} ${level} ${args.map(fmt).join(' ')}\n`;
  if (level !== 'INFO') process.stderr.write(line);
  if (!file) return;
  try {
    fs.appendFileSync(file, line);
  } catch {
    // Logging must never break the app.
  }
}

/** Origin + path only, so a logged URL never carries tokens. */
function safeUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'data:' ? 'data:' : `${u.origin}${u.pathname}`;
  } catch {
    return String(url || '').slice(0, 80);
  }
}

module.exports = {
  init,
  safeUrl,
  dir: () => (file ? path.dirname(file) : null),
  info: (...a) => write('INFO', a),
  warn: (...a) => write('WARN', a),
  error: (...a) => write('ERROR', a)
};
