// server/utils/projectOrder.js
// Puts the projects in the order a person saved for their own list, and finds their favourites.
// Plain functions (no database), so they are easy to unit test.

// projects: the person's projects in the shared default order (Project.order, then createdAt).
// preferences: this person's ProjectPreference rows ({ projectId, favourite, position }), can be empty.
// Projects with a saved position come first, in that order. Every other project (new, or never moved)
// keeps its default place after them, so a new project appears at the bottom until the person moves it.
// Favourites are not pinned here: the page shows them first, but manage mode needs the real order.
function sortByMyOrder(projects, preferences = []) {
  const position = new Map(
    preferences
      .filter((preference) => typeof preference.position === 'number')
      .map((preference) => [String(preference.projectId), preference.position]),
  );
  const saved = projects.filter((project) => position.has(String(project._id)));
  const rest = projects.filter((project) => !position.has(String(project._id)));
  saved.sort((a, b) => position.get(String(a._id)) - position.get(String(b._id)));
  return [...saved, ...rest];
}

// The ids of the projects this person marked as favourite, as a Set of text ids.
function favouriteIds(preferences = []) {
  return new Set(preferences.filter((preference) => preference.favourite).map((preference) => String(preference.projectId)));
}

module.exports = { sortByMyOrder, favouriteIds };