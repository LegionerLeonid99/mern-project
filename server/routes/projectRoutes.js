// server/routes/projectRoutes.js
// All the /api/projects URLs. Each route reads the request, uses the Project
// model, and sends back JSON in our team format: { ok: true, data } or { ok: false, error }.

const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const { EMAIL_PATTERN, cleanInviteEmails } = require('../utils/inviteEmails');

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
// Removes the temporary Demo User fallback.
router.use(requireAuth);

// SPRINT 3 - Supported invitation roles.
const INVITATION_ROLES = [
  'member',
  'developer',
  'observer',
  'designer',
  'senior developer',
  'junior developer',
  'ui designer',
  'tester',
  'project manager',
];

// SPRINT 3 - Use the authenticated user's details.
function userEmail(req) {
  return req.user.email.trim().toLowerCase();
}

function userName(req) {
  return req.user.name;
}

// SPRINT 3 - Identify the authenticated account.
function userId(req) {
  return String(req.user._id);
}

// Makes an error that carries an HTTP status code (e.g. 404).
// The handler at the bottom sends it.
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// SPRINT 3 - Find the authenticated user's membership.
function findCurrentMember(project, req) {
  return project.members.find(
    (member) =>
      member.userId &&
      String(member.userId) === userId(req)
  );
}

// SPRINT 3 - Check project-specific permissions.
function checkPermission(project, req, permission) {
  const member = findCurrentMember(project, req);

  if (!member) {
    throw httpError(
      403,
      'You are not a member of this project.'
    );
  }

  if (!hasPermission(member.role, permission)) {
    throw httpError(
      403,
      'You do not have permission to perform this action.'
    );
  }

  return member;
}

// Finds a project by id.
// SPRINT 3 - Only find projects belonging to the authenticated user.
async function findMyProject(id, req) {
  if (!mongoose.isValidObjectId(id)) {
    throw httpError(400, 'That project id is not valid.');
  }

  const project = await Project.findOne({
    _id: id,
    'members.userId': userId(req),
  });

  // SPRINT 3 - Do not disclose private projects to outsiders.
  if (!project) {
    throw httpError(404, 'Project not found.');
  }

  checkPermission(project, req, 'view_project');

  return project;
}

