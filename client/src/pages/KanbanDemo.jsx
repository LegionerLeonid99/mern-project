import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from '../api/auth.js';
import KanbanPage, { KanbanHeading } from './KanbanPage.jsx';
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
        throw new Error(json.error || 'Could not load your projects.');
      }

      if (signal?.aborted) return;

      const list = json.data;
      setProjects(list);

      if (list.length > 0) {
        const storedId = readStoredProjectId();
        const matched = list.find((p) => p.id === storedId) || list[0];
        writeActiveProject(matched);
        setSelectedId(matched.id);
      } else {
        clearActiveProject();
        setSelectedId('');
      }
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setProjects([]);
      setSelectedId('');
      setError(err.message || 'Could not load your projects.');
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
    let refreshController;

    const onProjectsRefresh = () => {
      refreshController?.abort();
      refreshController = new AbortController();
      loadProjects(refreshController.signal);
    };

    const onActiveProjectSync = () => {
      setSelectedId(readStoredProjectId());
    };

    window.addEventListener('projectschange', onProjectsRefresh);
    window.addEventListener('activeprojectchange', onActiveProjectSync);
    window.addEventListener('storage', onActiveProjectSync);
    window.addEventListener('hashchange', onActiveProjectSync);

    return () => {
      refreshController?.abort();
      window.removeEventListener('projectschange', onProjectsRefresh);
      window.removeEventListener('activeprojectchange', onActiveProjectSync);
      window.removeEventListener('storage', onActiveProjectSync);
      window.removeEventListener('hashchange', onActiveProjectSync);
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
      <section className="prototype-kanban" aria-label="Kanban Board" aria-busy="true">
        <KanbanHeading showBreadcrumb />
        <p role="status" className="my-3 text-sm text-[var(--text)]">
          Loading projects...
        </p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="prototype-kanban" aria-label="Kanban Board">
        <KanbanHeading showBreadcrumb />
        <p role="alert" className="my-3 text-sm text-red-500">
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

  const activeDbProject = projects.find((p) => p.id === selectedId) || projects[0] || null;

  if (!activeDbProject) {
    return (
      <section className="prototype-kanban" aria-label="Kanban Board">
        <KanbanHeading showBreadcrumb />
        <p className="my-3 text-sm text-[var(--text)]">
          You do not have any active projects yet. Create a project or accept a project invitation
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
  const permissions = Array.isArray(activeDbProject.permissions) ? activeDbProject.permissions : [];
  const currentUserRole = activeDbProject.currentUserRole || '';

  const projectMembers = (activeDbProject.members || [])
    .filter((member) => member.userId || member.email || member.name)
    .map((member) => ({
      id: String(member.userId || member.email || member.name),
      userId: member.userId ? String(member.userId) : '',
      name: member.name,
      email: member.email,
      role: member.role,
    }));

  return (
    <KanbanPage
      projectId={activeProjectId}
      projectName={activeProjectName}
      members={projectMembers}
      projects={projects}
      onSelectProject={handleSelectProject}
      permissions={permissions}
      currentUserRole={currentUserRole}
      showBreadcrumb
    />
  );
}
