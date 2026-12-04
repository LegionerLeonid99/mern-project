// Tests for the Activity page: tabs and counts, the Everyone / Just me toggle, the project
// filter, the project-locked view, role notice, row links and empty / error states.
// The API modules and navigation helpers are mocked, so no server is needed.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Activity from './Activity';
import { fetchRecentActivity } from '../api/dashboard';
import { api as fetchProjects } from '../api/projects';
import { openTaskOnBoard } from '../utils/taskLinks';
import { openMemberProfile } from '../utils/memberLinks';
import { recordProjectVisit } from '../utils/recentProjects';

vi.mock('../api/dashboard', () => ({ fetchRecentActivity: vi.fn() }));
vi.mock('../api/projects', () => ({ api: vi.fn() }));
vi.mock('../utils/taskLinks', () => ({ openTaskOnBoard: vi.fn() }));
vi.mock('../utils/memberLinks', () => ({ openMemberProfile: vi.fn() }));
vi.mock('../utils/recentProjects', () => ({ recordProjectVisit: vi.fn() }));

const task = (over) => ({
  id: 't1', verb: 'created', kind: 'task', targetType: 'task', targetId: 'task-1',
  targetTitle: 'Fix bug', projectId: 'p1', projectName: 'Kardex', actorName: 'Ana Smith',
  actorEmail: 'ana@example.com', createdAt: new Date().toISOString(), mine: false, ...over,
});
const membership = (over) => ({
  id: 'm1', verb: 'joined_project', kind: 'membership', targetType: 'project', targetId: null,
  projectId: 'p1', projectName: 'Kardex', actorName: 'Ben Jones', actorEmail: 'ben@example.com',
  inviterName: 'Ana Smith', inviterEmail: 'ana@example.com', detail: 'Observer',
  createdAt: new Date().toISOString(), mine: false, ...over,
});

// fetchRecentActivity returns the entries array with extra role properties attached.
function mockActivity(entries, extra = {}) {
  fetchRecentActivity.mockResolvedValue(Object.assign([...entries], extra));
}
const tab = (name) => screen.getByRole('tab', { name: new RegExp(name) });

