const { hasPermission } = require('../middleware/projectPermissions');

function canReassignTask(role, assignee, viewerKeys) {
  const currentAssignee = String(assignee ?? '').trim();
  return hasPermission(role, 'assign_tasks') &&
    (hasPermission(role, 'edit_all_tasks') ||
      !currentAssignee ||
      viewerKeys.includes(currentAssignee) ||
      (currentAssignee.includes('@') && viewerKeys.includes(currentAssignee.toLowerCase())));
}

module.exports = { canReassignTask };
