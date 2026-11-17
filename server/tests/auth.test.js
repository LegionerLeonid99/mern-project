// server/tests/auth.test.js
// Unit tests for the User model rules and the token helpers. They need no database.
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const { signToken, verifyToken } = require('../middleware/auth');

// Small helper to build a user in memory (it is never saved).
function makeUser(fields) {
  return new User({ name: 'Test User', email: 'test@example.com', passwordHash: 'x', ...fields });
}

test('checkSignupFields: accepts a normal sign-up', () => {
  const problem = User.checkSignupFields({ name: 'Rhys Meredith', email: 'rhys@cardiff.ac.uk', password: 'supersecret1' });
  assert.equal(problem, '');
});

test('checkSignupFields: rejects a one-letter name', () => {
  const problem = User.checkSignupFields({ name: 'R', email: 'rhys@cardiff.ac.uk', password: 'supersecret1' });
  assert.match(problem, /name/i);
});

test('checkSignupFields: rejects a missing @ in the email', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff', password: 'supersecret1' });
  assert.match(problem, /email/i);
});

test('checkSignupFields: rejects a short password', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff.ac.uk', password: 'abc123' });
  assert.match(problem, /password/i);
});

test('setPassword + checkPassword: right password passes, wrong password fails', async () => {
  const user = makeUser();
  await user.setPassword('supersecret1');
  assert.notEqual(user.passwordHash, 'supersecret1'); // stored as a hash, not plain text
  assert.equal(await user.checkPassword('supersecret1'), true);
  assert.equal(await user.checkPassword('wrongpassword'), false);
});

test('toPublic: never includes the password hash', () => {
  const user = makeUser({ passwordHash: 'hashed-value' });
  const publicUser = user.toPublic();
  assert.equal(publicUser.passwordHash, undefined);
  assert.equal(publicUser.email, 'test@example.com');
  assert.equal(publicUser.name, 'Test User');
});

test('email is lowercased and trimmed before saving', () => {
  const user = makeUser({ email: '  MixedCase@Cardiff.AC.UK ' });
  user.$validateSync && user.$validateSync();
  assert.equal(user.email, 'mixedcase@cardiff.ac.uk');
});

test('token: signToken + verifyToken round-trip keeps the user id', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const token = signToken(user);
  const payload = verifyToken(token);
  assert.ok(payload, 'token should verify');
  assert.equal(payload.sub, '64f0a0a0a0a0a0a0a0a0a0a0');
  assert.equal(payload.email, 'test@example.com');
});

test('token: a bad or tampered token verifies to null', () => {
  assert.equal(verifyToken('not-a-jwt'), null);
  assert.equal(verifyToken(''), null);
  const token = signToken(makeUser());
  assert.equal(verifyToken(token + 'x'), null);
});
