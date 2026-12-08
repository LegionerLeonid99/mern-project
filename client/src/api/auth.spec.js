// Tests for api/auth.js: the browser id, session storage (remembered vs this-tab-only), saved
// accounts and account switching, request headers, and every /api/auth call (sign up, sign in,
// /me, reset, verify, OAuth). fetch is faked, so no server is needed.
import {
  API_BASE,
  authHeaders,
  clearSession,
  exchangeOAuthCode,
  fetchMe,
  fetchOAuthProviders,
  forgotPassword,
  getBrowserId,
  getRecentLogins,
  getSavedAccounts,
  getSession,
  isSessionRemembered,
  logout,
  oauthStartUrl,
  removeRecentLogin,
  removeSavedAccount,
  resendVerification,
  resetPassword,
  saveSession,
  signIn,
  signUp,
  switchAccount,
  updateSessionUser,
  verifyAndSwitchAccount,
  verifyEmail,
  verifySessionStillActive,
} from './auth.js';
import { callOf, mockFetch } from '../test/fetchMock.js';

const ana = { id: 'u1', name: 'Ana Smith', email: 'ana@example.com' };
const ben = { id: 'u2', name: 'Ben Jones', email: 'Ben@Example.com' };

function listen(name) {
  const handler = vi.fn();
  window.addEventListener(name, handler);
  return { handler, stop: () => window.removeEventListener(name, handler) };
}

describe('browser id', () => {
  test('is created once, saved in the browser and stays the same', () => {
    const first = getBrowserId();
    expect(first).toBeTruthy();
    expect(localStorage.getItem('g10.browserId')).toBe(first);
    expect(getBrowserId()).toBe(first);
  });
});

describe('sessions', () => {
  test('a remembered session is kept in localStorage, otherwise only for this tab', () => {
    saveSession({ token: 't1', user: ana }, true);
    expect(localStorage.getItem('g10.session')).toContain('t1');
    expect(sessionStorage.getItem('g10.session')).toBeNull();
    expect(isSessionRemembered()).toBe(true);

    saveSession({ token: 't2', user: ana }, false);
    expect(localStorage.getItem('g10.session')).toBeNull();
    expect(sessionStorage.getItem('g10.session')).toContain('t2');
    expect(isSessionRemembered()).toBe(false);
    expect(getSession().token).toBe('t2');
  });

  test('getSession returns null when nothing is saved or the data is corrupt', () => {
    expect(getSession()).toBeNull();
    localStorage.setItem('g10.session', '{broken');
    expect(getSession()).toBeNull();
  });

  test('saving a session tells the app (sessionchange) and remembers the recent login', () => {
    const { handler, stop } = listen('sessionchange');
    saveSession({ token: 't', user: ana }, true);
    stop();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].detail.token).toBe('t');
    expect(getRecentLogins().map((u) => u.email)).toContain('ana@example.com');
  });

  test('clearing a session removes it and the saved account, and tells the app', () => {
    saveSession({ token: 't', user: ana }, true);
    const { handler, stop } = listen('sessionchange');
    clearSession();
    stop();
    expect(getSession()).toBeNull();
    expect(getSavedAccounts()).toEqual([]);
    expect(handler.mock.calls[0][0].detail).toBeNull();
  });
});

describe('saved accounts', () => {
  test('the same account is saved once, newest first, and capped at five', () => {
    for (let i = 1; i <= 7; i += 1) {
      saveSession({ token: `t${i}`, user: { id: `u${i}`, name: `User ${i}`, email: `user${i}@example.com` } }, true);
    }
    saveSession({ token: 'again', user: { id: 'u7', name: 'User 7', email: 'USER7@example.com' } }, true);
    const accounts = getSavedAccounts();
    expect(accounts).toHaveLength(5);
    expect(accounts[0].token).toBe('again');
    expect(accounts.filter((a) => a.user.email.toLowerCase() === 'user7@example.com')).toHaveLength(1);
  });

  test('entries without a token or an email are ignored', () => {
    localStorage.setItem('g10.savedAccounts', JSON.stringify([
      { user: { email: 'a@x.com' } },
      { token: 't', user: {} },
      { token: 't', user: { email: 'ok@x.com' } },
    ]));
    expect(getSavedAccounts().map((a) => a.user.email)).toEqual(['ok@x.com']);
  });

  test('removing a saved account signs it out on the server and forgets it', () => {
    saveSession({ token: 'tok-ana', user: ana }, true);
    const fetchFn = mockFetch({ body: { ok: true } });
    const { handler, stop } = listen('sessionchange');
    removeSavedAccount('ANA@example.com');
    stop();
    expect(getSavedAccounts()).toEqual([]);
    expect(callOf(fetchFn).url).toBe(`${API_BASE}/api/auth/logout`);
    expect(callOf(fetchFn).options.headers.Authorization).toBe('Bearer tok-ana');
    expect(handler).toHaveBeenCalled();
  });

  test('removeRecentLogin forgets the card and tells the app', () => {
    saveSession({ token: 't', user: ana }, true);
    clearSession();
    const { handler, stop } = listen('sessionchange');
    removeRecentLogin('ana@example.com');
    stop();
    expect(getRecentLogins().map((u) => u.email)).not.toContain('ana@example.com');
    expect(handler).toHaveBeenCalled();
  });
});

