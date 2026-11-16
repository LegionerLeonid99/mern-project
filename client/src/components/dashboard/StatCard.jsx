import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * A single summary metric on the dashboard (e.g. "My tasks: 5").
 *
 * The "Overdue" stat is shown in green rather than red — the team
 * decided against red because it reads as more alarming than a single
 * overdue task warrants at this stage of the project. The aria-label
 * below makes sure the number/label pairing still comes through for
 * screen readers, since colour isn't relied on to carry meaning here.
 */
export default function StatCard({ label, value, valueColor = DASHBOARD_COLORS.textPrimary }) {
  return (
    <div
      className="rounded-lg border border-gray-200 border-t-2 border-t-[#00684A] bg-white p-4"
      role="group"
      aria-label={`${label}: ${value}`}
    >
      <p className="text-sm" style={{ color: DASHBOARD_COLORS.textMuted }}>
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold" style={{ color: valueColor }}>
        {value}
      </p>
    </div>
  );
}