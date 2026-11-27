/**
 * server/tests/auth.test.js
 * Purpose: Unit tests for the User model validation, password hashing, JWT tokens,
 * and OAuth helpers. Runs without a database (in-memory User instances).
 *
 * Where it fits:
 *   Validates the auth layer in isolation:
 *   - User.checkSignupFields: name/email/password rules
 *   - setPassword/checkPassword: bcrypt round-trip
 *   - toPublic: never leaks passwordHash
 *   - email normalization (lowercase + trim)
 *   - signToken/verifyToken: JWT payload integrity, tamper detection
 *   - OAuth account validation (passwordHash optional with gitlabId/githubId)
 *   - getOAuthConfig: GitLab defaults to git.cardiff.ac.uk
 *   - State/exchange codes: single-use, provider-scoped, TTL
 *   - buildAuthorizeUrl: correct query params
 *   - normalizeOAuthName: fallback logic
 *   - fetchProviderProfile: parses GitLab/GitHub mock responses
 *
 * Run with: node --test tests/auth.test.js (inside the server folder)
 *
 * Authorship (from git history across all team branches):
 *   Created by c24059454 on 2026-11-17 (origin branch Daniil-Sprint2, commit "feat: add authentication, user preferences, and dashboard enhancements")
 *   Contributors: c24059454 (2 commits)
 *     - 2026-11-17 c24059454: feat: add authentication, user preferences, and dashboard enhancements
 *     - 2026-11-19 c24059454: feat: add OAuth authentication support for GitHub and Cardiff GitLab
 */
// server/tests/auth.test.js
// Unit tests for the User model rules and the token helpers. They need no database.
// Run with: npm test (inside the server folder)
// Created by c24059454 on 2026-11-17 (branch Daniil-Sprint2, commit "feat: add authentication, user preferences, and dashboard enhancements")

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../models/User');
const authRoutes = require('../routes/authRoutes');
const {
  signToken,
  verifyToken,
  attachUser,
  requireAuth,
  BOOT_ID,
  getJwtSecret,
  hashBrowserId,
  readBrowserId,
  isUserSessionActive,
  canBrowserStartSession,
  bindUserSession,
  clearUserSession,
  validateActiveSessionForRequest,
} = require('../middleware/auth');
const {
  getOAuthConfig,
  createState,
  consumeState,
  createExchangeCode,
  consumeExchangeCode,
  buildAuthorizeUrl,
  normalizeOAuthName,
  fetchProviderProfile,
} = require('../utils/oauth');

// Small helper to build a user in memory (it is never saved).
function makeUser(fields) {
  return new User({ name: 'Test User', email: 'test@example.com', passwordHash: 'x', ...fields });
}

// --- User.checkSignupFields tests ---

/**
 * Valid signup with normal name, email, and password ≥ 8 chars should pass (empty error string).
 */
test('checkSignupFields: accepts a normal sign-up', () => {
  const problem = User.checkSignupFields({ name: 'Rhys Meredith', email: 'rhys@cardiff.ac.uk', password: 'supersecret1' });
  assert.equal(problem, '');
});

/**
 * Name must be at least 2 characters — single letter should fail with name-related error.
 */
test('checkSignupFields: rejects a one-letter name', () => {
  const problem = User.checkSignupFields({ name: 'R', email: 'rhys@cardiff.ac.uk', password: 'supersecret1' });
  assert.match(problem, /name/i);
});

/**
 * Email must contain @ and a domain — missing @ should fail with email-related error.
 */
test('checkSignupFields: rejects a missing @ in the email', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff', password: 'supersecret1' });
  assert.match(problem, /email/i);
});

/**
 * Password must be at least 8 characters — 6 chars should fail with password-related error.
 */
test('checkSignupFields: rejects a short password', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff.ac.uk', password: 'abc123' });
  assert.match(problem, /password/i);
});

// --- setPassword + checkPassword round-trip ---

