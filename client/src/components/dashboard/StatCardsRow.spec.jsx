// Tests for StatCardsRow: loading, the personal stats endpoint, the fallback count from /api/tasks, the error state, links and refresh.
// fetch and the dashboard API are mocked, so no server is needed.
import { render, screen, waitFor } from '@testing-library/react';
import StatCardsRow from './StatCardsRow';
import { fetchMyTaskStats } from '../../api/dashboard';

vi.mock('../../api/auth', () => ({ authHeaders: () => ({}) }));
vi.mock('../../api/dashboard', () => ({ fetchMyTaskStats: vi.fn() }));

// Fake the two REST calls StatCardsRow makes (/api/tasks and /api/projects).
function mockFetch({ tasks = [], projects = [], ok = true } = {}) {
  globalThis.fetch = vi.fn((url) =>
    Promise.resolve({
      ok,
      json: () =>
        Promise.resolve(
          String(url).includes('/api/tasks')
            ? { ok: true, data: { tasks } }
            : { ok: true, data: projects },
        ),
    }),
  );
}

const card = (name) => screen.getByRole('link', { name: new RegExp(name) });

describe('StatCardsRow', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  test('shows placeholders while loading', () => {
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
    fetchMyTaskStats.mockReturnValue(new Promise(() => {}));
    render(<StatCardsRow />);
    expect(card('Open your task list')).toHaveAccessibleName(/— open tasks/);
    expect(screen.getByText('Loading tasks...')).toBeInTheDocument();
  });

  test('uses the personal stats endpoint for the three task cards', async () => {
    mockFetch({ projects: [{ name: 'Kardex' }, { name: 'Other' }] });
    fetchMyTaskStats.mockResolvedValue({ total: 7, dueThisWeek: 2, overdue: 1, projectCount: 2 });
    render(<StatCardsRow />);
    await waitFor(() => expect(card('Open your task list')).toHaveAccessibleName(/7 open tasks/));
    expect(card('Open tasks due this week')).toHaveAccessibleName(/2 tasks/);
    expect(card('Open overdue tasks')).toHaveAccessibleName(/1 tasks/);
    expect(screen.getByText('Across 2 projects')).toBeInTheDocument();
    expect(screen.getByText('1 overdue')).toBeInTheDocument();
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
  });

  test('counts live projects and names the first one', async () => {
    mockFetch({ projects: [{ name: 'Kardex' }] });
    fetchMyTaskStats.mockResolvedValue({ total: 0, dueThisWeek: 0, overdue: 0, projectCount: 0 });
    render(<StatCardsRow />);
    await waitFor(() => expect(card('Open active projects')).toHaveAccessibleName(/1 projects/));
    expect(screen.getByText('Active: Kardex')).toBeInTheDocument();
    expect(screen.getByText('Nothing assigned to you yet')).toBeInTheDocument();
    expect(screen.getByText('All tasks on schedule')).toBeInTheDocument();
    expect(screen.getByText('All caught up')).toBeInTheDocument();
  });

  test('falls back to counting tasks itself when the stats endpoint fails', async () => {
    mockFetch({
      tasks: [
        { status: 'todo', dueDate: '2000-01-01' },
        { status: 'done', dueDate: '2000-01-01' },
        { status: 'todo' },
      ],
      projects: [{ name: 'A' }],
    });
    fetchMyTaskStats.mockRejectedValue(new Error('down'));
    render(<StatCardsRow />);
    // 2 open tasks, 1 of them overdue (done tasks never count).
    await waitFor(() => expect(card('Open your task list')).toHaveAccessibleName(/2 open tasks/));
    expect(card('Open overdue tasks')).toHaveAccessibleName(/1 tasks/);
    expect(screen.getByText('1 completed across 1 project')).toBeInTheDocument();
  });

  test('shows an error state when the API fails', async () => {
    mockFetch({ ok: false });
    fetchMyTaskStats.mockRejectedValue(new Error('down'));
    render(<StatCardsRow />);
    await waitFor(() => expect(screen.getByText('Unable to load projects')).toBeInTheDocument());
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
  });

  test('links to the filtered task pages', async () => {
    mockFetch();
    fetchMyTaskStats.mockResolvedValue({ total: 0, dueThisWeek: 0, overdue: 0, projectCount: 0 });
    render(<StatCardsRow />);
    await waitFor(() => expect(screen.getByText('No projects yet')).toBeInTheDocument());
    expect(card('Open your task list')).toHaveAttribute('href', '#tasksitems?mine=1');
    expect(card('Open tasks due this week')).toHaveAttribute('href', '#tasksdue?mine=1&due=soon');
    expect(card('Open overdue tasks')).toHaveAttribute('href', '#tasksdue?mine=1&due=overdue');
    expect(card('Open active projects')).toHaveAttribute('href', '#projects');
  });

  test('reloads when the session changes', async () => {
    mockFetch();
    fetchMyTaskStats.mockResolvedValue({ total: 1, dueThisWeek: 0, overdue: 0, projectCount: 1 });
    render(<StatCardsRow />);
    await waitFor(() => expect(fetchMyTaskStats).toHaveBeenCalled());
    const before = fetchMyTaskStats.mock.calls.length;
    window.dispatchEvent(new Event('sessionchange'));
    await waitFor(() => expect(fetchMyTaskStats.mock.calls.length).toBeGreaterThan(before));
  });
});
