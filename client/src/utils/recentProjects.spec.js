// Tests for utils/recentProjects.js: the local "last visited" map, recording a visit (storage,
// events, the recently-viewed log and the server call), and ordering the most recent projects.
import {
  MAX_SIDEBAR_PROJECTS,
  PROJECT_VISITS_KEY,
  getProjectVisitMap,
  recordProjectVisit,
  sortAndLimitRecentProjects,
} from './recentProjects.js';
import { getRecentViews } from './recentViews.js';
import { callOf, mockFetch } from '../test/fetchMock.js';

const REAL_ID = 'a'.repeat(24);

function listen(name) {
  const handler = vi.fn();
  window.addEventListener(name, handler);
  return { handler, stop: () => window.removeEventListener(name, handler) };
}

describe('getProjectVisitMap', () => {
  test('is empty when nothing is stored, or the stored value is wrong or corrupt', () => {
    expect(getProjectVisitMap()).toEqual({});
    localStorage.setItem(PROJECT_VISITS_KEY, '[1,2]');
    expect(getProjectVisitMap()).toEqual({});
    localStorage.setItem(PROJECT_VISITS_KEY, '{broken');
    expect(getProjectVisitMap()).toEqual({});
  });

  test('returns the stored map', () => {
    localStorage.setItem(PROJECT_VISITS_KEY, JSON.stringify({ p1: 123 }));
    expect(getProjectVisitMap()).toEqual({ p1: 123 });
  });
});

describe('recordProjectVisit', () => {
  beforeEach(() => {
    mockFetch({ body: { ok: true } });
  });

  test('ignores a missing project id', () => {
    recordProjectVisit('', 'Kardex');
    expect(localStorage.getItem('activeProjectId')).toBeNull();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('stores the active project and the visit time, and tells the app', () => {
    const active = listen('activeprojectchange');
    const visits = listen('projectvisitschange');
    recordProjectVisit('p1', 'Kardex');
    active.stop();
    visits.stop();
    expect(localStorage.getItem('activeProjectId')).toBe('p1');
    expect(localStorage.getItem('activeProjectName')).toBe('Kardex');
    expect(getProjectVisitMap().p1).toBeGreaterThan(0);
    expect(active.handler).toHaveBeenCalledTimes(1);
    expect(visits.handler).toHaveBeenCalledTimes(1);
  });

  test('adds the project to the recently-viewed log, unless asked not to', () => {
    recordProjectVisit('p1', 'Kardex');
    expect(getRecentViews().map((v) => v.title)).toEqual(['Kardex']);
    recordProjectVisit('p2', 'Hidden', { logView: false });
    expect(getRecentViews().map((v) => v.title)).toEqual(['Kardex']);
  });

  test('does not call the server for a project id that is not a real database id', () => {
    recordProjectVisit('demo-project', 'Demo');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('a real project id tells the server, and a successful answer refreshes the project list', async () => {
    const changed = listen('projectschange');
    recordProjectVisit(REAL_ID, 'Kardex');
    await vi.waitFor(() => expect(changed.handler).toHaveBeenCalled());
    changed.stop();
    const { url, options } = callOf(globalThis.fetch);
    expect(url).toMatch(new RegExp(`/api/projects/${REAL_ID}/visit$`));
    expect(options.method).toBe('POST');
  });

  test('a failing server call is ignored', async () => {
    mockFetch({ throws: new TypeError('offline') });
    expect(() => recordProjectVisit(REAL_ID, 'Kardex')).not.toThrow();
    await Promise.resolve();
  });
});

describe('sortAndLimitRecentProjects', () => {
  const projects = [
    { id: 'a', name: 'A', createdAt: '2026-01-01T00:00:00Z' },
    { id: 'b', name: 'B', createdAt: '2026-02-01T00:00:00Z' },
    { id: 'c', name: 'C', createdAt: '2026-01-15T00:00:00Z', lastVisitedAt: '2026-06-01T00:00:00Z' },
    { id: 'd', name: 'D', createdAt: '2026-01-10T00:00:00Z' },
  ];

  test('puts the most recently visited or created first and caps the list', () => {
    const result = sortAndLimitRecentProjects(projects, 3, {});
    expect(result.map((p) => p.id)).toEqual(['c', 'b', 'd']);
    expect(MAX_SIDEBAR_PROJECTS).toBe(3);
    expect(sortAndLimitRecentProjects(projects, undefined, {})).toHaveLength(3);
  });

  test('a local visit on this browser beats the server time', () => {
    const result = sortAndLimitRecentProjects(projects, 2, { a: Date.parse('2026-12-01') });
    expect(result[0].id).toBe('a');
  });

  test('reads the saved visit map when none is given', () => {
    localStorage.setItem(PROJECT_VISITS_KEY, JSON.stringify({ d: Date.parse('2026-12-01') }));
    expect(sortAndLimitRecentProjects(projects, 1)[0].id).toBe('d');
  });

  test('copes with missing or invalid dates and a non-list input', () => {
    expect(sortAndLimitRecentProjects([{ id: 'x', lastVisitedAt: 'garbage' }, { id: 'y' }], 5, {})).toHaveLength(2);
    expect(sortAndLimitRecentProjects(null)).toEqual([]);
    const original = [...projects];
    sortAndLimitRecentProjects(projects, 2, {});
    expect(projects).toEqual(original); // the input is not reordered
  });
});
