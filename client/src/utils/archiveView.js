// client/src/utils/archiveView.js
// How the Task Archive page picks which archived tasks to show: a search by title or description.
// A plain function with no React in it, so it is easy to test (same idea as promptView.js).

// Returns the tasks whose title or description contains the search text, ignoring upper and lower case.
export function filterArchivedTasks(tasks, search = '') {
  const text = search.trim().toLowerCase();
  if (!text) return tasks;
  return tasks.filter(
    (task) =>
      (task.title || '').toLowerCase().includes(text) ||
      (task.description || '').toLowerCase().includes(text)
  );
}