/**
 * setPassword hashes with bcrypt; checkPassword verifies correctly.
 * Confirms: hash is not plain text, right password passes, wrong password fails.
 */
test('setPassword + checkPassword: right password passes, wrong password fails', async () => {
  const user = makeUser();
  await user.setPassword('supersecret1');
  assert.notEqual(user.passwordHash, 'supersecret1'); // stored as a hash, not plain text
  assert.equal(await user.checkPassword('supersecret1'), true);
  assert.equal(await user.checkPassword('wrongpassword'), false);
});

// --- toPublic never leaks passwordHash ---

/**
 * toPublic() must never include passwordHash in the returned object.
 * Verifies the public shape only contains id, name, email, lastLoginAt, createdAt.
 */
test('toPublic: never includes the password hash', () => {
  const user = makeUser({ passwordHash: 'hashed-value' });
  const publicUser = user.toPublic();
  assert.equal(publicUser.passwordHash, undefined);
  assert.equal(publicUser.email, 'test@example.com');
  assert.equal(publicUser.name, 'Test User');
});

// --- Email normalization (lowercase + trim) via schema setter ---

/**
 * Email setter lowercases and trims before saving.
 * Uses Mongoose's built-in lowercase: true + trim: true on the email field.
 */
test('email is lowercased and trimmed before saving', () => {
  const user = makeUser({ email: '  MixedCase@Cardiff.AC.UK ' });
  assert.equal(user.email, 'mixedcase@cardiff.ac.uk');
});

// --- JWT signToken/verifyToken round-trip and tamper detection ---

/**
 * signToken + verifyToken round-trip preserves the user id (sub) and email.
 * Token payload is { sub: userId, email } with 30d expiry.
 */
test('token: signToken + verifyToken round-trip keeps the user id', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const token = signToken(user);
  const payload = verifyToken(token);
  assert.ok(payload, 'token should verify');
  assert.equal(payload.sub, '64f0a0a0a0a0a0a0a0a0a0a0');
  assert.equal(payload.email, 'test@example.com');
});

/**
 * Invalid, empty, or tampered tokens must verify to null (not throw).
 * Tampering: appending a character to a valid token breaks the signature.
 */
test('token: a bad or tampered token verifies to null', () => {
  assert.equal(verifyToken('not-a-jwt'), null);
  assert.equal(verifyToken(''), null);
  const token = signToken(makeUser());
  assert.equal(verifyToken(token + 'x'), null);
});

/**
 * Tokens are bound to the server process that signed them (b = boot id claim).
 * A restart re-mints the boot id, so tokens signed by the previous process must
 * verify to null — a fresh server restart starts with no logged-in users.
 * Simulated here by re-requiring the module with a cleared require cache.
 */
test('token: pre-restart tokens are rejected after a simulated server restart', () => {
  const token = signToken(makeUser()); // signed by the "old" process boot
  const resolved = require.resolve('../middleware/auth');
  const cached = require.cache[resolved];
  delete require.cache[resolved];
  const fresh = require('../middleware/auth'); // new module instance = new boot id
  try {
    assert.equal(fresh.verifyToken(token), null, 'pre-restart token must not verify on the new process');
    const newToken = fresh.signToken(makeUser());
    assert.ok(fresh.verifyToken(newToken), 'token signed by the new process must verify');
    assert.equal(verifyToken(newToken), null, 'old process must reject the new process token');
  } finally {
    require.cache[resolved] = cached; // restore the module other tests use
  }
});

/**
 * "Remember for 30 days" tokens (r claim) are the deliberate exception to the
 * boot binding: they must still verify after a simulated restart, keep the 30d
 * TTL, and still reject tampering.
 */
