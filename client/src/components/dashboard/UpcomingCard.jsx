import { DASHBOARD_COLORS } from './dashboardColors';
import { CalendarIcon } from './dashboardIcons';

/**
 * "Upcoming Deadline" user story (non-MVP). Shows only the single
 * nearest deadline rather than a list — the wireframe surfaces one
 * date tile here, with "View calendar" as the route to see everything
 * else, so this card stays lightweight rather than duplicating a full
 * calendar view.
 *
 * The date block (day number + month, stacked) is its own small tile
 * rather than plain inline text, to read at a glance the way a
 * physical calendar page does.
 */
export default function UpcomingCard({ eventDay, eventMonth, eventTitle, eventTime, eventProject, onViewCalendarClick }) {
  return (
    <section aria-label="Upcoming" style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#fff', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Upcoming</h2>
        <CalendarIcon />
      </div>
      <p style={{ margin: '0 0 14px', fontSize: 12, color: DASHBOARD_COLORS.textFaint }}>Your next deadline</p>

      <a
        href="#tasksdue"
        aria-label={`${eventTitle}, ${eventDay} ${eventMonth}, ${eventTime}, ${eventProject}`}
        style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(0,104,74,0.04)', border: '1px solid rgba(0,104,74,0.15)', borderRadius: 8, padding: '10px 12px', marginBottom: 14 }}
      >
        <div style={{ width: 40, flex: 'none', textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: DASHBOARD_COLORS.accentGreen, lineHeight: 1.1 }}>{eventDay}</p>
          <p style={{ margin: 0, fontSize: 9.5, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: DASHBOARD_COLORS.accentGreen }}>{eventMonth}</p>
        </div>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: DASHBOARD_COLORS.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{eventTitle}</p>
          <p style={{ margin: '2px 0 0', fontSize: 11.5, color: DASHBOARD_COLORS.textFaint }}>{eventTime} · {eventProject}</p>
        </div>
      </a>

      {/* mt-auto equivalent (marginTop: 'auto') keeps this pinned to the
          bottom of the card even though the card above it
          (ProjectProgressCard) is a different height. */}
      <button
        type="button"
        aria-label="View calendar"
        onClick={onViewCalendarClick}
        style={{ width: '100%', marginTop: 'auto', fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.textMuted, background: '#fff', border: `1px solid ${DASHBOARD_COLORS.border}`, borderRadius: 7, padding: 9, cursor: 'pointer' }}
      >
        View calendar
      </button>
    </section>
  );
}