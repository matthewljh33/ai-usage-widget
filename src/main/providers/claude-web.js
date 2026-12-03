'use strict';

const { fromClaude, pickClaudeOrg } = require('./normalize');
const { fetchJsonInSession, AuthError } = require('./http');

const BASE = 'https://claude.ai';

module.exports = {
  id: 'claude-web',
  name: 'Claude',
  service: 'claude',
  logo: 'claude',
  kind: 'web',
  description: 'claude.ai 계정으로 로그인',
  loginUrl: `${BASE}/login`,

  async isLoggedIn(ses) {
    const cookies = await ses.cookies.get({ url: BASE, name: 'sessionKey' });
    return cookies.length > 0;
  },

  async fetchUsage({ session: ses, account }) {
    if (!(await this.isLoggedIn(ses))) throw new AuthError();
    let orgId = account.meta && account.meta.orgId;
    let plan = account.meta && account.meta.plan;
    if (!orgId) {
      const lastActive = await ses.cookies.get({ url: BASE, name: 'lastActiveOrg' });
      const fromCookie = lastActive[0] && decodeURIComponent(lastActive[0].value).match(/[0-9a-f-]{36}/i);
      const orgs = await fetchJsonInSession(ses, `${BASE}/api/organizations`);
      const picked = pickClaudeOrg(orgs);
      const byCookie = fromCookie && Array.isArray(orgs) && orgs.find((o) => (o.uuid || o.id) === fromCookie[0]);
      if (byCookie) {
        orgId = fromCookie[0];
        const c = Array.isArray(byCookie.capabilities) ? byCookie.capabilities : [];
        plan = c.includes('claude_max') ? 'Max' : c.includes('claude_pro') ? 'Pro' : null;
      } else if (picked) {
        orgId = picked.id;
        plan = picked.plan;
      }
      if (!orgId) throw new Error('Claude 조직 정보를 찾지 못했습니다');
    }
    const json = await fetchJsonInSession(ses, `${BASE}/api/organizations/${orgId}/usage`);
    const usage = fromClaude(json);
    usage.plan = plan || null;
    const meta = { orgId, plan: plan || null };
    // The login email names the account and spots the same account added twice. Asked once.
    if (!(account.meta && (account.meta.email || account.meta.emailTried))) {
      meta.emailTried = true;
      try {
        const me = await fetchJsonInSession(ses, `${BASE}/api/account`);
        const email = me && (me.email_address || me.email);
        if (email) meta.email = String(email);
      } catch {
        // Not needed for the numbers; the account just keeps the name it has.
      }
    }
    return { usage, meta };
  }
};
