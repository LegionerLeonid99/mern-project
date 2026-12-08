/**
 * server/tests-integration/auth.integration.js
 * Integration test of sign up, sign in and account security against a real (in-memory) MongoDB:
 * register, sign in by email or username, /me, one sign-in per browser (several browsers at once), logout,
 * email verification and password reset. Checks what is really stored (hashed passwords,
 * single-use tokens, revoked sessions), which the fake-model tests cannot.
 * Run from server/: npm run test:integration
 */

const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startDatabase, resetDatabase, stopDatabase, buildApp, startClient, models } = require('./helpers');

let client;

before(async () => {
  await startDatabase();
  client = await startClient(buildApp());
});

after(async () => {
  await client.close();
  await stopDatabase();
});

beforeEach(resetDatabase);

// Some tests change this; always restore it.
afterEach(() => {
  delete process.env.REQUIRE_EMAIL_VERIFICATION;
});

const PASSWORD = 'Password1!';
// Real browsers always send an X-Browser-Id; the one-browser-at-a-time lock depends on it.
const BROWSER = { 'X-Browser-Id': 'test-browser' };
const signup = (over = {}) => ({
  name: 'Ana Smith',
  email: 'ana@example.com',
  handle: 'ana_smith',
  password: PASSWORD,
  ...over,
});
const register = (over, headers) =>
  client.request('POST', '/api/auth/register', { body: signup(over), headers });
const login = (body, headers) => client.request('POST', '/api/auth/login', { body, headers });
const bearer = (token, extra = {}) => ({ Authorization: `Bearer ${token}`, ...extra });

// ---------- register ----------

test('register stores a hashed password, an unverified account and returns a working token', async () => {
  const res = await register();
  assert.equal(res.status, 201);
  assert.equal(res.body.data.user.email, 'ana@example.com');
  assert.equal(res.body.data.user.emailVerified, false);
  assert.ok(res.body.data.token);

  const stored = await models.User.findOne({ email: 'ana@example.com' }).select('+passwordHash').lean();
  assert.ok(stored.passwordHash);
  assert.notEqual(stored.passwordHash, PASSWORD); // never stored as text
  assert.match(stored.passwordHash, /^\$2[aby]\$/); // a bcrypt hash

  const me = await client.request('GET', '/api/auth/me', { headers: bearer(res.body.data.token) });
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.handle, 'ana_smith');
});

test('the response and /me never contain the password hash or session fields', async () => {
  const res = await register();
  const me = await client.request('GET', '/api/auth/me', { headers: bearer(res.body.data.token) });
  for (const body of [res.body, me.body]) {
    const text = JSON.stringify(body);
    assert.ok(!text.includes('passwordHash'));
    assert.ok(!text.includes('sessions'));
  }
});

test('register refuses weak passwords and bad usernames', async () => {
  assert.equal((await register({ password: 'short' })).status, 400);
  assert.equal((await register({ password: 'alllowercase1' })).status, 400); // no capital or symbol
  assert.equal((await register({ handle: 'a' })).status, 400); // too short
  assert.equal((await register({ handle: 'has spaces' })).status, 400);
  assert.equal(await models.User.countDocuments(), 0);
});

test('register refuses a duplicate email (unique index) and a duplicate username (any case)', async () => {
  assert.equal((await register()).status, 201);
  const sameEmail = await register({ handle: 'someone_else' });
  assert.equal(sameEmail.status, 409);
  const sameHandle = await register({ email: 'other@example.com', handle: 'ANA_SMITH' });
  assert.equal(sameHandle.status, 409);
  assert.equal(await models.User.countDocuments(), 1);
});

// ---------- login ----------

test('login works with the email, with the username and with @username', async () => {
  await register({}, BROWSER);
  for (const identifier of ['ana@example.com', 'ANA@Example.com', 'ana_smith', '@ana_smith']) {
    const res = await login({ email: identifier, password: PASSWORD }, BROWSER);
    assert.equal(res.status, 200, identifier);
    assert.equal(res.body.data.user.email, 'ana@example.com');
    assert.ok(res.body.data.token);
  }
});

