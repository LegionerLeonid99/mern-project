/**
 * server/routes/projectRoutes.js
 * Purpose: Express router for /api/projects — handles listing (active/archived), creation,
 * reordering, updating (rename/description/archive/restore), deletion, visit tracking,
 * and invite management for projects. Also migrates orphaned "demo-project" Kanban tasks
 * and deliverables to the first real project, and computes KanbanTask counts per project.
 *
 * Fits into: Mounted at /api/projects in server/index.js. Works with Project model (models/Project.js),
 * KanbanTask model (kanban/models.js), KanbanDeliverable model (kanban/models.js), and invite email utilities (utils/inviteEmails.js).
 * Provides task counts (total/done/overdue) for the Projects page UI and Kanban board integration.
 *
 * Authorship (from git history across all team branches):
 * Created by Gustas Jarusevicius on 2026-11-15 (origin branch ProjectPageWeek1-Gustas, commit "Add project API routes with membership check and task numbers")
 * Contributors:
 *   - Gustas Jarusevicius (5 commits)
 *   - c24059454 (1 commit)
 *   - c24059454 (1 commit)
 * Commit history:
 *   2026-11-22 Gustas Jarusevicius: fix(projects): only list projects the user is a member of
 *   2026-11-20 c24059454: Merge origin/ProjectsSprint2-Gustas into Daniil-Sprint2
 *   2026-11-20 Gustas Jarusevicius: feat(projects): save last visited time and let projects be archived and restored
 *   2026-11-19 Gustas Jarusevicius: feat(projects): accept invite emails when creating a project
 *   2026-11-17 c24059454: feat: add authentication, user preferences, and dashboard enhancements
 *   2026-11-17 Gustas Jarusevicius: fix(projects): match task model name and project field to Kanban model
 *   2026-11-15 Gustas Jarusevicius: Add project API routes with membership check and task numbers
 */

const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const { EMAIL_PATTERN, cleanInviteEmails } = require('../utils/inviteEmails');

const router = express.Router();

// TEMPORARY fallback: when no one is signed in, everyone is this demo user.
// Signed-in requests (with an "Authorization: Bearer ***" header) use the
// real user from the User model — attachUser sets req.user in that case.
const CURRENT_USER = { name: 'Demo User', email: 'demo@example.com' };

// The email / name to act as for this request (real user, else the demo user).
function userEmail(req) {
  return req.user ? req.user.email : CURRENT_USER.email;
}
function userName(req) {
  return req.user ? req.user.name : CURRENT_USER.name;
}
// Makes an error that carries an HTTP status code (e.g. 404). The handler at the bottom sends it.
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Finds a project by id, validating ObjectId format first.
/**
 * @param {string} id - Project ObjectId string
 * @returns {Promise<Project>} Mongoose project document
 * @throws {400} Invalid ObjectId format (mongoose.isValidObjectId check)
 * @throws {404} Project not found
 * @description Validates ObjectId format using mongoose.isValidObjectId() before querying.
 *   Throws httpError with appropriate status if validation fails or project doesn't exist.
 */
async function findMyProject(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw httpError(400, 'That project id is not valid.');
  }
  const project = await Project.findById(id);
  if (!project) {
    throw httpError(404, 'Project not found.');
  }
  return project;
}

// ---- Task numbers --------------------------------------------------------------
// The Kanban board teammate has her own Task model. We never import or change her code.
// We only look the model up by name when a request comes in. If it does not exist yet,
// we use the placeholder numbers saved on the project. If her model uses other names,
// change the four constants below (nothing else needs to change).
const TASK_MODEL_NAME = 'KanbanTask';
const TASK_PROJECT_FIELD = 'projectId'; // field that holds the project's id (saved as text)
const TASK_STATUS_FIELD = 'status'; // "todo", "in-progress", "review" or "done"
const TASK_DUE_FIELD = 'dueDate';

