// Tests for api/codes.js: the secret cheat-code calls (session id, redeem, status). fetch is faked.
import { fetchCodeStatus, getCodeSessionId, redeemCheatCode } from './codes.js';
import { API_BASE, getBrowserId } from './auth.js';
import { callOf, mockFetch } from '../test/fetchMock.js';

describe('getCodeSessionId', () => {
  test('uses the browser id when nobody is signed in', () => {
    expect(getCodeSessionId()).toBe(getBrowserId());
  });

  test('uses the user id when signed in (either id field)', () => {
    localStorage.setItem('g10.session', JSON.stringify({ token: 't', user: { id: 'u1' } }));
    expect(getCodeSessionId()).toBe('user:u1');
    localStorage.setItem('g10.session', JSON.stringify({ token: 't', user: { _id: 'u2' } }));
    expect(getCodeSessionId()).toBe('user:u2');
  });
});

describe('redeemCheatCode', () => {
  test('posts the code and session id, and returns the server answer with ok and status', async () => {
    const fetchFn = mockFetch({ body: { ok: true, theme: 'vice-mode', alreadyRedeemed: false } });
    const result = await redeemCheatCode('GTA', 'session-1');
    const { url, options, body } = callOf(fetchFn);
    expect(url).toBe(`${API_BASE}/api/codes/redeem`);
    expect(options.method).toBe('POST');
    expect(body).toEqual({ code: 'GTA', sessionId: 'session-1' });
    expect(result).toMatchObject({ ok: true, status: 200, theme: 'vice-mode' });
  });

  test('defaults to the current session id', async () => {
    const fetchFn = mockFetch({ body: { ok: true } });
    await redeemCheatCode('GTA');
    expect(callOf(fetchFn).body.sessionId).toBe(getBrowserId());
  });

  test('an invalid code is not ok, and a non-JSON answer still returns a result', async () => {
    mockFetch({ status: 400, body: { ok: false, error: 'Invalid code' } });
    expect(await redeemCheatCode('NOPE', 's')).toMatchObject({ ok: false, status: 400, error: 'Invalid code' });
    mockFetch({ status: 502, badJson: true });
    expect(await redeemCheatCode('NOPE', 's')).toEqual({ ok: false, status: 502 });
  });
});

describe('fetchCodeStatus', () => {
  test('reads the status for a session', async () => {
    const fetchFn = mockFetch({ body: { ok: true, viceModeUnlocked: true } });
    expect(await fetchCodeStatus('user:u 1')).toEqual({ ok: true, viceModeUnlocked: true });
    expect(callOf(fetchFn).url).toBe(`${API_BASE}/api/codes/status/user%3Au%201`);
  });

  test('without a session id it says locked and does not call the server', async () => {
    const fetchFn = mockFetch({ body: { ok: true } });
    expect(await fetchCodeStatus('')).toEqual({ ok: false, viceModeUnlocked: false });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  test('any failure counts as locked', async () => {
    mockFetch({ status: 500, body: {} });
    expect(await fetchCodeStatus('s')).toEqual({ ok: false, viceModeUnlocked: false });
    mockFetch({ throws: new TypeError('offline') });
    expect(await fetchCodeStatus('s')).toEqual({ ok: false, viceModeUnlocked: false });
    mockFetch({ body: null });
    expect(await fetchCodeStatus('s')).toEqual({ ok: false, viceModeUnlocked: false });
  });
});
