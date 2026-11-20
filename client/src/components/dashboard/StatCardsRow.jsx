import { useEffect, useState } from 'react';
import StatCard from './StatCard';
import { CheckListIcon, ClockIcon, WarningIcon, FolderIcon } from './dashboardIcons';
import { DASHBOARD_COLORS } from './dashboardColors';

// No Vite proxy is configured (see AGENTS.md), so API calls use the
// absolute URL rather than a relative path.
const API_BASE = 'http://localhost:5001';

/**
 * Row of the four top-level dashboard stats. "My tasks" links to the
 * Work items page and fetches its value/subtitle from
 * `GET /api/dashboard/my-tasks` (reads the existing Project + Kanban
 * Task models — current user is Demo User until real login exists, see
 * AGENTS.md); it falls back to the hardcoded default if the request
 * fails or hasn't resolved yet, so the card is never left blank.
 *
 * "Due this week", "Overdue" and "Active projects" are still hardcoded
 * for now — the same `/api/dashboard/my-tasks` response already has
 * due-this-week/overdue counts (see server/routes/dashboardRoutes.js)
 * if those get wired up next; "Active projects" would need a separate
 * call to `GET /api/projects`.
 *
 * The aria-label on each card spells out the full context (count,
 * project, status) for screen readers, since the visual layout relies
 * on position (icon/pill/number/subtitle) to convey that same context
 * sighted users pick up at a glance.
 */
export default function StatCardsRow() {
  const [myTasks, setMyTasks] = useState({ total: 5, projectCount: 3 });

  useEffect(() => {
    const controller = new AbortController();

    fetch(`${API_BASE}/api/dashboard/my-tasks`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(response)))
      .then((body) => {
        if (body.ok) setMyTasks({ total: body.data.total, projectCount: body.data.projectCount });
      })
      .catch((error) => {
        if (error.name !== 'AbortError') console.error('Could not load My tasks count:', error);
      });

    return () => controller.abort();
  }, []);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
      <StatCard
        href="#tasksitems"
        ariaLabel={`Open your task list, ${myTasks.total} tasks across ${myTasks.projectCount} projects`}
        icon={<CheckListIcon size={12} />}
        pillLabel="+2 this week"
        label="My tasks"
        value={myTasks.total}
        subtitle={`Across ${myTasks.projectCount} projects`}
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
        href="#projects"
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