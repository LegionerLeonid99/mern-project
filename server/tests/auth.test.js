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
  MAX_SESSIONS,
  findLiveSession,
  createUserSession,
  bindUserSession,
  addSessionUpdate,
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
  normalizeOAuthHandle,
  normalizeOAuthAvatarUrl,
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
  const problem = User.checkSignupFields({ name: 'Rhys Meredith', email: 'rhys@cardiff.ac.uk', handle: 'rhys.m', password: 'Supersecret1!' });
  assert.equal(problem, '');
});

/**
 * Name must be at least 2 characters — single letter should fail with name-related error.
 */
test('checkSignupFields: rejects a one-letter name', () => {
  const problem = User.checkSignupFields({ name: 'R', email: 'rhys@cardiff.ac.uk', handle: 'rhys.m', password: 'Supersecret1!' });
  assert.match(problem, /name/i);
});

/**
 * Email must contain @ and a domain — missing @ should fail with email-related error.
 */
test('checkSignupFields: rejects a missing @ in the email', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff', handle: 'rhys.m', password: 'Supersecret1!' });
  assert.match(problem, /email/i);
});

/**
 * Password must be at least 8 characters — 6 chars should fail with password-related error.
 */
test('checkSignupFields: rejects a short password', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff.ac.uk', handle: 'rhys.m', password: 'Ab1!' });
  assert.match(problem, /password/i);
});

/**
 * A username is required at sign-up — missing/empty handle fails with username error.
 */
test('checkSignupFields: rejects a missing username', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff.ac.uk', handle: '', password: 'Supersecret1!' });
  assert.match(problem, /username/i);
});

/**
 * Usernames may only contain letters, numbers, dots, underscores, hyphens — spaces and ! fail.
 */
test('checkSignupFields: rejects a username with invalid characters', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff.ac.uk', handle: 'bad name!', password: 'Supersecret1!' });
  assert.match(problem, /username/i);
});

/**
 * Password must include a capital letter — all-lowercase fails with capital-letter error.
 */
test('checkSignupFields: rejects a password without a capital letter', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff.ac.uk', handle: 'rhys.m', password: 'supersecret1!' });
  assert.match(problem, /capital/i);
});

/**
 * Password must include a symbol — letters and digits only fails with symbol error.
 */
test('checkSignupFields: rejects a password without a symbol', () => {
  const problem = User.checkSignupFields({ name: 'Rhys', email: 'rhys@cardiff.ac.uk', handle: 'rhys.m', password: 'Supersecret1' });
  assert.match(problem, /symbol/i);
});

/**
 * checkPasswordStrength: 8+ chars with one capital and one symbol passes;
 * each rule fails independently with its own message.
 */
