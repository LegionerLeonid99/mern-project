// server/routes/profileRoutes.js
// SPRINT 4 - Personal profile management.
// Retrieves and updates the authenticated user's personal information.
// Profile changes are stored in the existing MongoDB users collection.

const express = require('express');
const crypto = require('crypto');
const User = require('../models/User');
const Project = require('../models/Project');
const { Task } = require('../kanban/models');
const { requireAuth } = require('../middleware/auth');
const { isSmtpConfigured, getMailerMode } = require('../utils/mailer');
const emailService = require('../services/emailService');
const {
  normalizeOAuthAvatarUrl,
  normalizeOAuthHandle,
  normalizeOAuthName,
} = require('../utils/oauth');

const router = express.Router();

// Maximum permitted profile picture size: 2 MB.
const MAX_PICTURE_SIZE = 2 * 1024 * 1024;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Only these personal profile fields can be updated.
const ALLOWED_FIELDS = new Set([
  'name',
  'handle',
  'bio',
  'picture',
]);

// Protect all personal profile endpoints.
router.use(requireAuth);

// Prevent browsers from caching private profile responses.
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Validate the uploaded profile picture.
function isValidPicture(value) {
  if (typeof value !== 'string') return false;

  // An empty picture means the user has removed their photo.
  if (value === '') return true;

  // Allow validated GitHub HTTPS avatar URLs imported via OAuth.
  if (normalizeOAuthAvatarUrl(value) !== '') return true;

  if (value.length > 2796300) return false;

  // Only allow JPEG, PNG and WebP image data URLs.
  const match = value.match(
    /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/
  );

  if (!match) return false;

  const imageType = match[1];
  const encodedImage = match[2];

  const image = Buffer.from(encodedImage, 'base64');

  if (
    image.length === 0 ||
    image.length > MAX_PICTURE_SIZE ||
    image.toString('base64') !== encodedImage
  ) {
    return false;
  }

  // Check that the file signature matches its declared image type.
  if (imageType === 'jpeg') {
    return (
      image.length >= 4 &&
      image[0] === 0xff &&
      image[1] === 0xd8 &&
      image[2] === 0xff
    );
  }

  if (imageType === 'png') {
    return (
      image.length >= 8 &&
      image.subarray(0, 8).equals(
        Buffer.from([
          0x89, 0x50, 0x4e, 0x47,
          0x0d, 0x0a, 0x1a, 0x0a,
        ])
      )
    );
  }

  if (imageType === 'webp') {
    return (
      image.length >= 12 &&
      image.toString('ascii', 0, 4) === 'RIFF' &&
      image.toString('ascii', 8, 12) === 'WEBP'
    );
  }

  return false;
}

// SPRINT 4 - Retrieve the signed-in user's saved profile.
router.get('/', async (req, res) => {
  try {
    const user = await User.findById(
      req.user._id
    ).select('+picture');

    if (!user) {
      return res.status(404).json({
        ok: false,
        error: 'User account not found.',
      });
    }

    return res.json({
      ok: true,
      data: user.toProfile(),
    });
  } catch (error) {
    console.error(
      'Profile retrieval failed:',
      error.stack
    );

    return res.status(500).json({
      ok: false,
      error: 'Unable to retrieve your profile.',
    });
  }
});

