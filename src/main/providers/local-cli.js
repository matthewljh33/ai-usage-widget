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
  description: 'Claude Code(CLI) 로그인 읽기 · 로그인 창 없음',
  loginGuide: {
    title: 'Claude Code에서 로그인해 주세요',
    command: 'claude',
    steps: [
      '이 계정은 로그인 창을 쓰지 않고, 이 PC의 Claude Code 로그인 정보를 그대로 읽습니다.',
      '1. 명령 프롬프트(cmd)나 PowerShell을 엽니다.',
      '2. claude 를 입력해 실행합니다. 로그인이 안 되어 있으면 /login 을 입력해 로그인합니다.',
      '3. 로그인이 끝나면 아래 "다시 불러오기"를 누릅니다.',
      '',
      'Claude Code의 로그인은 몇 시간마다 만료됩니다. 만료되면 claude 를 한 번 실행하면 갱신됩니다.',
      '로그인 창으로 쓰고 싶다면 이 계정을 지우고 "Claude · claude.ai 계정으로 로그인"으로 다시 추가하세요.'
    ]
  },

  detect() {
    return Boolean(claudeCredentials());
  },

  async fetchUsage() {
    const cred = claudeCredentials();
    if (!cred || !cred.accessToken) throw new AuthError('Claude Code 로그인 정보가 없습니다. 명령 프롬프트에서 claude 실행 후 /login');
    if (cred.expiresAt && Number(cred.expiresAt) < Date.now()) {
      throw new AuthError('Claude Code 로그인이 만료되었습니다. 명령 프롬프트에서 claude 를 한 번 실행해 주세요');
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
  description: 'Codex CLI 로그인 읽기 · 로그인 창 없음',
  loginGuide: {
    title: 'Codex CLI에서 로그인해 주세요',
    command: 'codex login',
    steps: [
      '이 계정은 로그인 창을 쓰지 않고, 이 PC의 Codex CLI 로그인 정보를 그대로 읽습니다.',
      '1. 명령 프롬프트(cmd)나 PowerShell을 엽니다.',
      '2. codex login 을 입력해 ChatGPT 계정으로 로그인합니다.',
      '3. 로그인이 끝나면 아래 "다시 불러오기"를 누릅니다.',
      '',
      '로그인 창으로 쓰고 싶다면 이 계정을 지우고 "ChatGPT · chatgpt.com 계정으로 로그인"으로 다시 추가하세요.'
    ]
  },

  detect() {
    return Boolean(codexAuth());
  },

  async fetchUsage() {
    const tokens = codexAuth();
    if (!tokens) throw new AuthError('Codex CLI 로그인 정보가 없습니다. 명령 프롬프트에서 codex login');
    const headers = {};
    if (tokens.account_id) headers['ChatGPT-Account-Id'] = tokens.account_id;
    const json = await bearerFetchJson('https://chatgpt.com/backend-api/wham/usage', tokens.access_token, headers);
    const usage = fromCodex(json);
    usage.plan = prettyPlan(usage.plan);
    return { usage, meta: {} };
  }
};

module.exports = { claudeCode, codexCli };
