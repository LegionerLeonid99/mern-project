// server/utils/projectOrder.js
// Puts the projects in the order a person saved for their own list.
// A plain function (no database), so it is easy to unit test.

// projects: the person's projects in the shared default order (Project.order, then createdAt).
// savedIds: the ids this person arranged, in their order (can be empty, or hold ids that are gone).
// Projects in savedIds come first in that order. Every other project (new, or never moved) keeps its
// default place after them, so a new project appears at the bottom until the person moves it.
function sortByMyOrder(projects, savedIds = []) {
  const position = new Map(savedIds.map((id, index) => [String(id), index]));
  const saved = projects.filter((project) => position.has(String(project._id)));
  const rest = projects.filter((project) => !position.has(String(project._id)));
  saved.sort((a, b) => position.get(String(a._id)) - position.get(String(b._id)));
  return [...saved, ...rest];
}

module.exports = { sortByMyOrder };