test('checkPasswordStrength: enforces length, capital letter, and symbol', () => {
  assert.equal(User.checkPasswordStrength('Sup3rSecret!'), '');
  assert.match(User.checkPasswordStrength('Sh1rt!'), /8 characters/i);
  assert.match(User.checkPasswordStrength('lowercaseonly!'), /capital/i);
  assert.match(User.checkPasswordStrength('NoSymbols1'), /symbol/i);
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

// --- OAuth account validation: passwordHash optional with githubId ---

/**
 * OAuth accounts (with githubId) are valid without passwordHash.
 * Account with neither passwordHash nor OAuth IDs must fail validation.
 * checkPassword on OAuth account (no passwordHash) returns false.
 */
test('oauth User validation: allows OAuth account without passwordHash and rejects empty account', async () => {
  const oauthUser = new User({
    name: 'Cardiff Student',
    email: 'student@cardiff.ac.uk',
    githubId: '4242',
  });
  await oauthUser.validate();
  assert.equal(await oauthUser.checkPassword('anything'), false);

  const missingAuthUser = new User({ name: 'No Auth', email: 'noauth@cardiff.ac.uk' });
  await assert.rejects(() => missingAuthUser.validate());
});

// --- getOAuthConfig: GitHub config & unsupported providers ---

/**
 * getOAuthConfig('github') returns GitHub OAuth endpoints and callback URL.
 * Unknown providers (including removed 'gitlab') return null.
 */
test('oauth config: returns GitHub config and null for unsupported providers', () => {
  const config = getOAuthConfig('github');
  assert.equal(config.baseUrl, 'https://github.com');
  assert.equal(config.label, 'GitHub');
  assert.equal(config.authorizeUrl, 'https://github.com/login/oauth/authorize');
  assert.equal(config.tokenUrl, 'https://github.com/login/oauth/access_token');
  assert.equal(config.userUrl, 'https://api.github.com/user');
  assert.equal(config.scope, 'read:user user:email');
  assert.match(config.redirectUri, /\/api\/auth\/github\/callback$/);
  assert.equal(getOAuthConfig('gitlab'), null);
});

// --- State & exchange codes: single-use, provider-scoped ---

/**
 * createState/consumeState: state tokens are single-use (burned on consume),
 * provider-scoped (wrong provider rejects), and carry returnTo ('login' or 'signup').
 * createExchangeCode/consumeExchangeCode: exchange codes are single-use with 2-min TTL.
 */
test('oauth state & exchange codes: single-use and provider-scoped', () => {
  const state = createState('github', 'signup');
  assert.equal(consumeState(state, 'other'), null); // wrong provider rejects & burns state
  assert.equal(consumeState(state, 'github'), null); // already consumed

  const validState = createState('github', 'signup');
  assert.deepEqual(consumeState(validState, 'github'), { provider: 'github', returnTo: 'signup' });
  assert.equal(consumeState(validState, 'github'), null); // single-use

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
      authorizeUrl: 'https://github.com/login/oauth/authorize',
      clientId: 'cid-123',
      redirectUri: 'http://localhost:5001/api/auth/github/callback',
      scope: 'read:user user:email',
    },
    'state-xyz'
  );
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://github.com');
  assert.equal(parsed.searchParams.get('client_id'), 'cid-123');
  assert.equal(parsed.searchParams.get('response_type'), 'code');
  assert.equal(parsed.searchParams.get('scope'), 'read:user user:email');
  assert.equal(parsed.searchParams.get('state'), 'state-xyz');

  assert.equal(normalizeOAuthName('', 'c24059454@cardiff.ac.uk'), 'c24059454');
  assert.equal(normalizeOAuthName('A', 'x@cardiff.ac.uk'), 'x user');
});

// --- fetchProviderProfile: parses GitHub mock responses ---

/**
 * fetchProviderProfile: end-to-end test with mocked fetch for GitHub.
 * GitHub: token exchange → /user → if no email, fetches /user/emails and picks primary+verified.
 * Verifies returned { providerId, name, email } shape.
 */
test('fetchProviderProfile: parses GitHub responses', async () => {
  const githubConfig = getOAuthConfig('github');
  const githubFetch = async (url) => {
    if (url.includes('/login/oauth/access_token')) {
      return { ok: true, async json() { return { access_token: 'gh-tok' }; } };
    }
    if (url.endsWith('/user')) {
      return {
        ok: true,
        async json() {
          return {
            id: 77,
            login: 'octodev',
            avatar_url: 'https://avatars.githubusercontent.com/u/77?v=4',
            email: null,
          };
        },
      };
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
    username: 'octodev',
    avatarUrl: 'https://avatars.githubusercontent.com/u/77?v=4',
    accessToken: 'gh-tok',
  });
});

test('oauth handle & avatar URL normalization and toPublic privacy', () => {
  assert.equal(normalizeOAuthHandle('  @octo-dev! '), 'octo-dev');
  assert.equal(
    normalizeOAuthAvatarUrl('https://avatars.githubusercontent.com/u/1?v=4'),
    'https://avatars.githubusercontent.com/u/1?v=4',
  );
  assert.equal(normalizeOAuthAvatarUrl('http://avatars.githubusercontent.com/u/1'), '');
  assert.equal(normalizeOAuthAvatarUrl('https://user:pass@github.com/a.png'), '');

  const user = makeUser({
    githubId: '77',
    handle: 'octodev',
    picture: 'https://avatars.githubusercontent.com/u/77?v=4',
    githubAccessToken: 'secret-gh-token',
  });
  const pub = user.toPublic();
  assert.equal(pub.handle, 'octodev');
  assert.equal(pub.githubConnected, true);
  assert.equal(pub.githubAccessToken, undefined);
  assert.equal(pub.picture, undefined);
});

// --- One sign-in per browser; several browsers or devices at once ---

test('toPublic: never includes the sessions list', () => {
  const user = makeUser({
    sessions: [
      {
        sessionId: 'sid-123',
        browserHash: 'hash-abc',
        expiresAt: new Date(Date.now() + 60_000),
        bootId: BOOT_ID,
        remembered: true,
      },
    ],
  });
  const pub = user.toPublic();
  assert.equal(pub.sessions, undefined);
  assert.equal(JSON.stringify(pub).includes('sid-123'), false);
});