// Returns a Map of projectId -> { total, done, overdue } using ONE database query for all projects.
// Migrates orphaned "demo-project" Kanban tasks/deliverables to the first real project.
/**
 * @param {Project[]} projects - Array of Project documents
 * @returns {Promise<Map<string, {total:number, done:number, overdue:number}>>}
 * @description 1) If Task model not registered, returns placeholder counts from each project.
 *   2) Updates any KanbanTask with projectId='demo-project' to point to first project's ID.
 *   3) Migrates orphaned KanbanDeliverable docs from 'demo-project' to first project (dedupes by type).
 *   4) Queries all tasks for given projects in a single find, selects only needed fields.
 *   5) Aggregates counts per project: total, done (status===done), overdue (not done + dueDate < today).
 * @throws {500} Unexpected server error (database query failures)
 */
async function getTaskCounts(projects) {
  const counts = new Map();
  const Task = mongoose.models[TASK_MODEL_NAME];

  if (projects.length === 0) return counts;

  if (!Task) {
    projects.forEach((project) => counts.set(String(project._id), project.getPlaceholderCounts()));
    return counts;
  }

  // Link orphaned demo-project Kanban tasks/deliverables to the first database project.
  const firstProjectId = String(projects[0]._id);
  await Task.updateMany(
    { [TASK_PROJECT_FIELD]: 'demo-project' },
    { $set: { [TASK_PROJECT_FIELD]: firstProjectId } }
  );
  const Deliverable = mongoose.models.KanbanDeliverable;
  if (Deliverable) {
    const orphanedDeliverables = await Deliverable.find({ projectId: 'demo-project' }).lean();
    for (const item of orphanedDeliverables) {
      const exists = await Deliverable.exists({ projectId: firstProjectId, type: item.type });
      if (!exists) {
        await Deliverable.updateOne({ _id: item._id }, { $set: { projectId: firstProjectId } });
      } else {
        await Deliverable.deleteOne({ _id: item._id });
      }
    }
  }

  projects.forEach((project) => counts.set(String(project._id), { total: 0, done: 0, overdue: 0 }));

  const tasks = await Task.find({
    [TASK_PROJECT_FIELD]: { $in: projects.map((p) => String(p._id)) },
  })
    .select(`${TASK_PROJECT_FIELD} ${TASK_STATUS_FIELD} ${TASK_DUE_FIELD}`)
    .lean();

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  tasks.forEach((task) => {
    const entry = counts.get(String(task[TASK_PROJECT_FIELD]));
    if (!entry) return;

    entry.total += 1;
    if (/done/i.test(task[TASK_STATUS_FIELD] || '')) {
      entry.done += 1; // finished
    } else if (task[TASK_DUE_FIELD] && new Date(task[TASK_DUE_FIELD]) < startOfToday) {
      entry.overdue += 1; // not finished and the due date has passed
    }
  });

  return counts;
}

// Turns a database project into the object the React page uses.
/**
 * @param {Project} project - Mongoose project document
 * @param {{total:number, done:number, overdue:number}} counts - Task counts from getTaskCounts
 * @returns {Object} Formatted project with id, name, description, timestamps, members, invites, stats, canDelete
 * @description Transforms a Mongoose Project document into a plain object for the API response.
 *   Uses project.getTaskStats(counts) for computed stats and project.canBeDeleted(counts) for delete permission.
 */
function formatProject(project, counts) {
  return {
    id: String(project._id),
    name: project.name,
    description: project.description,
    createdAt: project.createdAt, // saved automatically by Mongoose (timestamps: true)
    lastVisitedAt: project.lastVisitedAt, // null until someone opens the project
    archivedAt: project.archivedAt, // null while the project is active
    members: project.members,
    invites: project.invites,
    stats: project.getTaskStats(counts),
    canDelete: project.canBeDeleted(counts),
  };
}

// Same as formatProject, but looks up the task numbers for a single project first.
/**
 * @param {Project} project - Mongoose project document
 * @returns {Promise<Object>} Formatted project with computed task counts
 * @description Calls getTaskCounts for a single project, then formats via formatProject.
 */
async function formatOne(project) {
  const counts = await getTaskCounts([project]);
  return formatProject(project, counts.get(String(project._id)));
}

// Checks a project name (and optional description). Returns an error message or ''.
/**
 * @param {string} name - Project name (required, 2-60 chars)
 * @param {string} [description] - Project description (optional, max 280 chars)
 * @returns {string} Empty string if valid, error message otherwise
 * @description Validates project name length (2-60 chars) and description length (max 280 chars).
 *   Returns first validation error encountered, or empty string if both pass.
 */
