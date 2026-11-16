import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * "Upcoming Deadline" user story (non-MVP). Shows the single nearest
 * deadline rather than a list — the team's wireframe only surfaces one
 * date tile here, with "View calendar" as the route to see everything
 * else, so this card stays lightweight.
 *
 * flex-1 + the button's margin-top: auto keeps the button pinned to the
 * bottom of the card even when it sits next to the taller
 * ProjectProgressCard in the sidebar column.
 */
export default function UpcomingCard({ eventTitle, eventDate, onViewCalendarClick }) {
  return (
    <div className="flex flex-1 flex-col rounded-lg border border-gray-200 bg-white p-4">
      <p className="mb-3 text-sm font-medium" style={{ color: DASHBOARD_COLORS.textPrimary }}>
        Upcoming
      </p>

      <div className="rounded-md border border-gray-200 p-3">
        <p className="text-sm font-medium" style={{ color: DASHBOARD_COLORS.textPrimary }}>
          {eventTitle}
        </p>
        <p className="text-xs" style={{ color: DASHBOARD_COLORS.textMuted }}>
          {eventDate}
        </p>
      </div>

      <button
        type="button"
        onClick={onViewCalendarClick}
        className="mt-auto rounded-md border px-3 py-2 text-sm font-medium"
        style={{ borderColor: DASHBOARD_COLORS.accentGreen, color: DASHBOARD_COLORS.accentGreen }}
      >
        View calendar
      </button>
    </div>
  );
}