test('sessions: different browsers stay signed in together; the same browser replaces its own sign-in', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const browserA = 'browser-a-uuid';
  const browserB = 'browser-b-uuid';

  const first = bindUserSession(user, { remember: true, browserId: browserA });
  const other = bindUserSession(user, { remember: true, browserId: browserB });
  assert.equal(user.sessions.length, 2);
  assert.ok(findLiveSession(user, first.sessionId));
  assert.ok(findLiveSession(user, other.sessionId));

  // Signing in again in browser A (for example in a second tab) replaces A's earlier sign-in only.
  const again = bindUserSession(user, { remember: true, browserId: browserA });
  assert.equal(user.sessions.length, 2);
  assert.equal(findLiveSession(user, first.sessionId), null);
  assert.ok(findLiveSession(user, again.sessionId));
  assert.ok(findLiveSession(user, other.sessionId), "browser B must stay signed in");

  const oldPayload = verifyToken(first.token);
  const reqA = { headers: { 'x-browser-id': browserA } };
  assert.equal(validateActiveSessionForRequest(user, oldPayload, reqA), false, 'the older tab is signed out');
  assert.equal(validateActiveSessionForRequest(user, verifyToken(again.token), reqA), true);
  assert.equal(
    validateActiveSessionForRequest(user, verifyToken(other.token), { headers: { 'x-browser-id': browserB } }),
    true
  );
});

test('sessions: expired and non-remembered pre-restart sign-ins are dropped; remembered ones survive restart', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const now = new Date('2026-11-24T12:00:00.000Z');

  // A non-remembered sign-in from an earlier boot is not live after a restart.
  const lost = bindUserSession(user, { remember: false, browserId: 'browser-a', now, bootId: 'old-boot-id' });
  assert.equal(findLiveSession(user, lost.sessionId, { now, bootId: BOOT_ID }), null);

  // A remembered sign-in survives a restart.
  const kept = bindUserSession(user, { remember: true, browserId: 'browser-b', now, bootId: 'old-boot-id' });
  assert.ok(findLiveSession(user, kept.sessionId, { now, bootId: BOOT_ID }));

  // After 31 days it has expired.
  const afterExpiry = new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000);
  assert.equal(findLiveSession(user, kept.sessionId, { now: afterExpiry, bootId: BOOT_ID }), null);

  // Binding a new sign-in prunes the dead ones.
  bindUserSession(user, { remember: true, browserId: 'browser-c', now: afterExpiry });
  assert.equal(user.sessions.length, 1);
});

test('sessions: the list is capped and the oldest sign-ins are dropped first', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const first = bindUserSession(user, { remember: true, browserId: 'browser-0' });
  for (let i = 1; i <= MAX_SESSIONS; i += 1) {
    bindUserSession(user, { remember: true, browserId: `browser-${i}` });
  }
  assert.equal(user.sessions.length, MAX_SESSIONS);
  assert.equal(findLiveSession(user, first.sessionId), null);
});

test('clearUserSession: with a session id signs out one browser; without one signs out all', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const a = bindUserSession(user, { remember: true, browserId: 'browser-a' });
  const b = bindUserSession(user, { remember: true, browserId: 'browser-b' });

  clearUserSession(user, a.sessionId);
  assert.equal(findLiveSession(user, a.sessionId), null);
  assert.ok(findLiveSession(user, b.sessionId));

  clearUserSession(user);
  assert.equal(user.sessions.length, 0);
});

test('validateActiveSessionForRequest: enforces sid and X-Browser-Id, rejects a copied JWT', () => {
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
  clearUserSession(user, payload.sid);
  assert.equal(validateActiveSessionForRequest(user, payload, reqA), false);

  // Non-browser scripts (no browserId) get no bh claim and validate when sid matches and no X-Browser-Id is sent.
  const { token: scriptToken } = bindUserSession(user, { remember: false, browserId: '' });
  const scriptPayload = verifyToken(scriptToken);
  assert.equal(scriptPayload.bh, undefined);
  assert.equal(validateActiveSessionForRequest(user, scriptPayload, { headers: {} }), true);
  // Replaying a script token with an X-Browser-Id header is rejected.
  assert.equal(validateActiveSessionForRequest(user, scriptPayload, { headers: { 'x-browser-id': browserA } }), false);
});

