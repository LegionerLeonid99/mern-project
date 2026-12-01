// client/src/utils/projectView.js
// How the Projects page picks and orders the projects it shows: search, "Show" (active or inactive)
// and "Sort by". These are plain functions with no React in them, so they are easy to test.
// Favourites are always shown first. They only change what is displayed. They never change the order that is saved on the server.

// A project that has not been visited for this many days counts as inactive.
export const INACTIVE_AFTER_DAYS = 14;

const DAY = 24 * 60 * 60 * 1000; // milliseconds in a day

// The choices for the two dropdowns (the value is what is stored, the label is what the user reads).
export const SORT_OPTIONS = [
  { value: 'order', label: 'My order' },
  { value: 'visited', label: 'Recently visited' },
  { value: 'visited-oldest', label: 'Least recently visited' },
  { value: 'created', label: 'Newest created' },
  { value: 'created-oldest', label: 'Oldest created' },
  { value: 'name', label: 'Name (A to Z)' },
];

export const SHOW_OPTIONS = [
  { value: 'all', label: 'All projects' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'favourites', label: 'Favourites' },
];

// When the project was last used. A project nobody has opened yet counts from the day it was created,
// so a brand new project is active instead of looking abandoned.
export function lastActivity(project) {
  return new Date(project.lastVisitedAt || project.createdAt).getTime();
}

// Active means used in the last INACTIVE_AFTER_DAYS days. "now" can be passed in so tests do not depend on today's date.
export function isActive(project, now = new Date()) {
  return now.getTime() - lastActivity(project) <= INACTIVE_AFTER_DAYS * DAY;
}

// Returns the projects to show: searched by name, filtered by Show, then sorted.
// "My order" keeps the order the projects are already in (the one the user dragged them into).
export function getVisibleProjects(projects, { search = '', show = 'all', sort = 'order', now = new Date() } = {}) {
  const text = search.trim().toLowerCase();

  const shown = projects.filter((project) => {
    if (text && !project.name.toLowerCase().includes(text)) return false;
    if (show === 'active') return isActive(project, now);
    if (show === 'inactive') return !isActive(project, now);
    if (show === 'favourites') return Boolean(project.favourite);
    return true;
  });

  // Array.sort keeps equal items in their old order, so ties stay in "My order".
  const newestFirst = (a, b) => lastActivity(b) - lastActivity(a);
  const created = (project) => new Date(project.createdAt).getTime();
  if (sort === 'visited') shown.sort(newestFirst);
  if (sort === 'visited-oldest') shown.sort((a, b) => -newestFirst(a, b));
  if (sort === 'created') shown.sort((a, b) => created(b) - created(a));
  if (sort === 'created-oldest') shown.sort((a, b) => created(a) - created(b));
  if (sort === 'name') shown.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  // Favourites always come first, in the order chosen above. The two lists are new arrays, so nothing is changed in place.
  return [...shown.filter((project) => project.favourite), ...shown.filter((project) => !project.favourite)];
}