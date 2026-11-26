import { DASHBOARD_COLORS } from './dashboardColors';
import { CalendarIcon } from './dashboardIcons';

/**
 * "Upcoming Deadline" user story (non-MVP). Shows a short list of the
 * nearest deadlines (date tile + title + time/project), each a link to
 * that event, with a "View all" button pinned to the bottom of the
 * card for anything beyond this list.
 *
 * The date block (day number + month, stacked) is its own small tile
 * rather than plain inline text, to read at a glance the way a
 * physical calendar page does.
 *
 * Deadlines are hardcoded for now — there's no backend route for
 * calendar events yet (see AGENTS.md), so this will be replaced with
 * real API data once that exists.
 *
 * Only ever shows the first 3 of whatever `deadlines` it's given — this
 * card stays a short preview no matter how many deadlines actually
 * exist, with "View all" as the way to see the rest.
 *
 * Sits last in MainContent's right column, same as Recent Activity sits
 * last in the left column — both columns are stretched to equal height
 * by the grid they're in, and both of these cards are `flex: 1` within
 * their column, so whichever column has less content grows to fill the
 * leftover space. That keeps the two columns' bottom edges level
 * regardless of which side has more content.
 */
const DEFAULT_DEADLINES = [
  { day: '22', month: 'Nov', title: 'Portfolio review', time: '10:30 AM', project: 'Portfolio Site' },
  { day: '24', month: 'Nov', title: 'Sprint demo', time: '2:00 PM', project: 'CM6311 Group' },
  { day: '27', month: 'Nov', title: 'Client check-in', time: '9:00 AM', project: 'Marketing Site Revamp' },
];

export default function UpcomingCard({ deadlines = DEFAULT_DEADLINES, onViewAllClick }) {
  const visibleDeadlines = deadlines.slice(0, 3);

  return (
    <section aria-label="Upcoming" style={{ display: 'flex', flexDirection: 'column', flex: 1, background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Upcoming</h2>
        <CalendarIcon />
      </div>
      <p style={{ margin: '0 0 12px', fontSize: 12, color: DASHBOARD_COLORS.textFaint }}>Your next {visibleDeadlines.length} deadlines</p>

      {visibleDeadlines.map((deadline, index) => (
        <a
          key={deadline.title}
          href="#tasksdue"
          aria-label={`${deadline.title}, ${deadline.day} ${deadline.month}, ${deadline.time}, ${deadline.project}`}
          style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', borderRadius: 8, padding: '9px 10px', marginBottom: index === visibleDeadlines.length - 1 ? 0 : 10 }}
        >
          <div style={{ width: 32, flex: 'none', textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: DASHBOARD_COLORS.accentGreen, lineHeight: 1.1 }}>{deadline.day}</p>
            <p style={{ margin: 0, fontSize: 8.5, fontWeight: 700, letterSpacing: 0.3, textTransform: 'uppercase', color: DASHBOARD_COLORS.accentGreen }}>{deadline.month}</p>
          </div>
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{deadline.title}</p>
            <p style={{ margin: '1px 0 0', fontSize: 11, color: DASHBOARD_COLORS.textFaint }}>{deadline.time} · {deadline.project}</p>
          </div>
        </a>
      ))}

      {/* marginTop: 'auto' pins this to the bottom of the card — when
          `flex: 1` above gives the card extra height to match the column
          next to it, the gap lands here instead of stretching the
          deadline list apart. */}
      <div style={{ marginTop: 'auto', paddingTop: 12 }}>
        <button
          type="button"
          aria-label="View all upcoming deadlines"
          onClick={onViewAllClick}
          style={{ width: '100%', fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.textMuted, background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderRadius: 7, padding: 9, cursor: 'pointer' }}
        >
          View all
        </button>
      </div>
    </section>
  );
}