// Shared "go to this specific task on the Kanban board" navigation used by
// dashboard widgets that list individual tasks (ForYouSection's "Assigned
// to me" rows, AIContextPanel's "Most recent" list) — those used to link
// to a generic page (#tasksitems) rather than the task itself.
//
// The Kanban board is project-scoped (KanbanPage loads one project's
// board at a time — see KanbanDemo.jsx), so opening a specific task means
// two things have to happen before the board renders: the right project
// has to be selected, and that task's edit modal has to open once its
// tasks have loaded. recordProjectVisit() already does the former
// (KanbanDemo listens for its 'activeprojectchange' event). For the
// latter, a sessionStorage flag is used — the same pattern
// 'kanban_pending_new_task' already uses for the "press N for a new task"
// shortcut — since there's no router-level way to pass this through a
// plain `#kanban` hash navigation in this app.
//
// The project selection here is incidental (the user asked to see a task,
// not that project), so it's done with { logView: false } — KanbanPage.jsx
// records the actual "recently viewed" entry once it opens the task itself,
// rather than this also logging a project visit the user didn't make.
import { recordProjectVisit } from './recentProjects';

export const PENDING_OPEN_TASK_KEY = 'kanban_pending_open_task';

// Set alongside PENDING_OPEN_TASK_KEY only when the caller wants a specific
// comment scrolled to and highlighted once the task's modal opens — used by
// ForYouSection's "Mentions" rows to land on the exact comment that
// mentioned the signed-in user, not just the task in general. TaskModal.jsx's
// TaskComments component reads and clears this once its comments have loaded.
export const PENDING_OPEN_COMMENT_KEY = 'kanban_pending_open_comment';

export function openTaskOnBoard(task) {
  if (!task?.id) return;
  try {
    sessionStorage.setItem(PENDING_OPEN_TASK_KEY, task.id);
    if (task.commentId) {
      sessionStorage.setItem(PENDING_OPEN_COMMENT_KEY, task.commentId);
    }
  } catch {
    // ignore storage errors — the board will just load without auto-opening
  }
  if (task.projectId) {
    recordProjectVisit(task.projectId, task.projectName, { logView: false });
  }
  window.location.hash = '#kanban';
}