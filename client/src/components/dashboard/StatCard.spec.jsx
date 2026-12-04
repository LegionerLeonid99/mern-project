// Tests for StatCard: link vs button, optional pill, value colour and click handling.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StatCard from './StatCard';

describe('StatCard', () => {
  test('shows the label, value and subtitle', () => {
    render(<StatCard label="My tasks" value={5} subtitle="open" />);
    expect(screen.getByText('My tasks')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('open')).toBeInTheDocument();
  });

  test('renders a link when an href is given', () => {
    render(<StatCard label="Overdue" value={2} href="#tasksdue" ariaLabel="Overdue tasks" />);
    expect(screen.getByRole('link', { name: 'Overdue tasks' })).toHaveAttribute('href', '#tasksdue');
  });

  test('renders a button when there is no href', () => {
    render(<StatCard label="Overdue" value={2} ariaLabel="Overdue tasks" />);
    expect(screen.getByRole('button', { name: 'Overdue tasks' })).toHaveAttribute('type', 'button');
  });

  test('calls onClick', async () => {
    const onClick = vi.fn();
    render(<StatCard label="x" value={1} ariaLabel="card" onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'card' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('shows the pill only when pillLabel is given', () => {
    const { rerender } = render(<StatCard label="x" value={1} pillLabel="This week" />);
    expect(screen.getByText('This week')).toBeInTheDocument();
    rerender(<StatCard label="x" value={1} />);
    expect(screen.queryByText('This week')).not.toBeInTheDocument();
  });

  test('applies valueColor to the value', () => {
    render(<StatCard label="x" value={9} valueColor="red" />);
    expect(screen.getByText('9')).toHaveStyle({ color: 'rgb(255, 0, 0)' });
  });
});