// SPRINT 3 - Filter projects using authenticated membership
// and permission to view the project.
function filterAccessibleProjects(projects, req) {
  return projects.filter((project) => {
    const member = findCurrentMember(project, req);

    return (
      member &&
      hasPermission(member.role, 'view_project')
    );
  });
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

// Returns a Map of projectId -> { total, done, overdue }
// using ONE database query for all projects.
async function getTaskCounts(projects) {
  const counts = new Map();
  const Task = mongoose.models[TASK_MODEL_NAME];

  if (projects.length === 0) return counts;

  if (!Task) {
    projects.forEach((project) =>
      counts.set(
        String(project._id),
        project.getPlaceholderCounts()
      )
    );

    return counts;
  }

  // SPRINT 3 - Removed automatic migration of orphaned demo-project
  // tasks and deliverables into the first database project.
  // Project statistics must be read-only and must not move or delete
  // another project's data.
  // Legacy demo data should be migrated separately, if required.

  projects.forEach((project) =>
    counts.set(String(project._id), {
      total: 0,
      done: 0,
      overdue: 0,
    })
  );

  const tasks = await Task.find({
    [TASK_PROJECT_FIELD]: {
      $in: projects.map((p) => String(p._id)),
    },
  })
    .select(
      `${TASK_PROJECT_FIELD} ${TASK_STATUS_FIELD} ${TASK_DUE_FIELD}`
    )
    .lean();

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  tasks.forEach((task) => {
    const entry = counts.get(
      String(task[TASK_PROJECT_FIELD])
    );

    if (!entry) return;

    entry.total += 1;

    if (/done/i.test(task[TASK_STATUS_FIELD] || '')) {
      entry.done += 1; // finished
    } else if (
      task[TASK_DUE_FIELD] &&
      new Date(task[TASK_DUE_FIELD]) < startOfToday
    ) {
      entry.overdue += 1; // not finished and the due date has passed
    }
  });

  return counts;
}

// Turns a database project into the object the React page uses.
function formatProject(project, counts, req) {
  // SPRINT 3 - Return the current user's project role and permissions.
  const currentMember = findCurrentMember(project, req);

  const permissions = currentMember
    ? getPermissions(currentMember.role)
    : [];

  return {
    id: String(project._id),
    name: project.name,
    description: project.description,

    // saved automatically by Mongoose (timestamps: true)
    createdAt: project.createdAt,

    // null until someone opens the project
    lastVisitedAt: project.lastVisitedAt,

    // null while the project is active
    archivedAt: project.archivedAt,

    members: permissions.includes('view_members')
      ? project.members
      : [],

    // SPRINT 3 - Only members who can invite may see pending invitations.
    invites: permissions.includes('invite_members')
      ? project.invites
      : [],

    // SPRINT 3 - Return safe invitation metadata only.
    // Never expose invitation token hashes.
    inviteDetails: permissions.includes('invite_members')
      ? project.inviteDetails.map((invitation) => ({
          email: invitation.email,
          role: invitation.role,
          invitedAt: invitation.invitedAt,
          expiresAt: invitation.expiresAt || null,
          status: isInvitationExpired(invitation.expiresAt)
            ? 'expired'
            : 'pending',
        }))
      : [],

    stats: project.getTaskStats(counts),

    // SPRINT 3 - Respect both RBAC and the existing deletion rules.
    canDelete:
      permissions.includes('delete_project') &&
      project.canBeDeleted(counts),

    // SPRINT 3 - Additional metadata for frontend RBAC.
    currentUserRole: currentMember?.role || null,
    permissions,
  };
}

// Same as formatProject, but looks up the task numbers
// for a single project first.
async function formatOne(project, req) {
  const counts = await getTaskCounts([project]);

  return formatProject(
    project,
    counts.get(String(project._id)),
    req
  );
}

// Checks a project name (and optional description).
// Returns an error message or ''.
function checkProjectText(name, description) {
  if (
    typeof name !== 'string' ||
    name.trim().length < 2 ||
    name.trim().length > 60
  ) {
    return 'Project name must be between 2 and 60 characters.';
  }

  if (
    description !== undefined &&
    (
      typeof description !== 'string' ||
      description.length > 280
    )
  ) {
    return 'Description must be 280 characters or fewer.';
  }

  return '';
}

// GET /api/projects : all non-archived projects in their saved order.
// SPRINT 3 - Return only projects the authenticated user belongs to.
router.get('/', async (req, res) => {
  const matchedProjects = await Project.find({
    'members.userId': userId(req),
    archived: { $ne: true },
  }).sort({
    order: 1,
    createdAt: 1,
  });

  const projects = filterAccessibleProjects(
    matchedProjects,
    req
  );

  const counts = await getTaskCounts(projects);

  res.json({
    ok: true,
    data: projects.map((project) =>
      formatProject(
        project,
        counts.get(String(project._id)),
        req
      )
    ),
  });
});

// GET /api/projects/archived : all archived projects, newest archived first.
// SPRINT 3 - Return only the authenticated user's archived projects.
router.get('/archived', async (req, res) => {
  const matchedProjects = await Project.find({
    'members.userId': userId(req),
    archived: true,
  }).sort({
    archivedAt: -1,
  });

  const projects = filterAccessibleProjects(
    matchedProjects,
    req
  );

  const counts = await getTaskCounts(projects);

  res.json({
    ok: true,
    data: projects.map((project) =>
      formatProject(
        project,
        counts.get(String(project._id)),
        req
      )
    ),
  });
});

// POST /api/projects : create a project. The creator becomes the owner.
// The body can also hold invites: a list of emails to invite straight away
// (no email is sent yet).

// SPRINT 3 - Authentication is enforced by router.use(requireAuth).
router.post('/', async (req, res) => {
  const { name, description, invites } = req.body;

  const problem = checkProjectText(name, description);

  if (problem) {
    throw httpError(400, problem);
  }

  const invited = cleanInviteEmails(
    invites,
    userEmail(req)
  );

  if (invited.error) {
    throw httpError(400, invited.error);
  }

  // New projects go to the bottom of the list.
  // SPRINT 3 - Count only projects belonging to the current user.
  const count = await Project.countDocuments({
    'members.userId': userId(req),
    archived: { $ne: true },
  });

  // SPRINT 3 - Generate secure invitations during project creation.
  const secureInvitations = invited.emails.map((email) => {
    const { token, tokenHash, expiresAt } =
      createInvitationToken();

    return {
      email,
      role: 'member',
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
    order: count,

    // SPRINT 3 - Link project ownership to the authenticated account.
    // The registered user ID allows RBAC to identify the real project owner.
    members: [
      {
        userId: userId(req),
        name: userName(req),
        email: userEmail(req),
        role: 'owner',
        joinedAt: new Date(),
      },
    ],

    invites: invited.emails,

    // SPRINT 3 - Store hashes, never original invitation tokens.
    inviteDetails: secureInvitations.map(
      ({ token, ...invitation }) => invitation
    ),
  });

  // SPRINT 3 - Prevent caching of sensitive invitation responses.
  res.set('Cache-Control', 'no-store');

  res.status(201).json({
    ok: true,
    data: {
      ...(await formatOne(project, req)),

      // SPRINT 3 - Return new tokens to the authenticated creator only.
      // Frontend can use these to generate shareable invitation links.
      generatedInvitations: secureInvitations.map(
        (invitation) => ({
          email: invitation.email,
          role: invitation.role,
          projectId: String(project._id),
          token: invitation.token,
          expiresAt: invitation.expiresAt,
        })
      ),
    },
  });
});

// SPRINT 3 - Accept a secure project invitation.
// POST /api/projects/:id/accept-invitation
//
// This route supports two invitation methods:
// - Accepting directly from the received invitations inbox.
// - Accepting through a secure private invitation link.
//
// The recipient must be authenticated but does not
// need to be a project member yet.
router.post('/:id/accept-invitation', async (req, res) => {
  const projectId = req.params.id;
  const { token, source } = req.body || {};

  // Validate the project ID before querying MongoDB.
  if (!mongoose.isValidObjectId(projectId)) {
    throw httpError(400, 'Invalid project ID.');
  }

  // SPRINT 3 - Identify the invitation acceptance method.
  // Inbox acceptance uses the authenticated email address.
  // Private-link acceptance also requires a valid token.
  const fromInbox =
    source === 'inbox' && token === undefined;

  // Validate the token when using a private invitation link.
  if (!fromInbox && !isValidInvitationToken(token)) {
    throw httpError(400, 'Invalid invitation token.');
  }

  // SPRINT 3 - Always use authenticated account details.
  // Never trust an email address or user ID supplied
  // by the frontend.
  const email = userEmail(req);
  const actorId = userId(req);
  const now = new Date();

  // Hash the private token when one has been provided.
  // Inbox acceptance does not require the original token.
  const tokenHash = fromInbox
    ? null
    : hashInvitationToken(token);

  // SPRINT 3 - All conditions must match the same invitation.
  // The recipient's authenticated email must match.
  // The invitation must also have a valid role and expiry date.
  const invitationMatch = {
    email,
    expiresAt: { $gt: now },
    role: { $in: INVITATION_ROLES },

    // Inbox invitations must have a stored secure hash.
    // Private-link invitations must match the exact hash.
    tokenHash: fromInbox
      ? {
          $exists: true,
          $nin: [null, ''],
        }
      : tokenHash,
  };

  // Find the project containing the valid invitation.
  // Archived projects cannot accept new members.
  //
  // Retrieve the hidden token hash for internal validation.
  // It must never be returned to the frontend.
  const project = await Project.findOne({
    _id: projectId,
    archived: { $ne: true },

    inviteDetails: {
      $elemMatch: invitationMatch,
    },
  }).select('+inviteDetails.tokenHash');

  // Reject invalid, expired or unauthorised invitations.
  if (!project) {
    throw httpError(
      400,
      'This invitation is invalid, expired or does not belong to your account.'
    );
  }

  // Locate the exact invitation belonging to this account.
  const invitation = project.inviteDetails.find(
    (item) =>
      item.email === email &&
      Boolean(item.tokenHash) &&
      INVITATION_ROLES.includes(item.role) &&
      !isInvitationExpired(item.expiresAt) &&
      (
        fromInbox ||
        item.tokenHash === tokenHash
      )
  );

  // Reject the request if no valid invitation was found.
  if (!invitation) {
    throw httpError(
      400,
      'This invitation is invalid or has expired.'
    );
  }

  // SPRINT 3 - Prevent duplicate membership.
  // Check both the authenticated user ID and email address.
  if (
    project.members.some(
      (member) =>
        String(member.userId) === actorId ||
        member.email === email
    )
  ) {
    throw httpError(
      409,
      'A membership already exists for this account or email.'
    );
  }

  // SPRINT 3 - Preserve the role selected by the
  // authorised inviter.
  //
  // Never accept a role supplied by the recipient.
  // This prevents users from assigning themselves
  // additional project permissions.
  const newMember = {
    userId: actorId,
    name: userName(req),
    email,
    username: req.user.username || '',
    role: invitation.role,
    joinedAt: now,
    lastActivityAt: now,
  };

  // SPRINT 3 - Atomically consume the invitation
  // and add the authenticated user as a project member.
  //
  // Recheck the exact stored invitation hash, role and
  // expiry date at the time of writing.
  //
  // This prevents duplicate membership and stops an
  // invitation from being accepted more than once.
  const updatedProject = await Project.findOneAndUpdate(
    {
      _id: projectId,
      archived: { $ne: true },

      // Prevent duplicate membership.
      'members.email': { $ne: email },
      'members.userId': { $ne: actorId },

      // Confirm the original invitation is still valid.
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
      // Add the recipient to the project members array.
      $push: {
        members: newMember,
      },

      // Remove the accepted invitation from both arrays.
      $pull: {
        invites: email,
        inviteDetails: { email },
      },
    },
    {
      returnDocument: 'after',
      runValidators: true,
    }
  );

  // The invitation may have been accepted, declined,
  // expired or changed while the request was running.
  if (!updatedProject) {
    throw httpError(
      409,
      'This invitation is no longer available. Please request a new invitation.'
    );
  }

  // SPRINT 3 - The invitation has now been consumed.
  // Neither the inbox invitation nor its private link
  // can be reused to join the project again.

  // Prevent sensitive invitation responses from being cached.
  res.set('Cache-Control', 'no-store');

  // Return the new membership information.
  // Never return the original token or stored token hash.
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
});

// PATCH /api/projects/reorder : save a new order. Body: { ids: [id, id, ...] }
// (This is declared before "/:id" so Express does not treat "reorder" as an id.)
router.patch('/reorder', async (req, res) => {
  const { ids } = req.body;

  if (
    !Array.isArray(ids) ||
    !ids.every((id) => mongoose.isValidObjectId(id))
  ) {
    throw httpError(400, 'ids must be a list of project ids.');
  }

  // SPRINT 3 - Validate every project before making any changes.
  const uniqueIds = [
    ...new Set(ids.map((id) => String(id))),
  ];

  if (uniqueIds.length !== ids.length) {
    throw httpError(400, 'Project ids must not be duplicated.');
  }

  const projects = await Project.find({
    _id: { $in: uniqueIds },
    'members.userId': userId(req),
    archived: { $ne: true },
  });

  if (projects.length !== uniqueIds.length) {
    throw httpError(
      403,
      'You cannot reorder projects you do not have access to.'
    );
  }

  // SPRINT 3 - The saved order is currently shared by project members.
  // Require edit_project permission before changing it.
  projects.forEach((project) => {
    checkPermission(project, req, 'edit_project');
  });

  // The position in the list becomes the order number.
  await Promise.all(
    uniqueIds.map((id, index) =>
      Project.updateOne(
        {
          _id: id,
          members: {
            $elemMatch: {
              userId: userId(req),
              role: {
                $in: ['owner', 'project manager'],
              },
            },
          },
        },
        { $set: { order: index } }
      )
    )
  );

  res.json({
    ok: true,
    data: { ids: uniqueIds },
  });
});

// PATCH /api/projects/:id : rename, change description,
// or archive / restore (archived: true / false)
router.patch('/:id', async (req, res) => {
  const project = await findMyProject(
    req.params.id,
    req
  );

  const { name, description, archived } = req.body;

  // SPRINT 3 - Check editing and archiving permissions separately.
  // Validate all requested changes before modifying the project.
  if (name !== undefined || description !== undefined) {
    checkPermission(project, req, 'edit_project');

    const problem = checkProjectText(
      name !== undefined ? name : project.name,
      description
    );

    if (problem) {
      throw httpError(400, problem);
    }
  }

  if (archived !== undefined) {
    checkPermission(project, req, 'archive_project');

    if (typeof archived !== 'boolean') {
      throw httpError(
        400,
        'archived must be true or false.'
      );
    }
  }

  if (name !== undefined) {
    project.name = name;
  }

  if (description !== undefined) {
    project.description = description;
  }

  if (archived !== undefined) {
    if (archived) {
      project.archive();
    } else {
      // A restored project goes to the bottom of the active list.
      // SPRINT 3 - Count only the authenticated user's projects.
      const count = await Project.countDocuments({
        'members.userId': userId(req),
        archived: { $ne: true },
      });

      project.restore(count);
    }
  }

  await project.save();

  res.json({
    ok: true,
    data: await formatOne(project, req),
  });
});

// DELETE /api/projects/:id : only when the delete rule allows it.
router.delete('/:id', async (req, res) => {
  const project = await findMyProject(
    req.params.id,
    req
  );

  // SPRINT 3 - Only the project Owner can delete the project.
  checkPermission(project, req, 'delete_project');

  const counts = (
    await getTaskCounts([project])
  ).get(String(project._id));

  if (!project.canBeDeleted(counts)) {
    throw httpError(
      409,
      'A project can only be deleted when all its tasks are finished or no other team members are present.'
    );
  }

  await project.deleteOne();

  res.json({
    ok: true,
    data: { id: req.params.id },
  });
});

// POST /api/projects/:id/visit : remember that the project was just opened.
router.post('/:id/visit', async (req, res) => {
  // SPRINT 3 - Only authorised project members can visit the project.
  const project = await findMyProject(
    req.params.id,
    req
  );

  const lastVisitedAt = new Date();

  // updateOne changes only this field,
  // so the rest of the project is not checked again.
  await Project.updateOne(
    {
      _id: project._id,
      'members.userId': userId(req),
    },
    { $set: { lastVisitedAt } }
  );

  res.json({
    ok: true,
    data: {
      id: req.params.id,
      lastVisitedAt,
    },
  });
});

// POST /api/projects/:id/invite : save an invite for an email address
// (no email is sent yet).
router.post('/:id/invite', async (req, res) => {
  const project = await findMyProject(
    req.params.id,
    req
  );

  // SPRINT 3 - Prevent unauthorised invitations through
  // the Projects endpoint as well as the Members endpoint.
  const currentMember = checkPermission(
    project,
    req,
    'invite_members'
  );

  if (project.archived) {
    throw httpError(
      409,
      'Restore this project before inviting new members.'
    );
  }

  const email = String(req.body.email || '')
    .trim()
    .toLowerCase();

  if (!EMAIL_PATTERN.test(email)) {
    throw httpError(
      400,
      'Please enter a valid email address.'
    );
  }

  if (
    project.members.some(
      (member) => member.email === email
    )
  ) {
    throw httpError(
      409,
      'That person is already in this project.'
    );
  }

  if (
    project.invites.includes(email) ||
    project.inviteDetails.some(
      (invitation) => invitation.email === email
    )
  ) {
    throw httpError(
      409,
      'That person has already been invited. Use the Members page to reissue an expired invitation.'
    );
  }

  // SPRINT 3 - Generate a secure invitation for the default Member role.
  const { token, tokenHash, expiresAt } =
    createInvitationToken();

  const newInvitation = {
    email,
    role: 'member',
    invitedAt: new Date(),
    invitedBy: userId(req),
    tokenHash,
    expiresAt,
  };

  // SPRINT 3 - Atomically save the invitation and recheck permissions.
  const updatedProject = await Project.findOneAndUpdate(
    {
      _id: project._id,
      archived: { $ne: true },

      members: {
        $elemMatch: {
          userId: userId(req),
          role: currentMember.role,
        },
      },

      'members.email': { $ne: email },
      invites: { $ne: email },
      'inviteDetails.email': { $ne: email },
    },
    {
      $addToSet: {
        invites: email,
      },
      $push: {
        inviteDetails: newInvitation,
      },
    },
    {
      returnDocument: 'after',
      runValidators: true,
    }
  );

  if (!updatedProject) {
    throw httpError(
      409,
      'The project or invitation has changed. Refresh and try again.'
    );
  }

  res.set('Cache-Control', 'no-store');

  res.status(201).json({
    ok: true,
    data: {
      ...(await formatOne(updatedProject, req)),

      // SPRINT 3 - Return the newly generated token to the inviter only.
      generatedInvitation: {
        email,
        role: 'member',
        projectId: String(updatedProject._id),
        token,
        expiresAt,
      },
    },
  });
});

// Error handler for everything above.
// Express 5 sends errors from async routes here automatically.
// It needs all 4 arguments (even "next") so Express knows it is an error handler.
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (!err.status) {
    console.error(err);
  }

  // only log real bugs, not "not found" etc.
  res.status(err.status || 500).json({
    ok: false,
    error: err.status
      ? err.message
      : 'Something went wrong on the server.',
  });
});

module.exports = router;