test('login gives the same error for a wrong password and an unknown account', async () => {
  await register();
  const wrong = await login({ email: 'ana@example.com', password: 'Wrong1234!' });
  const unknown = await login({ email: 'nobody@example.com', password: PASSWORD });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.body.error, unknown.body.error); // does not reveal which accounts exist
});

test('login needs both fields', async () => {
  assert.equal((await login({ email: 'ana@example.com' })).status, 400);
  assert.equal((await login({ password: PASSWORD })).status, 400);
});

test('login records the time and stores an active session on the user', async () => {
  await register({}, BROWSER);
  const res = await login({ email: 'ana@example.com', password: PASSWORD, remember: true }, BROWSER);
  const stored = await models.User.findOne({ email: 'ana@example.com' }).select('+sessions').lean();
  assert.equal(stored.sessions.length, 1, 'signing in again in the same browser replaces the register sign-in');
  assert.ok(stored.sessions[0].sessionId);
  assert.equal(stored.sessions[0].remembered, true);
  assert.ok(stored.sessions[0].expiresAt > new Date());
  assert.ok(stored.lastLoginAt);
  assert.ok(res.body.data.token);
});

// ---------- /me and logout ----------

test('/me needs a valid token', async () => {
  assert.equal((await client.request('GET', '/api/auth/me')).status, 401);
  assert.equal((await client.request('GET', '/api/auth/me', { headers: bearer('not-a-token') })).status, 401);
});

test('logout ends the session, so the old token stops working', async () => {
  const { body } = await register();
  const token = body.data.token;
  assert.equal((await client.request('GET', '/api/auth/me', { headers: bearer(token) })).status, 200);

  const out = await client.request('POST', '/api/auth/logout', { headers: bearer(token) });
  assert.equal(out.status, 200);

  assert.equal((await client.request('GET', '/api/auth/me', { headers: bearer(token) })).status, 401);
  const stored = await models.User.findOne({ email: 'ana@example.com' }).select('+sessions').lean();
  assert.deepEqual(stored.sessions, []);
});

// ---------- one sign-in per browser, several browsers at once ----------

const meFrom = (token, browserId) =>
  client.request('GET', '/api/auth/me', { headers: bearer(token, { 'X-Browser-Id': browserId }) });

test('a second browser can sign in while the first is still signed in', async () => {
  await register({}, { 'X-Browser-Id': 'browser-A' });
  const first = await login({ email: 'ana@example.com', password: PASSWORD }, { 'X-Browser-Id': 'browser-A' });
  const second = await login({ email: 'ana@example.com', password: PASSWORD }, { 'X-Browser-Id': 'browser-B' });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);

  // Both browsers keep working at the same time.
  assert.equal((await meFrom(first.body.data.token, 'browser-A')).status, 200);
  assert.equal((await meFrom(second.body.data.token, 'browser-B')).status, 200);
  const stored = await models.User.findOne({ email: 'ana@example.com' }).select('+sessions').lean();
  assert.equal(stored.sessions.length, 2);
});

test('signing in again in the same browser signs out the older tab but not other browsers', async () => {
  await register({}, { 'X-Browser-Id': 'browser-A' });
  const tabOne = await login({ email: 'ana@example.com', password: PASSWORD }, { 'X-Browser-Id': 'browser-A' });
  const otherBrowser = await login({ email: 'ana@example.com', password: PASSWORD }, { 'X-Browser-Id': 'browser-B' });
  const tabTwo = await login({ email: 'ana@example.com', password: PASSWORD }, { 'X-Browser-Id': 'browser-A' });
  assert.equal(tabTwo.status, 200);

  assert.equal((await meFrom(tabOne.body.data.token, 'browser-A')).status, 401, 'tab 1 is signed out');
  assert.equal((await meFrom(tabTwo.body.data.token, 'browser-A')).status, 200, 'tab 2 is signed in');
  assert.equal((await meFrom(otherBrowser.body.data.token, 'browser-B')).status, 200, 'other browser unaffected');
  const stored = await models.User.findOne({ email: 'ana@example.com' }).select('+sessions').lean();
  assert.equal(stored.sessions.length, 2, 'one entry per browser');
});

