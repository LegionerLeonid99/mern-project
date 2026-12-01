// Personal Calendar page for assigned tasks across projects.
import { useState } from 'react';
import ProjectCalendar from './ProjectCalendar.jsx';
import TaskFilters from './TaskFilters.jsx';
import { retryButtonClass } from './kanbanViewConstants.js';
import * as api from '../../api/tasks.js';
import { getSession } from '../../api/auth.js';
import { EMPTY_FILTERS } from '../../utils/kanban.js';
import { recordProjectVisit } from '../../utils/recentProjects.js';
import { filterTasks } from '../../utils/taskFilters.js';
import useKanbanLoad from '../../utils/useKanbanLoad.js';

async function loadAssignedTasks(signal) {
  if (!getSession()?.token) {
    window.location.replace('#login');
    return null;
  }
  try {
    return await api.loadPersonalCalendar(signal);
  } catch (error) {
    if (error.status !== 401) throw error;
    if (!signal.aborted) window.location.replace('#login');
    return null;
  }
}

export function PersonalCalendar() {
  const { data, status, message, retry } = useKanbanLoad(loadAssignedTasks);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const now = new Date();

  const projects = data?.projects ?? [];
  const projectNames = new Map(projects.map(({ id, name }) => [id, name]));
  const tasks = data?.tasks ?? [];
  const visibleTasks = filterTasks(tasks, filters, now);

  return (
    <section className="prototype-kanban" aria-labelledby="personal-calendar-title">
      <header className="mb-6 space-y-3">
        <nav aria-label="Personal Calendar breadcrumb">
          <ol className="m-0 flex list-none items-center gap-1.5 p-0 text-xs text-[var(--text)]">
            <li>
              <a href="#home" className="rounded-sm hover:text-[var(--text-h)] hover:underline">
                Home
              </a>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-semibold text-[var(--text-h)]">
              Calendar
            </li>
          </ol>
        </nav>
        <div>
          <h1
            id="personal-calendar-title"
            className="!m-0 !text-2xl/8 !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]/9"
          >
            Personal Calendar
          </h1>
          <p className="mt-1 text-xs text-[var(--text)]">
            See what’s due across your projects and plan your work in one place.
          </p>
        </div>
      </header>
      {status === 'loading' && (
        <p role="status" className="text-sm">
          Loading assigned tasks…
        </p>
      )}
      {status === 'error' && (
        <div className="space-y-2">
          <p role="alert" className="text-sm">
            {message}
          </p>
          <button type="button" className={retryButtonClass} onClick={() => retry()}>
            Retry
          </button>
        </div>
      )}
      {status === 'success' && (
        <>
          <TaskFilters filters={filters} projects={projects} onChange={setFilters} />
          {!visibleTasks.length && (
            <p role="status" className="mb-4 rounded-md border border-[var(--border)] p-3 text-sm">
              {tasks.length
                ? 'No assigned tasks match these filters.'
                : 'No tasks are assigned to you yet.'}
            </p>
          )}
          <ProjectCalendar
            tasks={visibleTasks}
            projectNames={projectNames}
            now={now}
            undatedActionLabel="Go to Project"
            onOpenTask={(task) => {
              recordProjectVisit(task.projectId, projectNames.get(task.projectId));
              window.location.hash = '#kanban?view=board';
            }}
          />
        </>
      )}
    </section>
  );
}
