'use strict';

const { fromCodex, prettyPlan } = require('./normalize');
const { fetchJsonInSession, AuthError } = require('./http');

const BASE = 'https://chatgpt.com';

module.exports = {
  id: 'chatgpt-web',
  name: 'ChatGPT',
  service: 'chatgpt',
  logo: 'openai',
  kind: 'web',
  description: 'chatgpt.com 계정으로 로그인 (Codex 5시간/주간 한도)',
  loginUrl: `${BASE}/auth/login`,

  async isLoggedIn(ses) {
    const all = await ses.cookies.get({ url: BASE });
    return all.some((c) => c.name.startsWith('__Secure-next-auth.session-token'));
  },

  async fetchUsage({ session: ses }) {
    if (!(await this.isLoggedIn(ses))) throw new AuthError();
    const auth = await fetchJsonInSession(ses, `${BASE}/api/auth/session`);
    if (!auth || !auth.accessToken) throw new AuthError();
    const headers = { Authorization: `Bearer ${auth.accessToken}` };
    const accountId = auth.account && (auth.account.id || auth.account.account_id);
    if (accountId) headers['ChatGPT-Account-Id'] = accountId;
    const json = await fetchJsonInSession(ses, `${BASE}/backend-api/wham/usage`, headers);
    const usage = fromCodex(json);
    usage.plan = prettyPlan(usage.plan || (auth.account && auth.account.planType));
    return { usage, meta: { email: auth.user && auth.user.email ? auth.user.email : undefined } };
  }
};