// SPRINT 4 - Update the signed-in user's personal profile.
router.patch('/', async (req, res) => {
  try {
    const body = req.body;

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid profile information.',
      });
    }

    // Reject fields that are not part of personal profile settings.
    const fields = Object.keys(body);

    if (
      fields.length === 0 ||
      fields.some((field) => !ALLOWED_FIELDS.has(field))
    ) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid profile update fields.',
      });
    }

    const updates = {};

    // Validate the user's full name.
    if (Object.hasOwn(body, 'name')) {
      if (
        typeof body.name !== 'string' ||
        body.name.trim().length < 2 ||
        body.name.trim().length > 60
      ) {
        return res.status(400).json({
          ok: false,
          error: 'Your name must be between 2 and 60 characters.',
        });
      }

      updates.name = body.name.trim();
    }

    // Validate the user's personal username.
    if (Object.hasOwn(body, 'handle')) {
      // One simple username rule, same as sign-up: 3-20 chars, letters/numbers/._-.
      // A leading '@' is decoration and stripped (mirrors the register route).
      const cleanHandle =
        typeof body.handle === 'string'
          ? body.handle.trim().replace(/^@+/, '')
          : ''
      if (!/^[A-Za-z0-9._-]{3,20}$/.test(cleanHandle)) {
        return res.status(400).json({
          ok: false,
          error: 'Choose a username of 3 to 20 characters using letters, numbers, dots, underscores, or hyphens.',
        })
      }

      updates.handle = cleanHandle
    }

    // Validate the user's biography.
    if (Object.hasOwn(body, 'bio')) {
      if (
        typeof body.bio !== 'string' ||
        body.bio.trim().length > 250
      ) {
        return res.status(400).json({
          ok: false,
          error: 'Your biography must not exceed 250 characters.',
        });
      }

      updates.bio = body.bio.trim();
    }

    // Validate the profile picture before storing it.
    if (Object.hasOwn(body, 'picture')) {
      if (!isValidPicture(body.picture)) {
        return res.status(400).json({
          ok: false,
          error: 'Please upload a valid JPG, PNG or WebP image under or equal to 2 MB.',
        });
      }

      updates.picture = body.picture;
    }

    // Update only the authenticated user's account.
    // Never accept a user ID supplied by the client.
    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      {
        returnDocument: 'after',
        runValidators: true,
      }
    ).select('+picture');

    if (!updatedUser) {
      return res.status(404).json({
        ok: false,
        error: 'User account not found.',
      });
    }

    return res.json({
      ok: true,
      data: updatedUser.toProfile(),
    });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        ok: false,
        error: 'Please check your profile information.',
      });
    }

    console.error(
      'Profile update failed:',
      error.stack
    );

    return res.status(500).json({
      ok: false,
      error: 'Unable to save your profile.',
    });
  }
});

