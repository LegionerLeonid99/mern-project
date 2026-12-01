// Task comment history, author edits, and author or owner deletion.
const mongoose = require('mongoose');
const { requireAuth } = require('../../middleware/auth');
const { hasPermission } = require('../../middleware/projectPermissions');
const { commentFields } = require('../validation');
const {
  findProjectMember,
  forbidden,
  isProjectOwner,
  membershipQuery,
} = require('../routeHelpers');

function registerComments(router, { Project, Task, TaskComment }) {
  // Task comments — scoped to authenticated members of the project (returns 404 to outsiders).
  async function loadCommentScope(req, res, next) {
    const { projectId, taskId } = req.params;
    if (!mongoose.isObjectIdOrHexString(projectId)) {
      return res.status(404).json({ error: 'Project not found.' });
    }
    const project = await Project.findOne({ _id: projectId, ...membershipQuery(req.user) }).lean();
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    const member = findProjectMember(project, req.user);
    if (member?.role && !hasPermission(member.role, 'view_tasks')) {
      return forbidden(res, 'You do not have permission to view task comments.');
    }
    const task = await Task.findOne({ _id: taskId, projectId }).lean();
    if (!task) return res.status(404).json({ error: 'Task not found in this project.' });
    req.commentScope = { projectId, taskId };
    req.commentMembers = project.members;
    req.commentMember = member;
    next();
  }

  function commentResponse(comment, req) {
    const { _id, authorId, authorName, text, mentions, createdAt, editedAt } = comment;
    const mine = authorId === String(req.user._id);
    return {
      id: String(_id),
      authorName,
      text,
      mentions,
      createdAt,
      editedAt,
      mine,
      canDelete: mine || isProjectOwner(req.commentMember),
    };
  }

  function ownCommentQuery(req) {
    return { ...req.commentScope, _id: req.params.commentId, authorId: String(req.user._id) };
  }

  router
    .route('/tasks/:taskId/comments')
    .all(requireAuth, loadCommentScope)
    .get(async (req, res) => {
      const comments = await TaskComment.find(req.commentScope)
        .sort({ createdAt: 1, _id: 1 })
        .lean();
      res.json({
        comments: comments.map((comment) => commentResponse(comment, req)),
        members: req.commentMembers.map(({ email, name }) => ({ id: email, name })),
      });
    })
    .post(async (req, res) => {
      const fields = commentFields(req.body, req.commentMembers);
      const comment = await TaskComment.create({
        ...req.commentScope,
        ...fields,
        authorId: String(req.user._id),
        authorName: req.user.name,
      });
      res.status(201).json(commentResponse(comment, req));
    });

  router
    .route('/tasks/:taskId/comments/:commentId')
    .all(requireAuth, loadCommentScope)
    .patch(async (req, res) => {
      const query = ownCommentQuery(req);
      const previous = await TaskComment.findOne(query).lean();
      if (!previous) return res.status(404).json({ error: 'Editable comment not found.' });
      const fields = commentFields(req.body, req.commentMembers, previous.mentions);
      const comment = await TaskComment.findOneAndUpdate(
        query,
        { $set: { ...fields, editedAt: new Date() } },
        { new: true, runValidators: true },
      );
      if (!comment) return res.status(404).json({ error: 'Editable comment not found.' });
      res.json(commentResponse(comment, req));
    })
    .delete(async (req, res) => {
      const query = isProjectOwner(req.commentMember)
        ? { ...req.commentScope, _id: req.params.commentId }
        : ownCommentQuery(req);
      const comment = await TaskComment.findOneAndDelete(query);
      if (!comment) return res.status(404).json({ error: 'Editable comment not found.' });
      res.status(204).end();
    });
}

module.exports = registerComments;
