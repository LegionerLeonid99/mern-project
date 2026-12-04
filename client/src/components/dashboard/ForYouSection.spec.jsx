// Tests for ForYouSection: the three tabs (Assigned to me, Mentions, Recently viewed), New pills and badges, empty/error states, account switching and keyboard navigation.
// Network calls and navigation are mocked; the alert and recent-views helpers are real so their localStorage behaviour is exercised too.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ForYouSection from './ForYouSection';
import { fetchMentions } from '../../api/dashboard';
import { openTaskOnBoard } from '../../utils/taskLinks';
import { seedAssignedTaskBaseline } from '../../utils/assignedTaskAlerts';
import { seedMentionOpenedBaseline } from '../../utils/mentionAlerts';
import { recordView } from '../../utils/recentViews';

const EMAIL = 'ana@example.com';

vi.mock('../../api/auth', () => ({
  authHeaders: () => ({}),
  getSession: () => ({ user: { email: 'ana@example.com', name: 'Ana Smith' } }),
}));
vi.mock('../../api/dashboard', () => ({ fetchMentions: vi.fn() }));
vi.mock('../../utils/taskLinks', () => ({ openTaskOnBoard: vi.fn() }));

const task = (over) => ({
  id: 't', title: 'Task', status: 'todo', assigneeUserId: EMAIL, projectId: 'p1',
  projectName: 'Kardex', dueDate: '', updatedAt: '2026-12-01T00:00:00Z', ...over,
});
const mention = (over) => ({
  id: 'm', authorName: 'Ben Jones', taskTitle: 'Review', taskId: 't1', projectId: 'p1',
  projectName: 'Kardex', createdAt: new Date().toISOString(), ...over,
});

function mockTasks(tasks, ok = true) {
  globalThis.fetch = vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ ok, data: { tasks } }) }));
}
const tab = (name) => screen.getByRole('tab', { name: new RegExp(name) });

