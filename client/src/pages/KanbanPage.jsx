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

// SPRINT 3 - Access the authenticated user's account information.
import { getSession } from '../api/auth.js';

// Project identity and members belong to the parent project page.
// SPRINT 3 - Corrected projectId parameter syntax.
// SPRINT 3 - Receive project-specific RBAC permissions.
export default function KanbanPage({
  projectId,
  projectName = 'Project',
  members = [],
  projects = [],
  onSelectProject,
  permissions = [],
  currentUserRole = '',
}) {
  if (!projectId) {
    return <p>Select a project to view its Kanban board.</p>;
  }

  return (
    <ProjectKanban
      key={projectId}
      projectId={projectId}
      projectName={projectName}
      members={members}
      projects={projects}
      onSelectProject={onSelectProject}
      permissions={permissions}
      currentUserRole={currentUserRole}
    />
  );
}

function ProjectKanban({
  projectId,
  projectName,
  members,
  projects,
  onSelectProject,
  permissions,
  currentUserRole,
}) {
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

  // SPRINT 3 - Identify task ownership by authenticated user ID.
  const session = getSession();

  const currentUserId = String(
    session?.user?.id || session?.user?._id || ''
  );

  // SPRINT 3 - Permissions come from the project backend.
  const hasPermission = (permission) =>
    Array.isArray(permissions) &&
    permissions.includes(permission);

  const canCreateTasks = hasPermission('create_tasks');
  const canEditAllTasks = hasPermission('edit_all_tasks');
  const canEditOwnTasks = hasPermission('edit_own_tasks');
  const canAssignTasks = hasPermission('assign_tasks');

  // SPRINT 3 - Separate deleting any task from deleting own tasks.
  const canDeleteTasks = hasPermission('delete_tasks');
  const canDeleteOwnTasks = hasPermission('delete_own_tasks');

  // SPRINT 3 - Contributors can edit deliverables without
  // permission to change project settings.
  const canEditDeliverables = hasPermission('edit_deliverables');

  function isOwnTask(task) {
    return Boolean(
      task &&
      currentUserId &&
      task.assigneeUserId &&
      String(task.assigneeUserId) === currentUserId
    );
  }

  // SPRINT 3 - Managers can edit any task.
  // Contributors can edit only their assigned tasks.
  function canEditTask(task) {
    return Boolean(
      task &&
      (
        canEditAllTasks ||
        (canEditOwnTasks && isOwnTask(task))
      )
    );
  }

  // SPRINT 3 - Check deletion permission for each task.
  function canDeleteTask(task) {
    return Boolean(
      task &&
      (
        canDeleteTasks ||
        (canDeleteOwnTasks && isOwnTask(task))
      )
    );
  }

  // Moving a task changes its status, so content-edit
  // permission is required.
  function canMoveTask(task) {
    return canEditTask(task);
  }

  const canEditModalContent = editing
    ? editing.task
      ? canEditTask(editing.task)
      : canCreateTasks
    : false;

  useEffect(() => {
    active.current = true;
    const controller = new AbortController();

    api
      .loadBoard(projectId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;

        setBoard(data);
        setLoadError('');

        try {
          if (
            sessionStorage.getItem(
              'kanban_pending_new_task'
            ) === '1'
          ) {
            sessionStorage.removeItem(
              'kanban_pending_new_task'
            );

            // SPRINT 3 - Only permitted users can open
            // task creation from a pending shortcut.
            if (canCreateTasks) {
              setEditing({
                task: null,
                status: 'todo',
              });
            }
          }
        } catch {
          // Ignore storage errors.
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setLoadError(error.message);
        }
      });

    return () => {
      active.current = false;
      controller.abort();
    };
  }, [projectId, attempt, canCreateTasks]);

  useEffect(() => {
    const onNewTaskShortcut = () => {
      if (!board || lock.current || !canCreateTasks) {
        return;
      }

      setFeedback(null);
      setEditing({
        task: null,
        status: 'todo',
      });
    };

    window.addEventListener(
      'kanban:new-task',
      onNewTaskShortcut
    );

    return () => {
      window.removeEventListener(
        'kanban:new-task',
        onNewTaskShortcut
      );
    };
  }, [board, canCreateTasks]);

  async function mutate(operation, confirm) {
    if (lock.current) {
      throw new Error(
        'Please wait for the current save to finish.'
      );
    }

    lock.current = true;
    setSaving(true);
    setFeedback(null);

    try {
      const result = await operation();

      if (active.current) {
        confirm(result);
      }

      return result;
    } finally {
      lock.current = false;

      if (active.current) {
        setSaving(false);
      }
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

  async function saveTask(fields) {
    if (!editing) {
      throw new Error('No task is currently selected.');
    }

    const previous = editing.task;

    // SPRINT 3 - Observers cannot create tasks.
    if (!previous && !canCreateTasks) {
      throw new Error(
        'You do not have permission to create tasks.'
      );
    }

    let permittedFields = {};

    if (previous) {
      const editableContentFields = [
        'title',
        'description',
        'type',
        'status',
        'dueDate',
        'context',
        'contextTool',
      ];

      // SPRINT 3 - Only submit content changes when
      // this user can edit the selected task.
      if (canEditTask(previous)) {
        for (const key of editableContentFields) {
          if (!Object.hasOwn(fields, key)) {
            continue;
          }

          const oldValue = previous[key] ?? null;
          const newValue = fields[key] ?? null;

          if (oldValue !== newValue) {
            permittedFields[key] = fields[key];
          }
        }
      }

      // SPRINT 3 - Assignment is independent of
      // permission to edit task content.
      if (
        canAssignTasks &&
        Object.hasOwn(fields, 'assigneeUserId')
      ) {
        const oldAssignee = String(
          previous.assigneeUserId || ''
        );

        const newAssignee = String(
          fields.assigneeUserId || ''
        );

        if (oldAssignee !== newAssignee) {
          permittedFields.assigneeUserId =
            fields.assigneeUserId || null;
        }
      }

      if (!canEditTask(previous) && !canAssignTasks) {
        throw new Error(
          'You do not have permission to edit this task.'
        );
      }

      if (Object.keys(permittedFields).length === 0) {
        setEditing(null);
        return previous;
      }
    } else {
      permittedFields = { ...fields };

      if (!canAssignTasks) {
        delete permittedFields.assigneeUserId;
      }
    }

    return mutate(
      () =>
        previous
          ? api.updateTask(
              projectId,
              previous.id,
              permittedFields
            )
          : api.createTask(
              projectId,
              permittedFields
            ),
      (task) => {
        setBoard((current) => ({
          ...current,
          tasks: previous
            ? current.tasks.map((item) =>
                item.id === task.id ? task : item
              )
            : [...current.tasks, task],
        }));

        setFeedback({
          taskId: task.id,
          message: previous
            ? 'Task saved.'
            : 'Task created.',
        });

        setEditing(null);
        window.dispatchEvent(new Event('taskschange'));
      }
    );
  }

  async function moveTask(id, status) {
    const previous = board?.tasks.find(
      (task) => task.id === id
    );

    if (
      lock.current ||
      !previous ||
      previous.status === status ||
      !STAGES.some((stage) => stage.id === status)
    ) {
      return;
    }

    // SPRINT 3 - Only authorised users can move tasks.
    if (!canMoveTask(previous)) {
      setFeedback({
        taskId: id,
        error: true,
        message:
          'You do not have permission to move this task.',
      });

      return;
    }

    try {
      const request = mutate(
        () =>
          api.updateTask(projectId, id, { status }),
        (task) => {
          setBoard((current) => ({
            ...current,
            tasks: current.tasks.map((item) =>
              item.id === id ? task : item
            ),
          }));

          setFeedback({
            taskId: id,
            message: `Moved to ${
              STAGES.find(
                (stage) => stage.id === task.status
              )?.label || task.status
            }.`,
          });

          window.dispatchEvent(
            new Event('taskschange')
          );
        }
      );

      setFeedback({
        taskId: id,
        message: 'Saving status...',
      });

      await request;
    } catch (error) {
      if (active.current) {
        setFeedback({
          taskId: id,
          error: true,
          message: `${error.message} Task remains in ${
            STAGES.find(
              (stage) => stage.id === previous.status
            )?.label || previous.status
          }. Drag again to retry.`,
        });
      }
    }
  }

  function deleteTask(id) {
    // SPRINT 3 - Look up the actual task before
    // deciding whether deletion is allowed.
    const selectedTask = board?.tasks.find(
      (task) => String(task.id) === String(id)
    );

    if (!canDeleteTask(selectedTask)) {
      return Promise.reject(
        new Error(
          'You do not have permission to delete this task.'
        )
      );
    }

    if (
      prefs.confirmBeforeDelete &&
      !window.confirm(
        'Are you sure you want to permanently delete this task?'
      )
    ) {
      return Promise.resolve();
    }

    return mutate(
      () => api.deleteTask(projectId, id),
      () => {
        setBoard((current) => ({
          ...current,
          tasks: current.tasks.filter(
            (task) => String(task.id) !== String(id)
          ),
        }));

        setEditing(null);

        setFeedback({
          taskId: null,
          message: 'Task deleted.',
        });

        window.dispatchEvent(
          new Event('taskschange')
        );
      }
    );
  }

  function saveDeliverable(group) {
    // SPRINT 3 - All contributors can edit deliverables.
    // Observers cannot.
    if (!canEditDeliverables) {
      return Promise.reject(
        new Error(
          'You do not have permission to edit deliverables.'
        )
      );
    }

    return mutate(
      () =>
        api.saveDeliverable(
          projectId,
          group.type,
          group.links
        ),
      (saved) => {
        setBoard((current) => ({
          ...current,
          anchors: current.anchors.map((anchor) =>
            anchor.type === saved.type
              ? saved
              : anchor
          ),
        }));
      }
    );
  }

  function edit(task) {
    if (lock.current) return;

    // SPRINT 3 - Observers may open tasks in view mode.
    if (!hasPermission('view_tasks')) return;

    setFeedback(null);
    setEditing({ task });
  }

  if (!board) {
    return (
      <section
        className="prototype-kanban"
        aria-label={`${projectName} Kanban`}
        aria-busy={!loadError}
      >
        <h2 className="kanban-page-title">
          Kanban Board
        </h2>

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
  }

  const visibleTasks = filterTasks(
    board.tasks,
    filters,
    now
  );

  const hasFilters = !!(
    filters.search ||
    filters.assignee !== '*' ||
    filters.type !== 'all' ||
    filters.overdue
  );

  return (
    <section
      className="prototype-kanban"
      aria-label={`${projectName} Kanban`}
    >
      <a
        href="#kanban-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-[var(--accent)] focus:px-4 focus:py-3 focus:text-[var(--bg)]"
      >
        Skip to content
      </a>

      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h2 className="kanban-page-title text-2xl font-semibold">
          Kanban Board
        </h2>

        {projects.length > 0 && onSelectProject ? (
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text)]">
            <span>Project</span>

            <select
              aria-label="Select project"
              value={projectId}
              onChange={(event) =>
                onSelectProject(event.target.value)
              }
              className="min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--code-bg)] px-3 py-1 text-sm font-medium text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              {projects.map((project) => (
                <option
                  key={project.id}
                  value={project.id}
                >
                  {project.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="text-sm text-[var(--text)]">
            {projectName}
          </span>
        )}
      </header>

      {/* SPRINT 3 - Display the current project role. */}
      {currentUserRole && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-[var(--text)]">
          <span>Your project role:</span>

          <span className="rounded-full border border-[var(--border-strong)] px-3 py-1 font-medium capitalize">
            {currentUserRole}
          </span>
        </div>
      )}

      {/* SPRINT 3 - Read-only banner for Observers. */}
      {!canCreateTasks &&
        !canEditAllTasks &&
        !canEditOwnTasks &&
        !canAssignTasks &&
        !canDeleteTasks &&
        !canDeleteOwnTasks &&
        !canEditDeliverables && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-[var(--border-strong)] px-4 py-3 text-sm text-[var(--text)]"
          >
            <p className="font-semibold">
              Read-only access
            </p>

            <p className="mt-1">
              You can view this project and its tasks,
              but you do not have permission to make
              changes.
            </p>
          </div>
        )}

      {prefs.showDeliverablesBanner && (
        <DeliverablesBoard
          anchors={board.anchors}
          onSave={saveDeliverable}
          busy={saving}
          canEdit={canEditDeliverables}
        />
      )}

      <TaskFilters
        filters={filters}
        members={members}
        onChange={setFilters}
      />

      <div
        role="status"
        aria-live="polite"
        className="sr-only"
      >
        {saving ? 'Saving...' : ''}
      </div>

      {feedback &&
        !visibleTasks.some(
          (task) => task.id === feedback.taskId
        ) && (
          <div className="mb-3 flex items-center gap-2 text-xs text-[var(--text)]">
            <p
              role={
                feedback.error ? 'alert' : 'status'
              }
            >
              {feedback.message}
            </p>

            <button
              type="button"
              aria-label="Dismiss task message"
              className="inline-flex h-6 w-6 items-center justify-center rounded hover:text-[var(--accent)]"
              onClick={() => {
                setFeedback(null);
                document
                  .getElementById('kanban-main')
                  ?.focus();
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
        {/* SPRINT 3 - Pass task-specific RBAC permissions. */}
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
            if (lock.current || !canCreateTasks) {
              return;
            }

            setFeedback(null);
            setEditing({
              task: null,
              status,
            });
          }}
          hasFilters={hasFilters}
          showWipLimits={prefs.showWipLimits}
          showDeadlineBadges={prefs.showDeadlineBadges}
          canCreateTasks={canCreateTasks}
          canEditTask={canEditTask}
          canMoveTask={canMoveTask}
          canAssignTasks={canAssignTasks}
          canDeleteTasks={canDeleteTask}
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
            if (!lock.current) {
              setEditing(null);
            }
          }}
          canEditContent={canEditModalContent}
          canAssign={canAssignTasks}
          canDelete={canDeleteTask(editing.task)}
          canSave={
            canEditModalContent ||
            Boolean(editing.task && canAssignTasks)
          }
        />
      )}
    </section>
  );
}