// SPRINT 4 - Change the signed-in user's email address.
// The user must confirm their current password. The new email is also
// copied into every project membership (and any task assigned by email)
// so the user keeps access to their projects and tasks.
router.patch('/email', async (req, res) => {
  try {
    const { newEmail, currentPassword } = req.body || {};

    if (
      typeof newEmail !== 'string' ||
      typeof currentPassword !== 'string' ||
      !currentPassword
    ) {
      return res.status(400).json({
        ok: false,
        error: 'Please enter your new email address and current password.',
      });
    }

    const email = newEmail.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
      return res.status(400).json({
        ok: false,
        error: 'Please enter a valid email address.',
      });
    }

    const user = await User.findById(req.user._id).select(
      '+passwordHash +picture'
    );

    if (!user) {
      return res.status(404).json({
        ok: false,
        error: 'User account not found.',
      });
    }

    // Accounts created through GitHub have no password.
    if (!user.passwordHash) {
      return res.status(400).json({
        ok: false,
        error:
          'This account signs in through GitHub and has no password, so its email cannot be changed here.',
      });
    }

    // 403 (not 401) so the client does not treat this as an expired session.
    const passwordMatches = await user.checkPassword(currentPassword);

    if (!passwordMatches) {
      return res.status(403).json({
        ok: false,
        error: 'Your current password is incorrect.',
      });
    }

    if (email === user.email) {
      return res.status(400).json({
        ok: false,
        error: 'That is already your email address.',
      });
    }

    const emailInUse = await User.exists({
      email,
      _id: { $ne: user._id },
    });

    if (emailInUse) {
      return res.status(409).json({
        ok: false,
        error: 'That email address is already in use.',
      });
    }

    const oldEmail = user.email;
    const userId = String(user._id);

    user.email = email;

    try {
      await user.save();
    } catch (error) {
      // The unique index also blocks two accounts changing at once.
      if (error.code === 11000) {
        return res.status(409).json({
          ok: false,
          error: 'That email address is already in use.',
        });
      }

      throw error;
    }

    try {
      const projects = await Project.find({ 'members.userId': userId })
        .select('_id')
        .lean();

      // Keep this user's membership linked in every project.
      await Project.updateMany(
        { 'members.userId': userId },
        { $set: { 'members.$[member].email': email } },
        {
          arrayFilters: [{ 'member.userId': userId }],
          timestamps: false,
        }
      );

      // Keep tasks that were assigned using the old email address.
      const projectIds = projects.map((project) => String(project._id));

      if (projectIds.length > 0) {
        await Task.updateMany(
          {
            projectId: { $in: projectIds },
            assigneeUserId: oldEmail,
          },
          { $set: { assigneeUserId: email } }
        );
      }
    } catch (error) {
      // Undo the change so the account and projects stay consistent.
      try {
        await User.updateOne(
          { _id: user._id },
          { $set: { email: oldEmail } }
        );

        await Project.updateMany(
          { 'members.userId': userId },
          { $set: { 'members.$[member].email': oldEmail } },
          {
            arrayFilters: [{ 'member.userId': userId }],
            timestamps: false,
          }
        );
      } catch (revertError) {
        console.error('Email change rollback failed:', revertError.stack);
      }

      throw error;
    }

    const rawVerifyToken = crypto.randomBytes(24).toString('hex');
    user.emailVerified = false;
    user.setEmailVerificationToken(rawVerifyToken);
    await user.save();

    emailService.sendVerificationEmail(user, rawVerifyToken).catch(() => {});
    emailService
      .sendSecurityAlertEmail({
        to: oldEmail,
        name: user.name,
        eventTitle: 'Email address changed',
        detail: `The primary email address for your KARDEX account was changed from ${oldEmail} to ${email}.`,
      })
      .catch(() => {});

    return res.json({
      ok: true,
      data: user.toProfile(),
    });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        ok: false,
        error: 'Please enter a valid email address.',
      });
    }

    console.error('Email change failed:', error.stack);

    return res.status(500).json({
      ok: false,
      error: 'Unable to change your email address.',
    });
  }
});

// Refresh profile photo and username from the linked GitHub OAuth account.
router.post('/import-github', async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+picture +githubAccessToken');
    if (!user) {
      return res.status(404).json({
        ok: false,
        error: 'User account not found.',
      });
    }

    if (!user.githubId && !user.githubAccessToken) {
      return res.status(400).json({
        ok: false,
        error: 'This account is not linked to GitHub OAuth.',
      });
    }

    const url = user.githubAccessToken
      ? 'https://api.github.com/user'
      : `https://api.github.com/user/${encodeURIComponent(user.githubId)}`;

    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'cm6311-group-10',
      ...(user.githubAccessToken && { Authorization: `Bearer ${user.githubAccessToken}` }),
    };

    const ghRes = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });

    if (!ghRes.ok) {
      return res.status(502).json({
        ok: false,
        error: 'Could not fetch your profile from GitHub.',
      });
    }

    const ghProfile = await ghRes.json().catch(() => ({}));
    const handle = normalizeOAuthHandle(ghProfile.login || '');
    const picture = normalizeOAuthAvatarUrl(ghProfile.avatar_url || '');

    if (picture) {
      user.picture = picture;
    }
    if (handle) {
      user.handle = handle;
    }
    if (!user.name && ghProfile.name) {
      user.name = normalizeOAuthName(ghProfile.name, user.email);
    }

    await user.save();

    return res.json({
      ok: true,
      data: user.toProfile(),
    });
  } catch (error) {
    console.error('GitHub profile import failed:', error.stack);
    return res.status(500).json({
      ok: false,
      error: 'Unable to import your GitHub profile.',
    });
  }
});

// SPRINT 5 - Password management and account security.
// Allows authenticated users to change their password
// without requiring email verification.
//
// - Verify the user's current password.
// - Validate the new password and confirmation.
// - Securely hash the new password using the existing User model.
// - Invalidate existing password reset tokens.
// - Invalidate existing account sessions.
// - Preserve existing personal profile and email functionality.

