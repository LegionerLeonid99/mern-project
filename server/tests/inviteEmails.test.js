// server/tests/inviteEmails.test.js
// Unit tests for the invite email checks. They need no database.
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const { EMAIL_PATTERN, MAX_INVITES, cleanInviteEmails } = require('../utils/inviteEmails');

const OWNER = 'owner@test.com';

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