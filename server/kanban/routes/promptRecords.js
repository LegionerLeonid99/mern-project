// Prompt Library history, publication, and the current task briefing.
const { hasPermission, requirePermission } = require('../../middleware/projectPermissions');
const { promptRecordFields } = require('../validation');
const { libraryRecordsOnly } = require('../promptRecordFilters');
const { allowsInitialBriefing } = require('../initialBriefingGrant');
const { canEditCurrentBriefing, forbidden, isProjectOwner } = require('../routeHelpers');

function registerPromptRecords(router, { Task, TaskPromptRecord }) {
  async function loadPromptRecordTask(req, res, next) {
    const task = await Task.findOne({
      _id: req.params.taskId,
      projectId: req.params.projectId,
    }).lean();
    if (!task) return res.status(404).json({ error: 'Task not found in this project.' });
    req.promptRecordTask = task;
    req.promptRecordScope = {
      projectId: req.params.projectId,
      taskId: req.params.taskId,
    };
    next();
  }

  function canCreateTasks(req) {
    return hasPermission(req.currentMember?.role, 'create_tasks');
  }

  function libraryRecordWriteScope(req) {
    if (isProjectOwner(req.currentMember)) return {};
    return canCreateTasks(req) ? { authorId: String(req.user._id) } : null;
  }

  function promptRecordResponse(record, req) {
    const {
      _id,
      authorId,
      authorName,
      briefing,
      contextSnapshot,
      tool,
      outcome,
      note,
      createdAt,
      updatedAt,
      editedAt,
    } = record;
    const mine = Boolean(authorId) && authorId === String(req.user._id);
    const writeScope = libraryRecordWriteScope(req);
    return {
      id: String(_id),
      authorName,
      briefing: briefing || contextSnapshot || '',
      tool,
      outcome,
      note: note || '',
      createdAt,
      updatedAt,
      editedAt,
      mine,
      canEdit: writeScope !== null && (writeScope.authorId === undefined || mine),
    };
  }

  function editablePromptRecordQuery(req) {
    const writeScope = libraryRecordWriteScope(req);
    if (writeScope === null) return null;
    return {
      ...req.promptRecordScope,
      ...libraryRecordsOnly,
      _id: req.params.promptRecordId,
      ...writeScope,
    };
  }

  async function promptRecordsNewestFirst(scope) {
    return TaskPromptRecord.find({ ...scope, ...libraryRecordsOnly })
      .sort({ createdAt: -1, _id: -1 })
      .lean();
  }

  function samePromptRecord(record, fields) {
    return (
      Boolean(record) &&
      record.briefing === fields.briefing &&
      (record.tool || null) === (fields.tool || null) &&
      (record.outcome || null) === (fields.outcome || null) &&
      (record.note || '') === (fields.note || '')
    );
  }

  // The dashboard mirror ("AI Prompts logged") tracks what is logged on the task: the current
  // briefing if there is one, otherwise the latest Library record. Publishing to the Library is
  // not required for a prompt to count as logged.
  async function syncTaskPromptMirror(scope) {
    const [latest, current] = await Promise.all([
      promptRecordsNewestFirst(scope).then((records) => records[0]),
      TaskPromptRecord.findOne({ ...scope, inLibrary: false }).lean(),
    ]);
    const source = current?.briefing ? current : latest;
    await Task.findOneAndUpdate(
      { _id: scope.taskId, projectId: scope.projectId },
      {
        $set: {
          context: source?.briefing || '',
          contextTool: source?.tool || null,
          contextUpdatedAt: source ? source.updatedAt || source.createdAt || new Date() : null,
        },
      },
      { new: false, runValidators: true },
    );
    return latest;
  }

  router
    .route('/tasks/:taskId/prompt-records')
    .all(requirePermission('view_tasks'), loadPromptRecordTask)
    .get(async (req, res) => {
      const [records, currentBriefing] = await Promise.all([
        promptRecordsNewestFirst(req.promptRecordScope),
        TaskPromptRecord.findOne({ ...req.promptRecordScope, inLibrary: false }).lean(),
      ]);
      res.json({
        records: records.map((record) => promptRecordResponse(record, req)),
        currentBriefing: currentBriefing
          ? {
              briefing: currentBriefing.briefing,
              tool: currentBriefing.tool,
              outcome: currentBriefing.outcome,
              note: currentBriefing.note,
            }
          : null,
        canCreate: canEditCurrentBriefing(req),
      });
    })
    .post(async (req, res) => {
      if (!canEditCurrentBriefing(req)) {
        return forbidden(res, 'You do not have permission to save prompt records.');
      }
      const fields = promptRecordFields(req.body);
      const currentQuery = { ...req.promptRecordScope, inLibrary: false };
      const [[latest], current] = await Promise.all([
        promptRecordsNewestFirst(req.promptRecordScope),
        TaskPromptRecord.findOne(currentQuery).lean(),
      ]);
      const duplicate = samePromptRecord(latest, fields);
      const record = duplicate
        ? latest
        : await TaskPromptRecord.create({
            ...req.promptRecordScope,
            ...fields,
            authorId: String(req.user._id),
            authorName: req.user.name,
          });
      if (current) {
        // A briefing updated while publishing belongs to the new editor's save.
        await TaskPromptRecord.findOneAndDelete({
          ...currentQuery,
          _id: current._id,
          updatedAt: current.updatedAt,
        });
      }
      await syncTaskPromptMirror(req.promptRecordScope);
      res.status(duplicate ? 200 : 201).json(promptRecordResponse(record, req));
    });

  router.put(
    '/tasks/:taskId/current-briefing',
    requirePermission('view_tasks'),
    loadPromptRecordTask,
    async (req, res) => {
      const canEdit = canEditCurrentBriefing(req);
      const initialGrant = req.body?.initialBriefingGrant;
      if (!canEdit && (!initialGrant || !canCreateTasks(req) || req.body.briefing === null)) {
        return forbidden(res, 'You do not have permission to edit this task’s briefing.');
      }

      const query = { ...req.promptRecordScope, inLibrary: false };
      if (req.body?.briefing === null) {
        await TaskPromptRecord.findOneAndDelete(query);
      } else {
        const fields = promptRecordFields(req.body, false, false);
        if (
          !canEdit &&
          !allowsInitialBriefing(initialGrant, req.user._id, req.promptRecordScope, fields)
        ) {
          return forbidden(res, 'You do not have permission to edit this task’s briefing.');
        }
        const update = {
          ...fields,
          inLibrary: false,
          authorId: String(req.user._id),
          authorName: req.user.name,
        };
        // Writes must wait until the model's partial unique index is ready.
        await TaskPromptRecord.init?.();
        const record = await TaskPromptRecord.findOneAndUpdate(
          query,
          canEdit ? { $set: update } : { $setOnInsert: update },
          { upsert: true, new: true, runValidators: true },
        );
        if (!canEdit && !samePromptRecord(record, fields)) {
          return res
            .status(409)
            .json({ error: 'The task already has a different current briefing.' });
        }
      }
      await syncTaskPromptMirror(req.promptRecordScope);
      res.status(204).end();
    },
  );

  router
    .route('/tasks/:taskId/prompt-records/:promptRecordId')
    .all(requirePermission('view_tasks'), loadPromptRecordTask)
    .patch(async (req, res) => {
      const query = editablePromptRecordQuery(req);
      if (!query) return res.status(404).json({ error: 'Editable prompt record not found.' });
      const fields = promptRecordFields(req.body, true);
      const record = await TaskPromptRecord.findOneAndUpdate(
        query,
        { $set: { ...fields, editedAt: new Date() } },
        { new: true, runValidators: true },
      );
      if (!record) return res.status(404).json({ error: 'Editable prompt record not found.' });
      await syncTaskPromptMirror(req.promptRecordScope);
      res.json(promptRecordResponse(record, req));
    })
    .delete(async (req, res) => {
      const query = editablePromptRecordQuery(req);
      const record = query && (await TaskPromptRecord.findOneAndDelete(query));
      if (!record) return res.status(404).json({ error: 'Editable prompt record not found.' });
      await syncTaskPromptMirror(req.promptRecordScope);
      res.status(204).end();
    });
}

module.exports = registerPromptRecords;