router.patch('/password', async (req, res) => {
  try {
    const {
      currentPassword,
      newPassword,
      confirmPassword,
    } = req.body || {};

    // SPRINT 5 - Ensure all required password fields are provided.
    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      typeof confirmPassword !== 'string' ||
      !currentPassword ||
      !newPassword ||
      !confirmPassword
    ) {
      return res.status(400).json({
        ok: false,
        error: 'Please complete all password fields.',
      });
    }

    // Maintain the existing minimum password requirements.
    if (newPassword.length < 8) {
      return res.status(400).json({
        ok: false,
        error: 'Your new password must be at least 8 characters.',
      });
    }

    // bcrypt supports a maximum of 72 password bytes.
    if (Buffer.byteLength(newPassword, 'utf8') > 72) {
      return res.status(400).json({
        ok: false,
        error: 'Your new password must not exceed 72 bytes.',
      });
    }

    // Ensure both new password fields match.
    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        ok: false,
        error: 'Your new passwords do not match.',
      });
    }

    // Retrieve only the authenticated user's account.
    // Explicitly select the protected password hash.
    const user = await User.findById(
      req.user._id
    ).select('+passwordHash');

    if (!user) {
      return res.status(404).json({
        ok: false,
        error: 'User account not found.',
      });
    }

    // OAuth-only accounts do not have a local password.
    if (!user.passwordHash) {
      return res.status(400).json({
        ok: false,
        error:
          'This account signs in through GitHub or GitLab and does not have a local password.',
      });
    }

    // SPRINT 5 - Verify the current password before
    // allowing any changes to the account.
    const passwordMatches = await user.checkPassword(
      currentPassword
    );

    if (!passwordMatches) {
      return res.status(403).json({
        ok: false,
        error: 'Your current password is incorrect.',
      });
    }

    // Prevent users from reusing their current password.
    const samePassword = await user.checkPassword(
      newPassword
    );

    if (samePassword) {
      return res.status(400).json({
        ok: false,
        error:
          'Your new password must be different from your current password.',
      });
    }

    // Preserve the verified hash for the atomic update.
    const previousPasswordHash = user.passwordHash;

    // SPRINT 5 - Reuse the existing bcrypt password hashing
    // method rather than storing passwords as plain text.
    await user.setPassword(newPassword);

    // Update the password only if it has not changed
    // since the current password was verified.
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        passwordHash: previousPasswordHash,
      },
      {
        $set: {
          passwordHash: user.passwordHash,

          // Invalidate any previously issued reset tokens.
          resetPasswordToken: null,
          resetPasswordExpires: null,

          // Invalidate existing account sessions.
          activeSessionId: null,
          activeSessionBrowserHash: null,
          activeSessionExpiresAt: null,
          activeSessionBootId: null,
          activeSessionRemembered: false,
        },
      },
      {
        returnDocument: 'after',
        runValidators: true,
      }
    );

    if (!updatedUser) {
      return res.status(409).json({
        ok: false,
        error:
          'Your account password has changed. Please sign in again.',
      });
    }

    // Return a confirmation without exposing sensitive data.
    return res.json({
      ok: true,
      data: {
        message: 'Your password has been changed successfully.',
        requiresSignIn: true,
      },
    });
  } catch (error) {
    // Never log passwords or password hashes.
    console.error('Password change failed:', error.name);

    return res.status(500).json({
      ok: false,
      error: 'Unable to change your password. Please try again.',
    });
  }
});

const testEmailCooldown = new Map();

function getLocalInboxUrl() {
  if (process.env.NODE_ENV === 'production') return null;
  const serverUrl = (process.env.SERVER_URL || `http://localhost:${process.env.PORT || 5001}`)
    .trim()
    .replace(/\/+$/, '');
  return `${serverUrl}/dev/emails`;
}

