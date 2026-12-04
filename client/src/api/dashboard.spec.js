// Tests for api/dashboard.js: dashboard stats, activity, mentions, invitations and notifications.
// fetch is faked, so no server is needed.
import {
  acceptInvitation,
  cancelSentInvitation,
  declineInvitation,
  fetchMentions,
  fetchMyInvitations,
  fetchMySentInvitations,
  fetchMyTaskStats,
  fetchNotifications,
  fetchRecentActivity,
  markNotificationsSeen,
} from './dashboard.js';
import { API_BASE } from './auth.js';
import { callOf, mockFetch } from '../test/fetchMock.js';

const okData = (data) => ({ body: { ok: true, data } });

describe('simple dashboard calls', () => {
  test.each([
    ['fetchMyTaskStats', () => fetchMyTaskStats(), '/api/dashboard/my-tasks', 'GET'],
    ['fetchMyInvitations', () => fetchMyInvitations(), '/api/dashboard/my-invitations', 'GET'],
    ['fetchMySentInvitations', () => fetchMySentInvitations(), '/api/dashboard/my-sent-invitations', 'GET'],
    ['fetchNotifications', () => fetchNotifications(), '/api/dashboard/notifications', 'GET'],
    ['markNotificationsSeen', () => markNotificationsSeen(), '/api/dashboard/notifications/seen', 'POST'],
  ])('%s calls %s', async (_name, call, path, method) => {
    const fetchFn = mockFetch(okData({ x: 1 }));
    expect(await call()).toEqual({ x: 1 });
    expect(callOf(fetchFn).url).toBe(`${API_BASE}${path}`);
    expect(callOf(fetchFn).options.method ?? 'GET').toBe(method);
  });

  test('fetchMentions passes the limit (default 30)', async () => {
    const fetchFn = mockFetch(okData([]));
    await fetchMentions();
    await fetchMentions(5);
    expect(callOf(fetchFn, 0).url).toBe(`${API_BASE}/api/dashboard/mentions?limit=30`);
    expect(callOf(fetchFn, 1).url).toBe(`${API_BASE}/api/dashboard/mentions?limit=5`);
  });

  test('accepting and declining encode the project id', async () => {
    const fetchFn = mockFetch(okData({}));
    await acceptInvitation('p 1');
    await declineInvitation('p/2');
    expect(callOf(fetchFn, 0).url).toBe(`${API_BASE}/api/dashboard/my-invitations/p%201/accept`);
    expect(callOf(fetchFn, 0).options.method).toBe('POST');
    expect(callOf(fetchFn, 1).url).toBe(`${API_BASE}/api/dashboard/my-invitations/p%2F2/decline`);
  });
});

describe('fetchRecentActivity', () => {
  test('asks for the limit and the project, and attaches the viewer role to the list', async () => {
    const fetchFn = mockFetch({
      body: { ok: true, data: [{ id: 'a' }], viewerRole: 'observer', viewerActivityKinds: ['membership'] },
    });
    const data = await fetchRecentActivity(50, 'p1');
    expect(callOf(fetchFn).url).toBe(`${API_BASE}/api/dashboard/activity?limit=50&projectId=p1`);
    expect([...data]).toEqual([{ id: 'a' }]);
    expect(data.viewerRole).toBe('observer');
    expect(data.viewerActivityKinds).toEqual(['membership']);
  });

  test('defaults to 30 entries for all projects, with no role', async () => {
    const fetchFn = mockFetch({ body: { ok: true, data: [] } });
    const data = await fetchRecentActivity();
    expect(callOf(fetchFn).url).toBe(`${API_BASE}/api/dashboard/activity?limit=30`);
    expect(data.viewerRole).toBeNull();
    expect(data.viewerActivityKinds).toBeNull();
  });

  test('a non-list answer becomes an empty list', async () => {
    mockFetch({ body: { ok: true, data: null } });
    expect([...(await fetchRecentActivity())]).toEqual([]);
  });
});

describe('cancelSentInvitation', () => {
  test('deletes the pending invite by project and email', async () => {
    const fetchFn = mockFetch(okData({ cancelled: true }));
    expect(await cancelSentInvitation('p1', 'ben+x@example.com')).toEqual({ cancelled: true });
    const { url, options } = callOf(fetchFn);
    expect(url).toBe(`${API_BASE}/api/projects/p1/members/invites/ben%2Bx%40example.com`);
    expect(options.method).toBe('DELETE');
  });

  test('reports the server message, network failures and bad answers', async () => {
    mockFetch({ status: 403, body: { ok: false, error: 'Only the owner can cancel' } });
    await expect(cancelSentInvitation('p1', 'a@x.com')).rejects.toThrow('Only the owner can cancel');
    mockFetch({ throws: new TypeError('offline') });
    await expect(cancelSentInvitation('p1', 'a@x.com')).rejects.toThrow('Could not reach the server. Is it running?');
    mockFetch({ badJson: true });
    await expect(cancelSentInvitation('p1', 'a@x.com')).rejects.toThrow('The server returned an unexpected response.');
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    mockFetch({ throws: abort });
    await expect(cancelSentInvitation('p1', 'a@x.com')).rejects.toBe(abort);
  });
});

describe('error handling shared by the calls', () => {
  test('server message, default message, network failure, bad JSON and abort', async () => {
    mockFetch({ status: 500, body: { ok: false, error: 'Boom' } });
    await expect(fetchMyTaskStats()).rejects.toThrow('Boom');
    mockFetch({ body: { ok: false } });
    await expect(fetchMyTaskStats()).rejects.toThrow('The request failed.');
    mockFetch({ throws: new TypeError('offline') });
    await expect(fetchMyTaskStats()).rejects.toThrow('Could not reach the server. Is it running?');
    mockFetch({ badJson: true });
    await expect(fetchMyTaskStats()).rejects.toThrow('The server returned an unexpected response.');
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    mockFetch({ throws: abort });
    await expect(fetchMyTaskStats()).rejects.toBe(abort);
  });
});
