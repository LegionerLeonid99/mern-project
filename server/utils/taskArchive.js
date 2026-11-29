// server/utils/taskArchive.js
// Turns a project's archived Kanban tasks into the entries the Task Archive page shows.
// A plain function (no database), so it is easy to unit test.

// The day an archived task was archived. The Kanban task saves an archivedAt date when it is archived.
// Older archived tasks may not have one, so we fall back to updatedAt (the last time the task was saved).
function archivedDate(task) {
  return task.archivedAt || task.updatedAt || null;
}

// The date as a number so tasks can be sorted. Tasks without a date count as oldest.
function archivedTime(task) {
  const date = archivedDate(task);
  return date ? new Date(date).getTime() : 0;
}

// Only the archived tasks, most recently archived first, in the shape the React page uses.
// assigneeUserId is kept so the route can work out who may restore or delete each task.
function buildArchivedEntries(tasks) {
  return tasks
    .filter((task) => task.archived)
    .sort((a, b) => archivedTime(b) - archivedTime(a))
    .map((task) => ({
      taskId: String(task._id),
      title: task.title,
      description: task.description || '',
      status: task.status,
      type: task.type,
      priority: task.priority || null,
      tool: task.contextTool || null,
      assigneeUserId: task.assigneeUserId || null,
      archivedAt: archivedDate(task),
    }));
}

module.exports = { buildArchivedEntries };