describe('Activity page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '#activity';
    fetchProjects.mockResolvedValue([{ id: 'p1', name: 'Kardex' }, { id: 'p2', name: 'Other' }]);
    mockActivity([]);
  });

  test('has one h1 and a breadcrumb ending in the current page', async () => {
    render(<Activity />);
    expect(screen.getByRole('heading', { level: 1, name: 'Activity' })).toBeInTheDocument();
    const trail = screen.getByRole('navigation', { name: 'Activity breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '#home');
    expect(within(trail).getByText('Activity')).toHaveAttribute('aria-current', 'page');
    await screen.findByText('No activity yet');
  });

  test('shows a loading message first', () => {
    fetchRecentActivity.mockReturnValue(new Promise(() => {}));
    render(<Activity />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Loading activity…');
  });

  test('shows the empty state when there is no activity', async () => {
    render(<Activity />);
    expect(await screen.findByText('No activity yet')).toBeInTheDocument();
    expect(screen.getByText('Showing 0 activity items.')).toBeInTheDocument();
  });

  test('shows an error with a working "Try again"', async () => {
    fetchRecentActivity.mockRejectedValueOnce(new Error('down'));
    render(<Activity />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load activity.");
    mockActivity([task()]);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Fix bug', { exact: false })).toBeInTheDocument();
  });

  test('lists each entry with actor, action label and time', async () => {
    mockActivity([task()]);
    render(<Activity />);
    expect(await screen.findByText('Created a task')).toBeInTheDocument();
    expect(screen.getByText('Ana Smith')).toBeInTheDocument();
    expect(screen.getByText('just now')).toBeInTheDocument();
    expect(screen.getByText('Showing 1 activity item.')).toBeInTheDocument();
  });

  describe('tabs', () => {
    beforeEach(() => {
      mockActivity([task({ id: 'a' }), task({ id: 'b' }), membership({ id: 'c' })]);
    });

    test('show a count per type', async () => {
      render(<Activity />);
      await screen.findAllByText('Created a task');
      expect(within(tab('All')).getByText('3')).toBeInTheDocument();
      expect(within(tab('Task events')).getByText('2')).toBeInTheDocument();
      expect(within(tab('Comments')).getByText('0')).toBeInTheDocument();
      expect(within(tab('Membership')).getByText('1')).toBeInTheDocument();
    });

    test('filter the list', async () => {
      render(<Activity />);
      await screen.findAllByText('Created a task');
      await userEvent.click(tab('Membership'));
      expect(screen.queryByText('Created a task')).not.toBeInTheDocument();
      expect(screen.getByText('Added to a project')).toBeInTheDocument();
    });

    test('an empty tab explains the filter', async () => {
      render(<Activity />);
      await screen.findAllByText('Created a task');
      await userEvent.click(tab('Comments'));
      expect(screen.getByText('No activity matches this filter')).toBeInTheDocument();
    });

    test('arrow, Home and End keys move between tabs', async () => {
      render(<Activity />);
      await screen.findAllByText('Created a task');
      tab('All').focus();
      await userEvent.keyboard('{ArrowRight}');
      expect(tab('Task events')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{End}');
      expect(tab('Membership')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{ArrowRight}');
      expect(tab('All')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{ArrowLeft}');
      expect(tab('Membership')).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{Home}');
      expect(tab('All')).toHaveAttribute('aria-selected', 'true');
    });
  });

  describe('Everyone / Just me', () => {
    test('"Just me" keeps only my entries and updates the counts', async () => {
      mockActivity([task({ id: 'a', mine: true }), task({ id: 'b', mine: false })]);
      render(<Activity />);
      await screen.findAllByText('Created a task');
      const group = screen.getByRole('group', { name: 'Filter activity by who' });
      expect(within(group).getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(within(group).getByRole('button', { name: 'Just me' }));
      expect(within(group).getByRole('button', { name: 'Just me' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getAllByText('Created a task')).toHaveLength(1);
      expect(within(tab('All')).getByText('1')).toBeInTheDocument();
    });

    test('when everything is filtered out it says "Nothing to show"', async () => {
      mockActivity([task({ mine: false })]);
      render(<Activity />);
      await screen.findByText('Created a task');
      await userEvent.click(screen.getByRole('button', { name: 'Just me' }));
      expect(screen.getByText('Nothing to show')).toBeInTheDocument();
    });
  });

  describe('project filter', () => {
    test('offers every project and asks the API for the chosen one', async () => {
      render(<Activity />);
      const select = await screen.findByRole('combobox', { name: 'Filter activity by project' });
      await screen.findByRole('option', { name: 'Other' });
      expect(fetchRecentActivity).toHaveBeenLastCalledWith(100, '');
      await userEvent.selectOptions(select, 'p2');
      expect(fetchRecentActivity).toHaveBeenLastCalledWith(100, 'p2');
    });

    test('shows the viewer\'s role once a project is chosen', async () => {
      mockActivity([], { viewerRole: 'contributor', viewerActivityKinds: ['task', 'membership'] });
      render(<Activity />);
      await userEvent.selectOptions(await screen.findByRole('combobox'), 'p1');
      expect(await screen.findByText(/Viewing as/)).toHaveTextContent('on this project');
      expect(screen.queryByText(/only sees membership events/)).not.toBeInTheDocument();
    });

    test('explains when the role cannot see task events', async () => {
      mockActivity([], { viewerRole: 'observer', viewerActivityKinds: ['membership'] });
      render(<Activity />);
      await userEvent.selectOptions(await screen.findByRole('combobox'), 'p1');
      expect(await screen.findByText(/only sees membership events here/)).toBeInTheDocument();
    });

    test('no role notice while "All projects" is selected', async () => {
      mockActivity([], { viewerRole: 'owner', viewerActivityKinds: ['task'] });
      render(<Activity />);
      await screen.findByText('No activity yet');
      expect(screen.queryByText(/Viewing as/)).not.toBeInTheDocument();
    });
  });

  describe('opened from a project (#activity?projectId=...)', () => {
    beforeEach(() => { window.location.hash = '#activity?projectId=p1'; });

    test('scopes the request, hides the dropdown and names the project', async () => {
      render(<Activity />);
      await screen.findByText('No activity yet');
      expect(fetchRecentActivity).toHaveBeenCalledWith(100, 'p1');
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
      const trail = screen.getByRole('navigation', { name: 'Activity breadcrumb' });
      expect(await within(trail).findByRole('link', { name: 'Kardex' })).toHaveAttribute('href', '#kanban');
      expect(within(trail).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '#projects');
    });

    test('follows a hash change to another project', async () => {
      render(<Activity />);
      await screen.findByText('No activity yet');
      window.location.hash = '#activity?projectId=p2';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      await screen.findByText('No activity yet');
      expect(fetchRecentActivity).toHaveBeenLastCalledWith(100, 'p2');
    });
  });

  describe('row links', () => {
    test('a task row opens that task on the board', async () => {
      mockActivity([task({ targetId: 'task-9', projectId: 'p4', projectName: 'Kardex' })]);
      render(<Activity />);
      await userEvent.click(await screen.findByRole('link', { name: /Fix bug/ }));
      expect(openTaskOnBoard).toHaveBeenCalledWith({ id: 'task-9', projectId: 'p4', projectName: 'Kardex' });
    });

    test('a membership row opens the project on the board', async () => {
      mockActivity([membership()]);
      render(<Activity />);
      await userEvent.click(await screen.findByRole('link', { name: /Kardex/ }));
      expect(recordProjectVisit).toHaveBeenCalledWith('p1', 'Kardex', { logView: false });
      expect(window.location.hash).toBe('#kanban');
    });

    test('a row with nothing to open is not a link', async () => {
      mockActivity([task({ targetId: null })]);
      render(<Activity />);
      await screen.findByText('Created a task');
      expect(screen.queryByRole('link', { name: /Fix bug/ })).not.toBeInTheDocument();
    });

    test('the avatar opens that person\'s profile', async () => {
      mockActivity([task()]);
      render(<Activity />);
      await userEvent.click(await screen.findByRole('button', { name: "View Ana Smith's profile" }));
      expect(openMemberProfile).toHaveBeenCalledWith({ memberId: 'ana@example.com', projectId: 'p1', projectName: 'Kardex' });
    });

    test('for someone else\'s join the avatar is the inviter', async () => {
      mockActivity([membership()]);
      render(<Activity />);
      await userEvent.click(await screen.findByRole('button', { name: "View Ana Smith's profile" }));
      expect(openMemberProfile).toHaveBeenCalledWith(expect.objectContaining({ memberId: 'ana@example.com' }));
    });

    test('your own join reads "your" profile and uses your email', async () => {
      mockActivity([membership({ mine: true, actorEmail: 'me@example.com' })]);
      render(<Activity />);
      await userEvent.click(await screen.findByRole('button', { name: 'View your profile' }));
      expect(openMemberProfile).toHaveBeenCalledWith(expect.objectContaining({ memberId: 'me@example.com' }));
    });
  });

  test('reloads when tasks change', async () => {
    render(<Activity />);
    await screen.findByText('No activity yet');
    mockActivity([task({ targetTitle: 'Fresh' })]);
    window.dispatchEvent(new Event('taskschange'));
    expect(await screen.findByText('Created a task')).toBeInTheDocument();
  });
});
