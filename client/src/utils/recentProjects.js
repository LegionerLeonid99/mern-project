import { authHeaders } from '../api/auth';
import { recordView } from './recentViews';

export const MAX_SIDEBAR_PROJECTS = 5;
export const PROJECT_VISITS_KEY = 'cm6311_project_visits';

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

export function getProjectVisitMap() {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PROJECT_VISITS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

// `logView` defaults to true (an actual project-page visit — clicking it
// in the sidebar, the recent-projects dropdown, "View project", etc.) and
// should be passed false when a project is only being *selected* as a side
// effect of something else (taskLinks.js deep-linking into one of its
// tasks) — otherwise every dashboard task click would also wrongly log a
// "viewed this project" entry the user never actually browsed to.
export function recordProjectVisit(projectId, projectName, { logView = true } = {}) {
  if (!projectId) return;
  const now = Date.now();
  try {
    localStorage.setItem('activeProjectId', String(projectId));
    if (projectName) {
      localStorage.setItem('activeProjectName', projectName);
    }
    const map = getProjectVisitMap();
    map[String(projectId)] = now;
    localStorage.setItem(PROJECT_VISITS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('activeprojectchange'));
    window.dispatchEvent(new Event('projectvisitschange'));
  }

  if (logView && projectName) {
    recordView({ type: 'project', id: String(projectId), title: projectName });
  }

  if (/^[a-f\d]{24}$/i.test(String(projectId))) {
    fetch(`${API_BASE}/api/projects/${encodeURIComponent(projectId)}/visit`, {
      method: 'POST',
      headers: authHeaders(),
    })
      .then((res) => {
        if (res.ok && typeof window !== 'undefined') {
          window.dispatchEvent(new Event('projectschange'));
        }
      })
      .catch(() => {});
  }
}

export function sortAndLimitRecentProjects(
  projects,
  limit = MAX_SIDEBAR_PROJECTS,
  visitMapOverride = null,
) {
  if (!Array.isArray(projects)) return [];
  const visitMap = visitMapOverride || getProjectVisitMap();

  const score = (project) => {
    const localTs = Number(visitMap[project.id]) || 0;
    const visitedTs = project.lastVisitedAt ? new Date(project.lastVisitedAt).getTime() || 0 : 0;
    const createdTs = project.createdAt ? new Date(project.createdAt).getTime() || 0 : 0;
    return Math.max(localTs, visitedTs, createdTs);
  };

  return [...projects].sort((a, b) => score(b) - score(a)).slice(0, limit);
}