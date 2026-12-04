/**
 * server/tests-integration/auth-extra.integration.js
 * More auth integration tests, against a real (in-memory) MongoDB: the browser-id rule,
 * resending the verification email (with its 10 second cooldown), the OAuth provider info,
 * the OAuth start and callback redirects, and the one-time sign-in code exchange.
 * No request leaves the machine: the real GitHub is never called.
 * Run from server/: npm run test:integration
 */

const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startDatabase, resetDatabase, stopDatabase, buildApp, startClient, models } = require('./helpers');

let client;
const savedEnv = {};
const ENV_KEYS = ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'CLIENT_URL', 'SERVER_URL'];

before(async () => {
  await startDatabase();
  client = await startClient(buildApp());
});

after(async () => {
  await client.close();
  await stopDatabase();
});

beforeEach(async () => {
  await resetDatabase();
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  delete process.env.GITHUB_CLIENT_ID;
  delete process.env.GITHUB_CLIENT_SECRET;
  process.env.CLIENT_URL = 'http://client.test';
  process.env.SERVER_URL = 'http://server.test';
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

const signup = (over = {}) => ({
  name: 'Ana Smith',
  email: 'ana@example.com',
  handle: 'ana_smith',
  password: 'Password1!',
  ...over,
});
const register = (over, headers) => client.request('POST', '/api/auth/register', { body: signup(over), headers });
const BROWSER = { 'X-Browser-Id': 'test-browser' };
// Redirect URLs encode spaces as '+'.
const decoded = (location) => decodeURIComponent(location.replace(/\+/g, ' '));
const bearer = (token) => ({ Authorization: `Bearer ${token}`, ...BROWSER });

// ---------- the browser-id rule ----------

test('a browser request (it has an Origin) must send its browser id to register or sign in', async () => {
  const origin = { Origin: 'http://localhost:5173' };
  const noId = await register({}, origin);
  assert.equal(noId.status, 400);
  assert.equal(await models.User.countDocuments(), 0);

  const ok = await register({}, { ...origin, ...BROWSER });
  assert.equal(ok.status, 201);

  const login = await client.request('POST', '/api/auth/login', {
    body: { email: 'ana@example.com', password: 'Password1!' },
    headers: origin,
  });
  assert.equal(login.status, 400);
});

// ---------- resend verification ----------

test('resend-verification needs an email when nobody is signed in', async () => {
  const res = await client.request('POST', '/api/auth/resend-verification', { body: {} });
  assert.equal(res.status, 400);
});

test('resend-verification gives the same answer for an unknown email', async () => {
  const res = await client.request('POST', '/api/auth/resend-verification', { body: { email: 'nobody@example.com' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.sent, true);
  assert.equal(res.body.data.verifyToken, undefined);
});

test('resending is limited to once every 10 seconds, then gives a fresh working token', async () => {
  const reg = await register({}, BROWSER);

  // The sign-up email counts: asking again straight away is refused.
  const tooSoon = await client.request('POST', '/api/auth/resend-verification', { body: { email: 'ana@example.com' } });
  assert.equal(tooSoon.status, 429);
  assert.match(tooSoon.body.error, /wait \d+ second/);

  // Pretend the last email was sent a minute ago.
  await models.User.updateOne({ email: 'ana@example.com' }, { emailVerificationSentAt: new Date(Date.now() - 60000) });
  const later = await client.request('POST', '/api/auth/resend-verification', { body: { email: 'ana@example.com' } });
  assert.equal(later.status, 200);
  assert.ok(later.body.data.verifyToken);

  // Sending again straight after is refused again.
  const again = await client.request('POST', '/api/auth/resend-verification', { body: { email: 'ana@example.com' } });
  assert.equal(again.status, 429);

  // The new token works, and the one from sign-up no longer does.
  const verified = await client.request('POST', '/api/auth/verify-email', { body: { token: later.body.data.verifyToken } });
  assert.equal(verified.status, 200);
  const old = await client.request('POST', '/api/auth/verify-email', { body: { token: reg.body.data.verifyToken } });
  assert.equal(old.status, 400);
});

test('a signed-in user can resend without giving an email, and a verified one is told so', async () => {
  const reg = await register({}, BROWSER);
  await models.User.updateOne({ email: 'ana@example.com' }, { emailVerificationSentAt: new Date(Date.now() - 60000) });
  const resend = await client.request('POST', '/api/auth/resend-verification', { headers: bearer(reg.body.data.token), body: {} });
  assert.equal(resend.status, 200);
  assert.equal(resend.body.data.sent, true);

  await models.User.updateOne({ email: 'ana@example.com' }, { emailVerified: true });
  const done = await client.request('POST', '/api/auth/resend-verification', { headers: bearer(reg.body.data.token), body: {} });
  assert.equal(done.body.data.alreadyVerified, true);
});

// ---------- OAuth: provider info ----------

test('/providers reports whether GitHub sign-in is configured', async () => {
  const off = await client.request('GET', '/api/auth/providers');
  assert.equal(off.status, 200);
  assert.equal(off.body.data.github.configured, false);

  process.env.GITHUB_CLIENT_ID = 'test-client-id';
  process.env.GITHUB_CLIENT_SECRET = 'test-secret';
  const on = await client.request('GET', '/api/auth/providers');
  assert.equal(on.body.data.github.configured, true);
  assert.equal(on.body.data.github.callbackUrl, 'http://server.test/api/auth/github/callback');
  assert.ok(!JSON.stringify(on.body).includes('test-secret')); // the secret is never exposed
});

// ---------- OAuth: start and callback ----------

test('starting GitHub sign-in when it is not configured redirects back with an error', async () => {
  const res = await client.request('GET', '/api/auth/github?from=signup', { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.match(res.location, /^http:\/\/client\.test\//);
  assert.match(decoded(res.location), /oauthError=.*not configured|not available/);
  assert.match(res.location, /signup/);
});

test('an unsupported OAuth provider is a 404', async () => {
  assert.equal((await client.request('GET', '/api/auth/facebook')).status, 404);
  assert.equal((await client.request('GET', '/api/auth/facebook/callback')).status, 404);
});

test('starting GitHub sign-in when configured redirects to GitHub with a state value', async () => {
  process.env.GITHUB_CLIENT_ID = 'test-client-id';
  process.env.GITHUB_CLIENT_SECRET = 'test-secret';
  const res = await client.request('GET', '/api/auth/github', { redirect: 'manual' });
  assert.equal(res.status, 302);
  const target = new URL(res.location);
  assert.equal(target.origin + target.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(target.searchParams.get('client_id'), 'test-client-id');
  assert.equal(target.searchParams.get('redirect_uri'), 'http://server.test/api/auth/github/callback');
  assert.ok(target.searchParams.get('state'));
  assert.ok(!res.location.includes('test-secret'));
});

test('the callback refuses an unknown state (protection against forged sign-ins)', async () => {
  const res = await client.request('GET', '/api/auth/github/callback?state=forged&code=abc', { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.match(decoded(res.location), /state mismatch|expired/);
  assert.equal(await models.User.countDocuments(), 0);
});

test('a state value can only be used once, and a cancelled authorisation is reported', async () => {
  process.env.GITHUB_CLIENT_ID = 'test-client-id';
  process.env.GITHUB_CLIENT_SECRET = 'test-secret';
  const start = await client.request('GET', '/api/auth/github', { redirect: 'manual' });
  const state = new URL(start.location).searchParams.get('state');

  const cancelled = await client.request(
    'GET',
    `/api/auth/github/callback?state=${state}&error=access_denied&error_description=User%20said%20no`,
    { redirect: 'manual' },
  );
  assert.equal(cancelled.status, 302);
  assert.match(decoded(cancelled.location), /cancelled/);

  const reused = await client.request('GET', `/api/auth/github/callback?state=${state}&code=abc`, { redirect: 'manual' });
  assert.match(decoded(reused.location), /state mismatch|expired/);
});

test('a callback with no authorisation code is reported', async () => {
  process.env.GITHUB_CLIENT_ID = 'test-client-id';
  process.env.GITHUB_CLIENT_SECRET = 'test-secret';
  const start = await client.request('GET', '/api/auth/github', { redirect: 'manual' });
  const state = new URL(start.location).searchParams.get('state');
  const res = await client.request('GET', `/api/auth/github/callback?state=${state}`, { redirect: 'manual' });
  assert.match(decoded(res.location), /Missing authorization code/);
});

// ---------- OAuth: code exchange ----------

test('the one-time sign-in code exchange refuses missing and unknown codes', async () => {
  const missing = await client.request('POST', '/api/auth/oauth/exchange', { body: {} });
  assert.equal(missing.status, 400);
  const unknown = await client.request('POST', '/api/auth/oauth/exchange', { body: { code: 'not-a-real-code' } });
  assert.equal(unknown.status, 400);
  assert.match(unknown.body.error, /expired/);
});
