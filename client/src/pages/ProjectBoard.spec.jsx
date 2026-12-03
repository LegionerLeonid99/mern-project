// Tests for ProjectBoard: what it passes to KanbanPage (members with accounts only, permissions
// defaults) and the breadcrumb fix, where "Projects" must close the inline board via onBack.
// KanbanPage is replaced by a stub that records its props and draws the board's breadcrumb.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProjectBoard from './ProjectBoard';

let lastProps;
vi.mock('./KanbanPage', () => ({
  default: (props) => {
    lastProps = props;
    return (
      <div>
        <nav aria-label="Kanban breadcrumb">
          <a href="#home">Home</a>
          <a href="#projects">Projects</a>
        </nav>
        <a href="#elsewhere">Other link</a>
      </div>
    );
  },
}));

const project = (over) => ({ id: 'p1', name: 'Kardex', members: [], ...over });

describe('ProjectBoard', () => {
  beforeEach(() => { lastProps = undefined; });

  test('passes the project id, name and breadcrumb flag to the board', () => {
    render(<ProjectBoard project={project()} onBack={vi.fn()} />);
    expect(lastProps).toMatchObject({ projectId: 'p1', projectName: 'Kardex', showBreadcrumb: true });
  });

  test('passes the role and permissions from the server', () => {
    render(<ProjectBoard project={project({ permissions: ['view_tasks'], currentUserRole: 'owner' })} onBack={vi.fn()} />);
    expect(lastProps.permissions).toEqual(['view_tasks']);
    expect(lastProps.currentUserRole).toBe('owner');
  });

  test('missing permissions default to none rather than full access', () => {
    render(<ProjectBoard project={project({ permissions: undefined })} onBack={vi.fn()} />);
    expect(lastProps.permissions).toEqual([]);
    expect(lastProps.currentUserRole).toBe('');
  });

  test('only members with an account can be assigned tasks', () => {
    const members = [
      { userId: 'u1', name: 'Ana', email: 'ana@example.com', role: 'owner' },
      { name: 'Invited only', email: 'x@example.com' },
    ];
    render(<ProjectBoard project={project({ members })} onBack={vi.fn()} />);
    expect(lastProps.members).toEqual([
      { id: 'u1', userId: 'u1', name: 'Ana', email: 'ana@example.com', role: 'owner' },
    ]);
  });

  test('githubRepo defaults to null', () => {
    render(<ProjectBoard project={project()} onBack={vi.fn()} />);
    expect(lastProps.githubRepo).toBeNull();
  });

  test('clicking "Projects" in the breadcrumb calls onBack and does not navigate', async () => {
    const onBack = vi.fn();
    window.location.hash = '#projects';
    render(<ProjectBoard project={project()} onBack={onBack} />);
    await userEvent.click(screen.getByRole('link', { name: 'Projects' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('other breadcrumb and page links are left alone', async () => {
    const onBack = vi.fn();
    render(<ProjectBoard project={project()} onBack={onBack} />);
    await userEvent.click(screen.getByRole('link', { name: 'Home' }));
    await userEvent.click(screen.getByRole('link', { name: 'Other link' }));
    expect(onBack).not.toHaveBeenCalled();
  });
});
