'use strict';

/**
 * "New version available" check. The app is not signed with an Apple or Windows
 * certificate, so it cannot update itself; it only tells the user that a newer
 * release exists and links to its download page.
 */

const RELEASES_API = 'https://api.github.com/repos/matthewljh33/ai-usage-widget/releases/latest';
const RELEASES_PAGE = 'https://github.com/matthewljh33/ai-usage-widget/releases/latest';

/** "v1.10.0" → [1, 10, 0]; anything after a "-" (pre-release) is ignored. */
function parseVersion(v) {
  const core = String(v || '').trim().replace(/^v/i, '').split('-')[0];
  const parts = core.split('.').map((n) => parseInt(n, 10));
  if (parts.length === 0 || parts.some((n) => !Number.isFinite(n))) return null;
  while (parts.length < 3) parts.push(0);
  return parts.slice(0, 3);
}

/** True when `latest` is a higher version than `current`. */
function isNewer(latest, current) {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

/**
 * Picks what to link for this platform: the release page (it carries the install notes),
 * plus the direct download of the matching file when there is one.
 */
function pickRelease(json, platform) {
  if (!json || typeof json.tag_name !== 'string' || json.draft || json.prerelease) return null;
  const assets = Array.isArray(json.assets) ? json.assets : [];
  const want = platform === 'darwin' ? /\.dmg$/i : platform === 'win32' ? /\.exe$/i : null;
  const asset = want ? assets.find((a) => a && want.test(a.name || '')) : null;
  return {
    version: json.tag_name.replace(/^v/i, ''),
    url: typeof json.html_url === 'string' && /^https:\/\/github\.com\//.test(json.html_url) ? json.html_url : RELEASES_PAGE,
    download: asset && /^https:\/\/github\.com\//.test(asset.browser_download_url || '') ? asset.browser_download_url : null
  };
}

/** → { version, url, download } when a newer release exists, otherwise null. */
async function checkForUpdate({ fetch, currentVersion, platform }) {
  const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`release check: HTTP ${res.status}`);
  const rel = pickRelease(await res.json(), platform);
  return rel && isNewer(rel.version, currentVersion) ? rel : null;
}

module.exports = { checkForUpdate, isNewer, parseVersion, pickRelease, RELEASES_PAGE };
