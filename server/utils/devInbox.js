/**
 * server/utils/devInbox.js
 * In-memory local development email inbox (capped at 100 messages).
 * Used automatically in non-production when EMAIL_PROVIDER=local or no external
 * SMTP server is configured, avoiding Docker, admin rights, or outbound SMTP ports.
 */

const crypto = require('crypto');

const MAX_DEV_EMAILS = 100;
const inbox = [];

function recordDevEmail({ from = '', to = '', subject = '', html = '', text = '', mode = 'local' } = {}) {
  const entry = {
    id: crypto.randomUUID(),
    from: String(from || ''),
    to: String(to || ''),
    subject: String(subject || ''),
    html: String(html || ''),
    text: String(text || ''),
    mode: String(mode || 'local'),
    createdAt: new Date().toISOString(),
  };

  inbox.unshift(entry);
  if (inbox.length > MAX_DEV_EMAILS) {
    inbox.length = MAX_DEV_EMAILS;
  }

  return entry;
}

function listDevEmails() {
  return inbox.map((entry) => ({ ...entry }));
}

function getDevEmail(id) {
  const match = inbox.find((entry) => entry.id === String(id || ''));
  return match ? { ...match } : null;
}

function clearDevEmails() {
  inbox.length = 0;
}

module.exports = {
  MAX_DEV_EMAILS,
  recordDevEmail,
  listDevEmails,
  getDevEmail,
  clearDevEmails,
};
