/**
 * server/tests/emailServiceMessages.test.js
 * Unit tests for services/emailService.js: every email it builds (verification, reset, security
 * alert, invite, reminders, digest, assignment, mention, test email), the links inside them,
 * the user's email preferences and the failure path. A fake mail transport captures what would
 * be sent, so nothing is delivered. Run from server/: node --test tests/emailServiceMessages.test.js
 */

process.env.NODE_ENV = 'test';
process.env.EMAIL_ENABLED = 'true';
process.env.CLIENT_URL = 'http://client.test/, http://other.test';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { setTransporterForTests } = require('../utils/mailer');
const emailService = require('../services/emailService');

let sent;

beforeEach(() => {
  sent = [];
  setTransporterForTests({
    sendMail: async (message) => {
      sent.push(message);
      return { messageId: `id-${sent.length}` };
    },
  });
});

afterEach(() => setTransporterForTests(null));

const user = (over = {}) => ({ name: 'Ana', email: 'ana@example.com', ...over });

// ---------- buildClientUrl ----------

test('buildClientUrl uses the first CLIENT_URL, drops trailing slashes and a leading #', () => {
  assert.equal(emailService.buildClientUrl('#invitations'), 'http://client.test/#invitations');
  assert.equal(emailService.buildClientUrl('preferences'), 'http://client.test/#preferences');
  assert.equal(emailService.buildClientUrl(), 'http://client.test/#');
});

test('buildClientUrl falls back to localhost when CLIENT_URL is not set', () => {
  const saved = process.env.CLIENT_URL;
  delete process.env.CLIENT_URL;
  assert.equal(emailService.buildClientUrl('home'), 'http://localhost:5173/#home');
  process.env.CLIENT_URL = saved;
});

// ---------- preferences ----------

test('normalizeEmailPreferences fills defaults and ignores invalid values', () => {
  assert.deepEqual(emailService.normalizeEmailPreferences(undefined), emailService.DEFAULT_EMAIL_PREFERENCES);
  const prefs = emailService.normalizeEmailPreferences({
    enabled: 0,
    dueReminderWindow: '3 days',
    digestFrequency: 'hourly',
    mentions: false,
  });
  assert.equal(prefs.enabled, false);
  assert.equal(prefs.dueReminderWindow, '24h'); // invalid, so the default
  assert.equal(prefs.digestFrequency, 'daily');
  assert.equal(prefs.mentions, false);
  assert.equal(emailService.normalizeEmailPreferences({ dueReminderWindow: '7d' }).dueReminderWindow, '7d');
});

test('shouldSendEmail honours the master switch and each category', () => {
  assert.equal(emailService.shouldSendEmail(null, 'mentions'), false);
  assert.equal(emailService.shouldSendEmail({ name: 'x' }, 'mentions'), false); // no email address
  assert.equal(emailService.shouldSendEmail(user(), 'mentions'), true);
  assert.equal(emailService.shouldSendEmail(user({ emailPreferences: { enabled: false } }), 'mentions'), false);
  assert.equal(emailService.shouldSendEmail(user({ emailPreferences: { taskAssigned: false } }), 'taskAssigned'), false);
  assert.equal(emailService.shouldSendEmail(user({ emailPreferences: { mentions: false } }), 'mentions'), false);
  assert.equal(emailService.shouldSendEmail(user({ emailPreferences: { pendingInvitationReminders: false } }), 'pendingInvitationReminders'), false);
  assert.equal(emailService.shouldSendEmail(user({ emailPreferences: { digestFrequency: 'off' } }), 'dueTaskReminders'), false);
  assert.equal(emailService.shouldSendEmail(user({ emailPreferences: { dueTaskReminders: false } }), 'dueTaskReminders'), false);
  assert.equal(emailService.shouldSendEmail(user({ emailPreferences: { mentions: false } }), 'something-else'), true);
});

// ---------- account emails ----------

test('verification email links to the verify page with the encoded token', async () => {
  const result = await emailService.sendVerificationEmail(user(), 'a b/c');
  assert.equal(result.sent, true);
  assert.equal(sent[0].to, 'ana@example.com');
  assert.ok(sent[0].subject);
  assert.ok(sent[0].html.includes('http://client.test/#verifyemail?token=a%20b%2Fc'));
});

test('verification and reset emails are skipped without an address or a token', async () => {
  assert.deepEqual(await emailService.sendVerificationEmail({}, 'token'), { sent: false, skipped: true });
  assert.deepEqual(await emailService.sendVerificationEmail(user(), ''), { sent: false, skipped: true });
  assert.deepEqual(await emailService.sendPasswordResetEmail(null, 'token'), { sent: false, skipped: true });
  assert.deepEqual(await emailService.sendPasswordResetEmail(user(), undefined), { sent: false, skipped: true });
  assert.equal(sent.length, 0);
});

test('password reset email links to the reset page', async () => {
  await emailService.sendPasswordResetEmail(user(), 'reset123');
  assert.ok(sent[0].html.includes('http://client.test/#resetpassword?token=reset123'));
});

