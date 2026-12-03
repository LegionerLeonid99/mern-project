// Tests for ProjectProgressCard: percent done, the 3 most recently visited projects, the empty state, visit recording and the offline fallback.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProjectProgressCard from './ProjectProgressCard';
import { recordProjectVisit } from '../../utils/recentProjects';

vi.mock('../../api/auth', () => ({ authHeaders: () => ({}) }));
vi.mock('../../utils/recentProjects', async (importOriginal) => ({
  ...(await importOriginal()),
  recordProjectVisit: vi.fn(),
}));

const project = (over) => ({
  id: 'p1', name: 'Kardex', stats: { total: 10, onTrack: 3, overdue: 2 },
  lastVisitedAt: '2026-12-01T00:00:00Z', ...over,
});

function mockProjects(data, ok = true) {
  globalThis.fetch = vi.fn(() =>
    Promise.resolve({ ok, json: () => Promise.resolve({ ok, data }) }),
  );
}

describe('ProjectProgressCard', () => {
  beforeEach(() => vi.clearAllMocks());

  test('has an accessible section and a link to all projects', () => {
    mockProjects([project()]);
    render(<ProjectProgressCard />);
    expect(screen.getByRole('region', { name: 'Project progress' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See all project progress' })).toHaveAttribute('href', '#projects');
  });

  test('computes percent done from the project stats', async () => {
    mockProjects([project()]); // 10 total - 3 on track - 2 overdue = 5 done -> 50%
    render(<ProjectProgressCard />);
    expect(await screen.findByRole('link', { name: 'Open Kardex, 50 percent done' })).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
  });

  test('a project with no tasks is 0%', async () => {
    mockProjects([project({ stats: { total: 0 } })]);
    render(<ProjectProgressCard />);
    expect(await screen.findByRole('link', { name: /0 percent done/ })).toBeInTheDocument();
  });

  test('shows at most the three most recently visited projects', async () => {
    mockProjects([
      project({ id: 'a', name: 'Alpha', lastVisitedAt: '2026-01-01T00:00:00Z' }),
      project({ id: 'b', name: 'Bravo', lastVisitedAt: '2026-04-01T00:00:00Z' }),
      project({ id: 'c', name: 'Charlie', lastVisitedAt: '2026-03-01T00:00:00Z' }),
      project({ id: 'd', name: 'Delta', lastVisitedAt: '2026-02-01T00:00:00Z' }),
    ]);
    render(<ProjectProgressCard />);
    await screen.findByText('Bravo');
    expect(screen.getAllByRole('link', { name: /percent done/ })).toHaveLength(3);
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
  });

  test('shows the empty state when the account has no projects', async () => {
    mockProjects([]);
    render(<ProjectProgressCard />);
    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create your first project/ })).toBeInTheDocument();
  });

  test('clicking a project records the visit', async () => {
    mockProjects([project({ id: 'p7', name: 'Seven' })]);
    render(<ProjectProgressCard />);
    await userEvent.click(await screen.findByRole('link', { name: /Open Seven/ }));
    expect(recordProjectVisit).toHaveBeenCalledWith('p7', 'Seven');
  });

  test('keeps the placeholder projects when the server is offline', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error('offline')));
    render(<ProjectProgressCard />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    expect(screen.getAllByRole('link', { name: /percent done/ }).length).toBeGreaterThan(0);
  });

  test('refetches when the session changes', async () => {
    mockProjects([project({ name: 'First' })]);
    render(<ProjectProgressCard />);
    await screen.findByText('First');
    mockProjects([project({ name: 'Second' })]);
    window.dispatchEvent(new Event('sessionchange'));
    expect(await screen.findByText('Second')).toBeInTheDocument();
  });
});
