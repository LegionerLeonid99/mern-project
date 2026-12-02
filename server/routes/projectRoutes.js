// server/routes/projectRoutes.js
// All the /api/projects URLs. Each route reads the request, uses the Project
// model, and sends back JSON in our team format: { ok: true, data } or { ok: false, error }.

const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const User = require('../models/User');
const githubImport = require('../utils/githubImport');
const ProjectPreference = require('../models/ProjectPreference');
const { sortByMyOrder, favouriteIds } = require('../utils/projectOrder');
const { EMAIL_PATTERN, cleanInvites } = require('../utils/inviteEmails');
const emailService = require('../services/emailService');
const { INVITATION_ROLES } = require('../utils/projectRoles');
const { logActivity } = require('../utils/activityLog');
const { recordInvitationHistory } = require('../utils/invitationHistory');

// SPRINT 3 - Authentication and Role-Based Access Control.
const { requireAuth } = require('../middleware/auth');
const {
  hasPermission,
  getPermissions,
} = require('../middleware/projectPermissions');

// SPRINT 3 - Secure invitation utilities.
const {
  createInvitationToken,
  hashInvitationToken,
  isValidInvitationToken,
  isInvitationExpired,
} = require('../utils/invitationTokens');

const router = express.Router();

// SPRINT 3 - Require authentication for every Projects endpoint.
router.use(requireAuth);

function userEmail(req) {
  return String(req.user.email || '').trim().toLowerCase();
}

function userName(req) {
  return req.user.name;
}

// SPRINT 3 - Identify the authenticated account ID when present.
function userId(req) {
  return req.user._id ? String(req.user._id) : null;
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// SPRINT 3 - Find the authenticated user's membership (matching userId first, email fallback
// so seeded projects and in-memory route tests without _id remain compatible).
function findCurrentMember(project, req) {
  const id = userId(req);
  const email = userEmail(req);
  return project.members.find(
    (member) =>
      (id && member.userId && String(member.userId) === id) ||
      (email && member.email && member.email.trim().toLowerCase() === email),
  );
}

// The key of this person's own project preferences (see models/ProjectPreference.js).
function preferenceKey(req) {
  return userId(req) || userEmail(req);
}

// This person's favourites and positions, one row per project they set something for.
async function getMyPreferences(req) {
  return ProjectPreference.find({ userKey: preferenceKey(req) }).lean();
}

// Build a MongoDB query matching projects the authenticated user belongs to.
function myMembershipFilter(req) {
  const id = userId(req);
  const email = userEmail(req);
  if (id && email) {
    return { $or: [{ 'members.userId': id }, { 'members.email': email }] };
  }
  return { 'members.email': email };
}

// SPRINT 3 - Check project-specific permissions.
function checkPermission(project, req, permission) {
  const member = findCurrentMember(project, req);

  if (!member) {
    throw httpError(403, 'You are not a member of this project.');
  }

  if (!hasPermission(member.role, permission)) {
    throw httpError(403, 'You do not have permission to perform this action.');
  }

  return member;
}

// Finds a project by id, returning 404 to non-members so private project IDs are not disclosed.
async function findMyProject(id, req) {
  if (!mongoose.isValidObjectId(id)) {
    throw httpError(400, 'That project id is not valid.');
  }

  const project = await Project.findById(id);
  const member = project && findCurrentMember(project, req);

  if (!member) {
    throw httpError(404, 'Project not found.');
  }

  checkPermission(project, req, 'view_project');

  return project;
}

// SPRINT 3 - Filter projects using authenticated membership and permission to view the project.
function filterAccessibleProjects(projects, req) {
  return projects.filter((project) => {
    const member = findCurrentMember(project, req);
    return member && hasPermission(member.role, 'view_project');
  });
}

// ---- Task numbers --------------------------------------------------------------
const TASK_MODEL_NAME = 'KanbanTask';
const TASK_PROJECT_FIELD = 'projectId';
const TASK_STATUS_FIELD = 'status';
const TASK_DUE_FIELD = 'dueDate';

// Returns a Map of projectId -> { total, done, overdue } using one query across projects.
async function getTaskCounts(projects) {
  const counts = new Map();
  const Task = mongoose.models[TASK_MODEL_NAME];

  if (projects.length === 0) return counts;

  const unmockedDisconnectedDb =
    !mongoose.connection.db && Task && Task.find === mongoose.Model.find;

  if (!Task || mongoose.connection.readyState !== 1 || unmockedDisconnectedDb) {
    projects.forEach((project) =>
      counts.set(String(project._id), project.getPlaceholderCounts()),
    );
    return counts;
  }

  projects.forEach((project) =>
    counts.set(String(project._id), { total: 0, done: 0, overdue: 0 }),
  );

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
      entry.done += 1;
    } else if (task[TASK_DUE_FIELD] && new Date(task[TASK_DUE_FIELD]) < startOfToday) {
      entry.overdue += 1;
    }
  });

  return counts;
}