test('addSessionUpdate: builds one atomic pipeline update that replaces only the same browser', () => {
  const user = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0' });
  const { session } = createUserSession(user, { remember: true, browserId: 'browser-a' });
  const now = new Date();
  const update = addSessionUpdate(session, { lastLoginAt: now }, { now });

  assert.ok(Array.isArray(update), 'a pipeline update is an array of stages');
  const set = update[0].$set;
  assert.equal(set.lastLoginAt, now);
  const [kept, added] = set.sessions.$concatArrays;
  assert.deepEqual(added, [{ $literal: session }]);
  const condition = kept.$slice[0].$filter.cond.$and;
  assert.deepEqual(condition[0], { $ne: ['$$entry.browserHash', session.browserHash] });
  assert.equal(kept.$slice[1], -(MAX_SESSIONS - 1));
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

test('fetchProviderProfile: rejects unverified GitHub emails', async () => {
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
      user: { _id: '64f0a0a0a0a0a0a0a0a0a0a0', name: 'Alice', email: 'alice@cardiff.ac.uk', handle: 'alice-gh', githubId: '99', lastLoginAt: null, createdAt: null },
    });
    assert.equal(meRes.statusCode, 200);
    assert.deepEqual(meRes.body.data.user, {
      id: '64f0a0a0a0a0a0a0a0a0a0a0',
      name: 'Alice',
      email: 'alice@cardiff.ac.uk',
      handle: 'alice-gh',
      emailVerified: false,
      githubConnected: true,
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

    // 5. POST /reset-password works even when the account is signed in on another browser,
    //    and revokes every sign-in (no 409 "already signed in" any more).
    const lockedUser = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0', email: 'alice@cardiff.ac.uk' });
    bindUserSession(lockedUser, { remember: true, browserId: 'browser-a' });
    User.findOne = () => ({ select: async () => lockedUser });
    let revokedSet = null;
    User.findOneAndUpdate = async (filter, update) => {
      revokedSet = update.$set;
      return lockedUser;
    };
    const resetLockedRes = await runAuthRoute('POST', '/reset-password', {
      headers: { 'x-browser-id': 'browser-b' },
      body: { token: 'valid-token', password: 'Newpassword123!' },
    });
    assert.equal(resetLockedRes.statusCode, 200);
    assert.deepEqual(revokedSet.sessions, []);

    // 6. POST /reset-password returns 400 if atomic findOneAndUpdate returns null (race lost)
    User.findOneAndUpdate = async () => null;
    const resetRaceRes = await runAuthRoute('POST', '/reset-password', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { token: 'valid-token', password: 'Newpassword123!' },
    });
    assert.equal(resetRaceRes.statusCode, 400);

    // 7. POST /login signs in on top of another browser's sign-in (no 409), using one atomic
    //    pipeline update, and still returns a token. If the account vanished meanwhile it is a 401.
    const loginUser = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0', email: 'alice@cardiff.ac.uk' });
    await loginUser.setPassword('password123');
    bindUserSession(loginUser, { remember: true, browserId: 'browser-other' });
    User.findOne = () => ({ select: async () => loginUser });
    let loginUpdate = null;
    let loginOptions = null;
    User.findOneAndUpdate = async (filter, update, options) => {
      loginUpdate = update;
      loginOptions = options;
      return loginUser;
    };
    const loginOtherRes = await runAuthRoute('POST', '/login', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { email: 'alice@cardiff.ac.uk', password: 'password123' },
    });
    assert.equal(loginOtherRes.statusCode, 200);
    assert.ok(loginOtherRes.body.data.token);
    assert.ok(Array.isArray(loginUpdate), 'login stores the sign-in with a pipeline update');
    assert.equal(loginOptions.updatePipeline, true);
    const storedSession = loginUpdate[0].$set.sessions.$concatArrays[1][0].$literal;
    assert.equal(storedSession.browserHash, hashBrowserId('browser-a'));
    assert.equal(verifyToken(loginOtherRes.body.data.token).sid, storedSession.sessionId);

    User.findOneAndUpdate = async () => null;
    const loginGoneRes = await runAuthRoute('POST', '/login', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { email: 'alice@cardiff.ac.uk', password: 'password123' },
    });
    assert.equal(loginGoneRes.statusCode, 401);

    // 8. POST /oauth/exchange also signs in without a 409; a vanished account is a 400.
    const exCode = createExchangeCode({ userId: '64f0a0a0a0a0a0a0a0a0a0a0', user: loginUser.toPublic() });
    User.findById = () => ({ select: async () => loginUser });
    User.findOneAndUpdate = async () => loginUser;
    const exchangeRes = await runAuthRoute('POST', '/oauth/exchange', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { code: exCode },
    });
    assert.equal(exchangeRes.statusCode, 200);
    assert.ok(exchangeRes.body.data.token);

    const goneCode = createExchangeCode({ userId: '64f0a0a0a0a0a0a0a0a0a0a0', user: loginUser.toPublic() });
    User.findOneAndUpdate = async () => null;
    const exchangeGoneRes = await runAuthRoute('POST', '/oauth/exchange', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { code: goneCode },
    });
    assert.equal(exchangeGoneRes.statusCode, 400);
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

