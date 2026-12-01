// Project deliverable link listing and updates.
const { requirePermission } = require('../../middleware/projectPermissions');
const { DELIVERABLES, deliverableLinks } = require('../validation');

function registerDeliverables(router, { Deliverable }) {
  router.get('/deliverables', requirePermission('view_project'), async (req, res) => {
    const saved = await Deliverable.find({ projectId: req.params.projectId }).lean();
    res.json(
      DELIVERABLES.map(
        (type) =>
          saved.find((item) => item.type === type) || {
            projectId: req.params.projectId,
            type,
            links: [],
          },
      ),
    );
  });

  router.put('/deliverables/:type', requirePermission('edit_deliverables'), async (req, res) => {
    if (!DELIVERABLES.includes(req.params.type)) {
      return res.status(400).json({ error: 'Invalid deliverable type.' });
    }
    const links = deliverableLinks(req.body);
    const query = { projectId: req.params.projectId, type: req.params.type };
    const group = await Deliverable.findOneAndUpdate(
      query,
      { $set: { links } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    res.json(group);
  });
}

module.exports = registerDeliverables;