// Turns a database project into the object the React page uses.
function formatProject(project, counts, req, favourite = false) {
  const currentMember = findCurrentMember(project, req);
  const permissions = currentMember ? getPermissions(currentMember.role) : [];

  return {
    id: String(project._id),
    name: project.name,
    description: project.description,
    createdAt: project.createdAt,
    lastVisitedAt: project.lastVisitedAt,
    archivedAt: project.archivedAt,

    // Only this person's own choice: other members have their own favourites.
    favourite,

    members: permissions.includes('view_members') ? project.members : [],

    // SPRINT 3 - Only members who can invite may see pending invitations.
    invites: permissions.includes('invite_members') ? project.invites : [],

    // SPRINT 3 - Return safe invitation metadata only (never expose token hashes).
    inviteDetails: permissions.includes('invite_members')
      ? project.inviteDetails.map((invitation) => ({
          email: invitation.email,
          role: invitation.role,
          invitedAt: invitation.invitedAt,
          expiresAt: invitation.expiresAt || null,
          status:
            invitation.expiresAt && isInvitationExpired(invitation.expiresAt)
              ? 'expired'
              : 'pending',
        }))
      : [],

    stats: project.getTaskStats(counts),

    // SPRINT 3 - Respect both RBAC and the existing deletion rules.
    canDelete:
      permissions.includes('delete_project') && project.canBeDeleted(counts),

    // SPRINT 3 - Additional metadata for frontend RBAC.
    currentUserRole: currentMember?.role || null,
    permissions,
    githubRepo: project.githubRepo || null,
  };
}

async function formatOne(project, req) {
  const counts = await getTaskCounts([project]);
  const preference = await ProjectPreference.findOne({ userKey: preferenceKey(req), projectId: project._id }).lean();
  return formatProject(project, counts.get(String(project._id)), req, Boolean(preference && preference.favourite));
}

// Next position at the bottom of the active list (avoids order collisions when projects are archived).
async function nextOrder() {
  const last = await Project.findOne({ archived: { $ne: true } }).sort({ order: -1 });
  return last ? last.order + 1 : 0;
}

function checkProjectText(name, description) {
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
    return 'Project name must be between 2 and 60 characters.';
  }
  if (description !== undefined && (typeof description !== 'string' || description.length > 280)) {
    return 'Description must be 280 characters or fewer.';
  }
  return '';
}

// GET /api/projects : non-archived projects the authenticated user belongs to, in saved order.
router.get('/', async (req, res) => {
  const matchedProjects = await Project.find({
    archived: { $ne: true },
    ...myMembershipFilter(req),
  }).sort({
    order: 1,
    createdAt: 1,
  });

  // Everyone has their own order and favourites. A project they never moved keeps its place after the ones they did.
  const preferences = await getMyPreferences(req);
  const favourites = favouriteIds(preferences);
  const projects = sortByMyOrder(filterAccessibleProjects(matchedProjects, req), preferences);
  const counts = await getTaskCounts(projects);

  res.json({
    ok: true,
    data: projects.map((project) =>
      formatProject(project, counts.get(String(project._id)), req, favourites.has(String(project._id))),
    ),
  });
});

// GET /api/projects/archived : archived projects the authenticated user belongs to, newest first.
router.get('/archived', async (req, res) => {
  const matchedProjects = await Project.find({
    archived: true,
    ...myMembershipFilter(req),
  }).sort({
    archivedAt: -1,
  });

  const projects = filterAccessibleProjects(matchedProjects, req);
  const counts = await getTaskCounts(projects);

  res.json({
    ok: true,
    data: projects.map((project) =>
      formatProject(project, counts.get(String(project._id)), req),
    ),
  });
});

// GET /api/projects/onboarding : returns whether the signed-in user belongs to any active project.
// Used by the new-user setup prompt (#setup / #home / #projects / #kanban).
router.get('/onboarding', async (req, res) => {
  const ownProjectCount = await Project.countDocuments({
    archived: { $ne: true },
    ...myMembershipFilter(req),
  });
  res.json({ ok: true, data: { needsSetup: ownProjectCount === 0, ownProjectCount } });
});

