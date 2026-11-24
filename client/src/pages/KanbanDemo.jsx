import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from '../api/auth.js';
import KanbanPage from './KanbanPage.jsx';
import { recordProjectVisit } from '../utils/recentProjects.js';

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

function readStoredProjectId() {
  try {
    return localStorage.getItem('activeProjectId') || '';
  } catch {
    return '';
  }
}

function writeActiveProject(project) {
  if (!project) return;

  try {
    localStorage.setItem('activeProjectId', project.id);
    localStorage.setItem('activeProjectName', project.name);
  } catch {
    // ignore storage errors
  }
}

// SPRINT 3 - Remove stale project selections when the
// authenticated user does not belong to any active projects.
function clearActiveProject() {
  try {
    localStorage.removeItem('activeProjectId');
    localStorage.removeItem('activeProjectName');
  } catch {
    // ignore storage errors
  }
}

export default function KanbanDemo() {
  const [projects, setProjects] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState(readStoredProjectId);

  // SPRINT 3 - Display genuine API errors instead of
  // silently falling back to fictional demo projects.
  const [error, setError] = useState('');

  const loadProjects = useCallback(async (signal) => {
    try {
      setError('');

      const response = await fetch(`${API_BASE}/api/projects`, {
        headers: authHeaders(),
        signal,
      });

      const json = await response.json();

      if (!response.ok || !json.ok || !Array.isArray(json.data)) {
        throw new Error(
          json.error || 'Could not load your projects.'
        );
      }

      if (signal?.aborted) return;

      const list = json.data;

      setProjects(list);

      if (list.length > 0) {
        const storedId = readStoredProjectId();

        const matched =
          list.find((p) => p.id === storedId) || list[0];

        writeActiveProject(matched);
        setSelectedId(matched.id);
      } else {
        // SPRINT 3 - Do not retain inaccessible project selections.
        clearActiveProject();
        setSelectedId('');
      }
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;

      setProjects([]);
      setSelectedId('');

      setError(
        err.message || 'Could not load your projects.'
      );
    } finally {
      if (!signal?.aborted) setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        loadProjects(controller.signal);
      }
    });

    return () => controller.abort();
  }, [loadProjects]);

  useEffect(() => {
    // SPRINT 3 - Cancel outdated refresh requests.
    let refreshController;

    const onProjectsRefresh = () => {
      refreshController?.abort();

      refreshController = new AbortController();

      loadProjects(refreshController.signal);
    };

    const onActiveProjectSync = () => {
      const id = readStoredProjectId();

      setSelectedId(id);
    };

    window.addEventListener(
      'projectschange',
      onProjectsRefresh
    );

    window.addEventListener(
      'activeprojectchange',
      onActiveProjectSync
    );

    window.addEventListener(
      'storage',
      onActiveProjectSync
    );

    window.addEventListener(
      'hashchange',
      onActiveProjectSync
    );

    return () => {
      refreshController?.abort();

      window.removeEventListener(
        'projectschange',
        onProjectsRefresh
      );

      window.removeEventListener(
        'activeprojectchange',
        onActiveProjectSync
      );

      window.removeEventListener(
        'storage',
        onActiveProjectSync
      );

      window.removeEventListener(
        'hashchange',
        onActiveProjectSync
      );
    };
  }, [loadProjects]);

  const handleSelectProject = (id) => {
    const picked = projects.find((p) => p.id === id);

    if (!picked) return;

    writeActiveProject(picked);

    recordProjectVisit(picked.id, picked.name);

    setSelectedId(picked.id);
  };

  if (!loaded) {
    return (
      <section
        className="prototype-kanban"
        aria-label="Kanban Board"
        aria-busy="true"
      >
        <h2 className="kanban-page-title">
          Kanban Board
        </h2>

        <p
          role="status"
          className="my-3 text-sm text-[var(--text)]"
        >
          Loading projects...
        </p>
      </section>
    );
  }

  // SPRINT 3 - Display API errors clearly.
  if (error) {
    return (
      <section
        className="prototype-kanban"
        aria-label="Kanban Board"
      >
        <h2 className="kanban-page-title">
          Kanban Board
        </h2>

        <p
          role="alert"
          className="my-3 text-sm text-red-500"
        >
          {error}
        </p>

        <button
          type="button"
          onClick={() => {
            setLoaded(false);
            loadProjects();
          }}
          className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm text-[var(--text)]"
        >
          Try again
        </button>
      </section>
    );
  }

  const activeDbProject =
    projects.find((p) => p.id === selectedId) ||
    projects[0] ||
    null;

  // SPRINT 3 - Only display real projects that the
  // authenticated user is authorised to access.
  // Removed fictional demo project fallback.
  if (!activeDbProject) {
    return (
      <section
        className="prototype-kanban"
        aria-label="Kanban Board"
      >
        <h2 className="kanban-page-title">
          Kanban Board
        </h2>

        <p className="my-3 text-sm text-[var(--text)]">
          You do not have any active projects yet.
          Create a project or accept a project invitation
          to access its Kanban board.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <a
            href="#projects"
            className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
          >
            View Projects
          </a>

          <a
            href="#invitations"
            className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm text-[var(--text)]"
          >
            View Invitations
          </a>
        </div>
      </section>
    );
  }

  const activeProjectId = activeDbProject.id;
  const activeProjectName = activeDbProject.name;

  // SPRINT 3 - Use the permissions returned by the backend
  // for the currently selected project.
  //
  // Missing permissions default to an empty array,
  // preventing unrestricted frontend access.
  const permissions = Array.isArray(activeDbProject.permissions)
    ? activeDbProject.permissions
    : [];

  // SPRINT 3 - Retrieve the authenticated user's role
  // within the currently selected project.
  //
  // A user may have different roles in different projects.
  const currentUserRole = activeDbProject.currentUserRole || '';

  // SPRINT 3 - Use registered user IDs instead of email
  // addresses or names when assigning project tasks.
  //
  // This ensures that the task assignee matches the
  // authenticated user ID stored in the database.
  //
  // Only registered members of the selected project
  // are included in the assignment dropdown.
  const projectMembers = (activeDbProject.members || [])
    .filter((member) => member.userId)
    .map((member) => ({
      id: String(member.userId),
      userId: String(member.userId),
      name: member.name,
      email: member.email,
      role: member.role,
    }));

  // SPRINT 3 - Removed fictional demo members.
  // All assignments now use real project membership data.

  // SPRINT 3 - Pass project-specific permissions and role
  // to the Kanban board for frontend RBAC.
  return (
    <KanbanPage
      projectId={activeProjectId}
      projectName={activeProjectName}
      members={projectMembers}
      projects={projects}
      onSelectProject={handleSelectProject}
      permissions={permissions}
      currentUserRole={currentUserRole}
    />
  );
}