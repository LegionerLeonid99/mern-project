// server/models/ProjectPreference.js
// What ONE person has chosen for ONE project: is it a favourite, and where is it in their own list.
// One row per person and project (a link between the two), so there are no growing lists and nothing
// that other members can see or change. It keeps ids only: names, roles and members stay in the Project model.
// Moving a project or starring it needs no edit rights, because it only changes this person's own row.

const mongoose = require('mongoose');

const projectPreferenceSchema = new mongoose.Schema(
  {
    // Who it belongs to: the user id when signed in, else the email (same fallback as the project routes).
    userKey: { type: String, required: true, trim: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    favourite: { type: Boolean, default: false },
    // Place in this person's list (0 is the top). null means they never moved it.
    position: { type: Number, default: null },
  },
  { timestamps: true },
);

// A person has at most one row per project.
projectPreferenceSchema.index({ userKey: 1, projectId: 1 }, { unique: true });
// So all the rows of a project can be found quickly (they are removed when the project is deleted).
projectPreferenceSchema.index({ projectId: 1 });

module.exports = mongoose.models.ProjectPreference || mongoose.model('ProjectPreference', projectPreferenceSchema);