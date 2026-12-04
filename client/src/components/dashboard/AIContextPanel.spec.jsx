// Tests for AIContextPanel: counting tasks with a logged prompt, the two most recent, empty and error states, and links.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AIContextPanel from './AIContextPanel';
import { openTaskOnBoard } from '../../utils/taskLinks';

vi.mock('../../api/auth', () => ({
  authHeaders: () => ({}),
  getSession: () => ({ user: { email: 'ana@example.com' } }),
}));
vi.mock('../../utils/taskLinks', () => ({ openTaskOnBoard: vi.fn() }));

const task = (over) => ({
  id: 't', title: 'Task', status: 'todo', assigneeUserId: 'ana@example.com',
  projectId: 'p1', projectName: 'Kardex', context: '', contextUpdatedAt: null, ...over,
});
const logged = (over) => task({ context: 'Used Claude to draft the tests', contextUpdatedAt: new Date().toISOString(), ...over });

function mockTasks(tasks, ok = true) {
  globalThis.fetch = vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ ok, data: { tasks } }) }));
}

describe('AIContextPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  test('shows a loading state first', () => {
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
    render(<AIContextPanel />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Loading…');
  });

  test('counts tasks with a logged prompt out of my active tasks', async () => {
    mockTasks([logged({ id: 'a' }), task({ id: 'b' }), task({ id: 'c' })]);
    render(<AIContextPanel />);
    expect(await screen.findByText('of 3 tasks have a prompt logged')).toBeInTheDocument();
  });

  test('ignores done tasks and other people\'s tasks', async () => {
    mockTasks([
      logged({ id: 'a' }),
      logged({ id: 'b', status: 'done' }),
      logged({ id: 'c', assigneeUserId: 'ben@example.com' }),
    ]);
    render(<AIContextPanel />);
    expect(await screen.findByText('of 1 tasks have a prompt logged')).toBeInTheDocument();
  });

  test('an untouched briefing template does not count as logged', async () => {
    mockTasks([task({ id: 'a', context: '## Prompt\n\n## Outcome\n' })]);
    render(<AIContextPanel />);
    expect(await screen.findByText('Nothing logged yet.')).toBeInTheDocument();
  });

  test('lists the two most recent logged tasks, newest first', async () => {
    mockTasks([
      logged({ id: 'old', title: 'Oldest', contextUpdatedAt: '2026-01-01T00:00:00Z' }),
      logged({ id: 'new', title: 'Newest', contextUpdatedAt: '2026-03-01T00:00:00Z' }),
      logged({ id: 'mid', title: 'Middle', contextUpdatedAt: '2026-02-01T00:00:00Z' }),
    ]);
    render(<AIContextPanel />);
    await screen.findByText('Newest');
    const links = screen.getAllByRole('link', { name: /opens that task/ });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveTextContent('Newest');
    expect(links[1]).toHaveTextContent('Middle');
    expect(screen.queryByText('Oldest')).not.toBeInTheDocument();
  });

  test('a single logged task shows a placeholder for the second row', async () => {
    mockTasks([logged({ title: 'Only one' })]);
    render(<AIContextPanel />);
    expect(await screen.findByText('Nothing else logged yet')).toBeInTheDocument();
  });

  test('shows a message when nothing is assigned', async () => {
    mockTasks([]);
    render(<AIContextPanel />);
    expect(await screen.findByText('No active tasks assigned to you yet.')).toBeInTheDocument();
  });

  test('shows an error with a working "Try again"', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error('down')));
    render(<AIContextPanel />);
    expect(await screen.findByText(/Couldn't load tasks\./)).toBeInTheDocument();
    mockTasks([logged()]);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('of 1 tasks have a prompt logged')).toBeInTheDocument();
  });

  test('clicking a recent task opens it on the board', async () => {
    mockTasks([logged({ id: 't9', title: 'Prompted', projectId: 'p4', projectName: 'Kardex' })]);
    render(<AIContextPanel />);
    await userEvent.click(await screen.findByRole('link', { name: /Prompted/ }));
    expect(openTaskOnBoard).toHaveBeenCalledWith({ id: 't9', projectId: 'p4', projectName: 'Kardex' });
  });

  test('"View all" calls onViewAllClick', async () => {
    mockTasks([]);
    const onViewAllClick = vi.fn((e) => e.preventDefault());
    render(<AIContextPanel onViewAllClick={onViewAllClick} />);
    await userEvent.click(screen.getByRole('link', { name: 'View all tasks with an AI prompt logged' }));
    expect(onViewAllClick).toHaveBeenCalledTimes(1);
  });
});
