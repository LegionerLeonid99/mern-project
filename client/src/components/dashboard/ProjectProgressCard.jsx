import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from '../../api/auth';
import { recordProjectVisit, sortAndLimitRecentProjects } from '../../utils/recentProjects';
import { DASHBOARD_COLORS } from './dashboardColors';

// Only the 3 most recently visited projects are shown here, so the card's
// height never grows with however many projects the account has — same
// recency ranking (local visit log, then the server's lastVisitedAt, then
// createdAt) Menu.jsx's sidebar already uses, so "most recent" means the
// same thing in both places.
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
        // Most-recently-visited first, capped at MAX_PROGRESS_PROJECTS —
        // color is assigned after sorting/limiting so it's stable for
        // whichever projects actually end up shown.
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
    // A project visit only updates the local visit-map timestamp
    // (recordProjectVisit) — it doesn't change any project's own data, so
    // it wouldn't otherwise trigger 'projectschange'/'taskschange'. Without
    // this, the 3 shown here would go stale the moment a visit elsewhere
    // (e.g. the sidebar) changes which 3 projects are most recent.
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

  // A filler bar: same markup/spacing as a real one, guarantees this card
  // is always exactly MAX_PROGRESS_PROJECTS bars tall, whether the account
  // has 0, 1, 2, or 3+ projects. Without this, a card with fewer bars just
  // shrank, and because nothing else in this column (or the one beside it)
  // was forced to fill that gap, nothing visibly held the layout together —
  // a sibling card could end up sliding up into the space, or (once the
  // grid stopped cross-stretching the two dashboard columns — see
  // MainContent.jsx) another card in the same column could look like it
  // "grew" to cover it. Reserving the full 3 slots here, same trick as
  // UpcomingCard/RecentActivity, means this card's own height never depends
  // on how many projects currently exist. Shown faint and dashed rather
  // than fully invisible — an invisible filler still reserved the right
  // height, but left what looked like unexplained empty space; this reads
  // as a deliberately-empty slot instead.
  function FillerBar() {
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>
            <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', border: '1px dashed rgba(255,255,255,0.6)', flex: 'none' }} />
            No project yet
          </span>
        </div>
        <div aria-hidden="true" style={{ height: 5, borderRadius: 3, border: '1px dashed rgba(255,255,255,0.45)' }} />
      </div>
    );
  }

  // Used only behind the big centered "No projects yet" message below — that
  // message already explains the empty state on its own, so the bars behind
  // it stay invisible (reserving height, not adding a second, redundant
  // "No project yet" x 3 underneath it).
  function HiddenHeightBar() {
    return (
      <div aria-hidden="true" style={{ visibility: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Placeholder project</span>
        </div>
        <div style={{ height: 5, borderRadius: 3 }} />
      </div>
    );
  }

  return (
    <section aria-label="Project progress" style={{ display: 'flex', flexDirection: 'column', background: 'var(--hero-card-bg)', borderRadius: 10, padding: '18px 18px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: '#fff' }}>Project progress</h2>
        <a href="#projects" aria-label="See all project progress" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 28, minHeight: 28, color: 'rgba(255,255,255,0.9)', fontSize: 15 }}>›</a>
      </div>
      <p style={{ margin: '0 0 14px', fontSize: 12, color: 'rgba(255,255,255,0.88)' }}>Your active workspaces</p>

      {/* No flex: 1 here — this list is always exactly MAX_PROGRESS_PROJECTS
          bars' worth of height (real bars + invisible filler bars for any
          unused slots), so the card never resizes depending on how many
          projects actually exist. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {isTrulyEmpty ? (
          // Same MAX_PROGRESS_PROJECTS-filler-bar stack used below, so this
          // block is exactly as tall as a full set of bars would be — the
          // message just sits centered on top of it instead of replacing it.
          <div style={{ position: 'relative' }}>
            {Array.from({ length: MAX_PROGRESS_PROJECTS }).map((_, index) => (
              <HiddenHeightBar key={`empty-filler-${index}`} />
            ))}
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: '#fff' }}>No projects yet</p>
              <p style={{ margin: '4px 0 12px', fontSize: 12, color: 'rgba(255,255,255,0.88)' }}>
                Create your first project to start tracking progress here.
              </p>
              <a
                href="#setup"
                style={{ fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.accentGreenBright, textDecoration: 'underline' }}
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
                style={{ display: 'block' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600, color: '#fff' }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: project.color, flex: 'none' }} />
                    {project.name}
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.88)' }}>{project.percent}%</span>
                </div>
                <div style={{ height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.15)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${project.percent}%`, borderRadius: 3, background: project.color }} />
                </div>
              </a>
            );
          })
        )}
      </div>
    </section>
  );
}