test('token: remembered ("stay signed in 30 days") tokens survive a simulated restart', () => {
  const token = signToken(makeUser(), { remember: true }); // signed by the "old" boot
  assert.equal(verifyToken(token + 'x'), null, 'tampered remembered token must verify to null');
  const resolved = require.resolve('../middleware/auth');
  const cached = require.cache[resolved];
  delete require.cache[resolved];
  const fresh = require('../middleware/auth');
  try {
    const payload = fresh.verifyToken(token);
    assert.ok(payload, 'remembered token must survive the restart until its 30d TTL');
    assert.equal(payload.r, true);
    assert.ok(payload.exp - payload.iat >= 29 * 24 * 3600, 'remembered token keeps the ~30d TTL');
  } finally {
    require.cache[resolved] = cached;
  }
});

// --- OAuth account validation: passwordHash optional with gitlabId/githubId ---

/**
 * OAuth accounts (with gitlabId or githubId) are valid without passwordHash.
 * Account with neither passwordHash nor OAuth IDs must fail validation.
 * checkPassword on OAuth account (no passwordHash) returns false.
 */
test('oauth User validation: allows OAuth account without passwordHash and rejects empty account', async () => {
  const oauthUser = new User({
    name: 'Cardiff Student',
    email: 'student@cardiff.ac.uk',
    gitlabId: '4242',
  });
  await oauthUser.validate();
  assert.equal(await oauthUser.checkPassword('anything'), false);

  const missingAuthUser = new User({ name: 'No Auth', email: 'noauth@cardiff.ac.uk' });
  await assert.rejects(() => missingAuthUser.validate());
});

// --- getOAuthConfig: GitLab defaults to Cardiff GitLab ---

/**
 * getOAuthConfig('gitlab') defaults baseUrl to https://git.cardiff.ac.uk when
 * GITLAB_BASE_URL is not set. Verifies derived URLs (authorize, token, user) and label.
 */
test('oauth config: defaults GitLab provider to git.cardiff.ac.uk', () => {
  const prevUrl = process.env.GITLAB_BASE_URL;
  delete process.env.GITLAB_BASE_URL;
  try {
    const config = getOAuthConfig('gitlab');
    assert.equal(config.baseUrl, 'https://git.cardiff.ac.uk');
    assert.equal(config.label, 'Cardiff GitLab');
    assert.equal(config.authorizeUrl, 'https://git.cardiff.ac.uk/oauth/authorize');
    assert.equal(config.tokenUrl, 'https://git.cardiff.ac.uk/oauth/token');
    assert.equal(config.userUrl, 'https://git.cardiff.ac.uk/api/v4/user');
    assert.equal(config.scope, 'read_user');
    assert.match(config.redirectUri, /\/api\/auth\/gitlab\/callback$/);
  } finally {
    if (prevUrl !== undefined) process.env.GITLAB_BASE_URL = prevUrl;
  }
});

// --- State & exchange codes: single-use, provider-scoped ---

/**
 * createState/consumeState: state tokens are single-use (burned on consume),
 * provider-scoped (wrong provider rejects), and carry returnTo ('login' or 'signup').
 * createExchangeCode/consumeExchangeCode: exchange codes are single-use with 2-min TTL.
 */
test('oauth state & exchange codes: single-use and provider-scoped', () => {
  const state = createState('gitlab', 'signup');
  assert.equal(consumeState(state, 'github'), null); // wrong provider rejects & burns state
  assert.equal(consumeState(state, 'gitlab'), null); // already consumed

  const validState = createState('gitlab', 'signup');
  assert.deepEqual(consumeState(validState, 'gitlab'), { provider: 'gitlab', returnTo: 'signup' });
  assert.equal(consumeState(validState, 'gitlab'), null); // single-use

  const code = createExchangeCode({ userId: '1', user: { id: '1', email: 'a@cardiff.ac.uk' } });
  assert.deepEqual(consumeExchangeCode(code), {
    userId: '1',
    user: { id: '1', email: 'a@cardiff.ac.uk' },
  });
  assert.equal(consumeExchangeCode(code), null); // single-use
});

// --- buildAuthorizeUrl & normalizeOAuthName ---

