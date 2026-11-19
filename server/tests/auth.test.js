// server/tests/auth.test.js
// Unit tests for the User model rules and the token helpers. They need no database.
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const { signToken, verifyToken } = require('../middleware/auth');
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

test('oauth state & exchange codes: single-use and provider-scoped', () => {
  const state = createState('gitlab', 'signup');
  assert.equal(consumeState(state, 'github'), null); // wrong provider rejects & burns state
  assert.equal(consumeState(state, 'gitlab'), null);

  const validState = createState('gitlab', 'signup');
  assert.deepEqual(consumeState(validState, 'gitlab'), { provider: 'gitlab', returnTo: 'signup' });
  assert.equal(consumeState(validState, 'gitlab'), null);

  const code = createExchangeCode({ user: { id: '1', email: 'a@cardiff.ac.uk' }, token: 'jwt' });
  assert.deepEqual(consumeExchangeCode(code), {
    user: { id: '1', email: 'a@cardiff.ac.uk' },
    token: 'jwt',
  });
  assert.equal(consumeExchangeCode(code), null);
});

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
