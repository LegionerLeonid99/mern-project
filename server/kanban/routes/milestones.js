// Project milestones, linked tasks, and review transitions.
const { hasPermission, requirePermission } = require('../../middleware/projectPermissions');
const { milestoneFields } = require('../validation');
const { canPerform, canonicalAssignee, forbidden } = require('../routeHelpers');

function registerMilestones(router, { Task, Milestone }) {
  function milestoneReviewers(project) {
    return project.members
      .filter((member) => member.email?.trim() && hasPermission(member.role, 'create_tasks'))
      .map((member) => ({ id: member.email.trim().toLowerCase(), name: member.name }));
  }

  function milestoneDefaults(milestone) {
    return {
      definitionOfDone: '',
      requiresReview: true,
      reviewerId: null,
      reviewerNotes: '',
      completedAt: null,
      completedBy: null,
      achievedTaskIds: [],
      ...milestone,
    };
  }

  function milestoneReview(req, milestone, reviewers) {
    // A required review cannot be completed if its reviewer loses eligibility.
    const actor = req.currentMember.email?.trim().toLowerCase();
    const reviewer = reviewers.find(({ id }) => id === milestone.reviewerId) ?? null;
    const allowed = Boolean(
      actor &&
      canPerform(req, 'create_tasks') &&
      (reviewer ? reviewer.id === actor : !milestone.requiresReview),
    );
    return { actor, reviewer, allowed };
  }

  function validateMilestoneReviewer(project, fields, reviewers) {
    if (!fields.reviewerId) return true;
    fields.reviewerId = canonicalAssignee(project, fields.reviewerId);
    return reviewers.some(({ id }) => id === fields.reviewerId);
  }

  async function milestoneTasks(projectId, ids) {
    if (!ids.length) return new Map();
    const tasks = await Task.find({ projectId, _id: { $in: ids } })
      .sort({ createdAt: 1 })
      .lean();
    return new Map(
      tasks.map(({ _id, title, status, archived, dueDate, assigneeUserId }) => [
        String(_id),
        {
          _id,
          title,
          status,
          archived: archived === true,
          dueDate: dueDate ?? null,
          assigneeUserId: assigneeUserId ?? null,
        },
      ]),
    );
  }

  async function validateMilestoneLinks(projectId, fields) {
    if (!fields.taskIds) return null;
    const tasks = await milestoneTasks(projectId, fields.taskIds);
    if (tasks.size !== fields.taskIds.length) {
      const error = new Error('One or more selected tasks no longer exist in this project.');
      error.status = 400;
      throw error;
    }
    return tasks;
  }

  function withLinkedTasks(req, record, tasks, reviewers) {
    const milestone = milestoneDefaults(record);
    const linkedTasks = (milestone.taskIds ?? [])
      .map((id) => tasks.get(String(id)))
      .filter(Boolean);
    const { reviewer, allowed } = milestoneReview(req, milestone, reviewers);
    const complete = milestone.status === 'complete';
    const missingTaskCount = (milestone.taskIds?.length ?? 0) - linkedTasks.length;
    return {
      ...milestone,
      taskIds: linkedTasks.map(({ _id }) => _id),
      linkedTasks,
      missingTaskCount,
      effectiveReviewer: reviewer,
      canConfirm:
        allowed &&
        !complete &&
        missingTaskCount === 0 &&
        linkedTasks.every(({ status }) => status === 'done'),
      canWithdraw: allowed && complete,
    };
  }

  router.get('/milestones', requirePermission('view_tasks'), async (req, res) => {
    const { projectId } = req.params;
    const milestones = await Milestone.find({ projectId }).sort({ createdAt: 1 }).lean();
    const ids = [...new Set(milestones.flatMap(({ taskIds = [] }) => taskIds.map(String)))];
    const tasks = await milestoneTasks(projectId, ids);
    const reviewers = milestoneReviewers(req.project);
    const items = milestones.map((milestone) => withLinkedTasks(req, milestone, tasks, reviewers));
    res.json({ items, reviewers });
  });

  router.post('/milestones', requirePermission('create_tasks'), async (req, res) => {
    const fields = milestoneFields(req.body);
    const reviewers = milestoneReviewers(req.project);
    if (!validateMilestoneReviewer(req.project, fields, reviewers))
      return res
        .status(400)
        .json({ error: 'Choose a reviewer with milestone editing permission in this project.' });
    const tasks = await validateMilestoneLinks(req.params.projectId, fields);
    const milestone = await Milestone.create({
      ...fields,
      projectId: req.params.projectId,
      status: 'incomplete',
    });
    const record = milestone.toObject?.() ?? milestone;
    res.status(201).json(withLinkedTasks(req, record, tasks ?? new Map(), reviewers));
  });

  router.put('/milestones/:milestoneId', requirePermission('create_tasks'), async (req, res) => {
    const fields = milestoneFields(req.body, true);
    const query = { _id: req.params.milestoneId, projectId: req.params.projectId };
    const previous = await Milestone.findOne(query).lean();
    if (!previous) return res.status(404).json({ error: 'Milestone not found in this project.' });
    const reviewers = milestoneReviewers(req.project);
    if (!validateMilestoneReviewer(req.project, fields, reviewers))
      return res
        .status(400)
        .json({ error: 'Choose a reviewer with milestone editing permission in this project.' });

    const tasks =
      (await validateMilestoneLinks(query.projectId, fields)) ??
      (await milestoneTasks(query.projectId, previous.taskIds ?? []));
    if (fields.status) {
      const { actor, reviewer, allowed } = milestoneReview(
        req,
        milestoneDefaults(previous),
        reviewers,
      );
      if (!allowed) {
        return forbidden(
          res,
          reviewer
            ? 'Only the assigned reviewer can confirm or withdraw this milestone.'
            : 'Assign an eligible reviewer before confirming or withdrawing this milestone.',
        );
      }
      if (fields.status === previous.status)
        return res
          .status(400)
          .json({ error: 'The milestone already has this confirmation status.' });
      const confirming = fields.status === 'complete';
      if (confirming && tasks.size !== (previous.taskIds?.length ?? 0)) {
        return res.status(400).json({
          error: 'Save the current linked task list before confirming. A linked task was removed.',
        });
      }
      if (confirming && [...tasks.values()].some(({ status }) => status !== 'done')) {
        return res
          .status(400)
          .json({ error: 'Ensure all linked tasks are Done before confirming.' });
      }
      Object.assign(fields, {
        completedAt: confirming ? new Date() : null,
        completedBy: confirming ? actor : null,
        achievedTaskIds: confirming ? (previous.taskIds ?? []) : [],
        reviewerNotes: confirming ? fields.reviewerNotes : '',
      });
    }
    const milestone = await Milestone.findOneAndUpdate(
      { ...query, status: previous.status, updatedAt: previous.updatedAt ?? { $exists: false } },
      { $set: fields },
      { new: true, runValidators: true },
    );
    if (!milestone)
      return res.status(409).json({ error: 'This milestone changed. Refresh and try again.' });
    const record = milestone.toObject?.() ?? milestone;
    res.json(withLinkedTasks(req, record, tasks, reviewers));
  });

  router.patch(
    '/milestones/:milestoneId/tasks/:taskId',
    requirePermission('create_tasks'),
    async (req, res) => {
      const { projectId, milestoneId, taskId } = req.params;
      const { linked } = req.body ?? {};
      if (typeof linked !== 'boolean') {
        return res.status(400).json({ error: 'Linked must be true or false.' });
      }
      if (!(await Task.findOne({ projectId, _id: taskId }).lean())) {
        return res.status(404).json({ error: 'Task not found in this project.' });
      }
      const milestone = await Milestone.findOneAndUpdate(
        { projectId, _id: milestoneId },
        linked ? { $addToSet: { taskIds: taskId } } : { $pull: { taskIds: taskId } },
        { new: true, runValidators: true },
      );
      if (!milestone)
        return res.status(404).json({ error: 'Milestone not found in this project.' });
      res.status(204).end();
    },
  );

  router.delete('/milestones/:milestoneId', requirePermission('create_tasks'), async (req, res) => {
    const milestone = await Milestone.findOneAndDelete({
      _id: req.params.milestoneId,
      projectId: req.params.projectId,
    });
    if (!milestone) return res.status(404).json({ error: 'Milestone not found in this project.' });
    res.status(204).end();
  });
}

module.exports = registerMilestones;
