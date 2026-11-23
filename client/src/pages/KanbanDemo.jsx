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
import NewUserSetupCard from '../components/NewUserSetupCard.jsx';
import KanbanPage, { KanbanHeading } from './KanbanPage.jsx';
import { demoMembers, demoProject } from '../utils/kanban.js';
import { mergeAssignees, toBoardMembers } from '../utils/assignees.js';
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
  // Public DB users from GET /api/users for task assignee pickers.
  const [dbUsers, setDbUsers] = useState([]);
  // True once GET /api/projects responded cleanly so 0 projects shows onboarding instead of demo data.
  const [apiConnected, setApiConnected] = useState(false);
  // True after first load attempt (success or failure) — gates loading UI.
  const [loaded, setLoaded] = useState(false);
  // Currently selected project ID (init from localStorage, synced via events).
  const [selectedId, setSelectedId] = useState(readStoredProjectId);

  // Fetches project list and database users in parallel with auth headers.
  // On error/abort: clears projects safely without leaking stale state.
  const loadProjects = useCallback(async (signal) => {
    try {
      const [projResponse, usersResponse] = await Promise.all([
        fetch(`${API_BASE}/api/projects`, { headers: authHeaders(), signal }),
        fetch(`${API_BASE}/api/users`, { headers: authHeaders(), signal }).catch((err) => {
          if (err.name === 'AbortError') throw err;
          return null;
        }),
      ]);

      if (usersResponse && usersResponse.ok) {
        const usersJson = await usersResponse.json().catch(() => null);
        if (usersJson?.ok && Array.isArray(usersJson.data)) {
          setDbUsers(usersJson.data);
        }
      }

      const json = await projResponse.json();
      if (!projResponse.ok || !json.ok || !Array.isArray(json.data)) {
        setApiConnected(false);
        setProjects([]);
        setLoaded(true);
        return;
      }
      setApiConnected(true);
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
      setApiConnected(false);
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
  // - 'projectschange' / 'sessionchange': re-fetch projects & DB users.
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
    window.addEventListener('sessionchange', onProjectsRefresh);
    window.addEventListener('activeprojectchange', onActiveProjectSync);
    window.addEventListener('storage', onActiveProjectSync);
    window.addEventListener('hashchange', onActiveProjectSync);
    return () => {
      window.removeEventListener('projectschange', onProjectsRefresh);
      window.removeEventListener('sessionchange', onProjectsRefresh);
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
        <KanbanHeading showBreadcrumb />
        <p role="status" className="my-3 text-sm text-[var(--text)]">
          Loading projects...
        </p>
      </section>
    );
  }

  // Online with zero projects: prompt to create a real project instead of loading fake demo data.
  if (apiConnected && projects.length === 0) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
        <NewUserSetupCard
          onCreated={(created) => {
            setProjects([created]);
            setSelectedId(created.id);
          }}
        />
      </div>
    );
  }

  // Resolve active project: prefer DB project matching selectedId, else first DB project, else fallback.
  const activeDbProject = projects.find((p) => p.id === selectedId) || projects[0] || null;
  const activeProjectId = activeDbProject ? activeDbProject.id : fallbackProject.id;
  const activeProjectName = activeDbProject ? activeDbProject.name : fallbackProject.name;

  // Wire real project members + DB users into Kanban assignees. Demo members apply
  // solely when neither a DB project nor any DB users are available (pure offline fallback).
  const hasDatabaseData = Boolean(activeDbProject) || dbUsers.length > 0;
  const projectMembers = hasDatabaseData
    ? toBoardMembers(mergeAssignees(dbUsers, activeDbProject ? [activeDbProject] : []))
    : fallbackMembers;

  // Render the full KanbanPage with resolved project + merged members + project list for switcher.
  return (
    <KanbanPage
      projectId={activeProjectId}
      projectName={activeProjectName}
      members={projectMembers}
      projects={projects}
      onSelectProject={handleSelectProject}
      showBreadcrumb
    />
  );
}
