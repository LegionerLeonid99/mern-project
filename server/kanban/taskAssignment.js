// Applies the role and ownership rules for task reassignment.
const { hasPermission } = require('../middleware/projectPermissions');

// Contributors can reassign their own or unassigned tasks. Owners and managers can reassign any task.
function canReassignTask(role, assignee, viewerKeys) {
  // Match legacy user IDs directly and treat stored email addresses case-insensitively.
  const currentAssignee = String(assignee ?? '').trim();
  return (
    hasPermission(role, 'assign_tasks') &&
    (hasPermission(role, 'edit_all_tasks') ||
      !currentAssignee ||
      viewerKeys.includes(currentAssignee) ||
      (currentAssignee.includes('@') && viewerKeys.includes(currentAssignee.toLowerCase())))
  );
}

module.exports = { canReassignTask };
