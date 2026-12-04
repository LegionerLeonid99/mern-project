// Tests for api/profile.js: profile, email, password and email-preference calls. fetch is faked.
import {
  changeEmail,
  changePassword,
  getEmailPreferences,
  getProfile,
  importGithubProfile,
  saveEmailPreferences,
  saveProfile,
  sendTestEmail,
} from './profile.js';
import { API_BASE } from './auth.js';
import { callOf, mockFetch } from '../test/fetchMock.js';

const ok = (data = {}) => ({ body: { ok: true, data } });

describe('profile calls', () => {
  test.each([
    ['getProfile', () => getProfile(), '', 'GET'],
    ['importGithubProfile', () => importGithubProfile(), '/import-github', 'POST'],
    ['getEmailPreferences', () => getEmailPreferences(), '/email-preferences', 'GET'],
    ['sendTestEmail', () => sendTestEmail(), '/email-preferences/test', 'POST'],
  ])('%s uses %s with %s', async (_name, call, path, method) => {
    const fetchFn = mockFetch(ok({ done: true }));
    expect(await call()).toEqual({ done: true });
    const { url, options } = callOf(fetchFn);
    expect(url).toBe(`${API_BASE}/api/profile${path}`);
    expect(options.method).toBe(method);
    expect(options.cache).toBe('no-store');
    expect(options.headers['Content-Type']).toBe('application/json');
  });

  test('saveProfile sends the updates as JSON', async () => {
    const fetchFn = mockFetch(ok());
    await saveProfile({ name: 'Ana', bio: 'Hi' });
    expect(callOf(fetchFn).options.method).toBe('PATCH');
    expect(callOf(fetchFn).body).toEqual({ name: 'Ana', bio: 'Hi' });
  });

  test('changeEmail sends the new email and the current password', async () => {
    const fetchFn = mockFetch(ok());
    await changeEmail({ newEmail: 'new@example.com', currentPassword: 'Password1!' });
    expect(callOf(fetchFn).url).toBe(`${API_BASE}/api/profile/email`);
    expect(callOf(fetchFn).body).toEqual({ newEmail: 'new@example.com', currentPassword: 'Password1!' });
  });

  test('changePassword sends all three passwords', async () => {
    const fetchFn = mockFetch(ok());
    await changePassword('old', 'new', 'new');
    expect(callOf(fetchFn).url).toBe(`${API_BASE}/api/profile/password`);
    expect(callOf(fetchFn).body).toEqual({ currentPassword: 'old', newPassword: 'new', confirmPassword: 'new' });
  });

  test('saveEmailPreferences patches the preferences', async () => {
    const fetchFn = mockFetch(ok());
    await saveEmailPreferences({ mentions: false });
    expect(callOf(fetchFn).options.method).toBe('PATCH');
    expect(callOf(fetchFn).body).toEqual({ mentions: false });
  });

  test('getEmailPreferences passes an abort signal when given one', async () => {
    const fetchFn = mockFetch(ok());
    const controller = new AbortController();
    await getEmailPreferences(controller.signal);
    expect(callOf(fetchFn).options.signal).toBe(controller.signal);
  });

  test('a failed request uses the server message, or a default', async () => {
    mockFetch({ status: 400, body: { ok: false, error: 'Current password is wrong' } });
    await expect(changePassword('a', 'b', 'b')).rejects.toThrow('Current password is wrong');
    mockFetch({ status: 500, body: null });
    await expect(getProfile()).rejects.toThrow('Unable to access your profile.');
    mockFetch({ body: { ok: false } });
    await expect(getProfile()).rejects.toThrow('Unable to access your profile.');
  });
});
