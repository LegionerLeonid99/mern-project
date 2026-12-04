import '../components/kanban/kanban.css';
import { CloseIcon } from '../components/kanban/kanbanIcons.jsx';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import KanbanBoard, { KanbanColourKey } from '../components/kanban/KanbanBoard.jsx';
import TaskModal from '../components/kanban/TaskModal.jsx';
import ProjectCalendar from '../components/kanban/ProjectCalendar.jsx';
import TaskFilters from '../components/kanban/TaskFilters.jsx';
import DeliverablesBoard from '../components/kanban/DeliverablesBoard.jsx';
import ProjectMilestones from '../components/kanban/ProjectMilestones.jsx';
import {
  KanbanHeading,
  KanbanViewControls,
  ProjectSwitcher,
} from '../components/kanban/KanbanProjectHeader.jsx';
import {
  headerButtonClass,
  retryButtonClass,
  VIEWS,
} from '../components/kanban/kanbanViewConstants.js';
import ReassignTaskDialog from '../components/kanban/ReassignTaskDialog.jsx';
import {
  canReassignTask,
  canonicalAssigneeEmail,
  EMPTY_FILTERS,
  findMemberByAssignee,
  stageLabel,
  STAGES,
} from '../utils/kanban.js';
import * as api from '../api/tasks.js';
import { getSession } from '../api/auth.js';
import { filterTasks, hasTaskFilters } from '../utils/taskFilters.js';
import { usePreferences } from '../utils/preferences.js';
import { recordView } from '../utils/recentViews.js';
import { notify } from '../utils/toasts.js';
import {
  KANBAN_NEW_TASK_EVENT,
  KANBAN_TOGGLE_COLUMNS_EVENT,
  canFireSingleKeyShortcut,
  maybeShowShortcutsHint,
  openShortcutsModal,
} from '../utils/shortcuts.js';

export { PersonalCalendar } from '../components/kanban/PersonalCalendar.jsx';

function readView() {
  const [route, query] = window.location.hash.slice(1).split('?');
  const view = new URLSearchParams(query).get('view');
  return route.toLowerCase() === 'kanban' && VIEWS.some(({ id }) => id === view) ? view : 'board';
}

