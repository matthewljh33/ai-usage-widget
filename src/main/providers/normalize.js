'use strict';

/**
 * Every provider returns the same shape so the widget never needs to know
 * where the numbers came from:
 *
 * {
 *   fiveHour: { usedPercent: number, resetsAt: number|null } | null,
 *   weekly:   { usedPercent: number, resetsAt: number|null } | null,
 *   extras:   [{ key, label, usedPercent, resetsAt }],
 *   plan:     string|null
 * }
 *
 * resetsAt is a Unix time in milliseconds.
 */

const FIVE_HOUR_MAX_SECONDS = 6 * 3600;
const WEEK_MIN_SECONDS = 6 * 24 * 3600;

function pct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.round(n * 10) / 10);
}

function isoToMs(v) {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

function windowFromClaude(w) {
  if (!w || typeof w !== 'object') return null;
  const usedPercent = pct(w.utilization);
  if (usedPercent === null) return null;
  return { usedPercent, resetsAt: isoToMs(w.resets_at) };
}

/** claude.ai /api/organizations/{id}/usage and api.anthropic.com /api/oauth/usage share this shape. */
function fromClaude(json) {
  if (!json || typeof json !== 'object') throw new Error('Claude 응답이 비어 있습니다');
  const fiveHour = windowFromClaude(json.five_hour);
  const weekly = windowFromClaude(json.seven_day);
  const extras = [];
  const extraKeys = {
    seven_day_sonnet: '주간 (Sonnet)',
    seven_day_opus: '주간 (Opus)'
  };
  for (const [key, label] of Object.entries(extraKeys)) {
    const w = windowFromClaude(json[key]);
    if (w) extras.push(Object.assign({ key, label }, w));
  }
  if (!fiveHour && !weekly) throw new Error('Claude 응답에 5시간/주간 한도가 없습니다');
  return { fiveHour, weekly, extras, plan: null };
}

function windowFromCodex(w, now) {
  if (!w || typeof w !== 'object') return null;
  const usedPercent = pct(w.used_percent ?? w.usedPercent);
  if (usedPercent === null) return null;
  let resetsAt = null;
  const resetAt = Number(w.reset_at ?? w.resetAt ?? w.resetsAt);
  const resetAfter = Number(w.reset_after_seconds ?? w.resetAfterSeconds);
  if (Number.isFinite(resetAt) && resetAt > 0) resetsAt = resetAt < 1e12 ? resetAt * 1000 : resetAt;
  else if (Number.isFinite(resetAfter) && resetAfter >= 0) resetsAt = now + resetAfter * 1000;
  const seconds = Number(w.limit_window_seconds ?? w.limitWindowSeconds);
  return { usedPercent, resetsAt, seconds: Number.isFinite(seconds) ? seconds : null };
}

/** chatgpt.com /backend-api/wham/usage (Codex limits). */
function fromCodex(json, now = Date.now()) {
  if (!json || typeof json !== 'object') throw new Error('ChatGPT 응답이 비어 있습니다');
  const rl = json.rate_limit || json.rateLimit;
  if (!rl || typeof rl !== 'object') throw new Error('ChatGPT 응답에 사용 한도가 없습니다');
  const windows = [
    windowFromCodex(rl.primary_window || rl.primaryWindow || rl.primary, now),
    windowFromCodex(rl.secondary_window || rl.secondaryWindow || rl.secondary, now)
  ];

  let fiveHour = null;
  let weekly = null;
  const unknown = [];
  for (const w of windows) {
    if (!w) continue;
    if (w.seconds !== null && w.seconds <= FIVE_HOUR_MAX_SECONDS && !fiveHour) fiveHour = w;
    else if (w.seconds !== null && w.seconds >= WEEK_MIN_SECONDS && !weekly) weekly = w;
    else unknown.push(w);
  }
  // Window length missing: primary is the short window, secondary the long one.
  for (const w of unknown) {
    if (!fiveHour && w === windows[0]) fiveHour = w;
    else if (!weekly) weekly = w;
  }

  const strip = (w) => (w ? { usedPercent: w.usedPercent, resetsAt: w.resetsAt } : null);
  const extras = [];
  const additional = json.additional_rate_limits || json.additionalRateLimits;
  if (Array.isArray(additional)) {
    for (const a of additional) {
      const inner = a && (a.rate_limit || a.rateLimit);
      const w = inner && windowFromCodex(inner.primary_window || inner.primaryWindow, now);
      if (w) {
        extras.push({
          key: String(a.limit_name || a.metered_feature || 'extra'),
          label: String(a.limit_name || a.metered_feature || '추가 한도'),
          usedPercent: w.usedPercent,
          resetsAt: w.resetsAt
        });
      }
    }
  }
  if (!fiveHour && !weekly) throw new Error('ChatGPT 응답에 5시간/주간 한도가 없습니다');
  return {
    fiveHour: strip(fiveHour),
    weekly: strip(weekly),
    extras,
    plan: typeof json.plan_type === 'string' ? json.plan_type : null
  };
}

/** Picks the claude.ai organization that holds the paid chat subscription. */
function pickClaudeOrg(orgs) {
  if (!Array.isArray(orgs) || orgs.length === 0) return null;
  const caps = (o) => (Array.isArray(o.capabilities) ? o.capabilities : []);
  const rank = (o) => {
    const c = caps(o);
    if (c.includes('claude_max')) return 3;
    if (c.includes('claude_pro')) return 2;
    if (c.includes('chat')) return 1;
    return 0;
  };
  const best = orgs.slice().sort((a, b) => rank(b) - rank(a))[0];
  const c = caps(best);
  const plan = c.includes('claude_max') ? 'Max' : c.includes('claude_pro') ? 'Pro' : null;
  return { id: best.uuid || best.id, plan };
}

function prettyPlan(plan) {
  if (!plan) return null;
  const p = String(plan).toLowerCase();
  const map = { plus: 'Plus', pro: 'Pro', team: 'Team', business: 'Business', enterprise: 'Enterprise', free: 'Free', max: 'Max', edu: 'Edu' };
  return map[p] || String(plan);
}

module.exports = { fromClaude, fromCodex, pickClaudeOrg, prettyPlan, pct };