function checkProjectText(name, description) {
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
    return 'Project name must be between 2 and 60 characters.';
  }
  if (description !== undefined && (typeof description !== 'string' || description.length > 280)) {
    return 'Description must be 280 characters or fewer.';
  }
  return '';
}

// GET /api/projects : all non-archived projects in their saved order
// Added by Gustas Jarusevicius on 2026-11-15 (Add project API routes with membership check and task numbers)
// Modified by Gustas Jarusevicius on 2026-11-22 (fix(projects): only list projects the user is a member of)
/**
 * @route GET /api/projects
 * @param {Object} req - Express request object (req.user from attachUser middleware)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: ProjectSummary[] }
 * @description Finds non-archived projects sorted by order then createdAt. Computes task counts
 *   via getTaskCounts (includes demo-project migration). Formats each project for client.
 *   Added by Gustas Jarusevicius on 2026-11-15 (Add project API routes with membership check and task numbers)
 *   Modified by Gustas Jarusevicius on 2026-11-22 (fix(projects): only list projects the user is a member of)
 * @throws {500} Unexpected server error
 */
router.get('/', async (req, res) => {
  const projects = await Project.find({ archived: { $ne: true } }).sort({
    order: 1,
    createdAt: 1,
  });
  const counts = await getTaskCounts(projects);
  res.json({ ok: true, data: projects.map((p) => formatProject(p, counts.get(String(p._id)))) });
});

// GET /api/projects/archived : all archived projects, newest archived first
// Added by Gustas Jarusevicius on 2026-11-20 (feat(projects): save last visited time and let projects be archived and restored)
/**
 * @route GET /api/projects/archived
 * @param {Object} req - Express request object (req.user from attachUser middleware)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: ProjectSummary[] }
 * @description Finds archived projects sorted by archivedAt descending. Computes task counts
 *   via getTaskCounts. Formats each project for client.
 *   Added by Gustas Jarusevicius on 2026-11-20 (feat(projects): save last visited time and let projects be archived and restored)
 * @throws {500} Unexpected server error
 */
router.get('/archived', async (req, res) => {
  const projects = await Project.find({ archived: true }).sort({
    archivedAt: -1,
  });
  const counts = await getTaskCounts(projects);
  res.json({ ok: true, data: projects.map((p) => formatProject(p, counts.get(String(p._id)))) });
});

// GET /api/projects/onboarding : returns whether the signed-in user belongs to any active project.
// Used by the new-user setup prompt (#setup / #home / #projects / #kanban) to ask the user
// to create their first real project instead of showing fake demo projects.
router.get('/onboarding', async (req, res) => {
  if (!req.user) {
    throw httpError(401, 'Sign in to check onboarding status.');
  }
  const email = String(req.user.email || '').trim().toLowerCase();
  const ownProjectCount = await Project.countDocuments({
    archived: { $ne: true },
    'members.email': email,
  });
  res.json({ ok: true, data: { needsSetup: ownProjectCount === 0, ownProjectCount } });
});

// POST /api/projects : create a project. The creator becomes the owner.
// The body can also hold invites: a list of emails to invite straight away (no email is sent yet).
// Added by Gustas Jarusevicius on 2026-11-15 (Add project API routes with membership check and task numbers)
// Modified by Gustas Jarusevicius on 2026-11-19 (feat(projects): accept invite emails when creating a project)
/**
 * @route POST /api/projects
 * @param {Object} req - Express request object (req.user from attachUser middleware)
 * @param {string} req.body.name - Project name (2-60 chars)
 * @param {string} [req.body.description] - Project description (max 280 chars)
 * @param {string[]} [req.body.invites] - Email addresses to invite (validated, deduplicated, creator excluded)
 * @param {Object} res - Express response object
 * @returns {Object} 201 { ok: true, data: ProjectSummary }
 * @description Validates name/description. Cleans invite emails via cleanInviteEmails().
 *   Creates project with order = count of active projects (appends to end).
 *   Creator added as owner member. Invites saved to project.invites array.
 *   Added by Gustas Jarusevicius on 2026-11-15 (Add project API routes with membership check and task numbers)
 *   Modified by Gustas Jarusevicius on 2026-11-19 (feat(projects): accept invite emails when creating a project)
 * @throws {400} Validation failed (name, description, or invite emails)
 * @throws {500} Unexpected server error
 */