// Retrieve email verification status and notification preferences.
router.get('/email-preferences', async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ ok: false, error: 'User account not found.' });
    }
    return res.json({
      ok: true,
      data: {
        emailVerified: Boolean(user.emailVerified),
        smtpConfigured: isSmtpConfigured(),
        mailerMode: getMailerMode(),
        localInboxUrl: getLocalInboxUrl(),
        preferences: emailService.normalizeEmailPreferences(user.emailPreferences),
      },
    });
  } catch (error) {
    console.error('Email preferences retrieval failed:', error.stack);
    return res.status(500).json({ ok: false, error: 'Unable to load email preferences.' });
  }
});

// Update the signed-in user's server-persisted email notification preferences.
router.patch('/email-preferences', async (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ ok: false, error: 'Invalid email preferences payload.' });
    }

    const allowedKeys = new Set([
      'enabled',
      'dueTaskReminders',
      'dueReminderWindow',
      'pendingInvitationReminders',
      'taskAssigned',
      'mentions',
      'digestFrequency',
    ]);
    const keys = Object.keys(body);
    if (keys.length === 0 || keys.some((key) => !allowedKeys.has(key))) {
      return res.status(400).json({ ok: false, error: 'Invalid email preference field.' });
    }

    const updates = {};
    for (const key of ['enabled', 'dueTaskReminders', 'pendingInvitationReminders', 'taskAssigned', 'mentions']) {
      if (Object.hasOwn(body, key)) {
        if (typeof body[key] !== 'boolean') {
          return res.status(400).json({ ok: false, error: `Preference "${key}" must be true or false.` });
        }
        updates[`emailPreferences.${key}`] = body[key];
      }
    }
    if (Object.hasOwn(body, 'dueReminderWindow')) {
      if (!emailService.VALID_WINDOWS.has(body.dueReminderWindow)) {
        return res.status(400).json({ ok: false, error: 'Invalid due reminder window.' });
      }
      updates['emailPreferences.dueReminderWindow'] = body.dueReminderWindow;
    }
    if (Object.hasOwn(body, 'digestFrequency')) {
      if (!emailService.VALID_FREQUENCIES.has(body.digestFrequency)) {
        return res.status(400).json({ ok: false, error: 'Invalid digest frequency.' });
      }
      updates['emailPreferences.digestFrequency'] = body.digestFrequency;
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updatedUser) {
      return res.status(404).json({ ok: false, error: 'User account not found.' });
    }

    return res.json({
      ok: true,
      data: {
        emailVerified: Boolean(updatedUser.emailVerified),
        smtpConfigured: isSmtpConfigured(),
        mailerMode: getMailerMode(),
        localInboxUrl: getLocalInboxUrl(),
        preferences: emailService.normalizeEmailPreferences(updatedUser.emailPreferences),
      },
    });
  } catch (error) {
    console.error('Email preferences update failed:', error.stack);
    return res.status(500).json({ ok: false, error: 'Unable to save email preferences.' });
  }
});

// Send a test notification email to verify inbox delivery (60s cooldown per user).
router.post('/email-preferences/test', async (req, res) => {
  try {
    const userId = String(req.user._id);
    const nowMs = Date.now();
    const lastSentMs = testEmailCooldown.get(userId) || 0;
    if (nowMs - lastSentMs < 60_000) {
      return res.status(429).json({
        ok: false,
        error: 'Please wait a minute before sending another test email.',
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ ok: false, error: 'User account not found.' });
    }

    testEmailCooldown.set(userId, nowMs);
    const result = await emailService.sendTestEmail(user);
    if (result.error) {
      return res.status(502).json({
        ok: false,
        error: `Could not send test email: ${result.error}`,
      });
    }

    return res.json({
      ok: true,
      data: {
        sent: Boolean(result.sent),
        localInbox: Boolean(result.localInbox),
        devPreview: Boolean(result.devPreview),
        mailerMode: result.mode || getMailerMode(),
        localInboxUrl: getLocalInboxUrl(),
        to: user.email,
      },
    });
  } catch (error) {
    console.error('Test email failed:', error.stack);
    return res.status(500).json({ ok: false, error: 'Unable to send test email.' });
  }
});

module.exports = router;
