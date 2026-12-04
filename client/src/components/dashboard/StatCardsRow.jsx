import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from '../../api/auth';
import { fetchMyTaskStats } from '../../api/dashboard';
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
  const [myTaskStats, setMyTaskStats] = useState(null);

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
        (t) => t.dueDate && t.dueDate >= today && t.dueDate <= weekEnd,
      );
      const overdue = openTasks.filter((t) => t.dueDate && t.dueDate < today);
      const doneCount = tasks.filter((t) => t.status === 'done').length;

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

  const loadMyTaskStats = useCallback(() => {
    fetchMyTaskStats()
      .then((data) => setMyTaskStats(data))
      .catch(() => setMyTaskStats(null));
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        loadStats(controller.signal);
        loadMyTaskStats();
      }
    });

    const onRefresh = () => {
      loadStats();
      loadMyTaskStats();
    };

    window.addEventListener('projectschange', onRefresh);
    window.addEventListener('taskschange', onRefresh);
    window.addEventListener('sessionchange', onRefresh);
    return () => {
      controller.abort();
      window.removeEventListener('projectschange', onRefresh);
      window.removeEventListener('taskschange', onRefresh);
      window.removeEventListener('sessionchange', onRefresh);
    };
  }, [loadStats, loadMyTaskStats]);

  const myTasksVal = loadError ? '—' : loading && !myTaskStats ? '—' : (myTaskStats ? myTaskStats.total : liveStats.openCount);
  const myTasksSub = loadError
    ? 'Unable to load tasks'
    : loading && !myTaskStats
      ? 'Loading tasks...'
      : myTaskStats
        ? myTaskStats.projectCount > 0
          ? `Across ${myTaskStats.projectCount} ${myTaskStats.projectCount === 1 ? 'project' : 'projects'}`
          : 'Nothing assigned to you yet'
        : `${liveStats.doneCount} completed across ${liveStats.projectCount} ${liveStats.projectCount === 1 ? 'project' : 'projects'}`;

  const dueWeekVal = loadError ? '—' : loading && !myTaskStats ? '—' : (myTaskStats ? myTaskStats.dueThisWeek : liveStats.dueWeekCount);
  const dueWeekSub = loadError
    ? 'Unable to load deadlines'
    : loading && !myTaskStats
      ? 'Loading deadlines...'
      : dueWeekVal > 0
        ? 'Scheduled in the next 7 days'
        : 'No upcoming deadlines this week';

  const overdueVal = loadError ? '—' : loading && !myTaskStats ? '—' : (myTaskStats ? myTaskStats.overdue : liveStats.overdueCount);
  const overdueSub = loadError
    ? 'Unable to load deadlines'
    : loading && !myTaskStats
      ? 'Loading deadlines...'
      : overdueVal > 0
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

  // Compact 2x2 grid on phones (pill + caption hidden in StatCard so all four
  // fit at the top without scrolling), 2 up to lg, and the full 4-col row from lg (matches
  // MainContent's lg split so the card edges line up with the panels below).
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      <StatCard
        href="#tasksitems?mine=1"
        ariaLabel={`Open your task list, ${myTasksVal} open tasks`}
        icon={<CheckListIcon size={12} />}
        pillLabel={
          loadError
            ? 'Unavailable'
            : loading && !myTaskStats
              ? 'Loading'
              : myTaskStats
                ? myTaskStats.overdue > 0
                  ? `${myTaskStats.overdue} overdue`
                  : myTaskStats.dueThisWeek > 0
                    ? `${myTaskStats.dueThisWeek} due this week`
                    : 'All caught up'
                : `${liveStats.doneCount} done`
        }
        label="My tasks"
        value={myTasksVal}
        subtitle={myTasksSub}
      />
      <StatCard
        href="#tasksdue?mine=1&due=soon"
        ariaLabel={`Open tasks due this week, ${dueWeekVal} tasks`}
        icon={<ClockIcon size={12} />}
        pillLabel={loadError ? 'Unavailable' : loading && !myTaskStats ? 'Loading' : 'Next 7 days'}
        label="Due this week"
        value={dueWeekVal}
        subtitle={dueWeekSub}
      />
      <StatCard
        href="#tasksdue?mine=1&due=overdue"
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
        pillLabel={
          loadError
            ? 'Unavailable'
            : loading
              ? 'Loading'
              : projectsVal > 0
                ? 'In progress'
                : 'Get started'
        }
        label="Active projects"
        value={projectsVal}
        subtitle={projectsSub}
      />
    </div>
  );
}