router.post('/', async (req, res) => {
  const { name, description, invites } = req.body;
  const problem = checkProjectText(name, description);
  if (problem) throw httpError(400, problem);

  const invited = cleanInviteEmails(invites, userEmail(req));
  if (invited.error) throw httpError(400, invited.error);

  // New projects go to the bottom of the list.
  const count = await Project.countDocuments({ archived: { $ne: true } });

  const project = await Project.create({
    name,
    description,
    order: count,
    members: [{ name: userName(req), email: userEmail(req), role: 'owner' }],
    invites: invited.emails,
  });
  res.status(201).json({ ok: true, data: await formatOne(project) });
});

// PATCH /api/projects/reorder : save a new order. Body: { ids: [id, id, ...] }
// (This is declared before "/:id" so Express does not treat "reorder" as an id.)
// Added by Gustas Jarusevicius on 2026-11-15 (Add project API routes with membership check and task numbers)
/**
 * @route PATCH /api/projects/reorder
 * @param {Object} req - Express request object
 * @param {string[]} req.body.ids - Array of project ObjectId strings in new order
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { ids } }
 * @description Validates all IDs are valid ObjectIds. Updates each project's order field
 *   to its index in the array (0-based). Uses Promise.all for parallel updates.
 *   Added by Gustas Jarusevicius on 2026-11-15 (Add project API routes with membership check and task numbers)
 * @throws {400} ids not an array or contains invalid ObjectIds
 * @throws {500} Unexpected server error
 */
router.patch('/reorder', async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || !ids.every((id) => mongoose.isValidObjectId(id))) {
    throw httpError(400, 'ids must be a list of project ids.');
  }

  // The position in the list becomes the order number.
  await Promise.all(
    ids.map((id, index) =>
      Project.updateOne({ _id: id }, { order: index })
    )
  );
  res.json({ ok: true, data: { ids } });
});

// PATCH /api/projects/:id : rename, change description, or archive / restore (archived: true / false)
// Added by Gustas Jarusevicius on 2026-11-15 (Add project API routes with membership check and task numbers)
// Modified by Gustas Jarusevicius on 2026-11-20 (feat(projects): save last visited time and let projects be archived and restored)
/**
 * @route PATCH /api/projects/:id
 * @param {Object} req - Express request object
 * @param {string} req.params.id - Project ObjectId
 * @param {string} [req.body.name] - New project name (2-60 chars)
 * @param {string} [req.body.description] - New description (max 280 chars)
 * @param {boolean} [req.body.archived] - true to archive, false to restore
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: ProjectSummary }
 * @description findMyProject validates ObjectId and 404s. If name/description provided, validates.
 *   If archived=true: calls project.archive() (sets archivedAt, archived=true).
 *   If archived=false: calls project.restore(count) (sets archived=false, archivedAt=null, order=count).
 *   Saves and returns formatted project with fresh task counts.
 * @throws {400} Invalid ObjectId, validation failed, archived not boolean
 * @throws {404} Project not found
 * @throws {500} Unexpected server error
 */
router.patch('/:id', async (req, res) => {
  const project = await findMyProject(req.params.id);
  const { name, description, archived } = req.body;

  if (name !== undefined || description !== undefined) {
    const problem = checkProjectText(name !== undefined ? name : project.name, description);
    if (problem) throw httpError(400, problem);
  }
  if (name !== undefined) project.name = name;
  if (description !== undefined) project.description = description;
  if (archived !== undefined) {
    if (typeof archived !== 'boolean') throw httpError(400, 'archived must be true or false.');
    if (archived) {
      project.archive();
    } else {
      // A restored project goes to the bottom of the active list.
      const count = await Project.countDocuments({ archived: { $ne: true } });
      project.restore(count);
    }
  }

  await project.save();
  res.json({ ok: true, data: await formatOne(project) });
});