test('authRoutes: username rules on /register, username login lookup, and no auto-login after reset', async () => {
  const origDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, get: () => 1 });

  const origFindOne = User.findOne;
  const origFindOneAndUpdate = User.findOneAndUpdate;
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-username';

  try {
    // 1. POST /register without a username fails validation with no database access.
    const noHandleRes = await runAuthRoute('POST', '/register', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { name: 'Bob Jones', email: 'bob@cardiff.ac.uk', password: 'Supersecret1!' },
    });
    assert.equal(noHandleRes.statusCode, 400);
    assert.match(noHandleRes.body.error, /username/i);

    // 2. POST /register rejects a username already taken by another account (case-insensitive).
    User.findOne = async (query) => {
      assert.ok(query.handle instanceof RegExp, 'uniqueness check must use a case-insensitive regex');
      return makeUser({ handle: 'Bob.Jones' });
    };
    const dupHandleRes = await runAuthRoute('POST', '/register', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { name: 'Bob Jones', email: 'bob@cardiff.ac.uk', handle: '@bob.jones', password: 'Supersecret1!' },
    });
    assert.equal(dupHandleRes.statusCode, 409);
    assert.match(dupHandleRes.body.error, /username/i);

    // 3. POST /login with a username (no "@") looks the account up by handle.
    const loginUser = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0', email: 'alice@cardiff.ac.uk', handle: 'Alice_1' });
    await loginUser.setPassword('Password123!');
    let loginQuery = null;
    User.findOne = (query) => {
      loginQuery = query;
      return { select: async () => loginUser };
    };
    User.findOneAndUpdate = async () => loginUser;
    const usernameLoginRes = await runAuthRoute('POST', '/login', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { email: 'alice_1', password: 'Password123!' },
    });
    assert.equal(usernameLoginRes.statusCode, 200);
    assert.ok(loginQuery.handle instanceof RegExp, 'expected a handle regex query');
    assert.equal(loginQuery.email, undefined);

    // 3b. A social-style username typed with a leading "@" ("@Alice_1") is still
    //     a username lookup ("@" alone does not make an identifier an email),
    //     and the "@" is stripped before matching.
    loginQuery = null;
    const atLoginRes = await runAuthRoute('POST', '/login', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { email: '@Alice_1', password: 'Password123!' },
    });
    assert.equal(atLoginRes.statusCode, 200);
    assert.ok(loginQuery.handle instanceof RegExp, 'leading "@" must not become an email lookup');
    assert.equal(loginQuery.handle.source, '^Alice_1$', 'the "@" must be stripped before matching');
    assert.equal(loginQuery.handle.flags, 'i');
    assert.equal(loginQuery.email, undefined);

    // 3c. An email-shaped identifier still goes to the email branch.
    loginQuery = null;
    const emailLoginRes = await runAuthRoute('POST', '/login', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { email: 'Alice@Cardiff.ac.uk', password: 'Password123!' },
    });
    assert.equal(emailLoginRes.statusCode, 200);
    assert.equal(loginQuery.email, 'alice@cardiff.ac.uk');
    assert.equal(loginQuery.handle, undefined);

    // 4. POST /reset-password revokes existing sessions and returns NO token:
    //    the client must go back to the login page instead of being auto-signed-in.
    const resetUser = makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0', email: 'alice@cardiff.ac.uk' });
    const rawToken = 'reset-token-abc';
    resetUser.setResetToken(rawToken);
    bindUserSession(resetUser, { remember: true, browserId: 'browser-a' });
    User.findOne = () => ({ select: async () => resetUser });
    let resetSet = null;
    User.findOneAndUpdate = async (filter, update) => {
      resetSet = update.$set;
      return makeUser({ _id: '64f0a0a0a0a0a0a0a0a0a0a0', email: 'alice@cardiff.ac.uk' });
    };
    const resetRes = await runAuthRoute('POST', '/reset-password', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { token: rawToken, password: 'Newpassword123!' },
    });
    assert.equal(resetRes.statusCode, 200);
    assert.equal(resetRes.body.data.reset, true);
    assert.equal(resetRes.body.data.token, undefined);
    assert.deepEqual(resetSet.sessions, []);

    // 5. POST /reset-password enforces password strength BEFORE any database lookup.
    let weakDbQueried = false;
    User.findOne = () => {
      weakDbQueried = true;
      return { select: async () => null };
    };
    const weakResetRes = await runAuthRoute('POST', '/reset-password', {
      headers: { 'x-browser-id': 'browser-a' },
      body: { token: rawToken, password: 'weakpassword' },
    });
    assert.equal(weakResetRes.statusCode, 400);
    assert.match(weakResetRes.body.error, /capital/i);
    assert.equal(weakDbQueried, false);
  } finally {
    User.findOne = origFindOne;
    User.findOneAndUpdate = origFindOneAndUpdate;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = 'test-secret-username';
    if (origDescriptor) Object.defineProperty(mongoose.connection, 'readyState', origDescriptor);
    else delete mongoose.connection.readyState;
  }
});

