// Connects board shortcuts to the current view, filters, and visible controls.
import { useEffect, useRef } from 'react';
import { EMPTY_FILTERS } from './kanban.js';
import {
  KANBAN_NEW_TASK_EVENT,
  KANBAN_TOGGLE_COLUMNS_EVENT,
  canFireSingleKeyShortcut,
  maybeShowShortcutsHint,
} from './shortcuts.js';
import { hasTaskFilters } from './taskFilters.js';
import { notify } from './toasts.js';

function visibleTarget(...targets) {
  return targets.find(
    (target) =>
      target?.getClientRects().length && window.getComputedStyle(target).visibility === 'visible',
  );
}

// The shell can request a new task before the destination board has loaded.
export function consumePendingNewTaskShortcut() {
  if (sessionStorage.getItem('kanban_pending_new_task') !== '1') return false;
  sessionStorage.removeItem('kanban_pending_new_task');
  return true;
}

export default function useKanbanShortcuts({
  allowShortcuts,
  mobileShortcuts,
  boardReady,
  canCreateTasks,
  canSwitchProjects,
  createTask,
  currentUserEmail,
  filters,
  lock,
  projectId,
  selectView,
  setFilters,
  view,
}) {
  const taskSearchRef = useRef(null);
  const mobileTaskSearchRef = useRef(null);
  const projectSwitcherBtnRef = useRef(null);
  const mobileProjectSwitcherBtnRef = useRef(null);
  const colourKeyBtnRef = useRef(null);

  useEffect(() => {
    maybeShowShortcutsHint({
      allowShortcuts,
      mobileShortcuts,
      notifyFn: notify,
    });
  }, [allowShortcuts, mobileShortcuts]);

  useEffect(() => {
    const onNewTaskShortcut = (event) => {
      // Cancel the shell navigation so it cannot replace an inline board.
      event.preventDefault();
      if (!boardReady || lock.current) return;
      if (!canCreateTasks) {
        notify('You have read-only access on this board.', 'info');
        return;
      }
      if (view === 'milestones') {
        selectView('board');
      }
      createTask();
    };

    window.addEventListener(KANBAN_NEW_TASK_EVENT, onNewTaskShortcut);
    return () => window.removeEventListener(KANBAN_NEW_TASK_EVENT, onNewTaskShortcut);
  }, [boardReady, view, lock, canCreateTasks, selectView, createTask]);

  useEffect(() => {
    if (!boardReady) return undefined;

    const onKeyDown = (event) => {
      if (
        !canFireSingleKeyShortcut(event, {
          allowShortcuts,
          mobileShortcuts,
        })
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === '/' && view !== 'milestones') {
        event.preventDefault();
        const searchTarget = visibleTarget(taskSearchRef.current, mobileTaskSearchRef.current);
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
        const switcherTarget = visibleTarget(
          projectSwitcherBtnRef.current,
          mobileProjectSwitcherBtnRef.current,
        );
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
    boardReady,
    view,
    filters,
    currentUserEmail,
    canSwitchProjects,
    projectId,
    allowShortcuts,
    mobileShortcuts,
    selectView,
    setFilters,
  ]);

  return {
    taskSearchRef,
    mobileTaskSearchRef,
    projectSwitcherBtnRef,
    mobileProjectSwitcherBtnRef,
    colourKeyBtnRef,
  };
}