// POST /api/projects : create a project with the creator as owner and secure invitation tokens.
router.post('/', async (req, res) => {
  const { name, description, invites } = req.body;

  const problem = checkProjectText(name, description);
  if (problem) throw httpError(400, problem);

  const invited = cleanInvites(invites, userEmail(req), INVITATION_ROLES);
  if (invited.error) throw httpError(400, invited.error);

  const order = await nextOrder();

  // SPRINT 3 - Generate secure invitations during project creation, each with the role that was chosen.
  const secureInvitations = invited.invites.map(({ email, role }) => {
    const { token, tokenHash, expiresAt } = createInvitationToken();
    return {
      email,
      role,
      invitedAt: new Date(),
      invitedBy: userId(req),
      token,
      tokenHash,
      expiresAt,
    };
  });

  const project = await Project.create({
    name,
    description,
    order,
    members: [
      {
        userId: userId(req),
        name: userName(req),
        email: userEmail(req),
        username: req.user.handle || req.user.username || '',
        role: 'owner',
        joinedAt: new Date(),
      },
    ],
    invites: invited.invites.map((invite) => invite.email),
    inviteDetails: secureInvitations.map(({ token, ...invitation }) => invitation),
  });

  res.set('Cache-Control', 'no-store');

  for (const invitation of secureInvitations) {
    emailService
      .sendProjectInviteEmail({
        to: invitation.email,
        inviterName: userName(req),
        projectName: project.name,
        role: invitation.role,
        projectId: String(project._id),
        token: invitation.token,
        expiresAt: invitation.expiresAt,
      })
      .catch(() => {});
  }

  res.status(201).json({
    ok: true,
    data: {
      ...(await formatOne(project, req)),
      generatedInvitations: secureInvitations.map((invitation) => ({
        email: invitation.email,
        role: invitation.role,
        projectId: String(project._id),
        token: invitation.token,
        expiresAt: invitation.expiresAt,
      })),
    },
  });
});

async function loadGithubUserContext(req) {
  let token = '';
  let handle = req.user.handle || req.user.username || '';
  let githubConnected = Boolean(req.user.githubId);

  const actorId = userId(req);
  if (actorId && mongoose.connection.readyState === 1 && mongoose.isValidObjectId(actorId)) {
    const dbUser = await User.findById(actorId)
      .select('+githubAccessToken handle githubId')
      .lean();
    if (dbUser) {
      token = dbUser.githubAccessToken || '';
      if (dbUser.handle) handle = dbUser.handle;
      githubConnected = Boolean(dbUser.githubId || dbUser.githubAccessToken);
    }
  }

  return { token, handle, githubConnected };
}

// GET /api/projects/github/repos : list GitHub repositories for the signed-in user.
router.get('/github/repos', async (req, res) => {
  const { token, handle, githubConnected } = await loadGithubUserContext(req);
  const repos = await githubImport.fetchUserGithubRepos({ token, handle });
  res.json({
    ok: true,
    data: {
      githubConnected,
      handle: handle || '',
      repos,
    },
  });
});

