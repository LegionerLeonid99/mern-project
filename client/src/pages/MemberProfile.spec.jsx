// SPRINT 6 - Tests for member profiles and assigned tasks.
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MemberProfile from './MemberProfile';

const member = {
  name: 'Sarah Ahmed',
  email: 'sarah@example.com',
  username: 'sarah',
  role: 'Senior Developer',
  joinedAt: '2026-11-15T12:00:00Z',
  lastActivityAt: '2026-12-04T12:00:00Z',
};

const tasks = [
  { id: '1', title: 'Design login', status: 'todo', description: 'Create login layout' },
  { id: '2', title: 'Build dashboard', status: 'in-progress' },
  { _id: '3', title: 'Review navigation', status: 'in_review' },
  { id: '4', title: 'Update README', status: 'completed' },
];

function setup(overrides = {}) {
  const props = {
    member,
    tasks,
    projectName: 'KARDEX',
    onBack: vi.fn(),
    onOpenTask: vi.fn(),
    ...overrides,
  };
  return { ...render(<MemberProfile {...props} />), props };
}

const taskButton = (title) => screen.getByRole('button', { name: `Open task: ${title}` });
const filter = () => screen.getByRole('button', { name: /^Status / });

async function selectStatus(status) {
  await userEvent.click(filter());
  await userEvent.click(within(screen.getByRole('group', { name: 'Task status' })).getByRole('button', { name: status, exact: true }));
}

describe('MemberProfile', () => {
  test('renders nothing when no member is selected', () => {
    const { container } = setup({ member: null });
    expect(container).toBeEmptyDOMElement();
  });

  test('displays member identity and role', () => {
    setup();
    expect(screen.getByRole('heading', { name: member.name })).toBeInTheDocument();
    expect(screen.getByText(member.email)).toBeInTheDocument();
    expect(screen.getByText('@sarah')).toBeInTheDocument();
    expect(screen.getByText('Senior Developer')).toBeInTheDocument();
  });

  test('does not duplicate the username prefix', () => {
    setup({ member: { ...member, username: '@sarah' } });
    expect(screen.getByText('@sarah')).toBeInTheDocument();
  });

  test('handles a missing username', () => {
    setup({ member: { ...member, username: '' } });
    expect(screen.queryByText('@sarah')).not.toBeInTheDocument();
  });

  test('formats membership dates', () => {
    setup();
    expect(screen.getByText('15 Nov 2026')).toBeInTheDocument();
    expect(screen.getByText('4 Dec 2026')).toBeInTheDocument();
  });

  test('handles missing membership dates', () => {
    setup({ member: { ...member, joinedAt: null, lastActivityAt: null } });
    expect(screen.getByText('Not available')).toBeInTheDocument();
    expect(screen.getByText('No activity yet')).toBeInTheDocument();
  });

  test('preserves preformatted membership dates', () => {
    setup({ member: { ...member, joined: 'Last month', activity: 'Yesterday' } });
    expect(screen.getByText('Last month')).toBeInTheDocument();
    expect(screen.getByText('Yesterday')).toBeInTheDocument();
  });

  test('handles an invalid date without crashing', () => {
    setup({ member: { ...member, joinedAt: 'unknown-date' } });
    expect(screen.getByText('unknown-date')).toBeInTheDocument();
  });

  test('displays breadcrumbs and returns to Members', async () => {
    const { props } = setup();
    const nav = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '#home');
    expect(nav.getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '#projects');
    expect(nav.getByText('KARDEX')).toBeInTheDocument();
    expect(nav.getByText(member.name)).toHaveAttribute('aria-current', 'page');
    await userEvent.click(nav.getByRole('button', { name: 'Members' }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  test('displays all assigned tasks and their count', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Assigned tasks (4)' })).toBeInTheDocument();
    for (const task of tasks) expect(taskButton(task.title)).toBeInTheDocument();
    expect(screen.getByText('Create login layout')).toBeInTheDocument();
    expect(within(taskButton('Build dashboard')).getByText('View task details')).toBeInTheDocument();
  });

  test.each([
    ['To Do', 'Design login'],
    ['In Progress', 'Build dashboard'],
    ['Review', 'Review navigation'],
    ['Done', 'Update README'],
  ])('filters tasks by %s', async (status, title) => {
    setup();
    await selectStatus(status);
    expect(taskButton(title)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Open task:/ })).toHaveLength(1);
    expect(filter()).toHaveTextContent(status);
  });

  test('restores all tasks when the filter is cleared', async () => {
    setup();
    await selectStatus('Done');
    await selectStatus('All tasks');
    expect(screen.getAllByRole('button', { name: /^Open task:/ })).toHaveLength(4);
  });

  test('shows a message when no tasks match the filter', async () => {
    setup({ tasks: [tasks[0]] });
    await selectStatus('Done');
    expect(screen.getByText('No matching tasks')).toBeInTheDocument();
  });

  test('shows an empty state when no tasks are assigned', () => {
    setup({ tasks: [] });
    expect(screen.getByText('No tasks assigned yet')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Assigned tasks (0)' })).toBeInTheDocument();
  });

  test('shows a loading state and disables filtering', () => {
    setup({ tasksLoading: true });
    expect(screen.getByRole('status')).toHaveTextContent('Loading assigned tasks...');
    expect(filter()).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Open task:/ })).not.toBeInTheDocument();
  });

  test('shows a warning when tasks cannot be loaded', () => {
    setup({ tasks: [], tasksWarning: 'Unable to load tasks.' });
    expect(screen.getByRole('status')).toHaveTextContent('Unable to load tasks.');
    expect(screen.getByText('Assigned tasks unavailable')).toBeInTheDocument();
  });

  test.each([['Design login', '1'], ['Review navigation', '3']])('opens the correct task: %s', async (title, id) => {
    const { props } = setup();
    await userEvent.click(taskButton(title));
    expect(props.onOpenTask).toHaveBeenCalledTimes(1);
    expect(props.onOpenTask).toHaveBeenCalledWith(id);
  });

  test('disables task navigation when no callback is supplied', () => {
    setup({ onOpenTask: undefined });
    expect(taskButton('Design login')).toBeDisabled();
  });

  test('handles missing task titles and statuses', () => {
    setup({ tasks: [{ id: '5' }] });
    expect(within(taskButton('Untitled task')).getByText('Not started')).toBeInTheDocument();
  });

  test('closes the status filter with Escape and restores focus', async () => {
    setup();
    await userEvent.click(filter());
    expect(filter()).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Task status' })).not.toBeInTheDocument();
    expect(filter()).toHaveFocus();
  });

  test('closes the status filter when clicking outside', async () => {
    setup();
    await userEvent.click(filter());
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('group', { name: 'Task status' })).not.toBeInTheDocument();
  });

  test('closes the status filter when the window resizes', async () => {
    setup();
    await userEvent.click(filter());
    fireEvent(window, new Event('resize'));
    expect(screen.queryByRole('group', { name: 'Task status' })).not.toBeInTheDocument();
  });

  test('closes the status filter when the window scrolls', async () => {
    setup();
    await userEvent.click(filter());
    fireEvent.scroll(window);
    expect(screen.queryByRole('group', { name: 'Task status' })).not.toBeInTheDocument();
  });
});
