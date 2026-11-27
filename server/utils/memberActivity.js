// server/utils/memberActivity.js
// SPRINT 4 - Project member activity tracking.
// Records when an authenticated member was last active
// within a specific project.

const mongoose = require('mongoose');
const Project = require('../models/Project');

// Update the activity timestamp for the specified project member.
async function updateMemberActivity(projectId, userId) {
  // Validate the project and user identifiers.
  if (!mongoose.isValidObjectId(projectId) || !userId) {
    return null;
  }

  // Record the current activity time.
  const activityTime = new Date();

  // Update only the authenticated member within this project.
  // Other project members and their activity dates remain unchanged.
  const result = await Project.updateOne(
    {
      _id: projectId,
      'members.userId': String(userId),
    },
    {
      // Prevent older activity timestamps from overwriting newer ones.
      $max: {
        'members.$.lastActivityAt': activityTime,
      },
    },
    {
      // Activity tracking should not change the project's updatedAt date.
      timestamps: false,
    }
  );

  // Return the activity time only if the membership exists.
  return result.matchedCount > 0 ? activityTime : null;
}

module.exports = {
  updateMemberActivity,
};