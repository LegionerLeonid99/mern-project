// server/middleware/projectPermissions.js
// Sprint 3 - Role-Based Access Control (RBAC).
// Centralises project permissions for all existing project roles.
// Works alongside the team's existing authentication middleware.

// Permissions available to all authorised project members.
const READ_PERMISSIONS = [
  'view_project',
  'view_members',
  'view_tasks',
];

// SPRINT 3 - Permissions shared by standard project contributors.
//
// Contributors can:
// - Create tasks.
// - Edit tasks assigned to themselves.
// - Delete tasks assigned to themselves.
// - Assign or reassign tasks to registered project members.
// - Add, edit and remove project deliverable links.
//
// Contributors cannot:
// - Edit or delete other people's task content directly.
// - Change project settings.
// - Manage project members.
// - Archive or delete the entire project.
const CONTRIBUTOR_PERMISSIONS = [
  ...READ_PERMISSIONS,

  'create_tasks',
  'edit_own_tasks',

  // SPRINT 3 - Allow contributors to delete only
  // tasks currently assigned to themselves.
  'delete_own_tasks',

  // SPRINT 3 - Allow contributors to assign and reassign
  // tasks to registered members within their project.
  'assign_tasks',

  // SPRINT 3 - Deliverables are shared team responsibilities.
  // This is deliberately separate from edit_project.
  'edit_deliverables',
];

// Permissions available to project managers.
const MANAGER_PERMISSIONS = [
  ...CONTRIBUTOR_PERMISSIONS,

  // SPRINT 3 - Managers can edit and delete any task
  // within their own project.
  'edit_all_tasks',
  'delete_tasks',

  // SPRINT 3 - Assignment, own-task deletion and
  // deliverable editing are inherited from contributors.

  'invite_members',
  'remove_members',

  // Edit project name, description and other
  // permitted project settings.
  'edit_project',
];

// Permissions available to the project owner.
const OWNER_PERMISSIONS = [
  ...MANAGER_PERMISSIONS,

  'change_roles',

  // SPRINT 3 - Keep existing project archive
  // and project deletion permissions unchanged.
  'archive_project',
  'delete_project',
];

// Map project roles to their permission levels.
const ROLE_PERMISSIONS = {
  owner: OWNER_PERMISSIONS,

  'project manager': MANAGER_PERMISSIONS,

  // SPRINT 3 - Current contributor roles.
  member: CONTRIBUTOR_PERMISSIONS,
  'senior developer': CONTRIBUTOR_PERMISSIONS,
  'junior developer': CONTRIBUTOR_PERMISSIONS,
  designer: CONTRIBUTOR_PERMISSIONS,
  'ui designer': CONTRIBUTOR_PERMISSIONS,
  tester: CONTRIBUTOR_PERMISSIONS,

  // SPRINT 3 - Temporary backwards compatibility.
  //
  // The general Developer role is being retired.
  // Keep existing Developer accounts working until
  // their stored roles have been migrated safely
  // to Junior Developer.
  //
  // Do not offer Developer as a new role in the UI.
  developer: CONTRIBUTOR_PERMISSIONS,

  // Observers can view project information,
  // members, tasks and deliverables only.
  observer: READ_PERMISSIONS,
};

// Standardise role names before checking permissions.
function normaliseRole(role) {
  if (typeof role !== 'string') return '';

  return role.trim().toLowerCase();
}

// Check whether a role has a specific permission.
// Unknown roles and permissions are denied by default.
function hasPermission(role, permission) {
  const normalisedRole = normaliseRole(role);

  if (!Object.hasOwn(ROLE_PERMISSIONS, normalisedRole)) {
    return false;
  }

  return ROLE_PERMISSIONS[normalisedRole].includes(permission);
}

// Return a copy of the permissions associated with a role.
function getPermissions(role) {
  const normalisedRole = normaliseRole(role);

  if (!Object.hasOwn(ROLE_PERMISSIONS, normalisedRole)) {
    return [];
  }

  return [...ROLE_PERMISSIONS[normalisedRole]];
}

// Express middleware for protecting individual API routes.
// Requires authentication and verified project membership.
function requirePermission(permission) {
  return function (req, res, next) {
    if (!req.user) {
      return res.status(401).json({
        ok: false,
        error: 'Please sign in first.',
      });
    }

    if (!req.project || !req.currentMember) {
      return res.status(403).json({
        ok: false,
        error: 'You are not a member of this project.',
      });
    }

    if (!hasPermission(req.currentMember.role, permission)) {
      return res.status(403).json({
        ok: false,
        error: 'You do not have permission to perform this action.',
      });
    }

    next();
  };
}

// Export reusable permission functions and middleware.
module.exports = {
  hasPermission,
  getPermissions,
  requirePermission,
};

module.exports = {
  hasPermission,
  getPermissions,
  requirePermission,
  ROLE_PERMISSIONS,
};