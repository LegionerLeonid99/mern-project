// Tests for TaskRow (one row of the For you feed): the optional parts (due status, New pill, initials, divider) and where each kind of row links.
// openTaskOnBoard is mocked so no navigation happens.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TaskRow from './TaskRow';
import { openTaskOnBoard } from '../../utils/taskLinks';

vi.mock('../../utils/taskLinks', () => ({ openTaskOnBoard: vi.fn() }));

const icon = ({ size }) => <svg data-testid="icon" width={size} />;
const base = { icon, iconBg: 'red', iconColor: 'blue', title: 'Fix login', ariaLabel: 'Open Fix login' };

describe('TaskRow', () => {
  beforeEach(() => vi.clearAllMocks());

  test('shows title, meta, project and timestamp', () => {
    render(<TaskRow {...base} metaLabel="Assigned" metaProject="Kardex" timestamp="2h ago" />);
    expect(screen.getByText('Fix login')).toBeInTheDocument();
    expect(screen.getByText(/Assigned/)).toHaveTextContent('Assigned · Kardex');
    expect(screen.getByText('2h ago')).toBeInTheDocument();
    expect(screen.getByTestId('icon')).toBeInTheDocument();
  });

  test('shows the due status and an overdue colour only when given', () => {
    render(<TaskRow {...base} metaLabel="Assigned" dueStatus="Overdue" dueStatusColor="rgb(255, 0, 0)" />);
    expect(screen.getByText('Overdue')).toHaveStyle({ color: 'rgb(255, 0, 0)' });
  });

  test('shows the "New" pill only when isNew', () => {
    const { rerender } = render(<TaskRow {...base} metaLabel="Assigned" isNew />);
    expect(screen.getByText('New')).toBeInTheDocument();
    rerender(<TaskRow {...base} metaLabel="Assigned" />);
    expect(screen.queryByText('New')).not.toBeInTheDocument();
  });

  test('shows avatar initials only when given', () => {
    const { rerender } = render(<TaskRow {...base} metaLabel="Mention" avatarInitials="LK" />);
    expect(screen.getByText('LK')).toBeInTheDocument();
    rerender(<TaskRow {...base} metaLabel="Mention" />);
    expect(screen.queryByText('LK')).not.toBeInTheDocument();
  });

  test('adds a bottom divider only with showBorder', () => {
    const { container, rerender } = render(<TaskRow {...base} metaLabel="Assigned" showBorder />);
    expect(container.querySelector('.border-b')).not.toBeNull();
    rerender(<TaskRow {...base} metaLabel="Assigned" />);
    expect(container.querySelector('.border-b')).toBeNull();
  });

  test('a task row links to the board and opens the task on click', async () => {
    const onOpen = vi.fn();
    render(<TaskRow {...base} metaLabel="Assigned" metaProject="Kardex" taskId="t1" projectId="p1" commentId="c1" onOpen={onOpen} />);
    const link = screen.getByRole('link', { name: 'Open Fix login' });
    expect(link).toHaveAttribute('href', '#kanban');
    await userEvent.click(link);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(openTaskOnBoard).toHaveBeenCalledWith({ id: 't1', projectId: 'p1', projectName: 'Kardex', commentId: 'c1' });
  });

  test('a project row links to #projects and does not open a task', async () => {
    render(<TaskRow {...base} metaLabel="Project" taskId="t1" projectId="p1" />);
    const link = screen.getByRole('link', { name: 'Open Fix login' });
    expect(link).toHaveAttribute('href', '#projects');
    await userEvent.click(link);
    expect(openTaskOnBoard).not.toHaveBeenCalled();
  });

  test('a row without task/project ids falls back to #tasksitems', () => {
    render(<TaskRow {...base} metaLabel="Assigned" />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '#tasksitems');
  });
});