// POST /api/projects/import-github : import GitHub repository issues into a new separate Kanban board & tasks.
router.post('/import-github', async (req, res) => {
  const {
    repo,
    boardName,
    description,
    state = 'all',
    limit = 50,
    githubToken = '',
  } = req.body || {};

  const { owner, repo: repoSlug } = githubImport.parseGithubRepoInput(repo);
  const { token: oauthToken, handle: ownerHandle } = await loadGithubUserContext(req);
  const effectiveToken =
    typeof githubToken === 'string' && githubToken.trim() ? githubToken.trim() : oauthToken;

  const { repoMeta, issues } = await githubImport.fetchGithubRepoAndIssues({
    owner,
    repo: repoSlug,
    state,
    limit,
    token: effectiveToken,
  });

  const fullName = repoMeta.full_name || `${owner}/${repoSlug}`;
  const htmlUrl = repoMeta.html_url || `https://github.com/${fullName}`;
  const finalName = githubImport.deriveBoardName(boardName, repoMeta.name || repoSlug);
  const rawDesc =
    description !== undefined && description !== null && String(description).trim() !== ''
      ? String(description).trim()
      : typeof repoMeta.description === 'string' && repoMeta.description.trim()
        ? repoMeta.description.trim()
        : `Imported from GitHub (${fullName}).`;
  const finalDescription = rawDesc.slice(0, 280);

  const problem = checkProjectText(finalName, finalDescription);
  if (problem) throw httpError(400, problem);

  const order = await nextOrder();
  const ownerEmail = userEmail(req);

  const project = await Project.create({
    name: finalName,
    description: finalDescription,
    order,
    githubRepo: {
      fullName,
      htmlUrl,
      importedAt: new Date(),
    },
    members: [
      {
        userId: userId(req),
        name: userName(req),
        email: ownerEmail,
        username: ownerHandle || '',
        role: 'owner',
        joinedAt: new Date(),
      },
    ],
    invites: [],
    inviteDetails: [],
  });

  const today = new Date().toISOString().slice(0, 10);
  const taskDocs = issues.map((issue, idx) =>
    githubImport.mapGithubIssueToTask(issue, {
      projectId: String(project._id),
      fullName,
      taskNumber: idx + 1,
      ownerHandle,
      ownerEmail,
      today,
    }),
  );

  try {
    if (taskDocs.length > 0) {
      const kanbanModels = require('../kanban/models');
      await kanbanModels.Task.insertMany(taskDocs);
      if (mongoose.connection.readyState === 1 && kanbanModels.TaskCounter) {
        await kanbanModels.TaskCounter.findOneAndUpdate(
          { _id: String(project._id) },
          { $set: { lastNumber: taskDocs.length } },
          { upsert: true },
        );
      }
    }
  } catch (err) {
    await project.deleteOne();
    throw err;
  }

  res.set('Cache-Control', 'no-store');
  res.status(201).json({
    ok: true,
    data: {
      project: await formatOne(project, req),
      importedCount: taskDocs.length,
      repoFullName: fullName,
    },
  });
});

// SPRINT 3 - Accept a secure project invitation (from inbox or private link).
// POST /api/projects/:id/accept-invitation
router.post('/:id/accept-invitation', async (req, res) => {
  const projectId = req.params.id;
  const { token, source } = req.body || {};

  if (!mongoose.isValidObjectId(projectId)) {
    throw httpError(400, 'Invalid project ID.');
  }

  const fromInbox = source === 'inbox' && token === undefined;
  if (!fromInbox && !isValidInvitationToken(token)) {
    throw httpError(400, 'Invalid invitation token.');
  }

  const email = userEmail(req);
  const actorId = userId(req);
  const now = new Date();
  const tokenHash = fromInbox ? null : hashInvitationToken(token);

  const invitationMatch = {
    email,
    expiresAt: { $gt: now },
    role: { $in: INVITATION_ROLES },
    tokenHash: fromInbox
      ? { $exists: true, $nin: [null, ''] }
      : tokenHash,
  };

  const project = await Project.findOne({
    _id: projectId,
    archived: { $ne: true },
    inviteDetails: { $elemMatch: invitationMatch },
  }).select('+inviteDetails.tokenHash');

  if (!project) {
    throw httpError(
      400,
      'This invitation is invalid, expired or does not belong to your account.',
    );
  }

  const invitation = project.inviteDetails.find(
    (item) =>
      item.email === email &&
      Boolean(item.tokenHash) &&
      INVITATION_ROLES.includes(item.role) &&
      !isInvitationExpired(item.expiresAt) &&
      (fromInbox || item.tokenHash === tokenHash),
  );

  if (!invitation) {
    throw httpError(400, 'This invitation is invalid or has expired.');
  }

  if (
    project.members.some(
      (member) =>
        (actorId && member.userId && String(member.userId) === actorId) ||
        member.email === email,
    )
  ) {
    throw httpError(409, 'A membership already exists for this account or email.');
  }

  const newMember = {
    userId: actorId,
    name: userName(req),
    email,
    username: req.user.handle || req.user.username || '',
    role: invitation.role,
    joinedAt: now,
    lastActivityAt: now,
  };

  const updatedProject = await Project.findOneAndUpdate(
    {
      _id: projectId,
      archived: { $ne: true },
      'members.email': { $ne: email },
      ...(actorId ? { 'members.userId': { $ne: actorId } } : {}),
      inviteDetails: {
        $elemMatch: {
          email,
          tokenHash: invitation.tokenHash,
          role: invitation.role,
          expiresAt: { $gt: new Date() },
        },
      },
    },
    {
      $push: { members: newMember },
      $pull: {
        invites: email,
        inviteDetails: { email },
      },
    },
    {
      returnDocument: 'after',
      runValidators: true,
    },
  );

  if (!updatedProject) {
    throw httpError(
      409,
      'This invitation is no longer available. Please request a new invitation.',
    );
  }

  res.set('Cache-Control', 'no-store');

  res.status(200).json({
    ok: true,
    data: {
      projectId: String(updatedProject._id),
      projectName: updatedProject.name,
      role: newMember.role,
      permissions: getPermissions(newMember.role),
      message: 'You have successfully joined the project.',
    },
  });

  // Record the membership event in the workspace Activity Log.
  const inviter =
    (invitation.invitedBy &&
      updatedProject.members.find(
        (m) => m.userId && String(m.userId) === String(invitation.invitedBy),
      )) ||
    updatedProject.members.find((m) => m.role === 'owner' && m.email !== email);

  logActivity({
    projectId: String(updatedProject._id),
    projectName: updatedProject.name,
    verb: 'joined_project',
    targetType: 'project',
    targetId: String(updatedProject._id),
    targetTitle: updatedProject.name,
    detail: newMember.role,
    actorEmail: email,
    actorName: userName(req),
    inviterEmail: inviter?.email || null,
    inviterName: inviter?.name || null,
  });

  // SPRINT 6 - Keep a history row now that this invitation is leaving
  // inviteDetails for good (checklist #12).
  recordInvitationHistory({ project: updatedProject, invitation, status: 'accepted' });
});

