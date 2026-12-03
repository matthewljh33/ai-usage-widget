'use strict';

/**
 * Network helpers. Web providers run requests inside the account's own
 * Electron session so the request carries that account's login cookies.
 */

class AuthError extends Error {
  constructor(message) {
    super(message || '다시 로그인해야 합니다');
    this.name = 'AuthError';
  }
}

class HttpError extends Error {
  constructor(status, message, retryAfterMs) {
    super(message || `요청 실패 (HTTP ${status})`);
    this.name = 'HttpError';
    this.status = status;
    this.retryAfterMs = retryAfterMs || 0;
  }
}

/** Retry-After is seconds or an HTTP date. */
function parseRetryAfter(value, now = Date.now()) {
  if (!value) return 0;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const t = Date.parse(value);
  return Number.isFinite(t) ? Math.max(0, t - now) : 0;
}

/** A desktop Chrome user agent for this OS (Chrome on a Mac still says "Intel Mac OS X 10_15_7"). */
function chromeUserAgent(platform = process.platform) {
  const chrome = (process.versions && process.versions.chrome) || '140.0.0.0';
  const os = platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'Windows NT 10.0; Win64; x64';
  return `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Safari/537.36`;
}

function parseJson(text, url) {
  try {
    return JSON.parse(text);
  } catch {
    // An HTML page here is usually a login redirect or a bot check.
    throw new HttpError(0, `JSON이 아닌 응답: ${new URL(url).pathname}`);
  }
}

function check(status, text, url, headers) {
  if (status === 401 || status === 403) throw new AuthError();
  if (status === 429) {
    const ra = headers && typeof headers.get === 'function' ? parseRetryAfter(headers.get('retry-after')) : 0;
    throw new HttpError(429, '요청이 너무 많아 잠시 쉬는 중', ra);
  }
  if (status < 200 || status >= 300) throw new HttpError(status);
  return parseJson(text, url);
}

/** Fetch through the session's network stack, sending its cookies. */
async function sessionFetchJson(ses, url, headers = {}) {
  const origin = new URL(url).origin;
  const res = await ses.fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: Object.assign({ Accept: 'application/json', Referer: origin + '/', 'User-Agent': chromeUserAgent() }, headers)
  });
  const text = await res.text();
  return check(res.status, text, url, res.headers);
}

/**
 * Fallback: run fetch() inside a hidden page of the site, exactly like the
 * site itself would. Slower, but passes bot checks the plain request may hit.
 */
async function pageFetchJson(ses, url, headers = {}) {
  const { BrowserWindow } = require('electron');
  const origin = new URL(url).origin;
  const win = new BrowserWindow({
    show: false,
    width: 400,
    height: 300,
    webPreferences: { session: ses, contextIsolation: true, sandbox: true, javascript: true }
  });
  try {
    await win.loadURL(origin + '/robots.txt', { userAgent: chromeUserAgent() });
    const script = `fetch(${JSON.stringify(url)}, { credentials: 'include', headers: ${JSON.stringify(Object.assign({ Accept: 'application/json' }, headers))} })
      .then(async (r) => ({ status: r.status, text: await r.text() }))`;
    const out = await win.webContents.executeJavaScript(script, true);
    return check(out.status, out.text, url);
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

async function fetchJsonInSession(ses, url, headers) {
  try {
    return await sessionFetchJson(ses, url, headers);
  } catch (err) {
    if (err instanceof AuthError) {
      // A bot check can also answer 403; confirm from inside the page before giving up.
      return pageFetchJson(ses, url, headers);
    }
    if (err instanceof HttpError && err.status === 0) return pageFetchJson(ses, url, headers);
    throw err;
  }
}

/** Plain request with a bearer token (local CLI tokens). */
async function bearerFetchJson(url, token, headers = {}) {
  const { net } = require('electron');
  const res = await net.fetch(url, {
    method: 'GET',
    headers: Object.assign({ Accept: 'application/json', Authorization: `Bearer ${token}` }, headers)
  });
  const text = await res.text();
  return check(res.status, text, url, res.headers);
}

module.exports = { AuthError, HttpError, parseRetryAfter, chromeUserAgent, fetchJsonInSession, bearerFetchJson };