describe('authHeaders', () => {
  test('always carries the browser id, and the token when signed in', () => {
    expect(authHeaders()).toEqual({ 'X-Browser-Id': getBrowserId() });
    saveSession({ token: 'abc', user: ana }, true);
    expect(authHeaders({ 'Content-Type': 'application/json' })).toEqual({
      'Content-Type': 'application/json',
      'X-Browser-Id': getBrowserId(),
      Authorization: 'Bearer abc',
    });
  });
});

describe('sign up and sign in', () => {
  test('signUp posts the details with the browser id and returns the data', async () => {
    const fetchFn = mockFetch({ status: 201, body: { ok: true, data: { token: 't', user: ana } } });
    const data = await signUp({ name: 'Ana', handle: 'ana', email: 'ana@example.com', password: 'Password1!' });
    expect(data.token).toBe('t');
    const { url, options, body } = callOf(fetchFn);
    expect(url).toBe(`${API_BASE}/api/auth/register`);
    expect(options.method).toBe('POST');
    expect(body).toMatchObject({ name: 'Ana', handle: 'ana', remember: true, browserId: getBrowserId() });
  });

  test('signIn sends remember as a real boolean', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: { token: 't' } } });
    await signIn({ email: 'ana', password: 'x', remember: 0 });
    expect(callOf(fetchFn).body.remember).toBe(false);
  });

  test('a server error becomes an Error with the message and the status', async () => {
    mockFetch({ status: 401, body: { ok: false, error: 'Email or password is not correct.' } });
    await expect(signIn({ email: 'a', password: 'b' })).rejects.toMatchObject({
      message: 'Email or password is not correct.',
      status: 401,
    });
  });

  test('a server error with no message gets a friendly default', async () => {
    mockFetch({ status: 500, body: {} });
    await expect(signIn({ email: 'a', password: 'b' })).rejects.toThrow('The request failed. Please try again.');
  });

  test('an unreachable server and a non-JSON answer give clear messages', async () => {
    mockFetch({ throws: new TypeError('Failed to fetch') });
    await expect(signIn({ email: 'a', password: 'b' })).rejects.toThrow('Cannot reach the server');
    mockFetch({ badJson: true });
    await expect(signIn({ email: 'a', password: 'b' })).rejects.toThrow('The server returned an unexpected response.');
  });

  test('an aborted request is passed on unchanged', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    mockFetch({ throws: abort });
    await expect(fetchOAuthProviders()).rejects.toBe(abort);
  });
});