// PATCH /api/projects/reorder : save the order of MY project list. Body: { ids: [id, id, ...] }
// The order belongs to the person asking (ProjectPreference), so it changes nothing for the other members
// and does not need the edit_project permission: anyone who can see a project can place it in their own list.
router.patch('/reorder', async (req, res) => {
  const { ids } = req.body;

  if (!Array.isArray(ids) || !ids.every((id) => mongoose.isValidObjectId(id))) {
    throw httpError(400, 'ids must be a list of project ids.');
  }

  const uniqueIds = [...new Set(ids.map((id) => String(id)))];
  if (uniqueIds.length !== ids.length) {
    throw httpError(400, 'Project ids must not be duplicated.');
  }

  const matched = filterAccessibleProjects(
    await Project.find({
      archived: { $ne: true },
      ...myMembershipFilter(req),
    }).sort({ order: 1, createdAt: 1 }),
    req,
  );

  const mine = new Set(matched.map((p) => String(p._id)));
  if (!uniqueIds.every((id) => mine.has(id))) {
    throw httpError(403, 'You cannot reorder projects you do not have access to.');
  }

  // One row per project holds its place in this person's list (the favourite flag in the same row is kept).
  await ProjectPreference.bulkWrite(
    uniqueIds.map((id, index) => ({
      updateOne: {
        filter: { userKey: preferenceKey(req), projectId: id },
        update: { $set: { position: index } },
        upsert: true,
      },
    })),
  );

  res.json({
    ok: true,
    data: { ids: uniqueIds },
  });
});

// PATCH /api/projects/:id/favourite : star or unstar a project for ME. Body: { favourite: true | false }
// Only this person's own row changes, so it needs no edit rights and nobody else sees it.
router.patch('/:id/favourite', async (req, res) => {
  const { favourite } = req.body || {};
  if (typeof favourite !== 'boolean') {
    throw httpError(400, 'favourite must be true or false.');
  }

  const project = await findMyProject(req.params.id, req); // 404 for someone who is not a member

  await ProjectPreference.updateOne(
    { userKey: preferenceKey(req), projectId: project._id },
    { $set: { favourite } },
    { upsert: true },
  );

  res.json({
    ok: true,
    data: { id: String(project._id), favourite },
  });
});

// PATCH /api/projects/:id : rename, change description, or archive / restore.
router.patch('/:id', async (req, res) => {
  const project = await findMyProject(req.params.id, req);
  const { name, description, archived } = req.body;

  if (name !== undefined || description !== undefined) {
    checkPermission(project, req, 'edit_project');
    const problem = checkProjectText(
      name !== undefined ? name : project.name,
      description,
    );
    if (problem) throw httpError(400, problem);
  }

  if (archived !== undefined) {
    checkPermission(project, req, 'archive_project');
    if (typeof archived !== 'boolean') {
      throw httpError(400, 'archived must be true or false.');
    }
  }

  if (name !== undefined) project.name = name;
  if (description !== undefined) project.description = description;

  if (archived !== undefined) {
    if (archived) {
      project.archive();
    } else {
      project.restore(await nextOrder());
    }
  }

  await project.save();

  res.json({
    ok: true,
    data: await formatOne(project, req),
  });
});

