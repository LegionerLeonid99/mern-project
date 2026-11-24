// server/utils/activityLog.js
// Writes one row to ActivityLog. Called from task-mutation routes
// (server/kanban/router.js, server/index.js) and from the invitation
// accept route (server/routes/dashboardRoutes.js) — always fire-and-forget
// (never awaited by the caller before responding), so a logging failure
// never turns into a failed task save or a failed invite accept. Errors
// are swallowed here (and only logged to the console) for that reason.
const mongoose = require('mongoose');
const ActivityLog = require('../models/ActivityLog');

async function logActivity(fields) {
  // Skip rather than let mongoose buffer indefinitely against a
  // connection that doesn't exist (notably in route tests that stub out
  // their own readiness check without a real database behind them).
  if (mongoose.connection.readyState !== 1) return;
  try {
    await ActivityLog.create(fields);
  } catch (err) {
    console.error('Failed to log activity:', err.message);
  }
}

module.exports = { logActivity };