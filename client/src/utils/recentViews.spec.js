// Tests for utils/recentViews.js: the "recently viewed" log (ordering, de-duplication, 20-entry cap, per-account keys, change event).
// getSession is mocked so each test chooses which account is signed in.
import { recordView, getRecentViews } from './recentViews.js';
import { getSession } from '../api/auth';

vi.mock('../api/auth', () => ({ getSession: vi.fn() }));

describe('recentViews', () => {
  beforeEach(() => {
    getSession.mockReturnValue({ user: { email: 'ana@example.com' } });
  });

  test('starts empty', () => {
    expect(getRecentViews()).toEqual([]);
  });

  test('records a task view with its project info', () => {
    recordView({ type: 'task', id: 't1', title: 'Fix bug', subtitle: 'Kardex', projectId: 'p1' });
    expect(getRecentViews()[0]).toMatchObject({
      type: 'task', id: 't1', title: 'Fix bug', subtitle: 'Kardex', projectId: 'p1',
    });
  });

  test('defaults a missing subtitle and projectId to null', () => {
    recordView({ type: 'project', id: 'p1', title: 'Kardex' });
    expect(getRecentViews()[0].subtitle).toBeNull();
    expect(getRecentViews()[0].projectId).toBeNull();
  });

  test('ignores a view missing type, id or title', () => {
    recordView({ id: 'x', title: 'No type' });
    recordView({ type: 'task', title: 'No id' });
    recordView({ type: 'task', id: 'x' });
    expect(getRecentViews()).toEqual([]);
  });

  test('puts the newest view first', () => {
    recordView({ type: 'task', id: 'a', title: 'A' });
    recordView({ type: 'task', id: 'b', title: 'B' });
    expect(getRecentViews().map((v) => v.id)).toEqual(['b', 'a']);
  });

  test('re-viewing moves the entry to the front without duplicating it', () => {
    recordView({ type: 'task', id: 'a', title: 'A' });
    recordView({ type: 'task', id: 'b', title: 'B' });
    recordView({ type: 'task', id: 'a', title: 'A' });
    expect(getRecentViews().map((v) => v.id)).toEqual(['a', 'b']);
  });

  test('a task and a project with the same id are kept separate', () => {
    recordView({ type: 'task', id: '1', title: 'T' });
    recordView({ type: 'project', id: '1', title: 'P' });
    expect(getRecentViews()).toHaveLength(2);
  });

  test('keeps at most 20 entries', () => {
    for (let i = 0; i < 25; i += 1) recordView({ type: 'task', id: String(i), title: `T${i}` });
    expect(getRecentViews(100)).toHaveLength(20);
    expect(getRecentViews(100)[0].id).toBe('24');
  });

  test('getRecentViews respects the limit (default 4)', () => {
    for (let i = 0; i < 6; i += 1) recordView({ type: 'task', id: String(i), title: `T${i}` });
    expect(getRecentViews()).toHaveLength(4);
    expect(getRecentViews(2)).toHaveLength(2);
  });

  test('each account has its own log', () => {
    recordView({ type: 'task', id: 'a', title: 'A' });
    getSession.mockReturnValue({ user: { email: 'ben@example.com' } });
    expect(getRecentViews()).toEqual([]);
  });

  test('signed-out visitors share a "guest" log', () => {
    getSession.mockReturnValue(null);
    recordView({ type: 'task', id: 'a', title: 'A' });
    expect(localStorage.getItem('cm6311_recent_views:guest')).not.toBeNull();
  });

  test('dispatches recentviewschange so the dashboard refreshes', () => {
    const listener = vi.fn();
    window.addEventListener('recentviewschange', listener);
    recordView({ type: 'task', id: 'a', title: 'A' });
    window.removeEventListener('recentviewschange', listener);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('corrupt stored data reads as an empty list', () => {
    localStorage.setItem('cm6311_recent_views:ana@example.com', '{broken');
    expect(getRecentViews()).toEqual([]);
  });
});
