/**
 * server/services/emailService.js
 * High-level email notification orchestration: enforces user preferences,
 * builds client hash-route links, renders templates, and dispatches via mailer.
 */

const { sendMail } = require('../utils/mailer');
const {
  verifyEmailTemplate,
  resetPasswordTemplate,
  securityAlertTemplate,
  projectInviteTemplate,
  pendingInviteReminderTemplate,
  dueTasksDigestTemplate,
  taskAssignedTemplate,
  mentionTemplate,
  testEmailTemplate,
} = require('../utils/emailTemplates');

const VALID_WINDOWS = new Set(['24h', '48h', '7d']);
const VALID_FREQUENCIES = new Set(['instant', 'daily', 'weekly', 'off']);

const DEFAULT_EMAIL_PREFERENCES = Object.freeze({
  enabled: true,
  dueTaskReminders: true,
  dueReminderWindow: '24h',
  pendingInvitationReminders: true,
  taskAssigned: true,
  mentions: true,
  digestFrequency: 'daily',
});

function normalizeEmailPreferences(raw) {
  const prefs = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: prefs.enabled !== undefined ? Boolean(prefs.enabled) : DEFAULT_EMAIL_PREFERENCES.enabled,
    dueTaskReminders:
      prefs.dueTaskReminders !== undefined
        ? Boolean(prefs.dueTaskReminders)
        : DEFAULT_EMAIL_PREFERENCES.dueTaskReminders,
    dueReminderWindow: VALID_WINDOWS.has(prefs.dueReminderWindow)
      ? prefs.dueReminderWindow
      : DEFAULT_EMAIL_PREFERENCES.dueReminderWindow,
    pendingInvitationReminders:
      prefs.pendingInvitationReminders !== undefined
        ? Boolean(prefs.pendingInvitationReminders)
        : DEFAULT_EMAIL_PREFERENCES.pendingInvitationReminders,
    taskAssigned:
      prefs.taskAssigned !== undefined
        ? Boolean(prefs.taskAssigned)
        : DEFAULT_EMAIL_PREFERENCES.taskAssigned,
    mentions:
      prefs.mentions !== undefined ? Boolean(prefs.mentions) : DEFAULT_EMAIL_PREFERENCES.mentions,
    digestFrequency: VALID_FREQUENCIES.has(prefs.digestFrequency)
      ? prefs.digestFrequency
      : DEFAULT_EMAIL_PREFERENCES.digestFrequency,
  };
}

function shouldSendEmail(user, category) {
  if (!user || !user.email) return false;
  const prefs = normalizeEmailPreferences(user.emailPreferences);
  if (!prefs.enabled) return false;

  switch (category) {
    case 'dueTaskReminders':
      return prefs.dueTaskReminders && prefs.digestFrequency !== 'off';
    case 'pendingInvitationReminders':
      return prefs.pendingInvitationReminders;
    case 'taskAssigned':
      return prefs.taskAssigned;
    case 'mentions':
      return prefs.mentions;
    default:
      return true;
  }
}

