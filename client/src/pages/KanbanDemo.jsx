// Resolves the project for the Kanban route and selects newly imported GitHub projects.
import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from '../api/auth.js';
import ImportGithubModal from '../components/ImportGithubModal.jsx';
import NewUserSetupCard from '../components/NewUserSetupCard.jsx';
import KanbanPage from './KanbanPage.jsx';
import { KanbanHeading } from '../components/kanban/KanbanProjectHeader.jsx';
import { retryButtonClass } from '../components/kanban/kanbanViewConstants.js';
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
  const nextId = String(project.id);
  const nextName = project.name || '';
  let changed = false;
  try {
    changed =
      localStorage.getItem('activeProjectId') !== nextId ||
      localStorage.getItem('activeProjectName') !== nextName;
    localStorage.setItem('activeProjectId', nextId);
    localStorage.setItem('activeProjectName', nextName);
  } catch {
    // Project selection still works when the browser blocks persistence.
  }
  if (changed) {
    window.dispatchEvent(new Event('activeprojectchange'));
  }
}

function clearActiveProject() {
  try {
    localStorage.removeItem('activeProjectId');
    localStorage.removeItem('activeProjectName');
  } catch {
    // Project selection still works when the browser blocks persistence.
  }
}

export default function KanbanDemo() {
  const [projects, setProjects] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState(readStoredProjectId);
  const [showGithubImport, setShowGithubImport] = useState(false);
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
    window.addEventListener('sessionchange', onProjectsRefresh);
    window.addEventListener('activeprojectchange', onActiveProjectSync);
    window.addEventListener('storage', onActiveProjectSync);
    window.addEventListener('hashchange', onActiveProjectSync);

    return () => {
      refreshController?.abort();
      window.removeEventListener('projectschange', onProjectsRefresh);
      window.removeEventListener('sessionchange', onProjectsRefresh);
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
      <section
        className="prototype-kanban kanban-project-page"
        aria-label="Kanban Board"
        aria-busy="true"
      >
        <KanbanHeading showBreadcrumb />
        <p role="status" className="my-3 text-sm text-[var(--text)]">
          Loading projects...
        </p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="prototype-kanban kanban-project-page" aria-label="Kanban Board">
        <KanbanHeading showBreadcrumb />
        <p role="alert" className="my-3 text-sm text-[var(--danger)]">
          {error}
        </p>
        <button
          type="button"
          onClick={() => {
            setLoaded(false);
            loadProjects();
          }}
          className={retryButtonClass}
        >
          Try again
        </button>
      </section>
    );
  }

  const activeDbProject = projects.find((p) => p.id === selectedId) || projects[0] || null;

  if (!activeDbProject) {
    return (
      <div className="layout-container mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
        <NewUserSetupCard
          onCreated={(created) => {
            setProjects([created]);
            writeActiveProject(created);
            setSelectedId(created.id);
          }}
        />
      </div>
    );
  }

  const activeProjectId = activeDbProject.id;
  const activeProjectName = activeDbProject.name;
  const permissions = Array.isArray(activeDbProject.permissions) ? activeDbProject.permissions : [];
  const currentUserRole = activeDbProject.currentUserRole || '';

  const projectMembers = (activeDbProject.members || [])
    .filter((member) => member.email)
    .map((member) => ({
      id: String(member.email).trim().toLowerCase(),
      userId: member.userId ? String(member.userId) : '',
      name: member.name,
      email: String(member.email).trim().toLowerCase(),
      role: member.role,
    }));

  return (
    <>
      <KanbanPage
        projectId={activeProjectId}
        projectName={activeProjectName}
        members={projectMembers}
        projects={projects}
        onSelectProject={handleSelectProject}
        permissions={permissions}
        currentUserRole={currentUserRole}
        githubRepo={activeDbProject.githubRepo || null}
        onOpenGithubImport={() => setShowGithubImport(true)}
        showBreadcrumb
      />
      {showGithubImport && (
        <ImportGithubModal
          onImported={({ project }) => {
            // Activate the imported project without waiting for another fetch.
            setProjects((current) => [
              ...current.filter((item) => item.id !== project.id),
              project,
            ]);
            writeActiveProject(project);
            setSelectedId(project.id);
            setShowGithubImport(false);
          }}
          onClose={() => setShowGithubImport(false)}
        />
      )}
    </>
  );
}
