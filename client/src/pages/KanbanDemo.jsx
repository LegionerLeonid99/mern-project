/**
 * client/src/pages/KanbanDemo.jsx
 * Demo Kanban page for unauthenticated / quick-preview use. Fetches the user's
 * projects from the API, persists the active project in localStorage, and
 * renders KanbanPage with merged demo + project members.
 *
 * Hash route: `#kanban` (demo entry point when no project selected in Menu).
 * Consumes: KanbanPage component.
 * APIs: GET /api/projects (with authHeaders).
 * State: projects list, loaded flag, selected project ID (synced via localStorage + window events).
 *
 * Authorship (from git history across all team branches):
 * Created by Fontaine Wong (git author "Your Name") on 2026-11-17 (origin branch S1-Backup-Kanban-Fontaine, commit "refactor: move demo setup into KanbanDemo page")
 * Contributors:
 *   - Fontaine Wong (git author "Your Name"): 1 commit
 *   - c24059454: 1 commit
 */
import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from '../api/auth.js';
import KanbanPage from './KanbanPage.jsx';
import { demoMembers, demoProject } from '../utils/kanban.js';
import { recordProjectVisit } from '../utils/recentProjects.js';

// API base URL from Vite env (VITE_API_BASE_URL or VITE_API_URL), defaulting to local dev server.
// Strips trailing slash to avoid double slashes when concatenating paths.
const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

// Fallback demo project/members used when API returns no projects or user is offline.
const fallbackProject = demoProject();
const fallbackMembers = demoMembers();

// Reads the active project ID from localStorage (persisted across sessions).
function readStoredProjectId() {
  try {
    return localStorage.getItem('activeProjectId') || '';
  } catch {
    return '';
  }
}

// Writes the active project ID and name to localStorage for persistence and cross-tab sync.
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
  // All projects fetched from the API (non-archived).
  const [projects, setProjects] = useState([]);
  // True after first load attempt (success or failure) — gates loading UI.
  const [loaded, setLoaded] = useState(false);
  // Currently selected project ID (init from localStorage, synced via events).
  const [selectedId, setSelectedId] = useState(readStoredProjectId);

  // Fetches project list from API with auth headers. Abortable via signal.
  // On success: updates projects, picks stored/first project, writes to localStorage.
  // On error/abort: clears projects. Always sets loaded=true when not aborted.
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

  // Initial load on mount. Uses queueMicrotask to yield to React before fetch.
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) loadProjects(controller.signal);
    });
    return () => controller.abort();
  }, [loadProjects]);

  // Cross-tab / cross-component sync listeners:
  // - 'projectschange': re-fetch project list (e.g. after creating a project).
  // - 'activeprojectchange': read localStorage and update selectedId.
  // - 'storage': catch localStorage changes from other tabs.
  // - 'hashchange': re-sync on hash navigation (e.g. back button).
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

  // Handler for project switcher dropdown: records visit in recentProjects, updates selection.
  const handleSelectProject = (id) => {
    const picked = projects.find((p) => p.id === id);
    if (!picked) return;
    recordProjectVisit(picked.id, picked.name);
    setSelectedId(picked.id);
  };

  // Loading skeleton while first fetch is in flight.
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

  // Resolve active project: prefer DB project matching selectedId, else first DB project, else fallback.
  const activeDbProject = projects.find((p) => p.id === selectedId) || projects[0] || null;
  const activeProjectId = activeDbProject ? activeDbProject.id : fallbackProject.id;
  const activeProjectName = activeDbProject ? activeDbProject.name : fallbackProject.name;

  // Merge project members (from API, using email as id) with fallback demo members,
  // deduplicating by id so demo members fill gaps when project has fewer members.
  const projectMembers = (activeDbProject?.members || []).map((m) => ({
    id: m.email || m.name,
    name: m.name,
  }));
  const seenIds = new Set(projectMembers.map((m) => m.id));
  const mergedMembers = [
    ...projectMembers,
    ...fallbackMembers.filter((m) => !seenIds.has(m.id)),
  ];

  // Render the full KanbanPage with resolved project + merged members + project list for switcher.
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
