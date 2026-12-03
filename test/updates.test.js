'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { isNewer, parseVersion, pickRelease, checkForUpdate } = require('../src/main/updates');

test('versions compare numerically', () => {
  assert.deepStrictEqual(parseVersion('v1.10.2'), [1, 10, 2]);
  assert.strictEqual(isNewer('v1.10.0', '1.9.9'), true);
  assert.strictEqual(isNewer('1.4.0', '1.4.0'), false);
  assert.strictEqual(isNewer('1.3.9', '1.4.0'), false);
  assert.strictEqual(isNewer('2', '1.9.9'), true);
  assert.strictEqual(isNewer('garbage', '1.0.0'), false);
});

const release = {
  tag_name: 'v1.5.0',
  html_url: 'https://github.com/matthewljh33/ai-usage-widget/releases/tag/v1.5.0',
  assets: [
    { name: 'TO-ME-Setup-1.5.0.exe', browser_download_url: 'https://github.com/matthewljh33/ai-usage-widget/releases/download/v1.5.0/TO-ME-Setup-1.5.0.exe' },
    { name: 'TO-ME-1.5.0-mac.dmg', browser_download_url: 'https://github.com/matthewljh33/ai-usage-widget/releases/download/v1.5.0/TO-ME-1.5.0-mac.dmg' }
  ]
};

test('picks the download for each platform', () => {
  assert.match(pickRelease(release, 'darwin').download, /\.dmg$/);
  assert.match(pickRelease(release, 'win32').download, /\.exe$/);
  assert.strictEqual(pickRelease(release, 'linux').download, null);
  assert.strictEqual(pickRelease(Object.assign({}, release, { prerelease: true }), 'darwin'), null);
});

test('only reports a newer release', async () => {
  const fetch = async () => ({ ok: true, json: async () => release });
  assert.strictEqual((await checkForUpdate({ fetch, currentVersion: '1.4.0', platform: 'darwin' })).version, '1.5.0');
  assert.strictEqual(await checkForUpdate({ fetch, currentVersion: '1.5.0', platform: 'darwin' }), null);
});
