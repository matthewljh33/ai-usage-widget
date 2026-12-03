'use strict';

/**
 * Account naming rules, kept free of Electron so they can be tested.
 *
 * - "Service" is what the user sees (Claude, ChatGPT). A web login and a CLI import of
 *   the same AI are the same service.
 * - Names must be unique within a service; the same name on different services is fine,
 *   the logo tells them apart.
 * - An empty name becomes the part of the login email before the @.
 */

const MAX_LABEL = 40;

function norm(s) {
  return String(s || '').trim().toLowerCase();
}

function cleanLabel(s) {
  return String(s || '').trim().slice(0, MAX_LABEL);
}

/** accounts: [{ id, provider, label }], serviceOf: providerId -> service id. */
function labelTaken(accounts, serviceOf, service, label, exceptId) {
  const want = norm(label);
  if (!want) return false;
  return accounts.some((a) => a.id !== exceptId && serviceOf(a.provider) === service && norm(a.label) === want);
}

/** "회사" -> "회사 2" (or 3, 4 … whichever is free). Returns the label itself when free. */
function freeLabel(accounts, serviceOf, service, label, exceptId) {
  const base = cleanLabel(label);
  if (!base || !labelTaken(accounts, serviceOf, service, base, exceptId)) return base;
  for (let n = 2; n < 100; n++) {
    const suffix = ' ' + n;
    const next = base.slice(0, MAX_LABEL - suffix.length) + suffix;
    if (!labelTaken(accounts, serviceOf, service, next, exceptId)) return next;
  }
  return base;
}

function labelFromEmail(email) {
  const local = String(email || '').split('@')[0];
  return cleanLabel(local);
}

/** Another account of the same service already signed in with this email. */
function sameLogin(accounts, serviceOf, service, email, exceptId) {
  const want = norm(email);
  if (!want) return null;
  return accounts.find((a) => a.id !== exceptId && serviceOf(a.provider) === service && a.meta && norm(a.meta.email) === want) || null;
}

module.exports = { MAX_LABEL, cleanLabel, labelTaken, freeLabel, labelFromEmail, sameLogin };
