/**
 * server/jobs/emailReminderJob.js
 * Periodic background job that sends deduplicated due-task reminder digests
 * and pending-invitation reminders based on each user's MongoDB emailPreferences.
 */

const mongoose = require('mongoose');
const DefaultUser = require('../models/User');
const DefaultProject = require('../models/Project');
const { Task: DefaultTask } = require('../kanban/models');
const defaultEmailService = require('../services/emailService');

const WINDOW_DAYS = {
  '24h': 1,
  '48h': 2,
  '7d': 7,
};

function toIsoDate(date) {
  const d = new Date(date);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function offsetIsoDate(baseDate, days) {
  const d = new Date(baseDate);
  d.setUTCDate(d.getUTCDate() + days);
  return toIsoDate(d);
}

function isDigestCooldownActive(user, now) {
  const prefs = defaultEmailService.normalizeEmailPreferences(user.emailPreferences);
  const lastSent = user?.emailPreferences?.lastDueDigestSentAt
    ? new Date(user.emailPreferences.lastDueDigestSentAt).getTime()
    : 0;
  if (!lastSent) return false;

  const elapsedMs = now.getTime() - lastSent;
  if (prefs.digestFrequency === 'daily') return elapsedMs < 23 * 60 * 60 * 1000;
  if (prefs.digestFrequency === 'weekly') return elapsedMs < 6.5 * 24 * 60 * 60 * 1000;
  return false;
}

function resolveDeps(overrides = {}) {
  return {
    User: overrides.User || DefaultUser,
    Project: overrides.Project || DefaultProject,
    Task: overrides.Task || DefaultTask,
    emailService: overrides.emailService || defaultEmailService,
  };
}

async function runDueTaskReminders({ now = new Date(), deps } = {}) {
  const { User, Project, Task, emailService } = resolveDeps(deps);
  const todayIso = toIsoDate(now);
  const maxWindowIso = offsetIsoDate(now, 7);

  const candidateTasks = await Task.find({
    status: { $ne: 'done' },
    archived: { $ne: true },
    dueDate: { $ne: null, $lte: maxWindowIso },
    assigneeUserId: { $ne: null },
  })
    .select('_id projectId title dueDate assigneeUserId lastDueReminderSentAt lastDueReminderDateKey')
    .lean();

  if (!candidateTasks.length) {
    return { usersNotified: 0, tasksIncluded: 0 };
  }

  const projectIds = [...new Set(candidateTasks.map((t) => String(t.projectId)).filter(Boolean))];
  const projects = await Project.find({
    _id: { $in: projectIds },
    archived: { $ne: true },
  })
    .select('_id name')
    .lean();
  const projectMap = new Map(projects.map((p) => [String(p._id), p.name]));

  const assigneeValues = [...new Set(candidateTasks.map((t) => String(t.assigneeUserId).trim()).filter(Boolean))];
  const emails = assigneeValues.map((v) => v.toLowerCase());
  const objectIds = assigneeValues.filter((v) => mongoose.isValidObjectId(v));
  const userFilters = [{ email: { $in: emails } }];
  if (objectIds.length) {
    userFilters.push({ _id: { $in: objectIds } });
  }

  const users = await User.find({ $or: userFilters }).lean();
  const userByKey = new Map();
  for (const user of users) {
    if (user.email) userByKey.set(user.email.trim().toLowerCase(), user);
    if (user._id) userByKey.set(String(user._id), user);
  }

  const tasksByUserId = new Map();
  for (const task of candidateTasks) {
    if (!projectMap.has(String(task.projectId))) continue;
    const rawKey = String(task.assigneeUserId).trim();
    const user = userByKey.get(rawKey.toLowerCase()) || userByKey.get(rawKey);
    if (!user) continue;
    const uid = String(user._id);
    if (!tasksByUserId.has(uid)) {
      tasksByUserId.set(uid, { user, tasks: [] });
    }
    tasksByUserId.get(uid).tasks.push(task);
  }

  let usersNotified = 0;
  let tasksIncluded = 0;

  for (const { user, tasks } of tasksByUserId.values()) {
    if (!emailService.shouldSendEmail(user, 'dueTaskReminders')) continue;
    if (isDigestCooldownActive(user, now)) continue;

    const prefs = emailService.normalizeEmailPreferences(user.emailPreferences);
    const windowDays = WINDOW_DAYS[prefs.dueReminderWindow] || 1;
    const userWindowIso = offsetIsoDate(now, windowDays);

    const overdueTasks = [];
    const dueSoonTasks = [];
    const matchedTasks = [];

    for (const task of tasks) {
      if (!task.dueDate || task.dueDate > userWindowIso) continue;

      const isOverdue = task.dueDate < todayIso;
      if (isOverdue) {
        const lastSentMs = task.lastDueReminderSentAt ? new Date(task.lastDueReminderSentAt).getTime() : 0;
        if (task.lastDueReminderDateKey === task.dueDate && lastSentMs && now.getTime() - lastSentMs < 23 * 60 * 60 * 1000) {
          continue;
        }
      } else if (task.lastDueReminderDateKey === task.dueDate) {
        continue;
      }

      const summary = {
        id: String(task._id),
        title: task.title,
        dueDate: task.dueDate,
        projectName: projectMap.get(String(task.projectId)) || 'Project',
      };
      matchedTasks.push(task);
      if (isOverdue) overdueTasks.push(summary);
      else dueSoonTasks.push(summary);
    }

    if (!matchedTasks.length) continue;

    const result = await emailService.sendDueTasksDigestEmail(user, { overdueTasks, dueSoonTasks });
    if (!result?.sent && !result?.devPreview) continue;

    usersNotified += 1;
    tasksIncluded += matchedTasks.length;

    await Promise.all(
      matchedTasks.map((task) =>
        Task.updateOne(
          { _id: task._id },
          {
            $set: {
              lastDueReminderSentAt: now,
              lastDueReminderDateKey: task.dueDate,
            },
          },
        ),
      ),
    );
    await User.updateOne(
      { _id: user._id },
      { $set: { 'emailPreferences.lastDueDigestSentAt': now } },
    );
  }

  return { usersNotified, tasksIncluded };
}

async function runPendingInvitationReminders({ now = new Date(), deps } = {}) {
  const { User, Project, emailService } = resolveDeps(deps);
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const projects = await Project.find({
    archived: { $ne: true },
    inviteDetails: {
      $elemMatch: {
        invitedAt: { $lte: cutoff },
        expiresAt: { $gt: now },
        lastReminderSentAt: null,
      },
    },
  })
    .select('_id name inviteDetails')
    .lean();

  if (!projects.length) {
    return { inviteesNotified: 0, invitationsIncluded: 0 };
  }

  const groupedByEmail = new Map();
  for (const project of projects) {
    for (const inv of project.inviteDetails || []) {
      const invitedAt = inv.invitedAt ? new Date(inv.invitedAt) : null;
      const expiresAt = inv.expiresAt ? new Date(inv.expiresAt) : null;
      if (!inv.email || !invitedAt || invitedAt > cutoff) continue;
      if (!expiresAt || expiresAt <= now) continue;
      if (inv.lastReminderSentAt) continue;

      const email = String(inv.email).trim().toLowerCase();
      if (!groupedByEmail.has(email)) groupedByEmail.set(email, []);
      groupedByEmail.get(email).push({
        projectId: project._id,
        projectName: project.name,
        role: inv.role || 'member',
        invitedAt: inv.invitedAt,
      });
    }
  }

  if (!groupedByEmail.size) {
    return { inviteesNotified: 0, invitationsIncluded: 0 };
  }

  const users = await User.find({ email: { $in: [...groupedByEmail.keys()] } }).lean();
  const userByEmail = new Map(users.map((u) => [u.email.trim().toLowerCase(), u]));

  let inviteesNotified = 0;
  let invitationsIncluded = 0;

  for (const [email, invitations] of groupedByEmail.entries()) {
    const existingUser = userByEmail.get(email);
    if (existingUser && !emailService.shouldSendEmail(existingUser, 'pendingInvitationReminders')) {
      continue;
    }

    const result = await emailService.sendPendingInviteReminderEmail({
      to: email,
      name: existingUser?.name || '',
      invitations,
    });
    if (!result?.sent && !result?.devPreview) continue;

    inviteesNotified += 1;
    invitationsIncluded += invitations.length;

    await Promise.all(
      invitations.map((inv) =>
        Project.updateOne(
          { _id: inv.projectId, 'inviteDetails.email': email },
          { $set: { 'inviteDetails.$[entry].lastReminderSentAt': now } },
          { arrayFilters: [{ 'entry.email': email }], timestamps: false },
        ),
      ),
    );
  }

  return { inviteesNotified, invitationsIncluded };
}

function startEmailReminderScheduler() {
  if (process.env.NODE_ENV === 'test') return null;
  if (String(process.env.EMAIL_ENABLED || 'true').toLowerCase() === 'false') return null;

  const intervalMs = Math.max(
    60_000,
    Number(process.env.EMAIL_REMINDER_INTERVAL_MS) || 15 * 60 * 1000,
  );
  let running = false;

  const tick = async () => {
    if (running || mongoose.connection.readyState !== 1) return;
    running = true;
    try {
      await runDueTaskReminders();
      await runPendingInvitationReminders();
    } catch (err) {
      console.error('Email reminder scheduler error:', err.message);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

module.exports = {
  runDueTaskReminders,
  runPendingInvitationReminders,
  startEmailReminderScheduler,
};
