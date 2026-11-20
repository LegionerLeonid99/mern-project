import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * "AI Context" summary panel — the app's key differentiator: a running
 * count of how many of the user's tasks have an AI prompt logged
 * against them, a progress bar for that ratio, and a shortcut to the
 * two most recently logged ones.
 *
 * Rendered as a gradient-filled <section> with no border (unlike the
 * white bordered cards elsewhere on the dashboard), so it visually
 * stands apart from ordinary stat/content cards rather than looking
 * like one more of them. The fill layers a soft purple radial glow in
 * the top-left corner over the base linear gradient, giving it some
 * depth instead of reading as a single flat tint.
 *
 * activeTaskCount/totalTaskCount and the "most recent" task list are
 * hardcoded for now — there's no backend route for AI-context data yet
 * (see AGENTS.md), so this will be replaced with real API data once
 * that exists.
 */
const DEFAULT_RECENT_TASKS = [
  { title: 'Fix login validation bug', project: 'Project Alpha', loggedAgo: '1h ago' },
  { title: 'Update onboarding wiki', project: 'CM6311 Group Project', loggedAgo: '1 day ago' },
];

export default function AIContextPanel({
  activeTaskCount = 3,
  totalTaskCount = 5,
  recentTasks = DEFAULT_RECENT_TASKS,
  onViewAllClick,
}) {
  const percent = Math.round((activeTaskCount / totalTaskCount) * 100);

  return (
    <section
      aria-label="AI context"
      style={{
        background: 'radial-gradient(120% 140% at 10% 0%, rgba(192,132,252,0.28) 0%, rgba(192,132,252,0) 55%), linear-gradient(155deg, #EDE1FB 0%, #F3EBFC 40%, #F1F2F4 100%)',
        borderRadius: 10,
        padding: 16,
      }}
    >
      <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>AI context</h2>
      <p style={{ margin: '2px 0 0', fontSize: 12, color: DASHBOARD_COLORS.aiContextText }}>Tasks with a prompt logged</p>

      <p style={{ margin: '14px 0 0', fontSize: 26, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary, lineHeight: 1.1 }}>
        {activeTaskCount}{' '}
        <span style={{ fontSize: 14, fontWeight: 600, color: DASHBOARD_COLORS.aiContextText }}>of {totalTaskCount} active tasks</span>
      </p>

      <div style={{ height: 5, borderRadius: 3, background: 'rgba(147,51,234,0.14)', overflow: 'hidden', marginTop: 10 }}>
        <div
          style={{ height: '100%', width: `${percent}%`, borderRadius: 3, background: `linear-gradient(90deg, ${DASHBOARD_COLORS.accentPurpleLight} 0%, ${DASHBOARD_COLORS.accentPurpleDeep} 100%)` }}
        />
      </div>

      <div style={{ margin: '16px 0 0' }}>
        <p style={{ margin: '0 0 3px', fontSize: 10, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: DASHBOARD_COLORS.aiContextLabel }}>
          Most recent
        </p>
        {recentTasks.map((task, index) => (
          <div key={task.title} style={{ marginTop: index === 0 ? 0 : 10 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: DASHBOARD_COLORS.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {task.title}
            </p>
            <p style={{ margin: '2px 0 0', fontSize: 11.5, color: DASHBOARD_COLORS.aiContextText }}>
              {task.project} · logged {task.loggedAgo}
            </p>
          </div>
        ))}
      </div>

      <a
        href="#"
        aria-label="View all tasks with AI context logged"
        onClick={onViewAllClick}
        style={{ display: 'block', marginTop: 14, fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.accentPurpleDeep }}
      >
        View all →
      </a>
    </section>
  );
}