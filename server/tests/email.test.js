/**
 * server/tests/email.test.js
 * Unit tests for KARDEX email templates, User verification & preferences,
 * auth email routes (verify-email, resend-verification, forgot-password, reset-password),
 * and the background reminder job (due tasks & pending invitations).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const mongoose = require('mongoose');

const User = require('../models/User');
const authRoutes = require('../routes/authRoutes');
const { setTransporterForTests, resolveMailConfig, getMailerMode, sendMail } = require('../utils/mailer');
const { clearDevEmails, listDevEmails, getDevEmail } = require('../utils/devInbox');
const devInboxRoutes = require('../routes/devInboxRoutes');
const {
  escapeHtml,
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
const {
  normalizeEmailPreferences,
  shouldSendEmail,
} = require('../services/emailService');
const {
  runDueTaskReminders,
  runPendingInvitationReminders,
} = require('../jobs/emailReminderJob');

function runAuthRoute(method, url, { body, headers = {}, user } = {}) {
  return new Promise((resolve) => {
    const req = { method, url, body, headers, user, query: {} };
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
      redirect(location) {
        this.statusCode = 302;
        this.redirectUrl = location;
        resolve(this);
        return this;
      },
    };
    authRoutes.handle(req, res, (err) => {
      if (err) {
        res.statusCode = err.status || 500;
        res.body = {
          ok: false,
          error: err.status ? err.message : 'Something went wrong on the server.',
        };
      }
      resolve(res);
    });
  });
}

function makeMockTransport(sentOutbox) {
  return {
    async sendMail(message) {
      sentOutbox.push(message);
      return { messageId: `msg-${sentOutbox.length}` };
    },
  };
}

test('emailTemplates: escapes HTML injection and includes links and plain-text fallbacks', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');

  const verify = verifyEmailTemplate({
    name: '<script>Bob</script>',
    verifyUrl: 'http://localhost:5173/#verifyemail?token=abc',
  });
  assert.ok(!verify.html.includes('<script>Bob</script>'));
  assert.ok(verify.html.includes('http://localhost:5173/#verifyemail?token=abc'));
  assert.ok(verify.text.includes('http://localhost:5173/#verifyemail?token=abc'));

  const reset = resetPasswordTemplate({
    name: 'Alice',
    resetUrl: 'http://localhost:5173/#resetpassword?token=xyz',
  });
  assert.match(reset.subject, /Reset your KARDEX password/);
  assert.ok(reset.html.includes('#resetpassword?token=xyz'));

  const alert = securityAlertTemplate({
    name: 'Alice',
    eventTitle: 'Password changed',
    detail: 'Changed from browser.',
    preferencesUrl: 'http://localhost:5173/#preferences',
  });
  assert.ok(alert.html.includes('Password changed'));
  assert.ok(alert.text.includes('Manage preferences: http://localhost:5173/#preferences'));

  const invite = projectInviteTemplate({
    inviterName: 'Dana',
    projectName: 'Board <One>',
    role: 'developer',
    inviteUrl: 'http://localhost:5173/#invitations?token=t1',
    expiresAt: new Date('2026-12-10T00:00:00Z'),
  });
  assert.ok(!invite.html.includes('Board <One>'));
  assert.ok(invite.html.includes('Board &lt;One&gt;'));
  assert.ok(invite.text.includes('developer'));

  const pending = pendingInviteReminderTemplate({
    name: 'Alice',
    invitations: [{ projectName: 'Alpha', role: 'tester' }],
    invitationsUrl: 'http://localhost:5173/#invitations',
    preferencesUrl: 'http://localhost:5173/#preferences',
  });
  assert.ok(pending.html.includes('Alpha'));

  const digest = dueTasksDigestTemplate({
    name: 'Alice',
    overdueTasks: [{ title: 'Fix bug', projectName: 'Alpha', dueDate: '2026-11-28' }],
    dueSoonTasks: [{ title: 'Ship docs', projectName: 'Alpha', dueDate: '2026-11-30' }],
    tasksDueUrl: 'http://localhost:5173/#tasksdue?mine=1',
    preferencesUrl: 'http://localhost:5173/#preferences',
  });
  assert.match(digest.subject, /1 overdue & 1 upcoming/);
  assert.ok(digest.text.includes('OVERDUE (1):'));
  assert.ok(digest.text.includes('DUE SOON (1):'));

  const assigned = taskAssignedTemplate({
    actorName: 'Dana',
    taskTitle: 'Review PR',
    projectName: 'Alpha',
    dueDate: '2026-12-01',
    taskUrl: 'http://localhost:5173/#tasksitems?mine=1',
    preferencesUrl: 'http://localhost:5173/#preferences',
  });
  assert.ok(assigned.html.includes('Review PR'));

  const mention = mentionTemplate({
    authorName: 'Dana',
    taskTitle: 'Review PR',
    projectName: 'Alpha',
    excerpt: '@Alice check this',
    taskUrl: 'http://localhost:5173/#activity',
    preferencesUrl: 'http://localhost:5173/#preferences',
  });
  assert.ok(mention.html.includes('@Alice check this'));

  const testMsg = testEmailTemplate({
    name: 'Alice',
    email: 'alice@example.com',
    preferencesUrl: 'http://localhost:5173/#preferences',
  });
  assert.ok(testMsg.html.includes('alice@example.com'));
});

test('User schema & emailService: verification token hashing, toPublic/toProfile privacy, and preferences gating', () => {
  const user = new User({
    name: 'Alice',
    email: 'alice@example.com',
    passwordHash: 'hashed',
  });

  const raw = crypto.randomBytes(16).toString('hex');
  user.setEmailVerificationToken(raw);
  assert.equal(user.emailVerificationTokenHash, User.hashEmailToken(raw));
  assert.ok(user.emailVerificationExpires.getTime() > Date.now());
  assert.ok(user.emailVerificationSentAt instanceof Date);

  const pub = user.toPublic();
  assert.equal(pub.emailVerified, false);
  assert.equal(pub.emailVerificationTokenHash, undefined);
  assert.equal(pub.emailVerificationExpires, undefined);
  assert.equal(pub.emailVerificationSentAt, undefined);

  const prof = user.toProfile();
  assert.deepEqual(prof.emailPreferences, normalizeEmailPreferences({}));

  assert.equal(shouldSendEmail(user, 'dueTaskReminders'), true);
  user.emailPreferences.enabled = false;
  assert.equal(shouldSendEmail(user, 'dueTaskReminders'), false);
  assert.equal(shouldSendEmail(user, 'taskAssigned'), false);
  user.emailPreferences.enabled = true;
  user.emailPreferences.digestFrequency = 'off';
  assert.equal(shouldSendEmail(user, 'dueTaskReminders'), false);
  assert.equal(shouldSendEmail(user, 'mentions'), true);
});

test('authRoutes: verify-email, resend-verification cooldown, forgot-password, and reset-password security alert', async () => {
  const origDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, get: () => 1 });

  const origFindOne = User.findOne;
  const origFindById = User.findById;
  const origFindOneAndUpdate = User.findOneAndUpdate;
  const outbox = [];
  setTransporterForTests(makeMockTransport(outbox));

  try {
    // 1. POST /verify-email validates token and marks user verified
    const missingToken = await runAuthRoute('POST', '/verify-email', { body: {} });
    assert.equal(missingToken.statusCode, 400);

    User.findOneAndUpdate = async (filter) => {
      if (filter.emailVerificationTokenHash === User.hashEmailToken('good-token')) {
        return new User({ name: 'Alice', email: 'alice@example.com', emailVerified: true, passwordHash: 'h' });
      }
      return null;
    };

    const badVerify = await runAuthRoute('POST', '/verify-email', { body: { token: 'expired-token' } });
    assert.equal(badVerify.statusCode, 400);

    const goodVerify = await runAuthRoute('POST', '/verify-email', { body: { token: 'good-token' } });
    assert.equal(goodVerify.statusCode, 200);
    assert.equal(goodVerify.body.data.verified, true);
    assert.equal(goodVerify.body.data.user.emailVerified, true);

    // 2. POST /resend-verification sends email and enforces 60s cooldown
    const storedUser = new User({
      name: 'Alice',
      email: 'alice@example.com',
      passwordHash: 'h',
      emailVerified: false,
      emailVerificationSentAt: null,
    });
    storedUser.save = async () => storedUser;
    User.findById = () => ({
      select: async () => storedUser,
    });

    const firstResend = await runAuthRoute('POST', '/resend-verification', {
      user: { _id: storedUser._id },
      body: {},
    });
    assert.equal(firstResend.statusCode, 200);
    assert.equal(firstResend.body.data.sent, true);
    assert.equal(outbox.length, 1);
    assert.match(outbox[0].subject, /Verify your KARDEX email/);

    const cooldownResend = await runAuthRoute('POST', '/resend-verification', {
      user: { _id: storedUser._id },
      body: {},
    });
    assert.equal(cooldownResend.statusCode, 429);

    // 3. POST /forgot-password dispatches email
    User.findOne = async () => storedUser;
    const forgotRes = await runAuthRoute('POST', '/forgot-password', {
      body: { email: 'alice@example.com' },
    });
    assert.equal(forgotRes.statusCode, 200);
    assert.equal(outbox.length, 2);
    assert.match(outbox[1].subject, /Reset your KARDEX password/);

    // 4. POST /reset-password sends security alert email
    await storedUser.setPassword('OldPass!1');
    User.findOne = () => ({
      select: async () => storedUser,
    });
    User.findOneAndUpdate = async () => storedUser;
    const resetRes = await runAuthRoute('POST', '/reset-password', {
      body: { token: 'reset-tok', password: 'NewStrong!1' },
    });
    assert.equal(resetRes.statusCode, 200);
    // Security alert is fire-and-forget; yield one microtask tick
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(outbox.length, 3);
    assert.match(outbox[2].subject, /Password changed/);
  } finally {
    setTransporterForTests(null);
    User.findOne = origFindOne;
    User.findById = origFindById;
    User.findOneAndUpdate = origFindOneAndUpdate;
    if (origDescriptor) Object.defineProperty(mongoose.connection, 'readyState', origDescriptor);
    else delete mongoose.connection.readyState;
  }
});

test('emailReminderJob: sends deduplicated due-task digests and pending-invitation reminders', async () => {
  const outbox = [];
  setTransporterForTests(makeMockTransport(outbox));

  try {
    const now = new Date('2026-11-29T12:00:00Z');
    const taskUpdates = [];
    const userUpdates = [];

    const mockUsers = [
      {
        _id: 'u1',
        name: 'Alice',
        email: 'alice@example.com',
        emailPreferences: {
          enabled: true,
          dueTaskReminders: true,
          dueReminderWindow: '48h',
          pendingInvitationReminders: true,
          digestFrequency: 'daily',
          lastDueDigestSentAt: null,
        },
      },
      {
        _id: 'u2',
        name: 'Bob',
        email: 'bob@example.com',
        emailPreferences: {
          enabled: false,
          dueTaskReminders: true,
          dueReminderWindow: '48h',
          pendingInvitationReminders: false,
          digestFrequency: 'daily',
          lastDueDigestSentAt: null,
        },
      },
    ];

    const mockTasks = [
      {
        _id: 't1',
        projectId: 'p1',
        title: 'Overdue Task',
        dueDate: '2026-11-27',
        assigneeUserId: 'alice@example.com',
        lastDueReminderSentAt: null,
        lastDueReminderDateKey: null,
      },
      {
        _id: 't2',
        projectId: 'p1',
        title: 'Tomorrow Task',
        dueDate: '2026-11-30',
        assigneeUserId: 'alice@example.com',
        lastDueReminderSentAt: null,
        lastDueReminderDateKey: null,
      },
      {
        _id: 't3',
        projectId: 'p1',
        title: 'Already Reminded Today',
        dueDate: '2026-11-30',
        assigneeUserId: 'alice@example.com',
        lastDueReminderSentAt: new Date('2026-11-29T08:00:00Z'),
        lastDueReminderDateKey: '2026-11-30',
      },
      {
        _id: 't4',
        projectId: 'p1',
        title: 'Opted Out User Task',
        dueDate: '2026-11-30',
        assigneeUserId: 'bob@example.com',
        lastDueReminderSentAt: null,
        lastDueReminderDateKey: null,
      },
    ];

    const projectUpdates = [];
    const mockProjects = [
      {
        _id: 'p1',
        name: 'Core Board',
        inviteDetails: [
          {
            email: 'alice@example.com',
            role: 'developer',
            invitedAt: new Date('2026-11-27T10:00:00Z'),
            expiresAt: new Date('2026-12-05T10:00:00Z'),
            lastReminderSentAt: null,
          },
          {
            email: 'bob@example.com',
            role: 'tester',
            invitedAt: new Date('2026-11-27T10:00:00Z'),
            expiresAt: new Date('2026-12-05T10:00:00Z'),
            lastReminderSentAt: null,
          },
        ],
      },
    ];

    const deps = {
      Task: {
        find: () => ({ select: () => ({ lean: async () => mockTasks }) }),
        updateOne: async (filter, update) => {
          taskUpdates.push({ filter, update });
        },
      },
      Project: {
        find: () => ({ select: () => ({ lean: async () => mockProjects }) }),
        updateOne: async (filter, update) => {
          projectUpdates.push({ filter, update });
        },
      },
      User: {
        find: () => ({ lean: async () => mockUsers }),
        updateOne: async (filter, update) => {
          userUpdates.push({ filter, update });
        },
      },
    };

    const dueRes = await runDueTaskReminders({ now, deps });
    assert.equal(dueRes.usersNotified, 1);
    assert.equal(dueRes.tasksIncluded, 2);
    assert.equal(taskUpdates.length, 2);
    assert.equal(userUpdates.length, 1);
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].to, 'alice@example.com');
    assert.match(outbox[0].subject, /1 overdue & 1 upcoming/);

    const invRes = await runPendingInvitationReminders({ now, deps });
    assert.equal(invRes.inviteesNotified, 1);
    assert.equal(invRes.invitationsIncluded, 1);
    assert.equal(projectUpdates.length, 1);
    assert.equal(outbox.length, 2);
    assert.equal(outbox[1].to, 'alice@example.com');
    assert.match(outbox[1].subject, /pending invitation to "Core Board"/);
  } finally {
    setTransporterForTests(null);
  }
});

test('mailer: resolves local dev inbox and Gmail SMTP presets and captures emails in devInbox', async () => {
  const keys = ['EMAIL_ENABLED', 'EMAIL_PROVIDER', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'NODE_ENV'];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  clearDevEmails();

  try {
    for (const k of keys) delete process.env[k];
    process.env.NODE_ENV = 'test';

    // 1. Default without SMTP_HOST -> local dev inbox
    assert.equal(getMailerMode(), 'local');

    // 2. EMAIL_PROVIDER=local captures outgoing emails into devInbox
    process.env.EMAIL_PROVIDER = 'local';
    const localCfg = resolveMailConfig();
    assert.equal(localCfg.configured, false);
    assert.equal(localCfg.mode, 'local');

    const sent = await sendMail({
      to: 'student@cardiff.ac.uk',
      subject: 'Local Inbox Test',
      html: '<p>Hello KARDEX</p>',
      text: 'Hello KARDEX',
    });
    assert.equal(sent.sent, true);
    assert.equal(sent.localInbox, true);
    assert.equal(sent.mode, 'local');
    const captured = listDevEmails();
    assert.equal(captured.length, 1);
    assert.equal(captured[0].to, 'student@cardiff.ac.uk');
    assert.ok(getDevEmail(captured[0].id));

    // 3. EMAIL_PROVIDER=gmail requires user+pass, defaults to smtp.gmail.com:465 TLS
    process.env.EMAIL_PROVIDER = 'gmail';
    assert.equal(resolveMailConfig().configured, false);
    process.env.SMTP_USER = 'demo@gmail.com';
    process.env.SMTP_PASS = 'app-pass-1234';
    const gmailCfg = resolveMailConfig();
    assert.equal(gmailCfg.configured, true);
    assert.equal(gmailCfg.mode, 'gmail');
    assert.equal(gmailCfg.host, 'smtp.gmail.com');
    assert.equal(gmailCfg.port, 465);
    assert.equal(gmailCfg.secure, true);
    assert.equal(gmailCfg.from, 'KARDEX <demo@gmail.com>');
  } finally {
    clearDevEmails();
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

function runDevInboxRoute(method, url) {
  return new Promise((resolve) => {
    const req = { method, url, headers: {}, query: {} };
    const headers = {};
    const res = {
      statusCode: 200,
      body: null,
      headers,
      set(k, v) { headers[k] = v; return this; },
      type(val) { headers['Content-Type'] = val; return this; },
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.body = payload; resolve(this); return this; },
      send(payload) { this.body = payload; resolve(this); return this; },
      end() { resolve(this); return this; },
    };
    devInboxRoutes.handle(req, res, () => resolve(res));
  });
}

test('devInboxRoutes: serves HTML inbox, JSON API, clear endpoint, and blocks production', async () => {
  const prevEnv = process.env.NODE_ENV;
  clearDevEmails();

  try {
    process.env.NODE_ENV = 'test';
    await sendMail({
      to: 'alice@example.com',
      subject: 'Verify email',
      html: '<a href="http://localhost:5173/#verifyemail?token=t1">Verify</a>',
      text: 'Verify: http://localhost:5173/#verifyemail?token=t1',
    });

    const htmlRes = await runDevInboxRoute('GET', '/');
    assert.equal(htmlRes.statusCode, 200);
    assert.match(htmlRes.body, /KARDEX Local Dev Inbox/);

    const listRes = await runDevInboxRoute('GET', '/api');
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.body.data.length, 1);
    const id = listRes.body.data[0].id;

    const itemRes = await runDevInboxRoute('GET', `/api/${id}`);
    assert.equal(itemRes.statusCode, 200);
    assert.equal(itemRes.body.data.subject, 'Verify email');

    const delRes = await runDevInboxRoute('DELETE', '/api');
    assert.equal(delRes.statusCode, 200);
    assert.equal(listDevEmails().length, 0);

    process.env.NODE_ENV = 'production';
    const prodRes = await runDevInboxRoute('GET', '/api');
    assert.equal(prodRes.statusCode, 404);
  } finally {
    clearDevEmails();
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});
