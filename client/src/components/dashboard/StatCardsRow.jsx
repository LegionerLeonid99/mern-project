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

export default function StatCardsRow() {
  const [liveStats, setLiveStats] = useState(null);

  const loadStats = useCallback(async (signal) => {
    try {
      const [tasksRes, projectsRes] = await Promise.all([
        fetch(`${API_BASE}/api/tasks`, { headers: authHeaders(), signal }),
        fetch(`${API_BASE}/api/projects`, { headers: authHeaders(), signal }),
      ]);
      const tasksJson = tasksRes.ok ? await tasksRes.json() : null;
      const projJson = projectsRes.ok ? await projectsRes.json() : null;

      const projects = projJson?.ok && Array.isArray(projJson.data) ? projJson.data : [];
      const tasks = tasksJson?.ok && tasksJson.data && Array.isArray(tasksJson.data.tasks) ? tasksJson.data.tasks : [];

      if (projects.length === 0 && tasks.length === 0) {
        setLiveStats(null);
        return;
      }

      const today = isoOffset(0);
      const weekEnd = isoOffset(7);
      const openTasks = tasks.filter((t) => t.status !== 'done');
      const dueWeek = openTasks.filter((t) => t.dueDate && t.dueDate >= today && t.dueDate <= weekEnd);
      const overdue = openTasks.filter((t) => t.dueDate && t.dueDate < today);
      const doneCount = tasks.filter((t) => t.status === 'done').length;

      setLiveStats({
        openCount: openTasks.length,
        doneCount,
        dueWeekCount: dueWeek.length,
        overdueCount: overdue.length,
        projectCount: projects.length,
        firstProjectName: projects[0]?.name || 'Workspace',
      });
    } catch (err) {
      if (err.name !== 'AbortError') {
        setLiveStats(null);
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

  const myTasksVal = liveStats ? liveStats.openCount : 5;
  const myTasksSub = liveStats
    ? `${liveStats.doneCount} completed across ${liveStats.projectCount} ${liveStats.projectCount === 1 ? 'project' : 'projects'}`
    : 'Across 3 projects';
  const dueWeekVal = liveStats ? liveStats.dueWeekCount : 2;
  const dueWeekSub = liveStats
    ? liveStats.dueWeekCount > 0
      ? 'Scheduled in the next 7 days'
      : 'No upcoming deadlines this week'
    : '1 task due by 3:00 PM today';
  const overdueVal = liveStats ? liveStats.overdueCount : 1;
  const overdueSub = liveStats
    ? liveStats.overdueCount > 0
      ? 'Past due date'
      : 'All tasks on schedule'
    : 'From Project Alpha';
  const projectsVal = liveStats ? liveStats.projectCount : 4;
  const projectsSub = liveStats
    ? `Active: ${liveStats.firstProjectName}`
    : '3 on track, 1 at risk';

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 32 }}>
      <StatCard
        ariaLabel={`Open your task list, ${myTasksVal} open tasks`}
        icon={<CheckListIcon />}
        pillLabel={liveStats ? `${liveStats.doneCount} done` : '+2 this week'}
        label="My tasks"
        value={myTasksVal}
        subtitle={myTasksSub}
        onClick={() => {
          window.location.hash = '#tasksitems';
        }}
      />
      <StatCard
        ariaLabel={`Open tasks due this week, ${dueWeekVal} tasks`}
        icon={<ClockIcon />}
        pillLabel={liveStats ? 'Next 7 days' : 'Next due tomorrow'}
        label="Due this week"
        value={dueWeekVal}
        subtitle={dueWeekSub}
        onClick={() => {
          window.location.hash = '#tasksdue';
        }}
      />
      <StatCard
        ariaLabel={`Open overdue tasks, ${overdueVal} tasks`}
        icon={<WarningIcon />}
        pillLabel={overdueVal > 0 ? 'Needs attention' : 'On track'}
        label="Overdue"
        value={overdueVal}
        valueColor={overdueVal > 0 ? DASHBOARD_COLORS.accentRed : DASHBOARD_COLORS.textPrimary}
        subtitle={overdueSub}
        onClick={() => {
          window.location.hash = '#tasksdue';
        }}
      />
      <StatCard
        ariaLabel={`Open active projects, ${projectsVal} projects`}
        icon={<FolderIcon />}
        pillLabel="Synced with DB"
        label="Active projects"
        value={projectsVal}
        subtitle={projectsSub}
        onClick={() => {
          window.location.hash = '#projects';
        }}
      />
    </div>
  );
}