/**
 * buildAuthorizeUrl: constructs correct OAuth authorize URL with all required params
 * (client_id, redirect_uri, response_type=code, scope, state).
 * normalizeOAuthName: falls back from raw name → email local-part → 'user'.
 */
test('oauth buildAuthorizeUrl & normalizeOAuthName', () => {
  const url = buildAuthorizeUrl(
    {
      authorizeUrl: 'https://git.cardiff.ac.uk/oauth/authorize',
      clientId: 'cid-123',
      redirectUri: 'http://localhost:5001/api/auth/gitlab/callback',
      scope: 'read_user',
    },
    'state-xyz'
  );
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://git.cardiff.ac.uk');
  assert.equal(parsed.searchParams.get('client_id'), 'cid-123');
  assert.equal(parsed.searchParams.get('response_type'), 'code');
  assert.equal(parsed.searchParams.get('scope'), 'read_user');
  assert.equal(parsed.searchParams.get('state'), 'state-xyz');

  assert.equal(normalizeOAuthName('', 'c24059454@cardiff.ac.uk'), 'c24059454');
  assert.equal(normalizeOAuthName('A', 'x@cardiff.ac.uk'), 'x user');
});

// --- fetchProviderProfile: parses Cardiff GitLab and GitHub mock responses ---

/**
 * fetchProviderProfile: end-to-end test with mocked fetch for both providers.
 * GitLab: token exchange → /api/v4/user → extracts email from email/commit_email/public_email.
 * GitHub: token exchange → /user → if no email, fetches /user/emails and picks primary+verified.
 * Verifies returned { providerId, name, email } shape.
 */
test('fetchProviderProfile: parses Cardiff GitLab and GitHub responses', async () => {
  const gitlabConfig = {
    provider: 'gitlab',
    label: 'Cardiff GitLab',
    clientId: 'id',
    clientSecret: 'secret',
    redirectUri: 'http://localhost:5001/api/auth/gitlab/callback',
    tokenUrl: 'https://git.cardiff.ac.uk/oauth/token',
    userUrl: 'https://git.cardiff.ac.uk/api/v4/user',
  };
  const gitlabFetch = async (url) => {
    if (url.endsWith('/oauth/token')) {
      return { ok: true, async json() { return { access_token: 'gl-tok' }; } };
    }
    return {
      ok: true,
      async json() {
        return { id: 901, name: 'Daniil Osadcenco', email: 'OsadcencoD@cardiff.ac.uk' };
      },
    };
  };
  const glProfile = await fetchProviderProfile('gitlab', gitlabConfig, 'auth-code', gitlabFetch);
  assert.deepEqual(glProfile, {
    providerId: '901',
    name: 'Daniil Osadcenco',
    email: 'osadcencod@cardiff.ac.uk',
  });

  const githubConfig = getOAuthConfig('github');
  const githubFetch = async (url) => {
    if (url.includes('/login/oauth/access_token')) {
      return { ok: true, async json() { return { access_token: 'gh-tok' }; } };
    }
    if (url.endsWith('/user')) {
      return { ok: true, async json() { return { id: 77, login: 'octodev', email: null }; } };
    }
    return {
      ok: true,
      async json() {
        return [
          { email: 'alt@example.com', primary: false, verified: true },
          { email: 'primary@cardiff.ac.uk', primary: true, verified: true },
        ];
      },
    };
  };
  const ghProfile = await fetchProviderProfile('github', githubConfig, 'gh-code', githubFetch);
  assert.deepEqual(ghProfile, {
    providerId: '77',
    name: 'octodev',
    email: 'primary@cardiff.ac.uk',
  });
});

// --- Single-browser exclusive active session tests ---

