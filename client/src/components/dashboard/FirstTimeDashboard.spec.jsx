// Tests for FirstTimeDashboard: the call to action, and creating a project (success and failure).
// CreateProjectDialog is stubbed because it has its own form logic.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FirstTimeDashboard from './FirstTimeDashboard';
import { api } from '../../api/projects';

vi.mock('../../api/projects', () => ({ api: vi.fn() }));
// The real dialog has its own form logic; this stub just calls onCreate / onClose.
vi.mock('../CreateProjectDialog', () => ({
  default: ({ onCreate, onClose }) => (
    <div role="dialog" aria-label="Create a new project">
      <button type="button" onClick={() => onCreate({ name: 'New' }).catch(() => {})}>submit</button>
      <button type="button" onClick={onClose}>cancel</button>
    </div>
  ),
}));

describe('FirstTimeDashboard', () => {
  beforeEach(() => vi.clearAllMocks());

  test('invites the user to create a first project and lists the three highlights', () => {
    render(<FirstTimeDashboard />);
    expect(screen.getByRole('heading', { name: "Let's get your first project started" })).toBeInTheDocument();
    expect(screen.getByText('Track tasks on a Kanban board')).toBeInTheDocument();
    expect(screen.getByText('See AI context logged on tasks')).toBeInTheDocument();
    expect(screen.getByText('Keep deadlines and activity in one place')).toBeInTheDocument();
  });

  test('the dialog is closed until the button is clicked', async () => {
    render(<FirstTimeDashboard />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create a project' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  test('cancelling closes the dialog', async () => {
    render(<FirstTimeDashboard />);
    await userEvent.click(screen.getByRole('button', { name: 'Create a project' }));
    await userEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('creating a project posts it, notifies the app and closes the dialog', async () => {
    api.mockResolvedValue({ id: 'p1' });
    const onProjectCreated = vi.fn();
    const onChange = vi.fn();
    window.addEventListener('projectschange', onChange);
    render(<FirstTimeDashboard onProjectCreated={onProjectCreated} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create a project' }));
    await userEvent.click(screen.getByRole('button', { name: 'submit' }));
    window.removeEventListener('projectschange', onChange);

    expect(api).toHaveBeenCalledWith('', { method: 'POST', body: JSON.stringify({ name: 'New' }) });
    expect(onProjectCreated).toHaveBeenCalledWith({ id: 'p1' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a failed create shows the error and keeps the dialog open', async () => {
    api.mockRejectedValue(new Error('Name already taken'));
    const onProjectCreated = vi.fn();
    render(<FirstTimeDashboard onProjectCreated={onProjectCreated} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create a project' }));
    await userEvent.click(screen.getByRole('button', { name: 'submit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Name already taken');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onProjectCreated).not.toHaveBeenCalled();
  });
});