test('security alert email goes to the given address, and is skipped without one', async () => {
  const result = await emailService.sendSecurityAlertEmail({
    to: 'ana@example.com',
    name: 'Ana',
    eventTitle: 'Password changed',
    detail: 'It was you.',
  });
  assert.equal(result.sent, true);
  assert.ok(sent[0].html.includes('Password changed'));
  assert.deepEqual(await emailService.sendSecurityAlertEmail({ eventTitle: 'x' }), { sent: false, skipped: true });
});

// ---------- invitations ----------

test('invite email links to the invitations page with the project and token', async () => {
  await emailService.sendProjectInviteEmail({
    to: 'ben@example.com',
    inviterName: 'Ana',
    projectName: 'Kardex',
    role: 'observer',
    projectId: 'p1',
    token: 'tok',
    expiresAt: new Date('2026-12-31'),
  });
  assert.equal(sent[0].to, 'ben@example.com');
  assert.ok(sent[0].html.includes('Kardex'));
  assert.ok(sent[0].html.includes('invitations?projectId=p1&amp;token=tok') || sent[0].html.includes('invitations?projectId=p1&token=tok'));
});

test('invite email without a project or token links to the plain invitations page', async () => {
  await emailService.sendProjectInviteEmail({ to: 'ben@example.com', inviterName: 'Ana', projectName: 'Kardex', role: 'observer' });
  assert.ok(sent[0].html.includes('http://client.test/#invitations'));
  assert.ok(!sent[0].html.includes('token='));
  assert.deepEqual(await emailService.sendProjectInviteEmail({ projectName: 'Kardex' }), { sent: false, skipped: true });
});

test('reminder email needs at least one invitation', async () => {
  assert.deepEqual(await emailService.sendPendingInviteReminderEmail({ to: 'ben@example.com', invitations: [] }), { sent: false, skipped: true });
  assert.deepEqual(await emailService.sendPendingInviteReminderEmail({ to: 'ben@example.com' }), { sent: false, skipped: true });
  assert.deepEqual(await emailService.sendPendingInviteReminderEmail({ invitations: [{}] }), { sent: false, skipped: true });
  assert.equal(sent.length, 0);

  const ok = await emailService.sendPendingInviteReminderEmail({
    to: 'ben@example.com',
    name: 'Ben',
    invitations: [{ projectName: 'Kardex', role: 'observer', inviterName: 'Ana' }],
  });
  assert.equal(ok.sent, true);
  assert.ok(sent[0].html.includes('Kardex'));
});

// ---------- notifications that respect preferences ----------

test('due-task digest is only sent when there are tasks and the user allows it', async () => {
  const tasks = { overdueTasks: [{ title: 'Late task', projectName: 'Kardex', dueDate: '2026-12-01' }], dueSoonTasks: [] };
  assert.deepEqual(await emailService.sendDueTasksDigestEmail(user(), { overdueTasks: [], dueSoonTasks: [] }), { sent: false, skipped: true });
  assert.deepEqual(await emailService.sendDueTasksDigestEmail(user({ emailPreferences: { enabled: false } }), tasks), { sent: false, skipped: true });
  assert.deepEqual(await emailService.sendDueTasksDigestEmail(user({ emailPreferences: { digestFrequency: 'off' } }), tasks), { sent: false, skipped: true });
  assert.equal(sent.length, 0);

  const ok = await emailService.sendDueTasksDigestEmail(user(), tasks);
  assert.equal(ok.sent, true);
  assert.ok(sent[0].html.includes('Late task'));
  assert.ok(sent[0].html.includes('http://client.test/#tasksdue?mine=1'));
});

test('assignment email is skipped when the assignee turned it off', async () => {
  const details = { actorName: 'Ana', taskTitle: 'Fix bug', projectName: 'Kardex', dueDate: '2026-12-31' };
  assert.deepEqual(await emailService.sendTaskAssignedEmail(user({ emailPreferences: { taskAssigned: false } }), details), { sent: false, skipped: true });
  const ok = await emailService.sendTaskAssignedEmail(user(), details);
  assert.equal(ok.sent, true);
  assert.ok(sent[0].html.includes('Fix bug'));
  assert.ok(sent[0].html.includes('http://client.test/#tasksitems?mine=1'));
});

test('mention email is skipped when mentions are off, and links to the activity page', async () => {
  const details = { authorName: 'Ben', taskTitle: 'Fix bug', projectName: 'Kardex', excerpt: 'Please look' };
  assert.deepEqual(await emailService.sendMentionEmail(user({ emailPreferences: { mentions: false } }), details), { sent: false, skipped: true });
  const ok = await emailService.sendMentionEmail(user(), details);
  assert.equal(ok.sent, true);
  assert.ok(sent[0].html.includes('Please look'));
  assert.ok(sent[0].html.includes('http://client.test/#activity'));
});

test('test email goes to the user, and is skipped without an address', async () => {
  const ok = await emailService.sendTestEmail(user());
  assert.equal(ok.sent, true);
  assert.equal(sent[0].to, 'ana@example.com');
  assert.deepEqual(await emailService.sendTestEmail({}), { sent: false, skipped: true });
});

// ---------- delivery failure ----------

test('a failing mail server is reported, never thrown', async () => {
  setTransporterForTests({
    sendMail: async () => {
      throw new Error('SMTP down');
    },
  });
  const result = await emailService.sendTestEmail(user());
  assert.equal(result.sent, false);
  assert.equal(result.error, 'SMTP down');
});