test('logging out one browser leaves the account signed in on the others', async () => {
  await register({}, { 'X-Browser-Id': 'browser-A' });
  const a = await login({ email: 'ana@example.com', password: PASSWORD }, { 'X-Browser-Id': 'browser-A' });
  const b = await login({ email: 'ana@example.com', password: PASSWORD }, { 'X-Browser-Id': 'browser-B' });

  const out = await client.request('POST', '/api/auth/logout', {
    headers: bearer(a.body.data.token, { 'X-Browser-Id': 'browser-A' }),
  });
  assert.equal(out.status, 200);
  assert.equal((await meFrom(a.body.data.token, 'browser-A')).status, 401);
  assert.equal((await meFrom(b.body.data.token, 'browser-B')).status, 200);
});

test('two sign-ins at the same moment from different browsers both survive', async () => {
  await register({}, { 'X-Browser-Id': 'browser-A' });
  const [a, b, c] = await Promise.all(
    ['browser-A', 'browser-B', 'browser-C'].map((id) =>
      login({ email: 'ana@example.com', password: PASSWORD }, { 'X-Browser-Id': id })
    )
  );
  for (const res of [a, b, c]) assert.equal(res.status, 200);
  assert.equal((await meFrom(a.body.data.token, 'browser-A')).status, 200);
  assert.equal((await meFrom(b.body.data.token, 'browser-B')).status, 200);
  assert.equal((await meFrom(c.body.data.token, 'browser-C')).status, 200);
});

test("a token only works from the browser it was issued to", async () => {
  const reg = await register({}, { 'X-Browser-Id': 'browser-A' });
  const token = reg.body.data.token;
  const fromA = await client.request('GET', '/api/auth/me', { headers: bearer(token, { 'X-Browser-Id': 'browser-A' }) });
  const fromB = await client.request('GET', '/api/auth/me', { headers: bearer(token, { 'X-Browser-Id': 'browser-B' }) });
  assert.equal(fromA.status, 200);
  assert.equal(fromB.status, 401);
});

// ---------- email verification ----------

