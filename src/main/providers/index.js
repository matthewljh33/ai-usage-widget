'use strict';

/**
 * Provider registry. To add another AI, write a module with the same fields
 * as claude-web.js (id, name, logo, kind, description, fetchUsage, and for
 * web logins loginUrl + isLoggedIn), add its logo to assets/logos and
 * src/renderer/shared/logos.js, and list it here.
 */

const claudeWeb = require('./claude-web');
const chatgptWeb = require('./chatgpt-web');
const { claudeCode, codexCli } = require('./local-cli');

const providers = [claudeWeb, chatgptWeb, claudeCode, codexCli];
const byId = new Map(providers.map((p) => [p.id, p]));

function getProvider(id) {
  return byId.get(id) || null;
}

/** Claude, ChatGPT … : what the user picks from. Each has one web login and maybe a CLI import. */
const SERVICES = [
  { id: 'claude', name: 'Claude', logo: 'claude' },
  { id: 'chatgpt', name: 'ChatGPT', logo: 'openai' }
];

function serviceOf(providerId) {
  const p = byId.get(providerId);
  return p ? p.service : providerId;
}

/** What the settings window shows when adding an account. */
function describeProviders() {
  return providers.map((p) => ({
    id: p.id,
    service: p.service,
    importLabel: p.importLabel || null,
    minRefreshMinutes: p.minRefreshMinutes || 0,
    name: p.name,
    logo: p.logo,
    kind: p.kind,
    description: p.description,
    guideTitle: p.loginGuide ? p.loginGuide.title : null,
    available: p.kind === 'web' ? true : Boolean(p.detect && p.detect())
  }));
}

module.exports = { providers, getProvider, describeProviders, serviceOf, SERVICES };
