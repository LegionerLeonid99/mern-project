// Tests for UpcomingCard: which tasks are listed and in what order, the 3-row cap, empty and error states, and opening a task.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UpcomingCard from './UpcomingCard';
import { openTaskOnBoard } from '../../utils/taskLinks';

vi.mock('../../api/auth', () => ({
  authHeaders: () => ({}),
  getSession: () => ({ user: { email: 'ana@example.com' } }),
}));
vi.mock('../../utils/taskLinks', () => ({ openTaskOnBoard: vi.fn() }));

const iso = (offsetDays) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const task = (over) => ({
  id: 't', title: 'Task', status: 'todo', assigneeUserId: 'ana@example.com',
  dueDate: iso(2), projectId: 'p1', projectName: 'Kardex', ...over,
});

function mockTasks(tasks, ok = true) {
  globalThis.fetch = vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ ok, data: { tasks } }) }));
}

describe('UpcomingCard', () => {
  beforeEach(() => vi.clearAllMocks());

  test('shows a loading message first', () => {
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
    render(<UpcomingCard />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your deadlines…');
  });

  test('lists only my open, dated tasks, earliest first', async () => {
    mockTasks([
      task({ id: 'late', title: 'Later', dueDate: iso(5) }),
      task({ id: 'soon', title: 'Sooner', dueDate: iso(1) }),
      task({ id: 'done', title: 'Finished', status: 'done' }),
      task({ id: 'other', title: 'Not mine', assigneeUserId: 'ben@example.com' }),
      task({ id: 'nodate', title: 'No date', dueDate: '' }),
    ]);
    render(<UpcomingCard />);
    await screen.findByText('Sooner');
    const titles = screen.getAllByText(/^(Sooner|Later)$/).map((el) => el.textContent);
    expect(titles).toEqual(['Sooner', 'Later']);
    expect(screen.queryByText('Finished')).not.toBeInTheDocument();
    expect(screen.queryByText('Not mine')).not.toBeInTheDocument();
    expect(screen.queryByText('No date')).not.toBeInTheDocument();
    expect(screen.getByText('Your next 2 deadlines')).toBeInTheDocument();
  });

  test('uses the singular for one deadline', async () => {
    mockTasks([task({ title: 'Only one' })]);
    render(<UpcomingCard />);
    expect(await screen.findByText('Your next 1 deadline')).toBeInTheDocument();
  });

  test('shows at most three deadlines', async () => {
    mockTasks([1, 2, 3, 4, 5].map((n) => task({ id: `t${n}`, title: `Task ${n}`, dueDate: iso(n) })));
    render(<UpcomingCard />);
    await screen.findByText('Task 1');
    expect(screen.getAllByRole('link')).toHaveLength(3);
    expect(screen.queryByText('Task 4')).not.toBeInTheDocument();
  });

  test('shows the empty state when nothing is due', async () => {
    mockTasks([]);
    render(<UpcomingCard />);
    expect(await screen.findByText('Nothing on the horizon')).toBeInTheDocument();
    expect(screen.getByText("You're all caught up")).toBeInTheDocument();
  });

  test('shows an error with a working "Try again"', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error('down')));
    render(<UpcomingCard />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your deadlines.");
    mockTasks([task({ title: 'Recovered' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Recovered')).toBeInTheDocument();
  });

  test('treats an { ok: false } response as an error', async () => {
    mockTasks([], false);
    render(<UpcomingCard />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  test('clicking a deadline opens that task on the board', async () => {
    mockTasks([task({ id: 't7', title: 'Fix login', projectId: 'p9', projectName: 'Kardex' })]);
    render(<UpcomingCard />);
    await userEvent.click(await screen.findByRole('link', { name: /Fix login/ }));
    expect(openTaskOnBoard).toHaveBeenCalledWith({ id: 't7', projectId: 'p9', projectName: 'Kardex' });
  });

  test('"View all" calls onViewAllClick', async () => {
    mockTasks([]);
    const onViewAllClick = vi.fn();
    render(<UpcomingCard onViewAllClick={onViewAllClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'View all upcoming deadlines' }));
    expect(onViewAllClick).toHaveBeenCalledTimes(1);
  });

  test('reloads when tasks change', async () => {
    mockTasks([]);
    render(<UpcomingCard />);
    await screen.findByText('Nothing on the horizon');
    mockTasks([task({ title: 'Brand new' })]);
    window.dispatchEvent(new Event('taskschange'));
    await waitFor(() => expect(screen.getByText('Brand new')).toBeInTheDocument());
  });
});