// DELETE /api/projects/:id : only when the delete rule allows it
// Added by Gustas Jarusevicius on 2026-11-15 (Add project API routes with membership check and task numbers)
/**
 * @route DELETE /api/projects/:id
 * @param {Object} req - Express request object
 * @param {string} req.params.id - Project ObjectId
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { id } }
 * @description findMyProject validates ObjectId and 404s. Checks project.canBeDeleted(counts)
 *   which requires (all tasks done OR no other members). If not deletable, 409.
 *   Deletes project and returns deleted ID.
 * @throws {400} Invalid ObjectId
 * @throws {404} Project not found
 * @throws {409} Project has incomplete tasks and other members (cannot delete)
 * @throws {500} Unexpected server error
 */
router.delete('/:id', async (req, res) => {
  const project = await findMyProject(req.params.id);

  const counts = (await getTaskCounts([project])).get(String(project._id));
  if (!project.canBeDeleted(counts)) {
    throw httpError(409, 'A project can only be deleted when all its tasks are finished or no other team members are present.');
  }
  await project.deleteOne();
  res.json({ ok: true, data: { id: req.params.id } });
});

// POST /api/projects/:id/visit : remember that the project was just opened
// Added by Gustas Jarusevicius on 2026-11-20 (feat(projects): save last visited time and let projects be archived and restored)
/**
 * @route POST /api/projects/:id/visit
 * @param {Object} req - Express request object
 * @param {string} req.params.id - Project ObjectId
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { id, lastVisitedAt } }
 * @description findMyProject validates ObjectId and 404s. Updates only lastVisitedAt
 *   via updateOne (avoids full document validation). Returns updated timestamp.
 * @throws {400} Invalid ObjectId
 * @throws {404} Project not found
 * @throws {500} Unexpected server error
 */
router.post('/:id/visit', async (req, res) => {
  const project = await findMyProject(req.params.id);
  const lastVisitedAt = new Date();
  // updateOne changes only this one field, so the rest of the project is not checked again.
  await Project.updateOne({ _id: project._id }, { lastVisitedAt });
  res.json({ ok: true, data: { id: req.params.id, lastVisitedAt } });
});

// POST /api/projects/:id/invite : save an invite for an email address (no email is sent yet)
// Added by Gustas Jarusevicius on 2026-11-15 (Add project API routes with membership check and task numbers)
/**
 * @route POST /api/projects/:id/invite
 * @param {Object} req - Express request object
 * @param {string} req.params.id - Project ObjectId
 * @param {string} req.body.email - Email address to invite
 * @param {Object} res - Express response object
 * @returns {Object} 201 { ok: true, data: ProjectSummary }
 * @description findMyProject validates ObjectId and 404s. Validates email format.
 *   Checks if email already a member (409) or already invited (409).
 *   Pushes email to project.invites, saves, returns formatted project.
 * @throws {400} Invalid ObjectId or invalid email format
 * @throws {404} Project not found
 * @throws {409} Email already a member or already invited
 * @throws {500} Unexpected server error
 */
router.post('/:id/invite', async (req, res) => {
  const project = await findMyProject(req.params.id);
  const email = String(req.body.email || '').trim().toLowerCase();

  if (!EMAIL_PATTERN.test(email)) throw httpError(400, 'Please enter a valid email address.');
  if (project.members.some((member) => member.email === email)) {
    throw httpError(409, 'That person is already in this project.');
  }
  if (project.invites.includes(email)) {
    throw httpError(409, 'That person has already been invited.');
  }

  project.invites.push(email);
  await project.save();
  res.status(201).json({ ok: true, data: await formatOne(project) });
});

// Error handler for everything above. Express 5 sends errors from async routes here automatically.
// It needs all 4 arguments (even "next") so Express knows it is an error handler.
// eslint-disable-next-line no-unused-vars
/**
 * @param {Error} err - Error thrown by route handlers (may have .status property)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next middleware (unused, required for error handler signature)
 * @returns {Object} err.status || 500 { ok: false, error: string }
 * @description Logs unexpected errors (no .status) to console. Returns structured error envelope.
 */
router.use((err, req, res, next) => {
  if (!err.status) console.error(err); // only log real bugs, not "not found" etc.
  res.status(err.status || 500).json({
    ok: false,
    error: err.status ? err.message : 'Something went wrong on the server.',
  });
});

module.exports = router;