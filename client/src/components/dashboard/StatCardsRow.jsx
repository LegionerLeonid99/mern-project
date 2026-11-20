import StatCard from './StatCard';
import { CheckListIcon, ClockIcon, WarningIcon, FolderIcon } from './dashboardIcons';
import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * Row of the four top-level dashboard stats. Values, pill labels and
 * subtitles are hardcoded for now — there's no backend route for tasks
 * or projects yet (see AGENTS.md), so this will be replaced with real
 * API data once that exists. The aria-label on each card spells out the
 * full context (count, project, status) for screen readers, since the
 * visual layout relies on position (icon/pill/number/subtitle) to
 * convey that same context sighted users pick up at a glance.
 */
export default function StatCardsRow() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
      <StatCard
        ariaLabel="Open your task list, 5 tasks across 3 projects, 2 more than last week"
        icon={<CheckListIcon size={12} />}
        pillLabel="+2 this week"
        label="My tasks"
        value={5}
        subtitle="Across 3 projects"
      />
      <StatCard
        ariaLabel="Open tasks due this week, 2 tasks, next due tomorrow"
        icon={<ClockIcon size={12} />}
        pillLabel="Next due tomorrow"
        label="Due this week"
        value={2}
        subtitle="1 task due by 3:00 PM today"
      />
      <StatCard
        ariaLabel="Open overdue tasks, 1 task in Project Alpha, needs attention"
        icon={<WarningIcon size={12} />}
        pillLabel="Needs attention"
        label="Overdue"
        value={1}
        valueColor={DASHBOARD_COLORS.accentRed}
        subtitle="From Project Alpha"
      />
      <StatCard
        ariaLabel="Open active projects, 4 projects, 1 updated today"
        icon={<FolderIcon size={12} />}
        pillLabel="1 updated today"
        label="Active projects"
        value={4}
        subtitle="3 on track, 1 at risk"
      />
    </div>
  );
}