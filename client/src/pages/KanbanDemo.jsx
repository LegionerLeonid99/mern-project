import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from '../api/auth.js';
import KanbanPage from './KanbanPage.jsx';
import { demoMembers, demoProject } from '../utils/kanban.js';
import { recordProjectVisit } from '../utils/recentProjects.js';

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

const fallbackProject = demoProject();
const fallbackMembers = demoMembers();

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

export default function KanbanDemo() {
  const [projects, setProjects] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState(readStoredProjectId);

  const loadProjects = useCallback(async (signal) => {
    try {
      const response = await fetch(`${API_BASE}/api/projects`, {
        headers: authHeaders(),
        signal,
      });
      const json = await response.json();
      if (!response.ok || !json.ok || !Array.isArray(json.data)) {
        setProjects([]);
        setLoaded(true);
        return;
      }
      const list = json.data;
      setProjects(list);
      if (list.length > 0) {
        const storedId = readStoredProjectId();
        const matched = list.find((p) => p.id === storedId) || list[0];
        writeActiveProject(matched);
        setSelectedId(matched.id);
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      setProjects([]);
    } finally {
      if (!signal?.aborted) setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) loadProjects(controller.signal);
    });
    return () => controller.abort();
  }, [loadProjects]);

  useEffect(() => {
    const onProjectsRefresh = () => loadProjects();
    const onActiveProjectSync = () => {
      const id = readStoredProjectId();
      if (id) setSelectedId(id);
    };
    window.addEventListener('projectschange', onProjectsRefresh);
    window.addEventListener('activeprojectchange', onActiveProjectSync);
    window.addEventListener('storage', onActiveProjectSync);
    window.addEventListener('hashchange', onActiveProjectSync);
    return () => {
      window.removeEventListener('projectschange', onProjectsRefresh);
      window.removeEventListener('activeprojectchange', onActiveProjectSync);
      window.removeEventListener('storage', onActiveProjectSync);
      window.removeEventListener('hashchange', onActiveProjectSync);
    };
  }, [loadProjects]);

  const handleSelectProject = (id) => {
    const picked = projects.find((p) => p.id === id);
    if (!picked) return;
    recordProjectVisit(picked.id, picked.name);
    setSelectedId(picked.id);
  };

  if (!loaded) {
    return (
      <section className="prototype-kanban" aria-label="Kanban Board" aria-busy="true">
        <h2 className="kanban-page-title">Kanban Board</h2>
        <p role="status" className="my-3 text-sm text-[var(--text)]">
          Loading projects...
        </p>
      </section>
    );
  }

  // No real projects to show a board for yet — this used to fall through to
  // a fake demo project/board, which looked like real content to a brand-new
  // account. Point them at creating a project instead of faking one.
  if (projects.length === 0) {
    return (
      <section className="prototype-kanban" aria-label="Kanban Board">
        <h2 className="kanban-page-title">Kanban Board</h2>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '48px 24px', textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text)' }}>
            You don't have a project yet, so there's no board to show.
          </p>
          <a
            href="#projects"
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            style={{ display: 'inline-flex', alignItems: 'center', padding: '8px 16px', borderRadius: 8, background: 'var(--accent)', color: '#fff', fontSize: 13.5, fontWeight: 600, textDecoration: 'none' }}
          >
            Create a project
          </a>
        </div>
      </section>
    );
  }

  const activeDbProject = projects.find((p) => p.id === selectedId) || projects[0] || null;
  const activeProjectId = activeDbProject ? activeDbProject.id : fallbackProject.id;
  const activeProjectName = activeDbProject ? activeDbProject.name : fallbackProject.name;

  const projectMembers = (activeDbProject?.members || []).map((m) => ({
    id: m.email || m.name,
    name: m.name,
  }));
  const seenIds = new Set(projectMembers.map((m) => m.id));
  const mergedMembers = [
    ...projectMembers,
    ...fallbackMembers.filter((m) => !seenIds.has(m.id)),
  ];

  return (
    <KanbanPage
      projectId={activeProjectId}
      projectName={activeProjectName}
      members={mergedMembers}
      projects={projects}
      onSelectProject={handleSelectProject}
    />
  );
}