function buildClientUrl(hashRoute) {
  const configured = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');
  const cleanHash = String(hashRoute || '').replace(/^#/, '');
  return `${configured}/#${cleanHash}`;
}

async function sendVerificationEmail(user, rawToken) {
  if (!user?.email || !rawToken) return { sent: false, skipped: true };
  const verifyUrl = buildClientUrl(`verifyemail?token=${encodeURIComponent(rawToken)}`);
  const message = verifyEmailTemplate({
    name: user.name,
    verifyUrl,
    expiresHours: 24,
  });
  return sendMail({ to: user.email, ...message });
}

async function sendPasswordResetEmail(user, rawToken) {
  if (!user?.email || !rawToken) return { sent: false, skipped: true };
  const resetUrl = buildClientUrl(`resetpassword?token=${encodeURIComponent(rawToken)}`);
  const message = resetPasswordTemplate({
    name: user.name,
    resetUrl,
    expiresMinutes: 60,
  });
  return sendMail({ to: user.email, ...message });
}

async function sendSecurityAlertEmail({ to, name, eventTitle, detail, timestamp = new Date() }) {
  if (!to) return { sent: false, skipped: true };
  const preferencesUrl = buildClientUrl('preferences');
  const message = securityAlertTemplate({
    name,
    eventTitle,
    detail,
    timestamp,
    preferencesUrl,
  });
  return sendMail({ to, ...message });
}

async function sendProjectInviteEmail({
  to,
  inviterName,
  projectName,
  role,
  projectId,
  token,
  expiresAt,
}) {
  if (!to) return { sent: false, skipped: true };
  const query = new URLSearchParams();
  if (projectId) query.set('projectId', String(projectId));
  if (token) query.set('token', String(token));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const inviteUrl = buildClientUrl(`invitations${suffix}`);
  const message = projectInviteTemplate({
    inviterName,
    projectName,
    role,
    inviteUrl,
    expiresAt,
  });
  return sendMail({ to, ...message });
}

async function sendPendingInviteReminderEmail({ to, name, invitations }) {
  if (!to || !Array.isArray(invitations) || invitations.length === 0) {
    return { sent: false, skipped: true };
  }
  const invitationsUrl = buildClientUrl('invitations');
  const preferencesUrl = buildClientUrl('preferences');
  const message = pendingInviteReminderTemplate({
    name,
    invitations,
    invitationsUrl,
    preferencesUrl,
  });
  return sendMail({ to, ...message });
}

async function sendDueTasksDigestEmail(user, { overdueTasks = [], dueSoonTasks = [] }) {
  if (!shouldSendEmail(user, 'dueTaskReminders')) return { sent: false, skipped: true };
  if (overdueTasks.length === 0 && dueSoonTasks.length === 0) {
    return { sent: false, skipped: true };
  }
  const tasksDueUrl = buildClientUrl('tasksdue?mine=1');
  const preferencesUrl = buildClientUrl('preferences');
  const message = dueTasksDigestTemplate({
    name: user.name,
    overdueTasks,
    dueSoonTasks,
    tasksDueUrl,
    preferencesUrl,
  });
  return sendMail({ to: user.email, ...message });
}

async function sendTaskAssignedEmail(assigneeUser, { actorName, taskTitle, projectName, dueDate }) {
  if (!shouldSendEmail(assigneeUser, 'taskAssigned')) return { sent: false, skipped: true };
  const taskUrl = buildClientUrl('tasksitems?mine=1');
  const preferencesUrl = buildClientUrl('preferences');
  const message = taskAssignedTemplate({
    actorName,
    taskTitle,
    projectName,
    dueDate,
    taskUrl,
    preferencesUrl,
  });
  return sendMail({ to: assigneeUser.email, ...message });
}

async function sendMentionEmail(mentionedUser, { authorName, taskTitle, projectName, excerpt }) {
  if (!shouldSendEmail(mentionedUser, 'mentions')) return { sent: false, skipped: true };
  const taskUrl = buildClientUrl('activity');
  const preferencesUrl = buildClientUrl('preferences');
  const message = mentionTemplate({
    authorName,
    taskTitle,
    projectName,
    excerpt,
    taskUrl,
    preferencesUrl,
  });
  return sendMail({ to: mentionedUser.email, ...message });
}

async function sendTestEmail(user) {
  if (!user?.email) return { sent: false, skipped: true };
  const preferencesUrl = buildClientUrl('preferences');
  const message = testEmailTemplate({
    name: user.name,
    email: user.email,
    preferencesUrl,
  });
  return sendMail({ to: user.email, ...message });
}

module.exports = {
  VALID_WINDOWS,
  VALID_FREQUENCIES,
  DEFAULT_EMAIL_PREFERENCES,
  normalizeEmailPreferences,
  shouldSendEmail,
  buildClientUrl,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendSecurityAlertEmail,
  sendProjectInviteEmail,
  sendPendingInviteReminderEmail,
  sendDueTasksDigestEmail,
  sendTaskAssignedEmail,
  sendMentionEmail,
  sendTestEmail,
};