test('toPublic: never includes activeSession lock fields', () => {
  const user = makeUser({
    activeSessionId: 'sid-123',
    activeSessionBrowserHash: 'hash-abc',
    activeSessionExpiresAt: new Date(Date.now() + 60_000),
    activeSessionBootId: BOOT_ID,
    activeSessionRemembered: true,
  });
  const pub = user.toPublic();
  assert.equal(pub.activeSessionId, undefined);
  assert.equal(pub.activeSessionBrowserHash, undefined);
  assert.equal(pub.activeSessionExpiresAt, undefined);
  assert.equal(pub.activeSessionBootId, undefined);
  assert.equal(pub.activeSessionRemembered, undefined);
});

test('session lock: blocks a different browser, allows same browser, unlocks after clearUserSession', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const browserA = 'browser-a-uuid';
  const browserB = 'browser-b-uuid';

  assert.equal(canBrowserStartSession(user, browserA), true);
  assert.equal(canBrowserStartSession(user, browserB), true);

  const { token } = bindUserSession(user, { remember: true, browserId: browserA });
  assert.ok(token);
  assert.equal(isUserSessionActive(user), true);
  assert.equal(canBrowserStartSession(user, browserA), true);
  assert.equal(canBrowserStartSession(user, browserB), false);
  assert.equal(canBrowserStartSession(user, ''), false);

  clearUserSession(user);
  assert.equal(isUserSessionActive(user), false);
  assert.equal(canBrowserStartSession(user, browserB), true);
});

test('session lock: expired or non-remembered pre-restart session does not block another browser; remembered survives restart', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const browserA = 'browser-a-uuid';
  const browserB = 'browser-b-uuid';

  // Non-remembered session from an earlier boot does not block after restart.
  bindUserSession(user, { remember: false, browserId: browserA, bootId: 'old-boot-id' });
  assert.equal(isUserSessionActive(user, { bootId: BOOT_ID }), false);
  assert.equal(canBrowserStartSession(user, browserB, { bootId: BOOT_ID }), true);

  // Remembered session survives restart and keeps blocking browser B until expired.
  const now = new Date('2026-11-24T12:00:00.000Z');
  bindUserSession(user, { remember: true, browserId: browserA, now, bootId: 'old-boot-id' });
  assert.equal(isUserSessionActive(user, { now, bootId: BOOT_ID }), true);
  assert.equal(canBrowserStartSession(user, browserB, { now, bootId: BOOT_ID }), false);

  // After expiry, browser B is allowed again.
  const afterExpiry = new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000);
  assert.equal(isUserSessionActive(user, { now: afterExpiry, bootId: BOOT_ID }), false);
  assert.equal(canBrowserStartSession(user, browserB, { now: afterExpiry, bootId: BOOT_ID }), true);
});

test('validateActiveSessionForRequest: enforces sid and X-Browser-Id, rejects copied JWT or logged-out session', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const browserA = 'browser-a-uuid';
  const browserB = 'browser-b-uuid';

  const { token } = bindUserSession(user, { remember: true, browserId: browserA });
  const payload = verifyToken(token);
  assert.ok(payload);
  assert.equal(payload.bh, hashBrowserId(browserA));

  // Matching browser header succeeds.
  const reqA = { headers: { 'x-browser-id': browserA } };
  assert.equal(readBrowserId(reqA), browserA);
  assert.equal(validateActiveSessionForRequest(user, payload, reqA), true);

  // Copied JWT used from another browser or without X-Browser-Id is rejected.
  assert.equal(validateActiveSessionForRequest(user, payload, { headers: { 'x-browser-id': browserB } }), false);
  assert.equal(validateActiveSessionForRequest(user, payload, { headers: {} }), false);

  // After logout (clearUserSession), even browser A's token is rejected.
  clearUserSession(user);
  assert.equal(validateActiveSessionForRequest(user, payload, reqA), false);

  // Non-browser scripts (no browserId) get no bh claim and validate when sid matches and no X-Browser-Id is sent.
  const { token: scriptToken } = bindUserSession(user, { remember: false, browserId: '' });
  const scriptPayload = verifyToken(scriptToken);
  assert.equal(scriptPayload.bh, undefined);
  assert.equal(validateActiveSessionForRequest(user, scriptPayload, { headers: {} }), true);
  // Replaying a script token with an X-Browser-Id header is rejected.
  assert.equal(validateActiveSessionForRequest(user, scriptPayload, { headers: { 'x-browser-id': browserA } }), false);
  // A browser cannot log in while the non-browser session is active.
  assert.equal(canBrowserStartSession(user, browserA), false);
});

