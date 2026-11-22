/**
 * client/src/pages/KanbanPage.jsx
 * Full-featured Kanban board page for a single project: loads tasks/deliverables,
 * renders columns, handles create/move/edit/delete with optimistic UI, and exposes
 * keyboard shortcuts and filter controls.
 *
 * Hash route: `#kanban` (project-scoped via ProjectBoard.jsx or demo via KanbanDemo.jsx).
 * Consumes: KanbanBoard, TaskModal, TaskFilters, DeliverablesBoard components.
 * APIs: GET/POST/PATCH/DELETE /api/projects/:projectId/tasks, GET/PUT /api/projects/:projectId/deliverables
 *       via api/tasks.js (loadBoard, createTask, updateTask, deleteTask, saveDeliverable).
 * State: board (tasks+anchors), filters, editing task, feedback toasts, saving lock, live clock.
 *
 * Authorship (from git history across all team branches):
 * Created by Fontaine Wong (git author "Your Name") on 2026-11-16 (origin branch S1-Backup-Kanban-Fontaine, commit "feat: add prototype Kanban as a starting point for further development")
 * Contributors:
 *   - Fontaine Wong (git author "Your Name"): 6 commits
 *   - c24059454: 1 commit
 */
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
  // User preferences (WIP limits, deadline badges, deliverables banner, delete confirmation).
  const [prefs] = usePreferences();
  // Board data: { tasks: KanbanTask[], anchors: KanbanDeliverable[] } — null while loading.
  const [board, setBoard] = useState(null);
  // Load error message for retry UI.
  const [loadError, setLoadError] = useState('');
  // Incremented to force a reload (e.g. after retry click).
  const [attempt, setAttempt] = useState(0);
  // Global saving lock — prevents concurrent mutations.
  const [saving, setSaving] = useState(false);
  // Mutex ref: true while a mutate() call is in flight.
  const lock = useRef(false);
  // Tracks component mount state to ignore stale responses after unmount.
  const active = useRef(false);
  // Filter state (search, assignee, type, overdue) — synced with TaskFilters.
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  // Currently editing task: { task: KanbanTask|null, status: string } — null closes modal.
  const [editing, setEditing] = useState(null);
  // Toast feedback for last mutation: { taskId, message, error? }.
  const [feedback, setFeedback] = useState(null);
  // Live clock refreshed every 30s and on window focus — drives deadline badges.
  const [now, setNow] = useState(() => new Date());
  // Board loading effect: fetches tasks + deliverables for the project.
  // Runs on mount, projectId change, or attempt increment (retry).
  // Uses AbortController to cancel in-flight request on unmount or re-run.
  // On success: sets board, clears error, and checks sessionStorage for a pending
  // new-task flag (set by TasksItems.jsx after creating a task) to auto-open the create modal.
  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    api
      .loadBoard(projectId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setBoard(data);
          try {
            if (sessionStorage.getItem('kanban_pending_new_task') === '1') {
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
  }, [projectId, attempt]);

  // Global keyboard shortcut listener: Ctrl/Cmd+Shift+N opens new-task modal in 'todo'.
  // Event is dispatched by Header.jsx (⌘K search) and TasksItems.jsx.
  // Guarded by board existence and lock to avoid opening during save.
  useEffect(() => {
    const onNewTaskShortcut = () => {
      if (!board || lock.current) return;
      setFeedback(null);
      setEditing({ task: null, status: 'todo' });
    };
    window.addEventListener('kanban:new-task', onNewTaskShortcut);
    return () => window.removeEventListener('kanban:new-task', onNewTaskShortcut);
  }, [board]);
  // Centralized mutation wrapper: enforces single-flight lock, sets saving flag,
// clears feedback, runs the async operation, and on success calls confirm(result)
// only if component is still mounted (active.current).
// Returns the operation's promise so callers can await it (e.g. moveTask).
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
  // Live clock effect: updates `now` every 30 seconds and on window focus.
// Drives deadline badge colors (overdue, due soon) in KanbanBoard.
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  // Creates or updates a task via mutate().
// previous = editing.task (null for create, task object for edit).
// On success: optimistically updates board.tasks array, sets feedback toast,
// closes modal, and dispatches 'taskschange' event for TasksDone/Calendar sync.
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
  // Moves a task to a new stage (column) via PATCH /tasks/:id.
// Optimistic: shows "Saving status..." feedback immediately, then on success
// updates board.tasks with the returned task and shows confirmation toast.
// On failure: shows error toast with the previous stage label and instructs user to retry.
// Guards: lock, task exists, status actually changes, status is a valid STAGES value.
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
  // Deletes a task via DELETE /tasks/:id.
// If prefs.confirmBeforeDelete is true, shows native confirm dialog first.
// On success: filters task out of board.tasks, clears editing if it was that task,
// shows feedback toast, dispatches 'taskschange'.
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
// Updates a deliverable group (presentation/demo/report/documentation) via PUT /deliverables/:type.
// On success: replaces the matching anchor in board.anchors with the saved group.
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
// Opens the TaskModal for editing an existing task.
// Guarded by lock to avoid opening during a save.
  function edit(task) {
    if (lock.current) return;
    setFeedback(null);
    setEditing({ task });
  }
  // Loading / error state: shows a retry button on failure or a spinner while loading.
  // aria-busy signals loading to AT; role="alert" on error, role="status" while loading.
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
  // Compute visible tasks after applying filters (search, assignee, type, overdue).
  const visibleTasks = filterTasks(board.tasks, filters, now);
  // True if any filter is non-default — used by KanbanBoard to show "X tasks hidden" badge.
  const hasFilters = !!(
    filters.search ||
    filters.assignee !== '*' ||
    filters.type !== 'all' ||
    filters.overdue
  );
  return (
    <section className="prototype-kanban" aria-label={`${projectName} Kanban`}>
      {/* ---- Section: Skip Link ---- */}
      <a
        href="#kanban-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-[var(--accent)] focus:px-4 focus:py-3 focus:text-[var(--bg)]"
      >
        Skip to content
      </a>
      {/* ---- Section: Header ---- */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h2 className="kanban-page-title text-2xl font-semibold">Kanban Board</h2>
        {projects.length > 0 && onSelectProject ? (
          // Project switcher dropdown (shown when parent passes projects list).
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
          // Read-only project name when no switcher provided.
          <span className="text-sm text-[var(--text)]">{projectName}</span>
        )}
      </header>
      {/* ---- Section: Deliverables Banner ---- */}
      {prefs.showDeliverablesBanner && (
        <DeliverablesBoard anchors={board.anchors} onSave={saveDeliverable} busy={saving} />
      )}
      {/* ---- Section: Task Filters ---- */}
      <TaskFilters filters={filters} members={members} onChange={setFilters} />
      {/* ---- Section: Live Region for Saving Status ---- */}
      <div role="status" aria-live="polite" className="sr-only">
        {saving ? 'Saving...' : ''}
      </div>
      {/* ---- Section: Feedback Toast (when filtered out) ---- */}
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
      {/* ---- Section: Kanban Board ---- */}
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
      {/* ---- Section: Task Modal ---- */}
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
