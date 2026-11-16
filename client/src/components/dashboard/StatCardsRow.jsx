import StatCard from './StatCard';
import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * Row of the four top-level dashboard stats, from the wireframe.
 * Values are hardcoded for now — there's no backend route for tasks
 * or projects yet (see AGENTS.md), so these will be swapped for real
 * API data once that exists.
 */
export default function StatCardsRow() {
  return (
    <div className="grid grid-cols-4 gap-4">
      <StatCard label="My tasks" value={5} />
      <StatCard label="Due this week" value={2} />
      <StatCard label="Overdue" value={1} valueColor={DASHBOARD_COLORS.accentGreen} />
      <StatCard label="Active projects" value={4} />
    </div>
  );
}