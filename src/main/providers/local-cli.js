'use strict';

/**
 * Providers that reuse a login already on this computer: Claude Code and Codex CLI.
 * They see only the one account each CLI is signed in to.
 */

const fs = require('fs');
const { execFile } = require('child_process');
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

const IS_MAC = process.platform === 'darwin';
// Words that differ between Windows and macOS in the guides below.
const HERE = IS_MAC ? '이 Mac' : '이 PC';
const TERMINAL = IS_MAC ? '터미널' : '명령 프롬프트';
const OPEN_TERMINAL = IS_MAC
  ? '1. 터미널을 엽니다 (Spotlight에서 "터미널" 검색, 또는 응용 프로그램 > 유틸리티).'
  : '1. 명령 프롬프트(cmd)나 PowerShell을 엽니다.';

function claudeCredentialsFile() {
  const json = readJson(path.join(os.homedir(), '.claude', '.credentials.json'));
  return json && json.claudeAiOauth ? json.claudeAiOauth : null;
}

/**
 * On macOS, Claude Code keeps its login in the Keychain item "Claude Code-credentials"
 * (written with /usr/bin/security, so reading it the same way asks nothing).
 */
function claudeKeychain() {
  if (!IS_MAC) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile('/usr/bin/security', ['find-generic-password', '-s', 'Claude Code-credentials', '-w'], { timeout: 5000 }, (err, stdout) => {
      if (err) return resolve(null);
      try {
        const json = JSON.parse(String(stdout).trim());
        resolve(json && json.claudeAiOauth ? json.claudeAiOauth : null);
      } catch {
        resolve(null);
      }
    });
  });
}

async function claudeCredentials() {
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN) return { accessToken: process.env.CLAUDE_CODE_OAUTH_TOKEN };
  return claudeCredentialsFile() || (await claudeKeychain());
}

/** Email of the Claude Code login, from ~/.claude.json (not in the credentials file). */
function claudeCodeEmail() {
  const json = readJson(path.join(os.homedir(), '.claude.json'));
  const acc = json && json.oauthAccount;
  return acc && acc.emailAddress ? String(acc.emailAddress) : undefined;
}

/** Email inside the Codex id_token (a JWT); nothing is verified, it only names the account. */
function codexEmail(tokens) {
  try {
    const part = String(tokens.id_token || '').split('.')[1];
    if (!part) return undefined;
    const claims = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return claims.email ? String(claims.email) : undefined;
  } catch {
    return undefined;
  }
}

function codexAuth() {
  const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const json = readJson(path.join(home, 'auth.json'));
  return json && json.tokens && json.tokens.access_token ? json.tokens : null;
}

const claudeCode = {
  id: 'claude-code',
  name: 'Claude',
  service: 'claude',
  logo: 'claude',
  kind: 'local',
  // api.anthropic.com/api/oauth/usage answers 429 quickly; never ask more often than this.
  minRefreshMinutes: 5,
  importLabel: `${HERE}에 로그인된 Claude Code 계정 가져오기`,
  description: 'Claude Code(CLI) 로그인 읽기 · 로그인 창 없음',
  loginGuide: {
    title: 'Claude Code에서 로그인해 주세요',
    command: 'claude',
    steps: [
      `이 계정은 로그인 창을 쓰지 않고, ${HERE}의 Claude Code 로그인 정보를 그대로 읽습니다.`,
      OPEN_TERMINAL,
      '2. claude 를 입력해 실행합니다. 로그인이 안 되어 있으면 /login 을 입력해 로그인합니다.',
      '3. 로그인이 끝나면 아래 "다시 불러오기"를 누릅니다.',
      '',
      'Claude Code의 로그인은 몇 시간마다 만료됩니다. 만료되면 claude 를 한 번 실행하면 갱신됩니다.',
      '로그인 창으로 쓰고 싶다면 이 계정을 지우고 설정에서 Claude를 골라 다시 추가하세요.'
    ]
  },

  detect() {
    if (process.env.CLAUDE_CODE_OAUTH_TOKEN || claudeCredentialsFile()) return true;
    // The Keychain is not read just to draw the settings window; a Claude Code
    // login also leaves the account in ~/.claude.json.
    return IS_MAC && Boolean(claudeCodeEmail());
  },

  async fetchUsage() {
    const cred = await claudeCredentials();
    if (!cred || !cred.accessToken) throw new AuthError(`Claude Code 로그인 정보가 없습니다. ${TERMINAL}에서 claude 실행 후 /login`);
    if (cred.expiresAt && Number(cred.expiresAt) < Date.now()) {
      throw new AuthError(`Claude Code 로그인이 만료되었습니다. ${TERMINAL}에서 claude 를 한 번 실행해 주세요`);
    }
    const json = await bearerFetchJson('https://api.anthropic.com/api/oauth/usage', cred.accessToken, {
      'anthropic-beta': 'oauth-2025-04-20'
    });
    const usage = fromClaude(json);
    usage.plan = prettyPlan(cred.subscriptionType);
    return { usage, meta: { email: claudeCodeEmail() } };
  }
};

const codexCli = {
  id: 'codex-cli',
  name: 'ChatGPT',
  service: 'chatgpt',
  logo: 'openai',
  kind: 'local',
  importLabel: `${HERE}에 로그인된 Codex 계정 가져오기`,
  description: 'Codex CLI 로그인 읽기 · 로그인 창 없음',
  loginGuide: {
    title: 'Codex CLI에서 로그인해 주세요',
    command: 'codex login',
    steps: [
      `이 계정은 로그인 창을 쓰지 않고, ${HERE}의 Codex CLI 로그인 정보를 그대로 읽습니다.`,
      OPEN_TERMINAL,
      '2. codex login 을 입력해 ChatGPT 계정으로 로그인합니다.',
      '3. 로그인이 끝나면 아래 "다시 불러오기"를 누릅니다.',
      '',
      '로그인 창으로 쓰고 싶다면 이 계정을 지우고 설정에서 ChatGPT를 골라 다시 추가하세요.'
    ]
  },

  detect() {
    return Boolean(codexAuth());
  },

  async fetchUsage() {
    const tokens = codexAuth();
    if (!tokens) throw new AuthError(`Codex CLI 로그인 정보가 없습니다. ${TERMINAL}에서 codex login`);
    const headers = {};
    if (tokens.account_id) headers['ChatGPT-Account-Id'] = tokens.account_id;
    const json = await bearerFetchJson('https://chatgpt.com/backend-api/wham/usage', tokens.access_token, headers);
    const usage = fromCodex(json);
    usage.plan = prettyPlan(usage.plan);
    return { usage, meta: { email: codexEmail(tokens) } };
  }
};

module.exports = { claudeCode, codexCli, codexEmail };