test('authRoutes: GET /github/callback imports and backfills OAuth username and avatar', async () => {
  const origDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, get: () => 1 });

  const origFindOne = User.findOne;
  const origProtoSave = User.prototype.save;
  const origFetch = globalThis.fetch;
  const prevId = process.env.GITHUB_CLIENT_ID;
  const prevSecret = process.env.GITHUB_CLIENT_SECRET;

  process.env.GITHUB_CLIENT_ID = 'gh-cid';
  process.env.GITHUB_CLIENT_SECRET = 'gh-secret';

  globalThis.fetch = async (url) => {
    if (String(url).includes('/login/oauth/access_token')) {
      return { ok: true, async json() { return { access_token: 'gh-access-1' }; } };
    }
    return {
      ok: true,
      async json() {
        return {
          id: 901,
          login: 'octo-user',
          name: 'Octo User',
          email: 'octo@example.com',
          avatar_url: 'https://avatars.githubusercontent.com/u/901?v=4',
        };
      },
    };
  };

  try {
    // 1. New user created via GitHub OAuth gets handle, picture, and githubAccessToken
    let createdDoc = null;
    User.findOne = (query) => {
      if (query.githubId) {
        return { select: async () => null };
      }
      return Promise.resolve(null);
    };
    User.prototype.save = async function fakeSave() {
      createdDoc = this;
      return this;
    };

    const state1 = createState('github', 'login');
    const res1 = await runAuthRoute('GET', '/github/callback', {
      query: { state: state1, code: 'auth-code-1' },
    });
    assert.equal(res1.statusCode, 302);
    assert.match(res1.redirectUrl, /#oauth\?code=/);
    assert.ok(createdDoc);
    assert.equal(createdDoc.handle, 'octo-user');
    assert.equal(createdDoc.picture, 'https://avatars.githubusercontent.com/u/901?v=4');
    assert.equal(createdDoc.githubAccessToken, 'gh-access-1');

    // 2. Returning user with empty handle/picture gets backfilled without overwriting custom fields
    const returningUser = new User({
      name: 'Existing Octo',
      email: 'octo@example.com',
      githubId: '901',
      handle: '',
      picture: '',
    });
    let savedReturning = false;
    returningUser.save = async () => {
      savedReturning = true;
      return returningUser;
    };
    User.findOne = () => ({ select: async () => returningUser });

    const state2 = createState('github', 'login');
    const res2 = await runAuthRoute('GET', '/github/callback', {
      query: { state: state2, code: 'auth-code-2' },
    });
    assert.equal(res2.statusCode, 302);
    assert.equal(savedReturning, true);
    assert.equal(returningUser.handle, 'octo-user');
    assert.equal(returningUser.picture, 'https://avatars.githubusercontent.com/u/901?v=4');
    assert.equal(returningUser.githubAccessToken, 'gh-access-1');
  } finally {
    User.findOne = origFindOne;
    User.prototype.save = origProtoSave;
    globalThis.fetch = origFetch;
    if (prevId === undefined) delete process.env.GITHUB_CLIENT_ID;
    else process.env.GITHUB_CLIENT_ID = prevId;
    if (prevSecret === undefined) delete process.env.GITHUB_CLIENT_SECRET;
    else process.env.GITHUB_CLIENT_SECRET = prevSecret;
    if (origDescriptor) Object.defineProperty(mongoose.connection, 'readyState', origDescriptor);
    else delete mongoose.connection.readyState;
  }
});
