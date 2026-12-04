// Tests for api/membersApi.js: the members calls (list, invite, change role, remove, profile,
// tasks). fetch is faked.
import {
  changeMemberRole,
  inviteMember,
  loadMemberProfile,
  loadMembers,
  loadMemberTasks,
  removeMember,
} from './membersApi.js';
import { API_BASE } from './auth.js';
import { callOf, mockFetch } from '../test/fetchMock.js';

const ok = (extra = {}) => ({ body: { ok: true, data: [], ...extra } });

describe('requests', () => {
  test('a project id is required', async () => {
    await expect(loadMembers('')).rejects.toThrow('A project ID is required.');
    await expect(loadMembers(undefined)).rejects.toThrow('A project ID is required.');
  });

  test('loadMembers asks for the project members without caching', async () => {
    const fetchFn = mockFetch(ok());
    const controller = new AbortController();
    const result = await loadMembers('p 1', controller.signal);
    const { url, options } = callOf(fetchFn);
    expect(url).toBe(`${API_BASE}/api/projects/p%201/members`);
    expect(options.cache).toBe('no-store');
    expect(options.signal).toBe(controller.signal);
    expect(options.body).toBeUndefined();
    expect(options.headers['Content-Type']).toBeUndefined(); // nothing to send, so no body header
    expect(result.ok).toBe(true);
  });

  test('inviteMember posts the invitation as JSON', async () => {
    const fetchFn = mockFetch(ok());
    await inviteMember('p1', { email: 'ben@example.com', role: 'observer' });
    const { url, options, body } = callOf(fetchFn);
    expect(url).toBe(`${API_BASE}/api/projects/p1/members/invite`);
    expect(options.method).toBe('POST');
    expect(options.headers['Content-Type']).toBe('application/json');
    expect(body).toEqual({ email: 'ben@example.com', role: 'observer' });
  });

  test('changeMemberRole, removeMember, profile and tasks use the member id in the path', async () => {
    const fetchFn = mockFetch(ok());
    await changeMemberRole('p1', 'ben@example.com', 'tester');
    await removeMember('p1', 'ben@example.com');
    await loadMemberProfile('p1', 'ben@example.com');
    await loadMemberTasks('p1', 'ben@example.com');
    expect(callOf(fetchFn, 0).url).toBe(`${API_BASE}/api/projects/p1/members/ben%40example.com`);
    expect(callOf(fetchFn, 0).options.method).toBe('PATCH');
    expect(callOf(fetchFn, 0).body).toEqual({ role: 'tester' });
    expect(callOf(fetchFn, 1).options.method).toBe('DELETE');
    expect(callOf(fetchFn, 2).url).toBe(`${API_BASE}/api/projects/p1/members/ben%40example.com`);
    expect(callOf(fetchFn, 3).url).toBe(`${API_BASE}/api/projects/p1/members/ben%40example.com/tasks`);
  });
});

describe('answers', () => {
  test('a 204 answer returns null', async () => {
    mockFetch({ status: 204 });
    expect(await removeMember('p1', 'x')).toBeNull();
  });

  test('the server message, or a default, is used when the request fails', async () => {
    mockFetch({ status: 403, body: { ok: false, error: 'No permission' } });
    await expect(loadMembers('p1')).rejects.toThrow('No permission');
    mockFetch({ body: { ok: false } });
    await expect(loadMembers('p1')).rejects.toThrow('The membership request failed.');
  });

  test('network failures and bad JSON give clear messages; aborts pass through', async () => {
    mockFetch({ throws: new TypeError('offline') });
    await expect(loadMembers('p1')).rejects.toThrow('Cannot reach the server. Check that the backend is running.');
    mockFetch({ badJson: true });
    await expect(loadMembers('p1')).rejects.toThrow('The server returned an unexpected response.');
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    mockFetch({ throws: abort });
    await expect(loadMembers('p1')).rejects.toBe(abort);
    mockFetch({ badJson: true });
    // a JSON read that is aborted is also passed through
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => { throw abort; } }));
    await expect(loadMembers('p1')).rejects.toBe(abort);
  });
});
