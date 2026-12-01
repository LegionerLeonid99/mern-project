/**
 * server/utils/mailer.js
 * Nodemailer SMTP transport wrapper supporting:
 *   - Built-in Local Dev Inbox (EMAIL_PROVIDER=local or unset SMTP_HOST in dev; http://localhost:5001/dev/emails)
 *   - Gmail SMTP (EMAIL_PROVIDER=gmail, smtp.gmail.com:465 TLS with App Password)
 *   - Generic SMTP (EMAIL_PROVIDER=auto|smtp via SMTP_HOST/SMTP_PORT/...)
 */

const nodemailer = require('nodemailer');
const { recordDevEmail } = require('./devInbox');

let cachedTransporter = null;
let cachedConfigKey = '';
let testTransporter = null;

function resolveMailConfig() {
  if (String(process.env.EMAIL_ENABLED || 'true').toLowerCase() === 'false') {
    return { enabled: false, configured: false, mode: 'disabled' };
  }

  const provider = String(process.env.EMAIL_PROVIDER || 'auto').trim().toLowerCase();
  const rawHost = (process.env.SMTP_HOST || '').trim();
  const rawUser = (process.env.SMTP_USER || '').trim();
  const rawPass = process.env.SMTP_PASS || '';
  const rawFrom = (process.env.SMTP_FROM || '').trim();
  const defaultFrom = rawFrom || 'KARDEX <no-reply@kardex.local>';
  const isProd = process.env.NODE_ENV === 'production';

  if (provider === 'local') {
    return {
      enabled: true,
      configured: false,
      mode: isProd ? 'disabled' : 'local',
      from: defaultFrom,
    };
  }

  if (provider === 'gmail') {
    const host = rawHost || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT || 465);
    const resolvedPort = Number.isFinite(port) && port > 0 ? port : 465;
    const secure = process.env.SMTP_SECURE !== undefined
      ? String(process.env.SMTP_SECURE).toLowerCase() === 'true'
      : resolvedPort === 465;
    const configured = Boolean(rawUser && rawPass);
    return {
      enabled: true,
      configured,
      mode: configured ? 'gmail' : (isProd ? 'disabled' : 'local'),
      host,
      port: resolvedPort,
      secure,
      user: rawUser,
      pass: rawPass,
      from: rawFrom || (rawUser ? `KARDEX <${rawUser}>` : defaultFrom),
    };
  }

  if (!rawHost) {
    return {
      enabled: true,
      configured: false,
      mode: isProd ? 'disabled' : 'local',
      from: defaultFrom,
    };
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const resolvedPort = Number.isFinite(port) && port > 0 ? port : 587;
  const secure = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';
  const mode = rawHost === 'smtp.gmail.com' ? 'gmail' : 'smtp';

  return {
    enabled: true,
    configured: true,
    mode,
    host: rawHost,
    port: resolvedPort,
    secure,
    user: rawUser,
    pass: rawPass,
    from: defaultFrom,
  };
}

function isSmtpConfigured() {
  return resolveMailConfig().configured;
}

function getMailerMode() {
  return resolveMailConfig().mode;
}

function getTransporter() {
  if (testTransporter) return { transporter: testTransporter, config: resolveMailConfig() };

  const config = resolveMailConfig();
  if (!config.configured) return { transporter: null, config };

  const configKey = `${config.mode}:${config.host}:${config.port}:${config.secure}:${config.user}:${config.pass.length}`;
  if (!cachedTransporter || cachedConfigKey !== configKey) {
    const transportOptions = {
      host: config.host,
      port: config.port,
      secure: config.secure,
    };
    if (config.user) {
      transportOptions.auth = { user: config.user, pass: config.pass };
    }
    cachedTransporter = nodemailer.createTransport(transportOptions);
    cachedConfigKey = configKey;
  }

  return { transporter: cachedTransporter, config };
}

/**
 * Injects a mock transporter in automated tests. Pass null to restore real behavior.
 * @param {object|null} transportOrNull
 */
function setTransporterForTests(transportOrNull) {
  testTransporter = transportOrNull || null;
}

/**
 * Sends an email via configured SMTP (Gmail, custom SMTP, or test transporter),
 * or captures it in the built-in Local Dev Inbox in non-production when unconfigured.
 * Never throws so notification delivery failures cannot crash caller routes.
 */
async function sendMail({ to, subject, html, text }) {
  if (!to || !subject) {
    return { sent: false, skipped: true, error: 'Missing recipient or subject.' };
  }

  const { transporter, config } = getTransporter();
  if (!transporter) {
    const isProd = process.env.NODE_ENV === 'production';
    const isTest = process.env.NODE_ENV === 'test';
    if (isProd || config.mode === 'disabled') {
      return { sent: false, skipped: true, devPreview: false, localInbox: false, mode: config.mode };
    }

    const entry = recordDevEmail({
      from: config.from,
      to,
      subject,
      html,
      text,
      mode: 'local',
    });

    if (!isTest) {
      const serverUrl = (process.env.SERVER_URL || `http://localhost:${process.env.PORT || 5001}`)
        .trim()
        .replace(/\/+$/, '');
      console.log(
        `[mailer:local-inbox] to=${to} subject=${JSON.stringify(subject)} — view at ${serverUrl}/dev/emails`,
      );
    }

    return {
      sent: true,
      localInbox: true,
      devPreview: true,
      messageId: entry.id,
      mode: 'local',
    };
  }

  try {
    const info = await transporter.sendMail({
      from: config.from || 'KARDEX <no-reply@kardex.local>',
      to,
      subject,
      html,
      text,
    });
    return {
      sent: true,
      localInbox: false,
      messageId: info?.messageId || null,
      devPreview: false,
      mode: config.mode,
    };
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error(`[mailer:${config.mode}] Delivery failed:`, err.message);
    }
    return {
      sent: false,
      localInbox: false,
      error: err.message || 'Email delivery failed.',
      devPreview: false,
      mode: config.mode,
    };
  }
}

module.exports = {
  resolveMailConfig,
  isSmtpConfigured,
  getMailerMode,
  sendMail,
  setTransporterForTests,
};