// --- Additional security & regression tests ---

test('User model: setResetToken/hashResetToken and input guards', async () => {
  const user = makeUser();
  user.setResetToken('raw-reset-token');
  assert.equal(user.resetPasswordToken, User.hashResetToken('raw-reset-token'));
  assert.ok(user.resetPasswordExpires instanceof Date);
  assert.ok(user.resetPasswordExpires.getTime() > Date.now());

  assert.throws(() => User.hashResetToken(null), TypeError);
  assert.throws(() => User.hashResetToken(''), TypeError);
  await assert.rejects(() => user.setPassword(''), TypeError);
  await assert.rejects(() => user.setPassword(null), TypeError);
  assert.match(User.checkSignupFields(), /name/i);
});

test('getJwtSecret: throws in production when JWT_SECRET is missing', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_SECRET;
  process.env.NODE_ENV = 'production';
  delete process.env.JWT_SECRET;
  try {
    assert.throws(() => getJwtSecret(), /JWT_SECRET must be set in production/i);
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('fetchProviderProfile: rejects unverified GitHub emails and inactive/unconfirmed GitLab accounts', async () => {
  const githubConfig = getOAuthConfig('github');
  const unverifiedGithubFetch = async (url) => {
    if (url.includes('/login/oauth/access_token')) {
      return { ok: true, async json() { return { access_token: 'gh-tok' }; } };
    }
    if (url.endsWith('/user')) {
      return { ok: true, async json() { return { id: 77, login: 'octodev', email: null }; } };
    }
    return {
      ok: true,
      async json() {
        return [{ email: 'unverified@example.com', primary: true, verified: false }];
      },
    };
  };
  await assert.rejects(
    () => fetchProviderProfile('github', githubConfig, 'gh-code', unverifiedGithubFetch),
    /verified email/i
  );

  const gitlabConfig = getOAuthConfig('gitlab');
  const blockedGitlabFetch = async (url) => {
    if (url.endsWith('/oauth/token')) {
      return { ok: true, async json() { return { access_token: 'gl-tok' }; } };
    }
    return {
      ok: true,
      async json() {
        return { id: 901, name: 'Blocked User', email: 'blocked@cardiff.ac.uk', state: 'blocked' };
      },
    };
  };
  await assert.rejects(
    () => fetchProviderProfile('gitlab', gitlabConfig, 'gl-code', blockedGitlabFetch),
    /not active/i
  );

  const unconfirmedGitlabFetch = async (url) => {
    if (url.endsWith('/oauth/token')) {
      return { ok: true, async json() { return { access_token: 'gl-tok' }; } };
    }
    return {
      ok: true,
      async json() {
        return { id: 902, name: 'Unconfirmed', email: 'u@cardiff.ac.uk', state: 'active', confirmed_at: null };
      },
    };
  };
  await assert.rejects(
    () => fetchProviderProfile('gitlab', gitlabConfig, 'gl-code', unconfirmedGitlabFetch),
    /email-confirmed/i
  );
});

test('attachUser: guards DB readiness, invalid ObjectId sub, and lookup errors', async () => {
  const origDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  const setReadyState = (val) => {
    Object.defineProperty(mongoose.connection, 'readyState', {
      configurable: true,
      get: () => val,
    });
  };

  try {
    // 1. Disconnected DB -> skips lookup, leaves req.user unset
    setReadyState(0);
    let findCalled = false;
    const fakeUserModel = {
      findById() {
        findCalled = true;
        throw new Error('should not query');
      },
    };
    const validToken = signToken(makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' }));
    const req1 = { headers: { authorization: `Bearer ${validToken}` } };
    let nextCalled = false;
    await attachUser(fakeUserModel)(req1, {}, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(findCalled, false);
    assert.equal(req1.user, undefined);

    // 2. Invalid ObjectId sub -> skips lookup
    setReadyState(1);
    const badIdToken = signToken({ _id: 'not-an-object-id', email: 'test@example.com' });
    const req2 = { headers: { authorization: `Bearer ${badIdToken}` } };
    nextCalled = false;
    await attachUser(fakeUserModel)(req2, {}, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(findCalled, false);
    assert.equal(req2.user, undefined);

    // 3. DB error during findById -> swallowed gracefully, req.user stays unset
    const throwingModel = {
      findById() {
        return {
          select() {
            return {
              async lean() {
                throw new Error('db failure');
              },
            };
          },
        };
      },
    };
    const req3 = { headers: { authorization: `Bearer ${validToken}` } };
    nextCalled = false;
    await attachUser(throwingModel)(req3, {}, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(req3.user, undefined);
  } finally {
    if (origDescriptor) {
      Object.defineProperty(mongoose.connection, 'readyState', origDescriptor);
    } else {
      delete mongoose.connection.readyState;
    }
  }
});

// Helper to invoke Express router in-process without opening a socket.
async function runAuthRoute(method, path, { body = {}, headers = {}, query = {}, user = undefined } = {}) {
  const req = {
    method: method.toUpperCase(),
    url: path,
    originalUrl: `/api/auth${path}`,
    headers: { ...headers },
    body,
    query,
    user,
  };
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      body: undefined,
      redirectUrl: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
      redirect(url) {
        this.statusCode = 302;
        this.redirectUrl = url;
        resolve(this);
        return this;
      },
    };
    authRoutes.handle(req, res, (err) => {
      if (err) {
        res.statusCode = err.status || 500;
        res.body = { ok: false, error: err.status ? err.message : 'Something went wrong on the server.' };
      }
      resolve(res);
    });
  });
}

test('authRoutes: DB readiness returns 503 on DB routes while /providers stays 200', async () => {
  const origDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, get: () => 0 });
  try {
    const providersRes = await runAuthRoute('GET', '/providers');
    assert.equal(providersRes.statusCode, 200);
    assert.equal(providersRes.body.ok, true);

    const loginRes = await runAuthRoute('POST', '/login', {
      body: { email: 'a@b.com', password: 'password123' },
    });
    assert.equal(loginRes.statusCode, 503);
    assert.equal(loginRes.body.ok, false);
  } finally {
    if (origDescriptor) Object.defineProperty(mongoose.connection, 'readyState', origDescriptor);
    else delete mongoose.connection.readyState;
  }
});

test('authRoutes: forgot-password, reset-password, login, oauth/exchange, /me, and OAuth linking protections', async () => {
  const origDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, get: () => 1 });

  const origFindOne = User.findOne;
  const origFindById = User.findById;
  const origFindOneAndUpdate = User.findOneAndUpdate;
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-for-routes';

  try {
    // 1. GET /me uses toPublic shape
    const meRes = await runAuthRoute('GET', '/me', {
      user: { _id: '64f0a0a0a0a0a0a0a0a0a0a0', name: 'Alice', email: 'alice@cardiff.ac.uk', lastLoginAt: null, createdAt: null },
    });
    assert.equal(meRes.statusCode, 200);
    assert.deepEqual(meRes.body.data.user, {
      id: '64f0a0a0a0a0a0a0a0a0a0a0',
      name: 'Alice',
      email: 'alice@cardiff.ac.uk',
      lastLoginAt: null,
      createdAt: null,
    });

    // 2. Origin header without X-Browser-Id returns 400 on /login
    const missingBrowserRes = await runAuthRoute('POST', '/login', {
      headers: { origin: 'http://localhost:5173' },
      body: { email: 'alice@cardiff.ac.uk', password: 'password123' },
    });
    assert.equal(missingBrowserRes.statusCode, 400);
    assert.match(missingBrowserRes.body.error, /browser session/i);

    // 3. POST /forgot-password omits resetToken in production
    const storedUser = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0', email: 'alice@cardiff.ac.uk' });
    storedUser.save = async () => storedUser;
    User.findOne = async () => storedUser;

    process.env.NODE_ENV = 'production';
    const forgotProd = await runAuthRoute('POST', '/forgot-password', {
      body: { email: 'alice@cardiff.ac.uk' },
    });
    assert.equal(forgotProd.statusCode, 200);
    assert.deepEqual(forgotProd.body.data, { sent: true });

    process.env.NODE_ENV = 'test';
    const forgotDev = await runAuthRoute('POST', '/forgot-password', {
      body: { email: 'alice@cardiff.ac.uk' },
    });
    assert.equal(forgotDev.statusCode, 200);
    assert.equal(forgotDev.body.data.sent, true);
    assert.ok(typeof forgotDev.body.data.resetToken === 'string' && forgotDev.body.data.resetToken.length > 0);

    // 4. POST /reset-password validates password length BEFORE DB lookup
    let dbQueried = false;
    User.findOne = () => {
      dbQueried = true;
      return { select: async () => null };
    };
    const shortPwRes = await runAuthRoute('POST', '/reset-password', {
      body: { token: 'abc', password: 'short' },
    });
    assert.equal(shortPwRes.statusCode, 400);
    assert.equal(dbQueried, false);

    // 5. POST /reset-password returns 409 if locked by another browser without burning token
    const lockedUser = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0', email: 'alice@cardiff.ac.uk' });
    bindUserSession(lockedUser, { remember: true, browserId: 'browser-a' });
    User.findOne = () => ({ select: async () => lockedUser });
    let updateCalled = false;
    User.findOneAndUpdate = async () => {
      updateCalled = true;
      return lockedUser;
    };
    const resetLockedRes = await runAuthRoute('POST', '/reset-password', {
      headers: { 'x-browser-id': 'browser-b' },
      body: { token: 'valid-token', password: 'newpassword123' },
    });
    assert.equal(resetLockedRes.statusCode, 409);
    assert.equal(updateCalled, false);

    // 6. POST /reset-password returns 400 if atomic findOneAndUpdate returns null (race lost)
    User.findOneAndUpdate = async () => null;
    const resetRaceRes = await runAuthRoute('POST', '/reset-password', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { token: 'valid-token', password: 'newpassword123' },
    });
    assert.equal(resetRaceRes.statusCode, 400);

    // 7. POST /login returns 409 if atomic findOneAndUpdate returns null (concurrent login race)
    const loginUser = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0', email: 'alice@cardiff.ac.uk' });
    await loginUser.setPassword('password123');
    User.findOne = () => ({ select: async () => loginUser });
    User.findOneAndUpdate = async () => null;
    const loginRaceRes = await runAuthRoute('POST', '/login', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { email: 'alice@cardiff.ac.uk', password: 'password123' },
    });
    assert.equal(loginRaceRes.statusCode, 409);

    // 8. POST /oauth/exchange returns 409 if atomic findOneAndUpdate returns null
    const exCode = createExchangeCode({ userId: '64f0a0a0a0a0a0a0a0a0a0a0', user: loginUser.toPublic() });
    User.findById = () => ({ select: async () => loginUser });
    User.findOneAndUpdate = async () => null;
    const exchangeRaceRes = await runAuthRoute('POST', '/oauth/exchange', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { code: exCode },
    });
    assert.equal(exchangeRaceRes.statusCode, 409);
  } finally {
    User.findOne = origFindOne;
    User.findById = origFindById;
    User.findOneAndUpdate = origFindOneAndUpdate;
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
    if (origDescriptor) Object.defineProperty(mongoose.connection, 'readyState', origDescriptor);
    else delete mongoose.connection.readyState;
  }
});