describe('fetchMe', () => {
  test('does nothing when nobody is signed in', async () => {
    const fetchFn = mockFetch({ body: { ok: true } });
    expect(await fetchMe()).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  test('refreshes the saved user from the server', async () => {
    saveSession({ token: 't', user: { ...ana, name: 'Old' } }, true);
    mockFetch({ body: { ok: true, data: { user: { ...ana, name: 'Fresh' } } } });
    const user = await fetchMe();
    expect(user.name).toBe('Fresh');
    expect(getSession().user.name).toBe('Fresh');
    expect(isSessionRemembered()).toBe(true);
  });

  test('a 401 means the session is over, so it is cleared', async () => {
    saveSession({ token: 'expired', user: ana }, true);
    mockFetch({ status: 401, body: { ok: false, error: 'Please sign in first.' } });
    expect(await fetchMe()).toBeNull();
    expect(getSession()).toBeNull();
  });

  test('other errors are thrown and the session is kept', async () => {
    saveSession({ token: 't', user: ana }, true);
    mockFetch({ status: 500, body: { ok: false, error: 'Boom' } });
    await expect(fetchMe()).rejects.toThrow('Boom');
    expect(getSession()).not.toBeNull();
  });
});

describe('verifySessionStillActive', () => {
  test('does nothing when nobody is signed in', async () => {
    const fetchFn = mockFetch({ body: { ok: true } });
    expect(await verifySessionStillActive()).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  test('keeps the session while the server still accepts it', async () => {
    saveSession({ token: 't', user: ana }, true);
    mockFetch({ body: { ok: true, data: { user: ana } } });
    const changed = listen('sessionchange');
    expect(await verifySessionStillActive()).toBe(true);
    expect(getSession()).not.toBeNull();
    expect(changed.handler).not.toHaveBeenCalled();
    changed.stop();
  });

  test('a 401 (signed in again elsewhere in this browser) removes only this sign-in', async () => {
    saveSession({ token: 'replaced', user: ana }, false);
    mockFetch({ status: 401, body: { ok: false, error: 'Please sign in first.' } });
    const changed = listen('sessionchange');
    changed.handler.mockClear();
    expect(await verifySessionStillActive()).toBe(false);
    expect(getSession()).toBeNull();
    expect(changed.handler).toHaveBeenCalledTimes(1);
    // The saved account stays, so the newer tab's account list is not emptied.
    expect(getSavedAccounts().some((entry) => entry.user.email === ana.email)).toBe(true);
    changed.stop();
  });

  test('network and server errors never sign anyone out', async () => {
    saveSession({ token: 't', user: ana }, true);
    mockFetch({ status: 500, body: { ok: false, error: 'Boom' } });
    expect(await verifySessionStillActive()).toBe(true);
    mockFetch({ throws: new Error('offline') });
    expect(await verifySessionStillActive()).toBe(true);
    expect(getSession()).not.toBeNull();
  });
});

describe('logout', () => {
  test('tells the server, then clears the session', async () => {
    saveSession({ token: 'tok', user: ana }, true);
    const fetchFn = mockFetch({ body: { ok: true } });
    await logout();
    expect(callOf(fetchFn).options.headers.Authorization).toBe('Bearer tok');
    expect(getSession()).toBeNull();
  });

  test('still clears the session when the server cannot be reached', async () => {
    saveSession({ token: 'tok', user: ana }, true);
    mockFetch({ throws: new TypeError('offline') });
    await logout();
    expect(getSession()).toBeNull();
  });

  test('does not call the server when nobody is signed in', async () => {
    const fetchFn = mockFetch({ body: { ok: true } });
    await logout();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('email and password helpers', () => {
  test('forgotPassword trims and lower-cases the email', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: { sent: true } } });
    await forgotPassword('  Ana@Example.COM ');
    expect(callOf(fetchFn).url).toBe(`${API_BASE}/api/auth/forgot-password`);
    expect(callOf(fetchFn).body).toEqual({ email: 'ana@example.com' });
  });

  test('verifyEmail trims the token and copes with no token', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: {} } });
    await verifyEmail('  abc  ');
    expect(callOf(fetchFn).body).toEqual({ token: 'abc' });
    await verifyEmail(undefined);
    expect(callOf(fetchFn, 1).body).toEqual({ token: '' });
  });

  test('resendVerification sends an email only when one is given', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: {} } });
    await resendVerification(' Ana@Example.com ');
    expect(callOf(fetchFn).body).toEqual({ email: 'ana@example.com' });
    await resendVerification('   ');
    expect(callOf(fetchFn, 1).body).toEqual({});
    await resendVerification();
    expect(callOf(fetchFn, 2).body).toEqual({});
  });

  test('updateSessionUser merges new details into the saved user', () => {
    expect(updateSessionUser({ name: 'X' })).toBeNull(); // not signed in
    saveSession({ token: 't', user: ana }, false);
    const user = updateSessionUser({ name: 'Ana Renamed' });
    expect(user).toMatchObject({ email: 'ana@example.com', name: 'Ana Renamed' });
    expect(getSession().user.name).toBe('Ana Renamed');
    expect(isSessionRemembered()).toBe(false); // keeps where it was stored
    expect(updateSessionUser(null)).toBeNull();
  });

  test('resetPassword signs out that account on this browser (a reset does not sign you in)', async () => {
    saveSession({ token: 'old', user: ana }, true);
    const fetchFn = mockFetch({ body: { ok: true, data: { reset: true, user: { email: 'ANA@example.com' } } } });
    const data = await resetPassword('reset-token', 'NewPassword2@');
    expect(data.reset).toBe(true);
    expect(callOf(fetchFn).body).toEqual({ token: 'reset-token', password: 'NewPassword2@', browserId: getBrowserId() });
    expect(getSession()).toBeNull();
    expect(getSavedAccounts()).toEqual([]);
  });

  test("resetPassword keeps a different account's session", async () => {
    saveSession({ token: 'ben-token', user: ben }, true);
    mockFetch({ body: { ok: true, data: { reset: true, user: { email: 'ana@example.com' } } } });
    await resetPassword('t', 'NewPassword2@');
    expect(getSession().token).toBe('ben-token');
  });
});

