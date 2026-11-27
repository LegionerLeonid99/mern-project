/**
 * server/tests/inviteEmails.test.js — unit tests for server/utils/inviteEmails.js.
 * Uses the built-in Node test runner (node:test) and strict assertions; every case
 * exercises cleanInviteEmails()/EMAIL_PATTERN in memory, so NO MongoDB is required.
 * Run from server/ with: node --test tests/inviteEmails.test.js (or npm test).
 *
 * Original note (from the author): Unit tests for the invite email checks. They
 * need no database.
 *
 * Authorship (from git history across all team branches):
 * Created by Gustas Jarusevicius on 2026-11-19 (origin branch ProjectsSprint2-Gustas, commit "test(projects): cover invite email cleaning and member role saving")
 * Contributors: Gustas Jarusevicius (1) | total commits: 1
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { EMAIL_PATTERN, MAX_INVITES, cleanInviteEmails, cleanInvites } = require('../utils/inviteEmails');

const OWNER = 'owner@test.com';
const ROLES = ['member', 'designer', 'tester', 'project manager'];

test('cleanInviteEmails: no list means no invites', () => {
  assert.deepEqual(cleanInviteEmails(undefined, OWNER), { emails: [] });
  assert.deepEqual(cleanInviteEmails([], OWNER), { emails: [] });
});

test('cleanInviteEmails: emails are trimmed and made lowercase', () => {
  assert.deepEqual(cleanInviteEmails(['  Anna@Test.COM '], OWNER), { emails: ['anna@test.com'] });
});

test('cleanInviteEmails: the same email twice is only kept once', () => {
  const result = cleanInviteEmails(['anna@test.com', 'ANNA@test.com'], OWNER);
  assert.deepEqual(result, { emails: ['anna@test.com'] });
});

test('cleanInviteEmails: the creator is not invited to their own project', () => {
  assert.deepEqual(cleanInviteEmails([OWNER, 'ben@test.com'], OWNER), { emails: ['ben@test.com'] });
});

test('cleanInviteEmails: an invalid email gives an error that names it', () => {
  const result = cleanInviteEmails(['anna@test.com', 'not-an-email'], OWNER);
  assert.equal(result.emails, undefined);
  assert.match(result.error, /not-an-email/);
});

test('cleanInviteEmails: something that is not a list gives an error', () => {
  assert.ok(cleanInviteEmails('anna@test.com', OWNER).error);
});

test('cleanInviteEmails: too many invites gives an error', () => {
  const tooMany = Array.from({ length: MAX_INVITES + 1 }, (_, i) => `person${i}@test.com`);
  assert.ok(cleanInviteEmails(tooMany, OWNER).error);
});

test('EMAIL_PATTERN: accepts normal emails and rejects broken ones', () => {
  assert.equal(EMAIL_PATTERN.test('a@b.co'), true);
  for (const bad of ['a', 'a@b', '@b.co', 'a b@c.co', 'a@b@c.co']) {
    assert.equal(EMAIL_PATTERN.test(bad), false, bad);
  }
});

test('cleanInvites: plain emails get the default role, roles are trimmed and made lowercase', () => {
  assert.deepEqual(cleanInvites(['A@Test.com'], OWNER, ROLES), { invites: [{ email: 'a@test.com', role: 'member' }] });
  assert.deepEqual(cleanInvites([{ email: ' Anna@Test.com ', role: ' Designer ' }], OWNER, ROLES), {
    invites: [{ email: 'anna@test.com', role: 'designer' }],
  });
});

test('cleanInvites: a repeated email keeps the first role, and the creator is skipped', () => {
  const list = [{ email: 'a@test.com', role: 'tester' }, { email: 'A@test.com', role: 'designer' }, OWNER];
  assert.deepEqual(cleanInvites(list, OWNER, ROLES), { invites: [{ email: 'a@test.com', role: 'tester' }] });
});

test('cleanInvites: a role that is not allowed, a bad email or a non-list gives an error', () => {
  assert.match(cleanInvites([{ email: 'a@test.com', role: 'owner' }], OWNER, ROLES).error, /owner/);
  assert.match(cleanInvites(['nope'], OWNER, ROLES).error, /nope/);
  assert.ok(cleanInvites('a@test.com', OWNER, ROLES).error);
  assert.deepEqual(cleanInvites(undefined, OWNER, ROLES), { invites: [] });
});