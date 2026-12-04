// Tests for api/projects.js: the shared request helper (headers, JSON envelope, error messages)
// and the onboarding / GitHub import calls. fetch is faked.
import { api, fetchGithubRepos, fetchOnboardingStatus, importGithubRepo } from './projects.js';
import { API_BASE } from './auth.js';
import { callOf, mockFetch } from '../test/fetchMock.js';

describe('api()', () => {
  test('calls /api/projects with the auth headers and returns the data', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: [{ id: 'p1' }] } });
    expect(await api()).toEqual([{ id: 'p1' }]);
    const { url, options } = callOf(fetchFn);
    expect(url).toBe(`${API_BASE}/api/projects`);
    expect(options.headers['Content-Type']).toBe('application/json');
    expect(options.headers['X-Browser-Id']).toBeTruthy();
  });

  test('adds the path and lets the caller choose the method and body', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: { id: 'p1' } } });
    await api('/p1', { method: 'PATCH', body: JSON.stringify({ name: 'New' }) });
    const { url, options } = callOf(fetchFn);
    expect(url).toBe(`${API_BASE}/api/projects/p1`);
    expect(options.method).toBe('PATCH');
  });

  test('a signed-in request carries the bearer token', async () => {
    localStorage.setItem('g10.session', JSON.stringify({ token: 'tok', user: { email: 'a@x.com' } }));
    const fetchFn = mockFetch({ body: { ok: true, data: [] } });
    await api();
    expect(callOf(fetchFn).options.headers.Authorization).toBe('Bearer tok');
  });

  test('the server message is used when the request fails', async () => {
    mockFetch({ status: 403, body: { ok: false, error: 'No permission' } });
    await expect(api()).rejects.toThrow('No permission');
  });

  test('an { ok: false } answer is an error even with a 200 status', async () => {
    mockFetch({ body: { ok: false } });
    await expect(api()).rejects.toThrow('The request failed.');
  });

  test('network failures and bad JSON give clear messages', async () => {
    mockFetch({ throws: new TypeError('offline') });
    await expect(api()).rejects.toThrow('Could not reach the server. Is it running?');
    mockFetch({ badJson: true });
    await expect(api()).rejects.toThrow('The server returned an unexpected response.');
  });

  test('an aborted request is passed on unchanged', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    mockFetch({ throws: abort });
    await expect(api()).rejects.toBe(abort);
  });
});

describe('helpers', () => {
  test('fetchOnboardingStatus and fetchGithubRepos call their routes with the abort signal', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: { needsSetup: true } } });
    const controller = new AbortController();
    await fetchOnboardingStatus({ signal: controller.signal });
    await fetchGithubRepos({ signal: controller.signal });
    expect(callOf(fetchFn, 0).url).toBe(`${API_BASE}/api/projects/onboarding`);
    expect(callOf(fetchFn, 1).url).toBe(`${API_BASE}/api/projects/github/repos`);
    expect(callOf(fetchFn, 0).options.signal).toBe(controller.signal);
  });

  test('importGithubRepo posts the payload as JSON', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: { id: 'p9' } } });
    await importGithubRepo({ repo: 'owner/name' });
    const { url, options, body } = callOf(fetchFn);
    expect(url).toBe(`${API_BASE}/api/projects/import-github`);
    expect(options.method).toBe('POST');
    expect(body).toEqual({ repo: 'owner/name' });
  });
});