describe('OAuth', () => {
  test('oauthStartUrl encodes the provider and where to return to', () => {
    expect(oauthStartUrl('github')).toBe(`${API_BASE}/api/auth/github?from=login`);
    expect(oauthStartUrl('git hub', 'sign up')).toBe(`${API_BASE}/api/auth/git%20hub?from=sign%20up`);
  });

  test('fetchOAuthProviders reads the provider list', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: { github: { configured: true } } } });
    expect((await fetchOAuthProviders()).github.configured).toBe(true);
    expect(callOf(fetchFn).url).toBe(`${API_BASE}/api/auth/providers`);
  });

  test('exchangeOAuthCode needs a code', async () => {
    await expect(exchangeOAuthCode('')).rejects.toThrow('Missing OAuth sign-in code.');
  });

  test('exchangeOAuthCode signs in, and the same code is only sent once (React strict mode)', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: { token: 'oauth-token', user: ana } } });
    const [first, second] = await Promise.all([exchangeOAuthCode('code-1', true), exchangeOAuthCode('code-1', true)]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(getSession().token).toBe('oauth-token');
    expect(callOf(fetchFn).body).toEqual({ code: 'code-1', browserId: getBrowserId() });
  });
});

describe('switching accounts', () => {
  beforeEach(() => {
    saveSession({ token: 'tok-ana', user: ana }, true);
    saveSession({ token: 'tok-ben', user: ben }, true);
  });

  test('switchAccount makes a saved account the current one and clears the open project', () => {
    localStorage.setItem('activeProjectId', 'p1');
    localStorage.setItem('activeProjectName', 'Kardex');
    const projects = listen('projectschange');
    const result = switchAccount('ANA@example.com');
    projects.stop();
    expect(result.token).toBe('tok-ana');
    expect(getSession().user.email).toBe('ana@example.com');
    expect(localStorage.getItem('activeProjectId')).toBeNull();
    expect(projects.handler).toHaveBeenCalled();
  });

  test('switchAccount returns null for an account that is not saved', () => {
    expect(switchAccount('nobody@example.com')).toBeNull();
  });

  test('verifyAndSwitchAccount reports an account that is not saved', async () => {
    expect(await verifyAndSwitchAccount('nobody@example.com')).toMatchObject({ ok: false, notFound: true });
  });

  describe('with a minimum delay', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    test('verifies the token with the server, then switches and refreshes the user', async () => {
      const fetchFn = mockFetch({ body: { ok: true, data: { user: { ...ana, name: 'Ana Refreshed' } } } });
      const phases = listen('userswitch');
      const promise = verifyAndSwitchAccount('ana@example.com');
      await vi.advanceTimersByTimeAsync(500);
      const result = await promise;
      phases.stop();
      expect(result).toEqual({ ok: true, user: { ...ana, name: 'Ana Refreshed' } });
      expect(callOf(fetchFn).options.headers.Authorization).toBe('Bearer tok-ana');
      expect(getSession().user.name).toBe('Ana Refreshed');
      expect(phases.handler.mock.calls.map((c) => c[0].detail.phase)).toEqual(['loading', 'phase-in']);
    });

    test('an expired saved login is removed and reported', async () => {
      mockFetch({ status: 401, body: { ok: false } });
      const promise = verifyAndSwitchAccount('ana@example.com');
      await vi.advanceTimersByTimeAsync(500);
      expect(await promise).toMatchObject({ ok: false, expired: true });
      expect(getSavedAccounts().map((a) => a.user.email)).toEqual(['Ben@Example.com']);
    });

    test('a network failure is thrown and the switch overlay is reset', async () => {
      mockFetch({ throws: new TypeError('offline') });
      const phases = listen('userswitch');
      const promise = verifyAndSwitchAccount('ana@example.com');
      const assertion = expect(promise).rejects.toThrow('Cannot reach the server');
      await vi.advanceTimersByTimeAsync(500);
      await assertion;
      phases.stop();
      expect(phases.handler.mock.calls.at(-1)[0].detail.phase).toBe('idle');
    });
  });
});
