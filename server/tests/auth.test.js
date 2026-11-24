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
const User = require('../models/User');
const { signToken, verifyToken } = require('../middleware/auth');
const {
  signToken,
  verifyToken,
  BOOT_ID,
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
  user.$validateSync && user.$validateSync();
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

  const code = createExchangeCode({ user: { id: '1', email: 'a@cardiff.ac.uk' }, token: 'jwt' });
  assert.deepEqual(consumeExchangeCode(code), {
    user: { id: '1', email: 'a@cardiff.ac.uk' },
    token: 'jwt',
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

  // Non-browser scripts (no browserId) get no bh claim and validate when sid matches.
  const { token: scriptToken } = bindUserSession(user, { remember: false, browserId: '' });
  const scriptPayload = verifyToken(scriptToken);
  assert.equal(scriptPayload.bh, undefined);
  assert.equal(validateActiveSessionForRequest(user, scriptPayload, { headers: {} }), true);
  // A browser cannot log in while the non-browser session is active.
  assert.equal(canBrowserStartSession(user, browserA), false);
});
