import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from '../../api/auth';
import { recordProjectVisit, sortAndLimitRecentProjects } from '../../utils/recentProjects';
import { DASHBOARD_COLORS } from './dashboardColors';

// Only the 3 most recently visited projects are shown, so the card never grows.
// Recency matches Menu.jsx's sidebar (local visit log, then lastVisitedAt, then createdAt).
const MAX_PROGRESS_PROJECTS = 3;

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

const PALETTE = [
  DASHBOARD_COLORS.accentGreenBright,
  DASHBOARD_COLORS.accentBlue,
  DASHBOARD_COLORS.accentPurple,
  DASHBOARD_COLORS.accentAmber,
];

const FALLBACK_PROJECTS = [
  { name: 'Project Alpha', percent: 72, color: DASHBOARD_COLORS.accentGreenBright },
  { name: 'Portfolio Site', percent: 48, color: DASHBOARD_COLORS.accentBlue },
  { name: 'CM6311 Group', percent: 86, color: DASHBOARD_COLORS.accentPurple },
];

export default function ProjectProgressCard() {
  const [projects, setProjects] = useState([]);
  const [apiConnected, setApiConnected] = useState(false);

  const loadProjects = useCallback(async (signal) => {
    try {
      const response = await fetch(`${API_BASE}/api/projects`, {
        headers: authHeaders(),
        signal,
      });
      const json = await response.json();
      if (response.ok && json.ok && Array.isArray(json.data)) {
        setApiConnected(true);
        const withProgress = json.data.map((p) => {
          const total = p.stats?.total || 0;
          const done = Math.max(total - (p.stats?.onTrack || 0) - (p.stats?.overdue || 0), 0);
          const percent = total > 0 ? Math.round((done / total) * 100) : 0;
          return {
            id: p.id,
            name: p.name,
            percent,
            createdAt: p.createdAt,
            lastVisitedAt: p.lastVisitedAt,
          };
        });
        // Most recently visited first, capped; colour is assigned after limiting so it is
                // stable for the projects shown.
        setProjects(
          sortAndLimitRecentProjects(withProgress, MAX_PROGRESS_PROJECTS).map((p, idx) => ({
            ...p,
            color: PALETTE[idx % PALETTE.length],
          })),
        );
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        // retain fallback when server is offline
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) loadProjects(controller.signal);
    });
    const onRefresh = () => loadProjects();
    window.addEventListener('projectschange', onRefresh);
    window.addEventListener('taskschange', onRefresh);
    window.addEventListener('sessionchange', onRefresh);
    // A visit only updates the local visit map and fires neither 'projectschange' nor
        // 'taskschange', so listen for it to keep the 3 shown projects current.
    window.addEventListener('projectvisitschange', onRefresh);
    return () => {
      controller.abort();
      window.removeEventListener('projectschange', onRefresh);
      window.removeEventListener('taskschange', onRefresh);
      window.removeEventListener('sessionchange', onRefresh);
      window.removeEventListener('projectvisitschange', onRefresh);
    };
  }, [loadProjects]);

  const items = projects.length > 0 ? projects : (apiConnected ? [] : FALLBACK_PROJECTS);
  const isTrulyEmpty = apiConnected && items.length === 0;

  // Faint dashed filler bar: keeps the card MAX_PROGRESS_PROJECTS bars tall whatever
    // the project count, and reads as a deliberately empty slot.
  function FillerBar() {
    return (
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-[7px] text-[13px] font-semibold text-white/85">
            <span aria-hidden="true" className="size-[7px] flex-none rounded-full border border-dashed border-white/60" />
            No project yet
          </span>
        </div>
        <div aria-hidden="true" className="h-[5px] rounded-[3px] border border-dashed border-white/45" />
      </div>
    );
  }

  // Invisible bars that only reserve height behind the "No projects yet" message.
  function HiddenHeightBar() {
    return (
      <div aria-hidden="true" className="invisible">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[13px] font-semibold">Placeholder project</span>
        </div>
        <div className="h-[5px] rounded-[3px]" />
      </div>
    );
  }

  return (
    <section aria-label="Project progress" className="flex flex-col rounded-[10px] bg-[image:var(--hero-card-bg)] px-[18px] pt-[18px] pb-4">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="m-0 text-[14.5px] font-bold text-white!">Project progress</h2>
        <a href="#projects" aria-label="See all project progress" className="inline-flex min-h-7 min-w-7 items-center justify-center text-[15px] text-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">›</a>
      </div>
      <p className="m-0 mb-3.5 text-xs text-white/90">Your active workspaces</p>

      {/* Always MAX_PROGRESS_PROJECTS bars of height (real plus filler), so the card never resizes. */}
      <div className="flex flex-col gap-5">
        {isTrulyEmpty ? (
          // Hidden bars set the height; the message is centred over them.
          <div className="relative">
            {Array.from({ length: MAX_PROGRESS_PROJECTS }).map((_, index) => (
              <HiddenHeightBar key={`empty-filler-${index}`} />
            ))}
            <div className="absolute inset-0 flex flex-col justify-center">
              <p className="m-0 text-[13px] font-semibold text-white">No projects yet</p>
              <p className="m-0 mt-1 mb-3 text-xs text-white/90">
                Create your first project to start tracking progress here.
              </p>
              <a
                href="#setup"
                className="text-[12.5px] font-semibold text-[var(--accent-bright)] underline"
              >
                Create your first project →
              </a>
            </div>
          </div>
        ) : (
          Array.from({ length: MAX_PROGRESS_PROJECTS }).map((_, index) => {
            const project = items[index];
            if (!project) return <FillerBar key={`filler-${index}`} />;
            return (
              <a
                key={project.id || project.name}
                href="#kanban"
                onClick={() => {
                  if (project.id) {
                    recordProjectVisit(project.id, project.name);
                  } else {
                    try {
                      localStorage.setItem('activeProjectName', project.name);
                      window.dispatchEvent(new Event('activeprojectchange'));
                    } catch {
                      // ignore storage errors
                    }
                  }
                }}
                aria-label={`Open ${project.name}, ${project.percent} percent done`}
                className="block"
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-[7px] text-[13px] font-semibold text-white">
                    {/* project.color / percent are per-project data, so they stay inline. */}
                    <span className="size-[7px] flex-none rounded-full" style={{ background: project.color }} />
                    {project.name}
                  </span>
                  <span className="text-xs font-bold text-white/90">{project.percent}%</span>
                </div>
                <div className="h-[5px] overflow-hidden rounded-[3px] bg-white/15">
                  <div className="h-full rounded-[3px]" style={{ width: `${project.percent}%`, background: project.color }} />
                </div>
              </a>
            );
          })
        )}
      </div>
    </section>
  );
}