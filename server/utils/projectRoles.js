// server/utils/projectRoles.js
// The roles a person can be invited as. The list comes from Aiysha's permissions map,
// so when she adds or removes a role there, this list changes by itself.
// Owner is left out: only the person who creates a project is the owner.

const { ROLE_PERMISSIONS } = require('../middleware/projectPermissions');

const INVITATION_ROLES = Object.keys(ROLE_PERMISSIONS).filter((role) => role !== 'owner');

module.exports = { INVITATION_ROLES };