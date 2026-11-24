// server/utils/taskArchive.js
// Turns a project's archived Kanban tasks into the entries the Task Archive page shows.
// A plain function (no database), so it is easy to unit test.

// The day an archived task was archived. The Kanban task only has a boolean "archived" (no date of its own),
// so we use updatedAt, which Mongoose sets when the task is saved (archiving is the last change it had).
// If the board ever saves an archivedAt date, that is used first.
function archivedDate(task) {
  return task.archivedAt || task.updatedAt || null;
}

// The date as a number so tasks can be sorted. Tasks without a date count as oldest.
function archivedTime(task) {
  const date = archivedDate(task);
  return date ? new Date(date).getTime() : 0;
}

// Only the archived tasks, most recently archived first, in the shape the React page uses.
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
      tool: task.contextTool || null,
      archivedAt: archivedDate(task),
    }));
}

module.exports = { buildArchivedEntries };