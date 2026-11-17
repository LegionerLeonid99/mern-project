import { authHeaders } from '../api/auth';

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

export function recordProjectVisit(projectId, projectName) {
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
