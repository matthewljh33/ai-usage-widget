'use strict';

/**
 * Providers that reuse a login already on this PC: Claude Code and Codex CLI.
 * They see only the one account each CLI is signed in to.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { fromClaude, fromCodex, prettyPlan } = require('./normalize');
const { bearerFetchJson, AuthError } = require('./http');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function claudeCredentials() {
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN) return { accessToken: process.env.CLAUDE_CODE_OAUTH_TOKEN };
  const json = readJson(path.join(os.homedir(), '.claude', '.credentials.json'));
  return json && json.claudeAiOauth ? json.claudeAiOauth : null;
}

function codexAuth() {
  const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const json = readJson(path.join(home, 'auth.json'));
  return json && json.tokens && json.tokens.access_token ? json.tokens : null;
}

const claudeCode = {
  id: 'claude-code',
  name: 'Claude',
  logo: 'claude',
  kind: 'local',
  description: '이 PC의 Claude Code 로그인 사용',

  detect() {
    return Boolean(claudeCredentials());
  },

  async fetchUsage() {
    const cred = claudeCredentials();
    if (!cred || !cred.accessToken) throw new AuthError('Claude Code 로그인 정보를 찾지 못했습니다');
    if (cred.expiresAt && Number(cred.expiresAt) < Date.now()) {
      throw new AuthError('Claude Code 토큰이 만료되었습니다. Claude Code를 한 번 실행해 주세요');
    }
    const json = await bearerFetchJson('https://api.anthropic.com/api/oauth/usage', cred.accessToken, {
      'anthropic-beta': 'oauth-2025-04-20'
    });
    const usage = fromClaude(json);
    usage.plan = prettyPlan(cred.subscriptionType);
    return { usage, meta: {} };
  }
};

const codexCli = {
  id: 'codex-cli',
  name: 'ChatGPT',
  logo: 'openai',
  kind: 'local',
  description: '이 PC의 Codex CLI 로그인 사용',

  detect() {
    return Boolean(codexAuth());
  },

  async fetchUsage() {
    const tokens = codexAuth();
    if (!tokens) throw new AuthError('Codex CLI 로그인 정보를 찾지 못했습니다');
    const headers = {};
    if (tokens.account_id) headers['ChatGPT-Account-Id'] = tokens.account_id;
    const json = await bearerFetchJson('https://chatgpt.com/backend-api/wham/usage', tokens.access_token, headers);
    const usage = fromCodex(json);
    usage.plan = prettyPlan(usage.plan);
    return { usage, meta: {} };
  }
};

module.exports = { claudeCode, codexCli };
