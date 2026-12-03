// Tests for RecentActivity: rows, the 5-row cap, the Everyone / Just me filter, empty and error states, refresh events and 20s polling.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RecentActivity from './RecentActivity';
import { fetchRecentActivity } from '../../api/dashboard';

vi.mock('../../api/dashboard', () => ({ fetchRecentActivity: vi.fn() }));

const entry = (over) => ({
  id: 'e', verb: 'created', actorName: 'Ana', targetTitle: 'Fix bug', targetType: 'task',
  projectName: 'Kardex', createdAt: new Date().toISOString(), mine: false, ...over,
});

describe('RecentActivity', () => {
  beforeEach(() => vi.clearAllMocks());

  test('shows a loading message first', () => {
    fetchRecentActivity.mockReturnValue(new Promise(() => {}));
    render(<RecentActivity />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading activity…');
  });

  test('renders entries as readable sentences with a meta line', async () => {
    fetchRecentActivity.mockResolvedValue([entry()]);
    render(<RecentActivity />);
    expect(await screen.findByText('Ana')).toBeInTheDocument();
    expect(screen.getByText('"Fix bug"')).toBeInTheDocument();
    expect(screen.getByText(/Kardex · just now/)).toBeInTheDocument();
  });

  test('shows at most five rows', async () => {
    fetchRecentActivity.mockResolvedValue(
      Array.from({ length: 8 }, (_, i) => entry({ id: String(i), targetTitle: `Task ${i}` })),
    );
    render(<RecentActivity />);
    await screen.findByText('"Task 0"');
    expect(screen.getAllByText(/^"Task \d"$/)).toHaveLength(5);
  });

  test('shows the empty state', async () => {
    fetchRecentActivity.mockResolvedValue([]);
    render(<RecentActivity />);
    expect(await screen.findByText('Nothing here yet')).toBeInTheDocument();
    expect(screen.getByText('Activity across your projects will show up here.')).toBeInTheDocument();
  });

  test('shows an error with a working "Try again"', async () => {
    fetchRecentActivity.mockRejectedValueOnce(new Error('down'));
    render(<RecentActivity />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load activity.");
    fetchRecentActivity.mockResolvedValue([entry({ targetTitle: 'Back' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('"Back"')).toBeInTheDocument();
  });

  test('"Just me" keeps only my own activity', async () => {
    fetchRecentActivity.mockResolvedValue([
      entry({ id: '1', targetTitle: 'Mine', mine: true }),
      entry({ id: '2', targetTitle: 'Theirs', mine: false }),
    ]);
    render(<RecentActivity />);
    await screen.findByText('"Theirs"');
    await userEvent.click(screen.getByRole('button', { name: 'Filter activity by who' }));
    await userEvent.click(screen.getByRole('option', { name: 'Just me' }));
    expect(screen.getByText('"Mine"')).toBeInTheDocument();
    expect(screen.queryByText('"Theirs"')).not.toBeInTheDocument();
  });

  test('"Just me" with nothing of mine shows a personal empty message', async () => {
    fetchRecentActivity.mockResolvedValue([entry({ mine: false })]);
    render(<RecentActivity />);
    await screen.findByText('"Fix bug"');
    await userEvent.click(screen.getByRole('button', { name: 'Filter activity by who' }));
    await userEvent.click(screen.getByRole('option', { name: 'Just me' }));
    expect(screen.getByText("You haven't done anything yet.")).toBeInTheDocument();
  });

  test('the scope dropdown opens, exposes aria state and closes on selection', async () => {
    fetchRecentActivity.mockResolvedValue([]);
    render(<RecentActivity />);
    const trigger = screen.getByRole('button', { name: 'Filter activity by who' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox', { name: 'Activity scope' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: 'Everyone' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  test('"All activity" calls onSeeAllClick', async () => {
    fetchRecentActivity.mockResolvedValue([]);
    const onSeeAllClick = vi.fn((e) => e.preventDefault());
    render(<RecentActivity onSeeAllClick={onSeeAllClick} />);
    await userEvent.click(screen.getByRole('link', { name: 'See all activity' }));
    expect(onSeeAllClick).toHaveBeenCalledTimes(1);
  });

  test('reloads when tasks change', async () => {
    fetchRecentActivity.mockResolvedValue([]);
    render(<RecentActivity />);
    await screen.findByText('Nothing here yet');
    fetchRecentActivity.mockResolvedValue([entry({ targetTitle: 'Fresh' })]);
    window.dispatchEvent(new Event('taskschange'));
    await waitFor(() => expect(screen.getByText('"Fresh"')).toBeInTheDocument());
  });

  test('polls every 20 seconds for activity from other sessions', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fetchRecentActivity.mockResolvedValue([]);
      render(<RecentActivity />);
      await waitFor(() => expect(fetchRecentActivity).toHaveBeenCalledTimes(1));
      await vi.advanceTimersByTimeAsync(20000);
      expect(fetchRecentActivity.mock.calls.length).toBeGreaterThanOrEqual(2);
    } finally {
      vi.useRealTimers();
    }
  });
  describe('scope dropdown keyboard use', () => {
    const open = async () => {
      fetchRecentActivity.mockResolvedValue([]);
      render(<RecentActivity />);
      const trigger = screen.getByRole('button', { name: 'Filter activity by who' });
      trigger.focus();
      return trigger;
    };

    test('ArrowDown opens the list and focuses the selected option', async () => {
      await open();
      await userEvent.keyboard('{ArrowDown}');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole('option', { name: 'Everyone' })).toHaveFocus());
    });

    test('ArrowUp opens the list and focuses the last option', async () => {
      await open();
      await userEvent.keyboard('{ArrowUp}');
      await waitFor(() => expect(screen.getByRole('option', { name: 'Just me' })).toHaveFocus());
    });

    test('arrow keys, Home and End move between options (wrapping)', async () => {
      await open();
      await userEvent.keyboard('{ArrowDown}');
      await waitFor(() => expect(screen.getByRole('option', { name: 'Everyone' })).toHaveFocus());
      await userEvent.keyboard('{ArrowDown}');
      expect(screen.getByRole('option', { name: 'Just me' })).toHaveFocus();
      await userEvent.keyboard('{ArrowDown}');
      expect(screen.getByRole('option', { name: 'Everyone' })).toHaveFocus();
      await userEvent.keyboard('{ArrowUp}');
      expect(screen.getByRole('option', { name: 'Just me' })).toHaveFocus();
      await userEvent.keyboard('{Home}');
      expect(screen.getByRole('option', { name: 'Everyone' })).toHaveFocus();
      await userEvent.keyboard('{End}');
      expect(screen.getByRole('option', { name: 'Just me' })).toHaveFocus();
    });

    test('Enter picks the focused option, closes the list and returns focus to the button', async () => {
      const trigger = await open();
      await userEvent.keyboard('{ArrowUp}');
      await waitFor(() => expect(screen.getByRole('option', { name: 'Just me' })).toHaveFocus());
      await userEvent.keyboard('{Enter}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(trigger).toHaveTextContent('Just me');
      expect(trigger).toHaveFocus();
    });

    test('Escape closes the list without changing the choice', async () => {
      const trigger = await open();
      await userEvent.keyboard('{ArrowDown}');
      await waitFor(() => expect(screen.getByRole('option', { name: 'Everyone' })).toHaveFocus());
      await userEvent.keyboard('{Escape}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(trigger).toHaveTextContent('Everyone');
      expect(trigger).toHaveFocus();
    });

    test('clicking outside closes the list', async () => {
      await open();
      await userEvent.keyboard('{ArrowDown}');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      await userEvent.click(document.body);
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });
});
