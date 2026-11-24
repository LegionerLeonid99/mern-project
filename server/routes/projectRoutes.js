// server/routes/projectRoutes.js
// All the /api/projects URLs. Each route reads the request, uses the Project
// model, and sends back JSON in our team format: { ok: true, data } or { ok: false, error }.

const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const { EMAIL_PATTERN, cleanInviteEmails } = require('../utils/inviteEmails');

const router = express.Router();

// TEMPORARY fallback: when no one is signed in, everyone is this demo user.
// Signed-in requests (with an "Authorization: Bearer <token>" header) use the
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

// Finds a project by id, but only if the person asking is a member of it.
// Someone else's project gives the same "not found" as a project that does not exist,
// so the error does not reveal which ids are real.
async function findMyProject(id, req) {
  if (!mongoose.isValidObjectId(id)) {
    throw httpError(400, 'That project id is not valid.');
  }
  const project = await Project.findById(id);
  const isMember = project && project.members.some((member) => member.email === userEmail(req));
  if (!isMember) {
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
async function getTaskCounts(projects) {
  const counts = new Map();
  const Task = mongoose.models[TASK_MODEL_NAME];

  if (projects.length === 0) return counts;

  if (!Task) {
    projects.forEach((project) => counts.set(String(project._id), project.getPlaceholderCounts()));
    return counts;
  }

  projects.forEach((project) => counts.set(String(project._id), { total: 0, done: 0, overdue: 0 }));

  const tasks = await Task.find({
    [TASK_PROJECT_FIELD]: { $in: projects.map((p) => String(p._id)) },
  })
    .select(`${TASK_PROJECT_FIELD} ${TASK_STATUS_FIELD} ${TASK_DUE_FIELD} archived`)
    .lean();

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  tasks.forEach((task) => {
    if (task.archived) return; // archived tasks are off the board, so they are not counted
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
async function formatOne(project) {
  const counts = await getTaskCounts([project]);
  return formatProject(project, counts.get(String(project._id)));
}

// The place at the bottom of the active list: one more than the highest order number in use.
// Counting the projects does not work, because archiving leaves a gap in the order numbers
// (A=0, B=1, C=2: archive A and the count is 2, which is the same place as C).
async function nextOrder() {
  const last = await Project.findOne({ archived: { $ne: true } }).sort({ order: -1 });
  return last ? last.order + 1 : 0;
}

// Checks a project name (and optional description). Returns an error message or ''.
function checkProjectText(name, description) {
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
    return 'Project name must be between 2 and 60 characters.';
  }
  if (description !== undefined && (typeof description !== 'string' || description.length > 280)) {
    return 'Description must be 280 characters or fewer.';
  }
  return '';
}

<<<<<<< HEAD
// GET /api/projects : my non-archived projects (the ones I am a member of) in their saved order
router.get('/', async (req, res) => {
  const projects = await Project.find({ archived: { $ne: true }, 'members.email': userEmail(req) }).sort({
=======
// GET /api/projects : non-archived projects the acting user is a member of,
// in their saved order. Scoped to membership (not the whole workspace) so a
// new account with no projects yet sees an empty list, and signing up only
// shows what you've actually created or been invited into — not everyone
// else's work. Uses the members.email index already on the schema.
router.get('/', async (req, res) => {
  const projects = await Project.find({
    archived: { $ne: true },
    'members.email': userEmail(req),
  }).sort({
>>>>>>> origin/development
    order: 1,
    createdAt: 1,
  });
  const counts = await getTaskCounts(projects);
  res.json({ ok: true, data: projects.map((p) => formatProject(p, counts.get(String(p._id)))) });
});

// GET /api/projects/archived : archived projects the acting user is a
// member of, newest archived first. Same membership scoping as GET /.
router.get('/archived', async (req, res) => {
  const projects = await Project.find({
    archived: true,
    'members.email': userEmail(req),
  }).sort({
    archivedAt: -1,
  });
  const counts = await getTaskCounts(projects);
  res.json({ ok: true, data: projects.map((p) => formatProject(p, counts.get(String(p._id)))) });
});

// POST /api/projects : create a project. The creator becomes the owner.
// The body can also hold invites: a list of emails to invite straight away (no email is sent yet).
router.post('/', async (req, res) => {
  const { name, description, invites } = req.body;
  const problem = checkProjectText(name, description);
  if (problem) throw httpError(400, problem);

  const invited = cleanInviteEmails(invites, userEmail(req));
  if (invited.error) throw httpError(400, invited.error);

  const project = await Project.create({
    name,
    description,
    order: await nextOrder(), // new projects go to the bottom of the list
    members: [{ name: userName(req), email: userEmail(req), role: 'owner' }],
    invites: invited.emails,
    // The Members page reads the role of each invite from here, so every invite gets the default role.
    inviteDetails: invited.emails.map((email) => ({ email, role: 'member' })),
  });
  res.status(201).json({ ok: true, data: await formatOne(project) });
});

// PATCH /api/projects/reorder : save a new order. Body: { ids: [id, id, ...] }
// (This is declared before "/:id" so Express does not treat "reorder" as an id.)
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
router.patch('/:id', async (req, res) => {
  const project = await findMyProject(req.params.id, req);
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
      project.restore(await nextOrder());
    }
  }

  await project.save();
  res.json({ ok: true, data: await formatOne(project) });
});

// DELETE /api/projects/:id : only when the delete rule allows it
router.delete('/:id', async (req, res) => {
  const project = await findMyProject(req.params.id, req);

  const counts = (await getTaskCounts([project])).get(String(project._id));
  if (!project.canBeDeleted(counts)) {
    throw httpError(409, 'A project can only be deleted when all its tasks are finished or no other team members are present.');
  }
  await project.deleteOne();
  res.json({ ok: true, data: { id: req.params.id } });
});

// POST /api/projects/:id/visit : remember that the project was just opened
router.post('/:id/visit', async (req, res) => {
  const project = await findMyProject(req.params.id, req);
  const lastVisitedAt = new Date();
  // updateOne changes only this one field, so the rest of the project is not checked again.
  await Project.updateOne({ _id: project._id }, { lastVisitedAt });
  res.json({ ok: true, data: { id: req.params.id, lastVisitedAt } });
});

// POST /api/projects/:id/invite : save an invite for an email address (no email is sent yet)
router.post('/:id/invite', async (req, res) => {
  const project = await findMyProject(req.params.id, req);
  const email = String(req.body.email || '').trim().toLowerCase();

  if (!EMAIL_PATTERN.test(email)) throw httpError(400, 'Please enter a valid email address.');
  if (project.members.some((member) => member.email === email)) {
    throw httpError(409, 'That person is already in this project.');
  }
  if (project.invites.includes(email)) {
    throw httpError(409, 'That person has already been invited.');
  }

  project.invites.push(email);
  project.inviteDetails.push({ email, role: 'member' }); // same default role as the create route
  await project.save();
  res.status(201).json({ ok: true, data: await formatOne(project) });
});

// Error handler for everything above. Express 5 sends errors from async routes here automatically.
// It needs all 4 arguments (even "next") so Express knows it is an error handler.
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  if (!err.status) console.error(err); // only log real bugs, not "not found" etc.
  res.status(err.status || 500).json({
    ok: false,
    error: err.status ? err.message : 'Something went wrong on the server.',
  });
});

module.exports = router;