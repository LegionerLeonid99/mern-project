import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * "Project Progress" user story (non-MVP). Dark gradient card with a
 * progress bar per project, placed beside "For you" rather than
 * stacked below it, so this content doesn't make the page any longer
 * to show it.
 *
 * Each project's percentage is written out as text next to its name,
 * not just shown as a bar width, so the value isn't lost for anyone
 * using a screen reader or who can't easily judge relative bar lengths.
 * The small coloured dot next to each name repeats that project's bar
 * colour, giving a second visual cue beyond position in the list.
 *
 * `flex: 1` on the card lets it (rather than UpcomingCard below it)
 * take up any leftover vertical space in the right column. Its project
 * list is centred within that space with a fixed gap between rows
 * (rather than stretched edge-to-edge with justify-content), so extra
 * height just adds breathing room around the list instead of pulling
 * the rows apart unevenly.
 *
 * Percentages are hardcoded for now — there's no backend route for
 * projects yet (see AGENTS.md).
 */
const PROJECTS = [
  { name: 'Project Alpha', percent: 72, color: DASHBOARD_COLORS.accentGreenBright },
  { name: 'Portfolio Site', percent: 48, color: DASHBOARD_COLORS.accentBlue },
  { name: 'CM6311 Group', percent: 86, color: DASHBOARD_COLORS.accentPurple },
  { name: 'AI Context Board', percent: 34, color: DASHBOARD_COLORS.accentAmber },
];

export default function ProjectProgressCard() {
  return (
    <section aria-label="Project progress" style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'linear-gradient(160deg, #04140F 0%, #0B2B22 55%, #00684A 100%)', borderRadius: 10, padding: '18px 18px 6px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: '#fff' }}>Project progress</h2>
        <a href="#" aria-label="See all project progress" style={{ color: 'rgba(255,255,255,0.6)', fontSize: 15 }}>›</a>
      </div>
      <p style={{ margin: '0 0 14px', fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>Your active workspaces</p>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20 }}>
        {PROJECTS.map((project) => (
          <a key={project.name} href="#" aria-label={`Open ${project.name}, ${project.percent} percent done`} style={{ display: 'block' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600, color: '#fff' }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: project.color, flex: 'none' }} />
                {project.name}
              </span>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.65)' }}>{project.percent}%</span>
            </div>
            <div style={{ height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.15)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${project.percent}%`, borderRadius: 3, background: project.color }} />
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}