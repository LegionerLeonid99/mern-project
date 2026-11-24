
import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from '../../api/auth';
import StatCard from './StatCard';
import { CheckListIcon, ClockIcon, WarningIcon, FolderIcon } from './dashboardIcons';
import { DASHBOARD_COLORS } from './dashboardColors';

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

function isoOffset(days) {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
}

// SPRINT 3: Empty accounts display real zero values, never demo statistics.
const EMPTY_STATS = {
  openCount: 0,
  doneCount: 0,
  dueWeekCount: 0,
  overdueCount: 0,
  projectCount: 0,
  firstProjectName: null,
};

export default function StatCardsRow() {
  const [liveStats, setLiveStats] = useState(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadStats = useCallback(async (signal) => {
    try {
      const [tasksRes, projectsRes] = await Promise.all([
        fetch(`${API_BASE}/api/tasks`, { headers: authHeaders(), signal }),
        fetch(`${API_BASE}/api/projects`, { headers: authHeaders(), signal }),
      ]);

      // SPRINT 3: Do not mistake an API failure for an empty account.
      if (!tasksRes.ok || !projectsRes.ok) {
        throw new Error('Unable to load dashboard statistics.');
      }

      const tasksJson = await tasksRes.json();
      const projJson = await projectsRes.json();

      if (
        !tasksJson?.ok ||
        !projJson?.ok ||
        !Array.isArray(tasksJson.data?.tasks) ||
        !Array.isArray(projJson.data)
      ) {
        throw new Error('Unexpected dashboard API response.');
      }

      const projects = projJson.data;
      const tasks = tasksJson.data.tasks;

      const today = isoOffset(0);
      const weekEnd = isoOffset(7);

      const openTasks = tasks.filter((t) => t.status !== 'done');
      const dueWeek = openTasks.filter(
        (t) => t.dueDate && t.dueDate >= today && t.dueDate <= weekEnd
      );
      const overdue = openTasks.filter(
        (t) => t.dueDate && t.dueDate < today
      );
      const doneCount = tasks.filter((t) => t.status === 'done').length;

      // SPRINT 3: Only count tasks assigned to the signed-in user
      // once we have a reliable user ID available to this component.
      // For now, these counts cover tasks in accessible projects.
      setLiveStats({
        openCount: openTasks.length,
        doneCount,
        dueWeekCount: dueWeek.length,
        overdueCount: overdue.length,
        projectCount: projects.length,
        firstProjectName: projects[0]?.name || null,
      });

      setLoadError(false);
    } catch (err) {
      if (err.name !== 'AbortError') {
        setLoadError(true);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    queueMicrotask(() => {
      if (!controller.signal.aborted) loadStats(controller.signal);
    });

    const onRefresh = () => loadStats();

    window.addEventListener('projectschange', onRefresh);
    window.addEventListener('taskschange', onRefresh);

    return () => {
      controller.abort();
      window.removeEventListener('projectschange', onRefresh);
      window.removeEventListener('taskschange', onRefresh);
    };
  }, [loadStats]);

  const myTasksVal = loading || loadError ? '—' : liveStats.openCount;
  const myTasksSub = loadError
    ? 'Unable to load tasks'
    : loading
      ? 'Loading tasks...'
      : `${liveStats.doneCount} completed across ${liveStats.projectCount} ${liveStats.projectCount === 1 ? 'project' : 'projects'}`;

  const dueWeekVal = loading || loadError ? '—' : liveStats.dueWeekCount;
  const dueWeekSub = loadError
    ? 'Unable to load deadlines'
    : loading
      ? 'Loading deadlines...'
      : liveStats.dueWeekCount > 0
        ? 'Scheduled in the next 7 days'
        : 'No upcoming deadlines this week';

  const overdueVal = loading || loadError ? '—' : liveStats.overdueCount;
  const overdueSub = loadError
    ? 'Unable to load deadlines'
    : loading
      ? 'Loading deadlines...'
      : liveStats.overdueCount > 0
        ? 'Past due date'
        : 'All tasks on schedule';

  const projectsVal = loading || loadError ? '—' : liveStats.projectCount;
  const projectsSub = loadError
    ? 'Unable to load projects'
    : loading
      ? 'Loading projects...'
      : liveStats.firstProjectName
        ? `Active: ${liveStats.firstProjectName}`
        : 'No projects yet';

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
      <StatCard
        href="#tasksitems"
        ariaLabel={`Open your task list, ${myTasksVal} open tasks`}
        icon={<CheckListIcon size={12} />}
        pillLabel={loadError ? 'Unavailable' : loading ? 'Loading' : `${liveStats.doneCount} done`}
        label="My tasks"
        value={myTasksVal}
        subtitle={myTasksSub}
      />
      <StatCard
        href="#tasksdue"
        ariaLabel={`Open tasks due this week, ${dueWeekVal} tasks`}
        icon={<ClockIcon size={12} />}
        pillLabel="Next 7 days"
        label="Due this week"
        value={dueWeekVal}
        subtitle={dueWeekSub}
      />
      <StatCard
        href="#tasksdue"
        ariaLabel={`Open overdue tasks, ${overdueVal} tasks`}
        icon={<WarningIcon size={12} />}
        pillLabel={loadError ? 'Unavailable' : overdueVal > 0 ? 'Needs attention' : 'On track'}
        label="Overdue"
        value={overdueVal}
        valueColor={overdueVal > 0 ? DASHBOARD_COLORS.accentRed : DASHBOARD_COLORS.textPrimary}
        subtitle={overdueSub}
      />
      <StatCard
        href="#projects"
        ariaLabel={`Open active projects, ${projectsVal} projects`}
        icon={<FolderIcon size={12} />}
        pillLabel={loadError ? 'Unavailable' : loading ? 'Loading' : 'Synced with DB'}
        label="Active projects"
        value={projectsVal}
        subtitle={projectsSub}
      />
    </div>
  );
}