test('the verification token verifies the account once and cannot be reused', async () => {
  const reg = await register();
  const token = reg.body.data.verifyToken; // returned in development when no real SMTP is set up
  assert.ok(token, 'a development verify token should be returned');

  const stored = await models.User.findOne({ email: 'ana@example.com' }).select('+emailVerificationTokenHash').lean();
  assert.notEqual(stored.emailVerificationTokenHash, token); // only a hash is stored

  const ok = await client.request('POST', '/api/auth/verify-email', { body: { token } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.verified, true);
  assert.equal((await models.User.findOne({ email: 'ana@example.com' }).lean()).emailVerified, true);

  const reuse = await client.request('POST', '/api/auth/verify-email', { body: { token } });
  assert.equal(reuse.status, 400);
});

test('a wrong or expired verification token is refused', async () => {
  await register();
  assert.equal((await client.request('POST', '/api/auth/verify-email', { body: { token: 'nope' } })).status, 400);
  assert.equal((await client.request('POST', '/api/auth/verify-email', { body: {} })).status, 400);

  const reg = await register({ email: 'late@example.com', handle: 'late_user' });
  await models.User.updateOne({ email: 'late@example.com' }, { emailVerificationExpires: new Date(Date.now() - 1000) });
  const expired = await client.request('POST', '/api/auth/verify-email', { body: { token: reg.body.data.verifyToken } });
  assert.equal(expired.status, 400);
});

test('when verification is required, sign in is blocked until the email is verified', async () => {
  process.env.REQUIRE_EMAIL_VERIFICATION = 'true';
  const reg = await register();
  assert.equal(reg.status, 201);
  assert.equal(reg.body.data.verificationRequired, true);
  assert.equal(reg.body.data.token, undefined); // no session until verified

  const blocked = await login({ email: 'ana@example.com', password: PASSWORD });
  assert.equal(blocked.status, 403);

  await client.request('POST', '/api/auth/verify-email', { body: { token: reg.body.data.verifyToken } });
  const allowed = await login({ email: 'ana@example.com', password: PASSWORD });
  assert.equal(allowed.status, 200);
});

// ---------- password reset ----------

test('forgot password gives the same answer for unknown accounts (no account enumeration)', async () => {
  await register();
  const known = await client.request('POST', '/api/auth/forgot-password', { body: { email: 'ana@example.com' } });
  const unknown = await client.request('POST', '/api/auth/forgot-password', { body: { email: 'nobody@example.com' } });
  assert.equal(known.status, 200);
  assert.equal(unknown.status, 200);
  assert.equal(known.body.data.sent, true);
  assert.equal(unknown.body.data.sent, true);
  assert.equal(unknown.body.data.resetToken, undefined);
});

test('reset password changes the password, signs out every browser and the token works once', async () => {
  const reg = await register({}, BROWSER);
  const oldToken = reg.body.data.token;
  const otherBrowser = { 'X-Browser-Id': 'browser-other' };
  const otherSignIn = await login({ email: 'ana@example.com', password: PASSWORD }, otherBrowser);
  assert.equal(otherSignIn.status, 200);
  const forgot = await client.request('POST', '/api/auth/forgot-password', { body: { email: 'ana@example.com' } });
  const resetToken = forgot.body.data.resetToken;
  assert.ok(resetToken, 'a development reset token should be returned');

  const stored = await models.User.findOne({ email: 'ana@example.com' }).select('+resetPasswordToken').lean();
  assert.notEqual(stored.resetPasswordToken, resetToken); // only a hash is stored

  const weak = await client.request('POST', '/api/auth/reset-password', { body: { token: resetToken, password: 'weak' } });
  assert.equal(weak.status, 400);

  const done = await client.request('POST', '/api/auth/reset-password', {
    body: { token: resetToken, password: 'NewPassword2@' },
    headers: BROWSER,
  });
  assert.equal(done.status, 200);
  assert.equal(done.body.data.reset, true);
  assert.equal(done.body.data.token, undefined); // a reset never signs you in

  assert.equal((await client.request('GET', '/api/auth/me', { headers: bearer(oldToken, BROWSER) })).status, 401);
  assert.equal(
    (await client.request('GET', '/api/auth/me', { headers: bearer(otherSignIn.body.data.token, otherBrowser) })).status,
    401,
    'a reset signs out every browser'
  );
  assert.equal((await login({ email: 'ana@example.com', password: PASSWORD }, BROWSER)).status, 401);
  assert.equal((await login({ email: 'ana@example.com', password: 'NewPassword2@' }, BROWSER)).status, 200);

  const reuse = await client.request('POST', '/api/auth/reset-password', {
    body: { token: resetToken, password: 'AnotherPass3#' },
  });
  assert.equal(reuse.status, 400);
});

test('an expired reset token is refused', async () => {
  await register();
  const forgot = await client.request('POST', '/api/auth/forgot-password', { body: { email: 'ana@example.com' } });
  await models.User.updateOne({ email: 'ana@example.com' }, { resetPasswordExpires: new Date(Date.now() - 1000) });
  const res = await client.request('POST', '/api/auth/reset-password', {
    body: { token: forgot.body.data.resetToken, password: 'NewPassword2@' },
  });
  assert.equal(res.status, 400);
});
