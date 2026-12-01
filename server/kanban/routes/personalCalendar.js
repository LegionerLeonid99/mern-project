// Assigned task listing across the viewer's projects.
const { requireAuth } = require('../../middleware/auth');
const { hasPermission, getPermissions } = require('../../middleware/projectPermissions');
const { assignmentKeys, findProjectMember, membershipQuery } = require('../routeHelpers');

function registerPersonalCalendar(router, { Project, Task }) {
  // The global calendar slug must be matched before the project ObjectId check.
  router.get('/assigned-tasks', requireAuth, async (req, res) => {
    if (req.params.projectId !== 'personal-calendar') {
      return res.status(404).json({ error: 'Calendar not found.' });
    }
    const projects = (
      await Project.find(membershipQuery(req.user)).sort({ name: 1 }).lean()
    ).filter((project) => {
      const member = findProjectMember(project, req.user);
      if (!member) return false;
      return member.role ? hasPermission(member.role, 'view_tasks') : true;
    });
    const scopes = projects.map((project) => ({
      projectId: String(project._id),
      assigneeUserId: { $in: assignmentKeys(project, req.user) },
    }));
    await Promise.all(scopes.map(({ projectId }) => Task.ensureTaskNumbers(projectId)));
    const tasks = scopes.length
      ? await Task.find({ archived: { $ne: true }, $or: scopes })
          .sort({ createdAt: 1 })
          .lean()
      : [];
    res.json({
      tasks,
      viewerName: req.user.name,
      projects: projects.map((project) => {
        const currentMember = findProjectMember(project, req.user);
        const role = currentMember?.role || 'member';
        return {
          id: String(project._id),
          name: project.name,
          permissions: getPermissions(role),
          members: project.members.map(({ userId, email, name: memberName }) => ({
            id: email.trim().toLowerCase(),
            userId: userId ? String(userId) : '',
            email: email.trim().toLowerCase(),
            name: memberName,
          })),
        };
      }),
    });
  });
}

module.exports = registerPersonalCalendar;