describe('ForYouSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMentions.mockResolvedValue([]);
    mockTasks([]);
  });

  test('has three tabs and starts on "Assigned to me"', () => {
    render(<ForYouSection />);
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(tab('Assigned to me')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Mentions')).toHaveAttribute('aria-selected', 'false');
  });

  test('shows a loading row first', () => {
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
    render(<ForYouSection />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your tasks…');
  });

  describe('Assigned to me', () => {
    test('lists only my open tasks', async () => {
      mockTasks([
        task({ id: 'a', title: 'Mine' }),
        task({ id: 'b', title: 'Finished', status: 'done' }),
        task({ id: 'c', title: 'Theirs', assigneeUserId: 'ben@example.com' }),
      ]);
      render(<ForYouSection />);
      expect(await screen.findByText('Mine')).toBeInTheDocument();
      expect(screen.queryByText('Finished')).not.toBeInTheDocument();
      expect(screen.queryByText('Theirs')).not.toBeInTheDocument();
    });

    test('puts the most recently updated first and caps at four rows', async () => {
      mockTasks(
        [1, 2, 3, 4, 5].map((n) => task({ id: `t${n}`, title: `Task ${n}`, updatedAt: `2026-12-0${n}T00:00:00Z` })),
      );
      render(<ForYouSection />);
      await screen.findByText('Task 5');
      const titles = screen.getAllByText(/^Task \d$/).map((el) => el.textContent);
      expect(titles).toEqual(['Task 5', 'Task 4', 'Task 3', 'Task 2']);
    });

    test('shows the due status for each task', async () => {
      mockTasks([task({ title: 'No date', dueDate: '' })]);
      render(<ForYouSection />);
      expect(await screen.findByText(/no due date/)).toBeInTheDocument();
    });

    test('flags an overdue task', async () => {
      mockTasks([task({ title: 'Late', dueDate: '2000-01-01' })]);
      render(<ForYouSection />);
      expect(await screen.findByText(/^due \d+ days ago$/)).toBeInTheDocument();
    });

    test('does not mark existing tasks as New on a first visit', async () => {
      mockTasks([task({ id: 'a', title: 'Existing' })]);
      render(<ForYouSection />);
      await screen.findByText('Existing');
      expect(screen.queryByText('New')).not.toBeInTheDocument();
    });

    test('marks a task assigned after the baseline as New, with a tab badge', async () => {
      seedAssignedTaskBaseline(['old'], EMAIL);
      mockTasks([task({ id: 'old', title: 'Old' }), task({ id: 'fresh', title: 'Fresh' })]);
      render(<ForYouSection />);
      await screen.findByText('Fresh');
      expect(screen.getAllByText('New')).toHaveLength(1);
      expect(within(tab('Assigned to me')).getByLabelText('1 new')).toBeInTheDocument();
    });

    test('opening a New task clears its pill and badge and opens it on the board', async () => {
      seedAssignedTaskBaseline(['old'], EMAIL);
      mockTasks([task({ id: 'old', title: 'Old' }), task({ id: 'fresh', title: 'Fresh', projectId: 'p5' })]);
      render(<ForYouSection />);
      await userEvent.click(await screen.findByRole('link', { name: /New: Fresh/ }));
      expect(screen.queryByText('New')).not.toBeInTheDocument();
      expect(within(tab('Assigned to me')).queryByLabelText('1 new')).not.toBeInTheDocument();
      expect(openTaskOnBoard).toHaveBeenCalledWith(expect.objectContaining({ id: 'fresh', projectId: 'p5' }));
    });

    test('shows an empty state when nothing is assigned', async () => {
      render(<ForYouSection />);
      expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
    });

    test('shows an error with a working "Try again"', async () => {
      globalThis.fetch = vi.fn(() => Promise.reject(new Error('down')));
      render(<ForYouSection />);
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your tasks.");
      mockTasks([task({ title: 'Recovered' })]);
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Recovered')).toBeInTheDocument();
    });

    test('reloads when the session changes (account switch)', async () => {
      mockTasks([task({ title: 'First account' })]);
      render(<ForYouSection />);
      await screen.findByText('First account');
      mockTasks([task({ id: 'z', title: 'Second account' })]);
      window.dispatchEvent(new Event('sessionchange'));
      expect(await screen.findByText('Second account')).toBeInTheDocument();
    });
  });

  describe('Mentions', () => {
    test('lists mentions with the author and task', async () => {
      fetchMentions.mockResolvedValue([mention()]);
      render(<ForYouSection />);
      await userEvent.click(tab('Mentions'));
      expect(await screen.findByText('Ben Jones mentioned you in "Review"')).toBeInTheDocument();
      expect(screen.getByText('BJ')).toBeInTheDocument();
    });

    test('flags new mentions and clears them when opened', async () => {
      seedMentionOpenedBaseline(['seen'], EMAIL);
      fetchMentions.mockResolvedValue([mention({ id: 'seen' }), mention({ id: 'new', taskId: 't9' })]);
      render(<ForYouSection />);
      await userEvent.click(tab('Mentions'));
      expect(await screen.findAllByText('New')).toHaveLength(1);
      expect(within(tab('Mentions')).getByLabelText('1 new')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('link', { name: /New: Ben Jones/ }));
      expect(screen.queryByText('New')).not.toBeInTheDocument();
      expect(openTaskOnBoard).toHaveBeenCalledWith(expect.objectContaining({ id: 't9', commentId: 'new' }));
    });

    test('shows an empty state', async () => {
      render(<ForYouSection />);
      await userEvent.click(tab('Mentions'));
      expect(await screen.findByText('No mentions yet')).toBeInTheDocument();
    });

    test('shows an error state', async () => {
      fetchMentions.mockRejectedValue(new Error('down'));
      render(<ForYouSection />);
      await userEvent.click(tab('Mentions'));
      expect(await screen.findByText("Couldn't load your mentions.")).toBeInTheDocument();
    });
  });

  describe('Recently viewed', () => {
    test('shows an empty state with nothing viewed', async () => {
      render(<ForYouSection />);
      await userEvent.click(tab('Recently viewed'));
      expect(screen.getByText('Nothing viewed yet')).toBeInTheDocument();
    });

    test('lists viewed tasks and projects from the local log', async () => {
      recordView({ type: 'task', id: 't1', title: 'Viewed task', subtitle: 'Kardex', projectId: 'p1' });
      recordView({ type: 'project', id: 'p1', title: 'Viewed project' });
      render(<ForYouSection />);
      await userEvent.click(tab('Recently viewed'));
      expect(screen.getByText('Viewed task')).toBeInTheDocument();
      expect(screen.getByText('Viewed project')).toBeInTheDocument();
      expect(screen.getAllByText(/^Viewed .*ago$|^Viewed just now$/).length).toBe(2);
    });

    test('updates live when something new is viewed', async () => {
      render(<ForYouSection />);
      await userEvent.click(tab('Recently viewed'));
      expect(screen.getByText('Nothing viewed yet')).toBeInTheDocument();
      recordView({ type: 'project', id: 'p2', title: 'Just opened' });
      expect(await screen.findByText('Just opened')).toBeInTheDocument();
    });
  });

  describe('keyboard navigation', () => {
    test('arrow keys move between tabs and wrap around', async () => {
      render(<ForYouSection />);
      tab('Assigned to me').focus();
      await userEvent.keyboard('{ArrowRight}');
      expect(tab('Mentions')).toHaveAttribute('aria-selected', 'true');
      expect(tab('Mentions')).toHaveFocus();
      await userEvent.keyboard('{ArrowRight}{ArrowRight}');
      expect(tab('Assigned to me')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{ArrowLeft}');
      expect(tab('Recently viewed')).toHaveAttribute('aria-selected', 'true');
    });

    test('Home and End jump to the first and last tab', async () => {
      render(<ForYouSection />);
      tab('Assigned to me').focus();
      await userEvent.keyboard('{End}');
      expect(tab('Recently viewed')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{Home}');
      expect(tab('Assigned to me')).toHaveAttribute('aria-selected', 'true');
    });

    test('only the active tab is in the tab order', () => {
      render(<ForYouSection />);
      expect(tab('Assigned to me')).toHaveAttribute('tabindex', '0');
      expect(tab('Mentions')).toHaveAttribute('tabindex', '-1');
    });

    test('the panel is labelled by the active tab', async () => {
      render(<ForYouSection />);
      await userEvent.click(tab('Mentions'));
      expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Mentions');
    });
  });
});
