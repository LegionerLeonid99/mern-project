// server/models/ProjectOrder.js
// The order of the project list for ONE person. Each person arranges their own list in Manage Projects,
// so moving a project never changes what anyone else sees (and needs no edit rights on the project).
// It only keeps project ids. Roles and memberships stay in the Project model.

const mongoose = require('mongoose');

const projectOrderSchema = new mongoose.Schema(
  {
    // Who the list belongs to: the user id when signed in, else the email (same fallback as the project routes).
    userKey: { type: String, required: true, unique: true, trim: true },
    // Project ids in the order this person wants them. Projects that are not in it go at the bottom.
    projectIds: { type: [String], default: [] },
  },
  { timestamps: true },
);

module.exports = mongoose.models.ProjectOrder || mongoose.model('ProjectOrder', projectOrderSchema);