export default function KanbanPage({
  projectId,
  projectName = 'Project',
  members = [],
  projects = [],
  onSelectProject,
  permissions = [],
  currentUserRole = '',
  githubRepo = null,
  onOpenGithubImport,
  showBreadcrumb = false,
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
      githubRepo={githubRepo}
      onOpenGithubImport={onOpenGithubImport}
      showBreadcrumb={showBreadcrumb}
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
  githubRepo,
  onOpenGithubImport,
  showBreadcrumb,
}) {
  const [prefs] = usePreferences();
  const [board, setBoard] = useState(null);
  const [eligibleAssignees, setEligibleAssignees] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);

  const lock = useRef(false);
  const active = useRef(false);

  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  const [view, setView] = useState(readView);
  const viewId = useId();
  const panelRef = useRef(null);
  const taskSearchRef = useRef(null);
  const mobileTaskSearchRef = useRef(null);
  const projectSwitcherBtnRef = useRef(null);
  const mobileProjectSwitcherBtnRef = useRef(null);
  const colourKeyBtnRef = useRef(null);
  const [editing, setEditing] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [reassignment, setReassignment] = useState(null);
  const reassignmentDecision = useRef(null);
  const [now, setNow] = useState(() => new Date());

  // Store new assignments as email and match legacy assignments by user ID.
  const session = getSession();

  const currentUserId = String(session?.user?.id || session?.user?._id || '');
  const currentUserEmail = String(session?.user?.email || '')
    .trim()
    .toLowerCase();

  const hasPermission = (permission) =>
    Array.isArray(permissions) && permissions.includes(permission);

  const canCreateTasks = hasPermission('create_tasks');
  const canEditAllTasks = hasPermission('edit_all_tasks');
  const canEditOwnTasks = hasPermission('edit_own_tasks');

  const canDeleteTasks = hasPermission('delete_tasks');
  const canDeleteOwnTasks = hasPermission('delete_own_tasks');

  const canEditDeliverables = hasPermission('edit_deliverables');

  function isOwnTask(task) {
    if (!task || !task.assigneeUserId) return false;
    const assignee = String(task.assigneeUserId);
    return Boolean(
      (currentUserId && assignee === currentUserId) ||
      (currentUserEmail && canonicalAssigneeEmail(assignee, members) === currentUserEmail) ||
      (currentUserEmail && assignee.trim().toLowerCase() === currentUserEmail),
    );
  }

  function canAssignTask(task) {
    return canReassignTask(permissions, task, isOwnTask);
  }

  useEffect(
    () => () => {
      reassignmentDecision.current?.(false);
      reassignmentDecision.current = null;
    },
    [],
  );

  function confirmReassignment(task, assigneeUserId) {
    if (canEditAllTasks || !isOwnTask(task) || isOwnTask({ assigneeUserId })) return true;
    if (reassignmentDecision.current) return false;

    const recipient = findMemberByAssignee(members, assigneeUserId);
    return new Promise((resolve) => {
      reassignmentDecision.current = resolve;
      setReassignment({ assigneeName: assigneeUserId ? recipient?.name || assigneeUserId : null });
    });
  }

  function finishReassignment(confirmed) {
    const resolve = reassignmentDecision.current;
    reassignmentDecision.current = null;
    setReassignment(null);
    resolve?.(confirmed);
  }

  function canEditTask(task) {
    return Boolean(task && (canEditAllTasks || (canEditOwnTasks && isOwnTask(task))));
  }

  function canDeleteTask(task) {
    return Boolean(task && (canDeleteTasks || (canDeleteOwnTasks && isOwnTask(task))));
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
  const canAssignModalTask = Boolean(editing && canAssignTask(editing.task));

  useEffect(() => {
    function syncView() {
      setView(readView());
    }
    window.addEventListener('hashchange', syncView);
    return () => window.removeEventListener('hashchange', syncView);
  }, []);

  const selectView = useCallback((nextView) => {
    setView(nextView);
    const [route, query] = window.location.hash.slice(1).split('?');
    if (route.toLowerCase() !== 'kanban') return;
    const params = new URLSearchParams(query);
    params.set('view', nextView);
    window.location.hash = `kanban?${params}`;
  }, []);

  function createTask(status = 'todo', dueDate = '') {
    if (lock.current || !canCreateTasks) return;
    setFeedback(null);
    setEditing({ task: null, status, dueDate });
  }

  useEffect(() => {
    active.current = true;
    const controller = new AbortController();

    api.loadTaskAssignees(projectId, controller.signal).then(
      (assignees) => {
        if (!controller.signal.aborted) setEligibleAssignees(assignees);
      },
      () => {
        if (!controller.signal.aborted) setEligibleAssignees([]);
      },
    );

    api
      .loadBoard(projectId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;

        setBoard(data);
        setLoadError('');

        try {
          // Dashboard widgets link straight to a specific task via sessionStorage.
          const pendingTaskId = sessionStorage.getItem('kanban_pending_open_task');
          if (pendingTaskId) {
            sessionStorage.removeItem('kanban_pending_open_task');
            const match = data.tasks.find((task) => task.id === pendingTaskId);
            if (match) {
              setEditing({ task: match });
              recordView({
                type: 'task',
                id: match.id,
                title: match.title,
                subtitle: projectName,
                projectId,
              });
            }
          } else if (sessionStorage.getItem('kanban_pending_new_task') === '1') {
            sessionStorage.removeItem('kanban_pending_new_task');
            if (canCreateTasks) {
              setEditing({ task: null, status: 'todo' });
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
  }, [projectId, attempt, projectName, canCreateTasks]);

  useEffect(() => {
    maybeShowShortcutsHint({
      allowShortcuts: prefs.allowShortcuts,
      mobileShortcuts: prefs.mobileShortcuts,
      notifyFn: notify,
    });
  }, [prefs.allowShortcuts, prefs.mobileShortcuts]);

  useEffect(() => {
    const onNewTaskShortcut = (event) => {
      // Mark handled so App.jsx does not navigate away when ProjectBoard is mounted inline under #projects.
      event.preventDefault();
      if (!board || lock.current) return;
      if (!canCreateTasks) {
        notify('You have read-only access on this board.', 'info');
        return;
      }
      if (view === 'milestones') {
        selectView('board');
      }
      setFeedback(null);
      setEditing({
        task: null,
        status: 'todo',
      });
    };

    window.addEventListener(KANBAN_NEW_TASK_EVENT, onNewTaskShortcut);
    return () => window.removeEventListener(KANBAN_NEW_TASK_EVENT, onNewTaskShortcut);
  }, [board, view, canCreateTasks, selectView]);

  useEffect(() => {
    if (!board) return undefined;
    const canSwitchProjects = projects.length > 0 && Boolean(onSelectProject);

    const onKeyDown = (event) => {
      if (
        !canFireSingleKeyShortcut(event, {
          allowShortcuts: prefs.allowShortcuts,
          mobileShortcuts: prefs.mobileShortcuts,
        })
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === '/' && view !== 'milestones') {
        event.preventDefault();
        const searchTarget =
          taskSearchRef.current?.offsetParent !== null
            ? taskSearchRef.current
            : mobileTaskSearchRef.current;
        searchTarget?.focus();
        searchTarget?.select?.();
      } else if (key === 'b') {
        event.preventDefault();
        selectView('board');
      } else if (key === 'c') {
        event.preventDefault();
        selectView('calendar');
      } else if (key === 'm') {
        event.preventDefault();
        selectView('milestones');
      } else if (key === 'f' && view !== 'milestones') {
        if (!currentUserEmail) return;
        event.preventDefault();
        const nextAssignee = filters.assignee === currentUserEmail ? '*' : currentUserEmail;
        setFilters((current) => ({ ...current, assignee: nextAssignee }));
        notify(
          nextAssignee === '*' ? 'Showing all assignees.' : 'Filtered to tasks assigned to you.',
          'info',
        );
      } else if (key === 'o' && view !== 'milestones') {
        event.preventDefault();
        const nextDue = filters.due === 'overdue' ? 'all' : 'overdue';
        setFilters((current) => ({ ...current, due: nextDue }));
        notify(
          nextDue === 'overdue' ? 'Filtered to overdue tasks.' : 'Showing all due dates.',
          'info',
        );
      } else if (key === 'x' && view !== 'milestones' && hasTaskFilters(filters)) {
        event.preventDefault();
        setFilters({ ...EMPTY_FILTERS });
        notify('Board filters cleared.', 'info');
      } else if (key === 's' && canSwitchProjects) {
        event.preventDefault();
        const switcherTarget =
          projectSwitcherBtnRef.current?.offsetParent !== null
            ? projectSwitcherBtnRef.current
            : mobileProjectSwitcherBtnRef.current;
        switcherTarget?.click();
        switcherTarget?.focus();
      } else if (key === 'k' && view === 'board') {
        event.preventDefault();
        colourKeyBtnRef.current?.click();
        colourKeyBtnRef.current?.focus();
      } else if (key === 'e' && view === 'board') {
        event.preventDefault();
        window.dispatchEvent(
          new CustomEvent(KANBAN_TOGGLE_COLUMNS_EVENT, { detail: { projectId } }),
        );
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    board,
    view,
    filters,
    currentUserEmail,
    projects.length,
    onSelectProject,
    projectId,
    prefs.allowShortcuts,
    prefs.mobileShortcuts,
    selectView,
  ]);
  async function mutate(operation, confirm) {
    if (lock.current) {
      throw new Error('Please wait for the current save to finish.');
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

  async function saveTask(
    fields,
    saveBriefing = null,
    milestoneChanges = [],
    currentBriefingChange,
  ) {
    if (!editing) {
      throw new Error('No task is currently selected.');
    }

    const previous = editing.task;

    if (!previous && !canCreateTasks) {
      throw new Error('You do not have permission to create tasks.');
    }

    let permittedFields = {};

    if (previous) {
      const editableContentFields = [
        'title',
        'description',
        'type',
        'status',
        'priority',
        'dueDate',
      ];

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

      // Unassigned tasks can accept a new assignee even when their content is read-only.
      const canAssignPrevious = canAssignTask(previous);
      if (canAssignPrevious && Object.hasOwn(fields, 'assigneeUserId')) {
        const oldAssignee = String(previous.assigneeUserId || '');

        const newAssignee = String(fields.assigneeUserId || '');

        if (oldAssignee !== newAssignee) {
          permittedFields.assigneeUserId = fields.assigneeUserId || null;
        }
      }

      if (!canEditTask(previous) && !canAssignPrevious) {
        throw new Error('You do not have permission to edit this task.');
      }

      if (Object.keys(permittedFields).length === 0 && !saveBriefing && !milestoneChanges.length) {
        setEditing(null);
        return previous;
      }
    } else {
      permittedFields = { ...fields };

      if (!canAssignTask(null)) {
        delete permittedFields.assigneeUserId;
      }
    }

    function updateSavedTask(task) {
      const boardTask = { ...task };
      delete boardTask.initialBriefingGrant;
      setBoard((current) => ({
        ...current,
        tasks: current.tasks.some(({ id }) => id === boardTask.id)
          ? current.tasks.map((item) => (item.id === boardTask.id ? boardTask : item))
          : [...current.tasks, boardTask],
      }));
    }

    function preserveSavedTask(task) {
      if (!active.current) return;
      updateSavedTask(task);
      setEditing((current) => ({
        ...current,
        task: {
          ...task,
          initialBriefingGrant: task.initialBriefingGrant ?? current.task?.initialBriefingGrant,
        },
      }));
      window.dispatchEvent(new Event('taskschange'));
    }

    return mutate(
      async () => {
        // Save before reassigning when the editor is about to lose their content-edit permission.
        const saveBeforeReassignment =
          previous &&
          currentBriefingChange !== undefined &&
          Object.hasOwn(permittedFields, 'assigneeUserId') &&
          canEditTask(previous) &&
          !canEditTask({ ...previous, assigneeUserId: permittedFields.assigneeUserId });
        if (saveBeforeReassignment) await saveBriefing(previous);

        let task;
        if (previous && Object.keys(permittedFields).length === 0) task = previous;
        else
          task = previous
            ? await api.updateTask(projectId, previous.id, permittedFields)
            : await api.createTask(projectId, permittedFields, currentBriefingChange);

        if (saveBriefing && !saveBeforeReassignment) {
          try {
            const record = await saveBriefing(task);
            if (record)
              task = {
                ...task,
                context: record.briefing,
                contextTool: record.tool || null,
                contextUpdatedAt: record.updatedAt || record.createdAt,
              };
          } catch (issue) {
            preserveSavedTask(task);
            throw new Error(`Task saved. Could not save the briefing. ${issue.message}`, {
              cause: issue,
            });
          }
        }
        if (milestoneChanges.length) {
          try {
            for (const { id, linked } of milestoneChanges) {
              await api.setMilestoneTaskLink(projectId, id, task.id, linked);
            }
          } catch (issue) {
            // Preserve the saved task ID so retrying the link cannot create another task.
            preserveSavedTask(task);
            throw new Error(`Task saved. Could not update all milestone links. ${issue.message}`, {
              cause: issue,
            });
          }
        }
        return task;
      },
      (task) => {
        updateSavedTask(task);

        const savedMessage = previous ? 'Task saved.' : 'Task created.';

        setFeedback({
          taskId: task.id,
          message: savedMessage,
        });
        notify(savedMessage);

        setEditing(null);
        window.dispatchEvent(new Event('taskschange'));
      },
    );
  }

  async function moveTask(id, status) {
    const previous = board?.tasks.find((task) => task.id === id);

    if (
      lock.current ||
      !previous ||
      previous.status === status ||
      !STAGES.some((stage) => stage.id === status)
    ) {
      return;
    }

    if (!canMoveTask(previous)) {
      setFeedback({
        taskId: id,
        error: true,
        message: 'You do not have permission to move this task.',
      });
      notify('You do not have permission to move this task.', 'error');

      return;
    }

    try {
      const request = mutate(
        () => api.updateTask(projectId, id, { status }),
        (task) => {
          setBoard((current) => ({
            ...current,
            tasks: current.tasks.map((item) => (item.id === id ? task : item)),
          }));

          const movedMessage = `Moved to ${stageLabel(task.status) || task.status}.`;
          setFeedback({
            taskId: id,
            message: movedMessage,
          });
          notify(movedMessage);

          window.dispatchEvent(new Event('taskschange'));
        },
      );

      setFeedback({
        taskId: id,
        message: 'Saving status...',
      });

      await request;
    } catch (error) {
      if (active.current) {
        const moveFailure = `${error.message} Task remains in ${stageLabel(previous.status) || previous.status}. Drag again to retry.`;
        setFeedback({
          taskId: id,
          error: true,
          message: moveFailure,
        });
        notify(moveFailure, 'error');
      }
    }
  }
  async function assignTask(id, assigneeUserId) {
    if (lock.current) return;
    const currentTask = board?.tasks.find((task) => task.id === id);
    if (!currentTask || !canAssignTask(currentTask)) {
      setFeedback({
        taskId: id,
        error: true,
        message: 'Only the current assignee or a project manager or owner can reassign this task.',
      });
      notify(
        'Only the current assignee or a project manager or owner can reassign this task.',
        'error',
      );
      return;
    }
    try {
      if (!(await confirmReassignment(currentTask, assigneeUserId))) return;
      await mutate(
        () => api.updateTask(projectId, id, { assigneeUserId }),
        (task) => {
          const hadFocus = document.activeElement?.id === `task-assignee-${id}`;
          setBoard((current) => ({
            ...current,
            tasks: current.tasks.map((item) => (item.id === id ? task : item)),
          }));
          setFeedback({ taskId: id, message: 'Assignee updated.' });
          notify('Assignee updated.');
          window.dispatchEvent(new Event('taskschange'));
          if (hadFocus) {
            requestAnimationFrame(() => {
              if (active.current && !document.getElementById(`task-assignee-${id}`)) {
                panelRef.current?.focus();
              }
            });
          }
        },
      );
    } catch (error) {
      if (active.current) setFeedback({ taskId: id, error: true, message: error.message });
      notify(error.message, 'error');
    }
  }

  function deleteTask(id) {
    const selectedTask = board?.tasks.find((task) => String(task.id) === String(id));

    if (!canDeleteTask(selectedTask)) {
      return Promise.reject(new Error('You do not have permission to delete this task.'));
    }

    return mutate(
      () => api.deleteTask(projectId, id),
      () => removeTaskFromBoard(id, 'Task deleted.'),
    );
  }

  function archiveTask(id) {
    const selectedTask = board?.tasks.find((task) => String(task.id) === String(id));
    if (selectedTask?.status !== 'done') {
      return Promise.reject(new Error('Only completed tasks can be archived.'));
    }
    if (!canEditTask(selectedTask)) {
      return Promise.reject(new Error('You do not have permission to archive this task.'));
    }
    return mutate(
      async () => {
        const updated = await api.updateTask(projectId, id, { archived: true });
        if (updated.archived !== true) throw new Error('The server did not confirm the archive.');
      },
      () => removeTaskFromBoard(id, 'Task archived.'),
    );
  }

  function removeTaskFromBoard(id, message) {
    setBoard((current) => ({
      ...current,
      tasks: current.tasks.filter((task) => task.id !== id),
    }));
    setEditing(null);
    setFeedback({ taskId: null, message });
    notify(message);
    window.dispatchEvent(new Event('taskschange'));
  }
  function saveDeliverable(group) {
    if (!canEditDeliverables) {
      return Promise.reject(new Error('You do not have permission to edit deliverables.'));
    }

    return mutate(
      () => api.saveDeliverable(projectId, group.type, group.links),
      (saved) => {
        setBoard((current) => ({
          ...current,
          anchors: current.anchors.map((anchor) => (anchor.type === saved.type ? saved : anchor)),
        }));
        notify('Deliverable links saved.');
      },
    ).catch((error) => {
      notify(error.message, 'error');
      throw error;
    });
  }

  function edit(task) {
    if (lock.current) return;

    if (!hasPermission('view_tasks')) return;

    setFeedback(null);
    setEditing({ task });
    // Logs this as a "recently viewed" entry (see utils/recentViews.js) —
    // the other place a task's edit modal opens, besides the dashboard
    // deep-link auto-open above.
    recordView({ type: 'task', id: task.id, title: task.title, subtitle: projectName, projectId });
  }

  if (!board) {
    return (
      <section
        className="prototype-kanban kanban-project-page"
        aria-label={`${projectName} Kanban`}
        aria-busy={!loadError}
      >
        <KanbanHeading projectName={projectName} showBreadcrumb={showBreadcrumb} />
        {loadError ? (
          <div>
            <p role="alert" className="my-3 text-sm">
              {loadError}
            </p>
            <button
              type="button"
              className={retryButtonClass}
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

  const visibleTasks = filterTasks(board.tasks, filters, now, members);
  const hasFilters = hasTaskFilters(filters);
  const canSwitchProjects = projects.length > 0 && Boolean(onSelectProject);

  return (
    <section className="prototype-kanban kanban-project-page" aria-label={`${projectName} Kanban`}>
      <a
        href="#kanban-main"
        onClick={(event) => {
          event.preventDefault();
          panelRef.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-[var(--accent)] focus:px-4 focus:py-3 focus:text-[var(--bg)]"
      >
        Skip to content
      </a>

      <KanbanHeading
        projectName={projectName}
        showBreadcrumb={showBreadcrumb}
        currentUserRole={currentUserRole}
        githubRepo={githubRepo}
        mobileProjectSwitcher={
          canSwitchProjects ? (
            <div className="ml-auto shrink-0 sm:hidden">
              <ProjectSwitcher
                compact
                projectId={projectId}
                projects={projects}
                onSelectProject={onSelectProject}
                onOpenGithubImport={onOpenGithubImport}
                triggerRef={mobileProjectSwitcherBtnRef}
                allowShortcuts={prefs.allowShortcuts}
              />
            </div>
          ) : null
        }
      />

      <KanbanViewControls
        id={viewId}
        view={view}
        onSelectView={selectView}
        onAddTask={() => createTask()}
        busy={saving || !canCreateTasks}
        allowShortcuts={prefs.allowShortcuts}
      >
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          {view === 'board' && (
            <div className="hidden sm:block">
              <KanbanColourKey
                buttonClass={headerButtonClass}
                buttonRef={colourKeyBtnRef}
                allowShortcuts={prefs.allowShortcuts}
              />
            </div>
          )}
          <button
            type="button"
            onClick={openShortcutsModal}
            aria-haspopup="dialog"
            aria-keyshortcuts={prefs.allowShortcuts ? '?' : undefined}
            title={prefs.allowShortcuts ? 'Keyboard shortcuts (?)' : 'Keyboard shortcuts'}
            className={`${headerButtonClass} hidden items-center gap-1.5 bg-[var(--bg)] px-2.5 text-[var(--text-h)] hover:bg-[var(--code-bg)] sm:inline-flex`}
          >
            <span>Shortcuts</span>
            <kbd
              aria-hidden="true"
              className="rounded border border-[var(--border)] bg-[var(--code-bg)] px-1 py-0.5 font-mono text-[10px] leading-none text-[var(--text)]"
            >
              ?
            </kbd>
          </button>
          {onOpenGithubImport && (
            <button
              type="button"
              onClick={onOpenGithubImport}
              aria-haspopup="dialog"
              className={`${headerButtonClass} hidden px-3 sm:inline-flex`}
            >
              Import GitHub Issues
            </button>
          )}
          {canSwitchProjects && (
            <div className="hidden sm:block">
              <ProjectSwitcher
                projectId={projectId}
                projects={projects}
                onSelectProject={onSelectProject}
                onOpenGithubImport={onOpenGithubImport}
                triggerRef={projectSwitcherBtnRef}
                allowShortcuts={prefs.allowShortcuts}
              />
            </div>
          )}
        </div>
      </KanbanViewControls>

      {!canCreateTasks &&
        !canEditAllTasks &&
        !canEditOwnTasks &&
        !canAssignTask(null) &&
        !canDeleteTasks &&
        !canDeleteOwnTasks &&
        !canEditDeliverables && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-[var(--border-strong)] px-4 py-3 text-sm text-[var(--text)]"
          >
            <p className="font-semibold">Read-only access</p>
            <p className="mt-1">
              You can view this project and its tasks, but you do not have permission to make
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

      {view !== 'milestones' && (
        <TaskFilters
          filters={filters}
          members={members}
          onChange={setFilters}
          compactSpacing={view === 'board'}
          searchInputRef={taskSearchRef}
          mobileSearchInputRef={mobileTaskSearchRef}
          allowShortcuts={prefs.allowShortcuts}
        />
      )}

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
              panelRef.current?.focus();
            }}
          >
            <CloseIcon size={14} />
          </button>
        </div>
      )}

      <div id="kanban-main" ref={panelRef} tabIndex={-1}>
        <div
          id={`${viewId}-panel-board`}
          role="tabpanel"
          aria-labelledby={`${viewId}-tab-board`}
          hidden={view !== 'board'}
          className="min-w-0"
        >
          <div className="kanban-board-container">
            <KanbanBoard
              projectId={projectId}
              tasks={visibleTasks}
              members={members}
              eligibleAssignees={eligibleAssignees}
              now={now}
              onEdit={edit}
              onMove={moveTask}
              onAssign={assignTask}
              busy={saving}
              feedback={feedback}
              onDismissFeedback={() => setFeedback(null)}
              onCreate={createTask}
              hasFilters={hasFilters}
              showWipLimits={prefs.showWipLimits}
              showDeadlineBadges={prefs.showDeadlineBadges}
              allowShortcuts={prefs.allowShortcuts}
              mobileShortcuts={prefs.mobileShortcuts}
              canCreateTasks={canCreateTasks}
              canEditTask={canEditTask}
              canMoveTask={canMoveTask}
              canAssignTask={canAssignTask}
              canDeleteTasks={canDeleteTask}
            />
          </div>
        </div>
        <div
          id={`${viewId}-panel-calendar`}
          role="tabpanel"
          aria-labelledby={`${viewId}-tab-calendar`}
          hidden={view !== 'calendar'}
        >
          <ProjectCalendar
            tasks={visibleTasks}
            members={members}
            now={now}
            onEdit={edit}
            onAddTask={canCreateTasks ? (dueDate) => createTask('todo', dueDate) : undefined}
            busy={saving}
          />
        </div>
        <div
          id={`${viewId}-panel-milestones`}
          role="tabpanel"
          aria-labelledby={`${viewId}-tab-milestones`}
          hidden={view !== 'milestones'}
        >
          {view === 'milestones' && (
            <ProjectMilestones
              projectId={projectId}
              tasks={board.tasks}
              members={members}
              canEdit={canCreateTasks}
            />
          )}
        </div>
      </div>

      {editing && (
        <TaskModal
          task={editing.task}
          milestoneProjectId={projectId}
          canLinkMilestones={canCreateTasks}
          initialStatus={editing.status}
          initialDueDate={editing.dueDate}
          stages={STAGES}
          team={members}
          eligibleAssignees={eligibleAssignees}
          onSave={saveTask}
          confirmReassignment={confirmReassignment}
          onDelete={deleteTask}
          onArchive={archiveTask}
          onClose={() => {
            if (!lock.current) {
              setEditing(null);
            }
          }}
          canEditContent={canEditModalContent}
          canPublishForAssignee={(assigneeUserId) => canEditTask({ assigneeUserId })}
          canAssign={canAssignModalTask}
          canDelete={canDeleteTask(editing.task)}
          canSave={canEditModalContent || Boolean(editing.task && canAssignModalTask)}
        />
      )}
      {reassignment && (
        <ReassignTaskDialog
          assigneeName={reassignment.assigneeName}
          onDecision={finishReassignment}
        />
      )}
    </section>
  );
}
