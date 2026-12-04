// Tests for MainContent: loading, first-time and full dashboard states, the greeting and the invitations pill.
// The cards have their own spec files, so they are replaced by simple stubs here.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MainContent from './MainContent';
import { api as fetchProjects } from '../../api/projects';
import { fetchMyInvitations } from '../../api/dashboard';

// The cards have their own tests: stub them so this file only tests MainContent's
// own logic (greeting, loading / first-time / full states, invitations pill).
vi.mock('./StatCardsRow', () => ({ default: () => <div>stat-cards</div> }));
vi.mock('./ForYouSection', () => ({ default: () => <div>for-you</div> }));
// These three receive navigation callbacks from MainContent, so their stubs expose a button
// that triggers each one.
vi.mock('./AIContextPanel', () => ({
  default: ({ onViewAllClick }) => <a href="#" onClick={onViewAllClick}>ai-view-all</a>,
}));
vi.mock('./ProjectProgressCard', () => ({ default: () => <div>project-progress</div> }));
vi.mock('./UpcomingCard', () => ({
  default: ({ onViewAllClick }) => <button type="button" onClick={onViewAllClick}>upcoming-view-all</button>,
}));
vi.mock('./RecentActivity', () => ({
  default: ({ onSeeAllClick }) => <a href="#activity" onClick={onSeeAllClick}>see-all-activity</a>,
}));
vi.mock('../NewUserSetupCard', () => ({ default: () => <div>new-user-setup</div> }));
vi.mock('../../utils/preferences', () => ({ useUserProfile: () => [{ name: 'Laura Koki' }] }));
vi.mock('../../api/projects', () => ({ api: vi.fn() }));
vi.mock('../../api/dashboard', () => ({ fetchMyInvitations: vi.fn() }));

describe('MainContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMyInvitations.mockResolvedValue([]);
    window.location.hash = '';
  });

  test('shows a loading state before projects arrive', () => {
    fetchProjects.mockReturnValue(new Promise(() => {}));
    render(<MainContent />);
    expect(screen.getByText('Loading your dashboard…')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  test('shows the setup card for an account with no projects', async () => {
    fetchProjects.mockResolvedValue([]);
    render(<MainContent />);
    expect(await screen.findByText('new-user-setup')).toBeInTheDocument();
    expect(screen.getByText("Let's get your workspace set up.")).toBeInTheDocument();
    expect(screen.queryByText('for-you')).not.toBeInTheDocument();
  });

  test('shows every dashboard card once the user has a project', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    render(<MainContent />);
    for (const text of ['stat-cards', 'for-you', 'ai-view-all', 'project-progress', 'upcoming-view-all', 'see-all-activity']) {
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
  });

  test('greets the user by first name', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    render(<MainContent />);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Welcome back, Laura');
  });

  test('treats a failed projects request as "has projects" so the dashboard still shows', async () => {
    fetchProjects.mockRejectedValue(new Error('down'));
    render(<MainContent />);
    expect(await screen.findByText('for-you')).toBeInTheDocument();
  });

  test('hides the invitations pill when there are none', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    render(<MainContent />);
    await screen.findByText('for-you');
    expect(screen.queryByText(/pending invitations/)).not.toBeInTheDocument();
  });

  test('shows the pending-invitation count and opens #invitations', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    fetchMyInvitations.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    render(<MainContent />);
    const review = await screen.findByRole('button', { name: /Review your 2 pending invitations/ });
    await userEvent.click(review);
    expect(window.location.hash).toBe('#invitations');
  });

  test('the pill can be dismissed', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    fetchMyInvitations.mockResolvedValue([{ id: 'a' }]);
    render(<MainContent />);
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss invitations notice' }));
    await waitFor(() => expect(screen.queryByText(/pending invitations/)).not.toBeInTheDocument());
  });

  test('refreshes the projects check when the session changes', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    render(<MainContent />);
    await screen.findByText('for-you');
    window.dispatchEvent(new Event('sessionchange'));
    await waitFor(() => expect(fetchProjects).toHaveBeenCalledTimes(2));
  });
  test('"View all" on the AI panel opens my tasks that have a prompt logged', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    render(<MainContent />);
    await userEvent.click(await screen.findByText('ai-view-all'));
    expect(window.location.hash).toBe('#tasksitems?mine=1&hasContext=1');
  });

  test('"View all" on Upcoming opens the personal calendar', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    render(<MainContent />);
    await userEvent.click(await screen.findByText('upcoming-view-all'));
    expect(window.location.hash).toBe('#personalcalendar');
  });

  test('"All activity" opens the activity page', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    render(<MainContent />);
    await userEvent.click(await screen.findByText('see-all-activity'));
    expect(window.location.hash).toBe('#activity');
  });

  test('the cards are ordered for phones: AI, For you, Progress, Upcoming, Activity', async () => {
    fetchProjects.mockResolvedValue([{ id: 'p1' }]);
    render(<MainContent />);
    const wrapper = (text) => screen.getByText(text).closest('div[class*="order-"]');
    await screen.findByText('for-you');
    const order = (text) => Number(wrapper(text).className.match(/(?:^|\s)order-(\d)/)[1]);
    expect(order('ai-view-all')).toBeLessThan(order('for-you'));
    expect(order('for-you')).toBeLessThan(order('project-progress'));
    expect(order('project-progress')).toBeLessThan(order('upcoming-view-all'));
    expect(order('upcoming-view-all')).toBeLessThan(order('see-all-activity'));
  });
});
