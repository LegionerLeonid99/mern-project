import '../components/kanban/kanban.css';
import { useEffect, useRef, useState } from 'react';
import KanbanBoard from '../components/kanban/KanbanBoard.jsx';
import TaskModal from '../components/kanban/TaskModal.jsx';
import TaskFilters from '../components/kanban/TaskFilters.jsx';
import DeliverablesBoard from '../components/kanban/DeliverablesBoard.jsx';
import { EMPTY_FILTERS, STAGES } from '../utils/kanban.js';
import * as api from '../api/tasks.js';
import { filterTasks } from '../utils/taskFilters.js';
import { usePreferences } from '../utils/preferences.js';
import { recordView } from '../utils/recentViews.js';

// Project identity and members belong to the parent project page.
export default function KanbanPage({
  projectId,
  projectName = 'Project',
  members = [],
  projects = [],
  onSelectProject,
}) {
  if (!projectId) return <p>Select a project to view its Kanban board.</p>;
  return (
    <ProjectKanban
      key={projectId}
      {...{ projectId, projectName, members, projects, onSelectProject }}
    />
  );
}
function ProjectKanban({ projectId, projectName, members, projects, onSelectProject }) {
  const [prefs] = usePreferences();
  const [board, setBoard] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const active = useRef(false);
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  const [editing, setEditing] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    api
      .loadBoard(projectId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setBoard(data);
          try {
            // Dashboard widgets (ForYouSection's "Assigned to me" rows,
            // AIContextPanel's "Most recent" list) link straight to a
            // specific task rather than just the board — see
            // utils/taskLinks.js. That util already selects this task's
            // project before navigating here; this is the other half:
            // once this project's board has loaded, open that task's
            // edit modal automatically. Checked before the new-task flag
            // below since the two are mutually exclusive in practice.
            const pendingTaskId = sessionStorage.getItem('kanban_pending_open_task');
            if (pendingTaskId) {
              sessionStorage.removeItem('kanban_pending_open_task');
              const match = data.tasks.find((task) => task.id === pendingTaskId);
              if (match) {
                setEditing({ task: match });
                // This IS the "recently viewed" entry for a task opened via
                // a dashboard deep link — taskLinks.js deliberately skips
                // logging the project visit for this case (see its
                // comment), so this is the only view recorded.
                recordView({ type: 'task', id: match.id, title: match.title, subtitle: projectName, projectId });
              }
            } else if (sessionStorage.getItem('kanban_pending_new_task') === '1') {
              sessionStorage.removeItem('kanban_pending_new_task');
              setEditing({ task: null, status: 'todo' });
            }
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(error.message);
      });
    return () => {
      active.current = false;
      controller.abort();
    };
  }, [projectId, attempt, projectName]);

  useEffect(() => {
    const onNewTaskShortcut = () => {
      if (!board || lock.current) return;
      setFeedback(null);
      setEditing({ task: null, status: 'todo' });
    };
    window.addEventListener('kanban:new-task', onNewTaskShortcut);
    return () => window.removeEventListener('kanban:new-task', onNewTaskShortcut);
  }, [board]);
  async function mutate(operation, confirm) {
    if (lock.current) throw new Error('Please wait for the current save to finish.');
    lock.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await operation();
      if (active.current) confirm(result);
      return result;
    } finally {
      lock.current = false;
      if (active.current) setSaving(false);
    }
  }
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  function saveTask(fields) {
    const previous = editing.task;
    return mutate(
      () =>
        previous
          ? api.updateTask(projectId, previous.id, fields)
          : api.createTask(projectId, fields),
      (task) => {
        setBoard((current) => ({
          ...current,
          tasks: previous
            ? current.tasks.map((item) => (item.id === task.id ? task : item))
            : [...current.tasks, task],
        }));
        setFeedback({ taskId: task.id, message: previous ? 'Task saved.' : 'Task created.' });
        setEditing(null);
        window.dispatchEvent(new Event('taskschange'));
      },
    );
  }
  async function moveTask(id, status) {
    const previous = board.tasks.find((task) => task.id === id);
    if (
      lock.current ||
      !previous ||
      previous.status === status ||
      !STAGES.some((stage) => stage.id === status)
    )
      return;
    try {
      const request = mutate(
        () => api.updateTask(projectId, id, { status }),
        (task) => {
          setBoard((current) => ({
            ...current,
            tasks: current.tasks.map((item) => (item.id === id ? task : item)),
          }));
          setFeedback({
            taskId: id,
            message: `Moved to ${STAGES.find((stage) => stage.id === task.status)?.label || task.status}.`,
          });
          window.dispatchEvent(new Event('taskschange'));
        },
      );
      setFeedback({ taskId: id, message: 'Saving status...' });
      await request;
    } catch (error) {
      if (active.current)
        setFeedback({
          taskId: id,
          error: true,
          message: `${error.message} Task remains in ${STAGES.find((stage) => stage.id === previous.status).label}. Drag again to retry.`,
        });
    }
  }
  function deleteTask(id) {
    if (
      prefs.confirmBeforeDelete &&
      !window.confirm('Are you sure you want to permanently delete this task?')
    ) {
      return Promise.resolve();
    }
    return mutate(
      () => api.deleteTask(projectId, id),
      () => {
        setBoard((current) => ({
          ...current,
          tasks: current.tasks.filter((task) => task.id !== id),
        }));
        setEditing(null);
        setFeedback({ taskId: null, message: 'Task deleted.' });
        window.dispatchEvent(new Event('taskschange'));
      },
    );
  }
  function saveDeliverable(group) {
    return mutate(
      () => api.saveDeliverable(projectId, group.type, group.links),
      (saved) => {
        setBoard((current) => ({
          ...current,
          anchors: current.anchors.map((anchor) => (anchor.type === saved.type ? saved : anchor)),
        }));
      },
    );
  }
  function edit(task) {
    if (lock.current) return;
    setFeedback(null);
    setEditing({ task });
    // Logs this as a "recently viewed" entry (see utils/recentViews.js) —
    // the other place a task's edit modal opens, besides the dashboard
    // deep-link auto-open above.
    recordView({ type: 'task', id: task.id, title: task.title, subtitle: projectName, projectId });
  }
  if (!board)
    return (
      <section
        className="prototype-kanban"
        aria-label={`${projectName} Kanban`}
        aria-busy={!loadError}
      >
        <h2 className="kanban-page-title">Kanban Board</h2>
        {loadError ? (
          <div>
            <p role="alert" className="my-3 text-sm">
              {loadError}
            </p>
            <button
              type="button"
              className="min-h-11 rounded-md border border-[var(--border-strong)] px-4 py-2"
              onClick={() => {
                setLoadError('');
                setAttempt((value) => value + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : (
          <p role="status" className="my-3 text-sm">
            Loading board...
          </p>
        )}
      </section>
    );
  const visibleTasks = filterTasks(board.tasks, filters, now);
  const hasFilters = !!(
    filters.search ||
    filters.assignee !== '*' ||
    filters.type !== 'all' ||
    filters.overdue
  );
  return (
    <section className="prototype-kanban" aria-label={`${projectName} Kanban`}>
      <a
        href="#kanban-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-[var(--accent)] focus:px-4 focus:py-3 focus:text-[var(--bg)]"
      >
        Skip to content
      </a>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h2 className="kanban-page-title text-2xl font-semibold">Kanban Board</h2>
        {projects.length > 0 && onSelectProject ? (
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text)]">
            <span>Project</span>
            <select
              aria-label="Select project"
              value={projectId}
              onChange={(event) => onSelectProject(event.target.value)}
              className="min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--code-bg)] px-3 py-1 text-sm font-medium text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="text-sm text-[var(--text)]">{projectName}</span>
        )}
      </header>
      {prefs.showDeliverablesBanner && (
        <DeliverablesBoard anchors={board.anchors} onSave={saveDeliverable} busy={saving} />
      )}
      <TaskFilters filters={filters} members={members} onChange={setFilters} />
      <div role="status" aria-live="polite" className="sr-only">
        {saving ? 'Saving...' : ''}
      </div>
      {feedback && !visibleTasks.some((task) => task.id === feedback.taskId) && (
        <div className="mb-3 flex items-center gap-2 text-xs text-[var(--text)]">
          <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>
          <button
            type="button"
            aria-label="Dismiss task message"
            className="inline-flex h-6 w-6 items-center justify-center rounded hover:text-[var(--accent)]"
            onClick={() => {
              setFeedback(null);
              document.getElementById('kanban-main')?.focus();
            }}
          >
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
      )}
      <div
        id="kanban-main"
        tabIndex={-1}
        aria-label="Task board"
        className="min-w-0 overflow-x-auto"
      >
        <KanbanBoard
          tasks={visibleTasks}
          members={members}
          now={now}
          onEdit={edit}
          onMove={moveTask}
          busy={saving}
          feedback={feedback}
          onDismissFeedback={() => setFeedback(null)}
          onCreate={(status) => {
            if (lock.current) return;
            setFeedback(null);
            setEditing({ task: null, status });
          }}
          hasFilters={hasFilters}
          showWipLimits={prefs.showWipLimits}
          showDeadlineBadges={prefs.showDeadlineBadges}
        />
      </div>
      {editing && (
        <TaskModal
          task={editing.task}
          initialStatus={editing.status}
          stages={STAGES}
          team={members}
          onSave={saveTask}
          onDelete={deleteTask}
          onClose={() => {
            if (!lock.current) setEditing(null);
          }}
        />
      )}
    </section>
  );
}