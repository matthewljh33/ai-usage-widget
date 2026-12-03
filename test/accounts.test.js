'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { labelTaken, freeLabel, labelFromEmail, sameLogin } = require('../src/main/accounts');
const { serviceOf } = require('../src/main/providers');
const { codexEmail } = require('../src/main/providers/local-cli');

const accounts = [
  { id: '1', provider: 'claude-web', label: '회사', meta: { email: 'me@work.com' } },
  { id: '2', provider: 'claude-code', label: '회사 2', meta: {} },
  { id: '3', provider: 'chatgpt-web', label: '개인', meta: { email: 'Me@Home.com' } }
];

test('web login and CLI import of one AI are the same service', () => {
  assert.equal(serviceOf('claude-web'), serviceOf('claude-code'));
  assert.equal(serviceOf('chatgpt-web'), serviceOf('codex-cli'));
  assert.notEqual(serviceOf('claude-web'), serviceOf('chatgpt-web'));
});

test('a name is unique within a service only', () => {
  assert.equal(labelTaken(accounts, serviceOf, 'claude', ' 회사 '), true);
  assert.equal(labelTaken(accounts, serviceOf, 'chatgpt', '회사'), false);
  assert.equal(labelTaken(accounts, serviceOf, 'claude', '회사', '1'), false);
  assert.equal(labelTaken(accounts, serviceOf, 'claude', ''), false);
});

test('a taken name is offered with the next free number', () => {
  assert.equal(freeLabel(accounts, serviceOf, 'claude', '회사'), '회사 3');
  assert.equal(freeLabel(accounts, serviceOf, 'chatgpt', '회사'), '회사');
  assert.equal(freeLabel(accounts, serviceOf, 'chatgpt', '개인'), '개인 2');
});

test('an empty name comes from the email', () => {
  assert.equal(labelFromEmail('jinho.kim@example.com'), 'jinho.kim');
  assert.equal(labelFromEmail(''), '');
});

test('the same login is found regardless of case, within the service', () => {
  assert.equal(sameLogin(accounts, serviceOf, 'chatgpt', 'me@home.com').id, '3');
  assert.equal(sameLogin(accounts, serviceOf, 'claude', 'me@home.com'), null);
  assert.equal(sameLogin(accounts, serviceOf, 'claude', 'ME@work.com', '1'), null);
});

test('codex email comes from the id_token claims', () => {
  const claims = Buffer.from(JSON.stringify({ email: 'a@b.c' })).toString('base64url');
  assert.equal(codexEmail({ id_token: `x.${claims}.y` }), 'a@b.c');
  assert.equal(codexEmail({ id_token: 'bad' }), undefined);
});