// DELETE /api/projects/:id : only when RBAC and the delete rule allow it.
router.delete('/:id', async (req, res) => {
  const project = await findMyProject(req.params.id, req);
  checkPermission(project, req, 'delete_project');

  const counts = (await getTaskCounts([project])).get(String(project._id));
  if (!project.canBeDeleted(counts)) {
    throw httpError(
      409,
      'A project can only be deleted when all its tasks are finished or no other team members are present.',
    );
  }

  await project.deleteOne();
  // The favourites and positions people saved for this project go with it.
  await ProjectPreference.deleteMany({ projectId: project._id });

  res.json({
    ok: true,
    data: { id: req.params.id },
  });
});

// POST /api/projects/:id/visit : remember that the project was just opened.
router.post('/:id/visit', async (req, res) => {
  const project = await findMyProject(req.params.id, req);
  const lastVisitedAt = new Date();

  await Project.updateOne(
    {
      _id: project._id,
      ...(userId(req) ? { 'members.userId': userId(req) } : { 'members.email': userEmail(req) }),
    },
    { lastVisitedAt },
  );

  res.json({
    ok: true,
    data: {
      id: req.params.id,
      lastVisitedAt,
    },
  });
});

// POST /api/projects/:id/invite : save a secure invite for an email address.
router.post('/:id/invite', async (req, res) => {
  const project = await findMyProject(req.params.id, req);
  const currentMember = checkPermission(project, req, 'invite_members');

  if (project.archived) {
    throw httpError(409, 'Restore this project before inviting new members.');
  }

  const email = String(req.body.email || '').trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw httpError(400, 'Please enter a valid email address.');
  }

  const role = String(req.body.role ?? 'member').trim().toLowerCase();
  if (!INVITATION_ROLES.includes(role)) {
    throw httpError(400, 'Please select a valid role.');
  }
  // Same rule as the Members page: only the owner can invite a Project Manager.
  if (role === 'project manager' && currentMember.role !== 'owner') {
    throw httpError(403, 'Only the project owner can invite a Project Manager.');
  }

  if (project.members.some((member) => member.email === email)) {
    throw httpError(409, 'That person is already in this project.');
  }

  if (
    project.invites.includes(email) ||
    project.inviteDetails.some((invitation) => invitation.email === email)
  ) {
    throw httpError(
      409,
      'That person has already been invited. Use the Members page to reissue an expired invitation.',
    );
  }

  const { token, tokenHash, expiresAt } = createInvitationToken();
  const newInvitation = {
    email,
    role,
    invitedAt: new Date(),
    invitedBy: userId(req),
    tokenHash,
    expiresAt,
  };

  let savedProject = project;

  if (userId(req) && mongoose.connection.readyState === 1) {
    const updatedProject = await Project.findOneAndUpdate(
      {
        _id: project._id,
        archived: { $ne: true },
        // The person inviting must still be a member with the same role. Older projects have no userId saved
        // on their members (they were matched by email above), so email counts here too.
        members: {
          $elemMatch: {
            role: currentMember.role,
            $or: [{ userId: userId(req) }, { email: userEmail(req) }],
          },
        },
        'members.email': { $ne: email },
        invites: { $ne: email },
        'inviteDetails.email': { $ne: email },
      },
      {
        $addToSet: { invites: email },
        $push: { inviteDetails: newInvitation },
      },
      {
        returnDocument: 'after',
        runValidators: true,
      },
    );

    if (!updatedProject) {
      throw httpError(409, 'The project or invitation has changed. Refresh and try again.');
    }
    savedProject = updatedProject;
  } else {
    project.invites.push(email);
    project.inviteDetails.push(newInvitation);
    await project.save();
  }

  res.set('Cache-Control', 'no-store');

  emailService
    .sendProjectInviteEmail({
      to: email,
      inviterName: userName(req),
      projectName: savedProject.name,
      role,
      projectId: String(savedProject._id),
      token,
      expiresAt,
    })
    .catch(() => {});

  res.status(201).json({
    ok: true,
    data: {
      ...(await formatOne(savedProject, req)),
      generatedInvitation: {
        email,
        role,
        projectId: String(savedProject._id),
        token,
        expiresAt,
      },
    },
  });
});

// Express 5 error handler.
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (!err.status) {
    console.error(err);
  }

  res.status(err.status || 500).json({
    ok: false,
    error: err.status ? err.message : 'Something went wrong on the server.',
  });
});

module.exports = router;