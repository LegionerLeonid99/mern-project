/**
 * server/tests-integration/helpers.js
 * Shared setup for the integration tests. Unlike the unit tests in server/tests (which use fake
 * models), these run the real routers, real middleware and real Mongoose models against a real
 * MongoDB. The database is a throw-away in-memory MongoDB started by mongodb-memory-server, so
 * nothing is installed, no Atlas account is used and no real data can be touched.
 *
 * Files in this folder are named *.integration.js on purpose: `node --test` does not pick them
 * up, so `npm test` and the CI job stay fast. Run them with `npm run test:integration`.
 */

// These must be set before the app modules are loaded.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration-test-secret';
process.env.EMAIL_ENABLED = 'false'; // no emails are sent from tests

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const Project = require('../models/Project');
const ProjectPreference = require('../models/ProjectPreference');
const ActivityLog = require('../models/ActivityLog');
const InvitationHistory = require('../models/InvitationHistory');
require('../kanban/models'); // registers the task models some routes look up by name
const { attachUser, bindUserSession } = require('../middleware/auth');

let mongod;

/**
 * Starts the database and connects Mongoose to it (call once, in `before`).
 * By default it is a throw-away in-memory MongoDB. In CI (Alpine cannot run the downloaded
 * binary) set TEST_MONGO_URI to a MongoDB service, e.g. mongodb://mongo:27017/.
 */
async function startDatabase() {
  let uri = process.env.TEST_MONGO_URI;
  if (!uri) {
    mongod = await MongoMemoryServer.create();
    uri = mongod.getUri();
  }
  // Safety net: never connect to anything but a local or CI-service throw-away server.
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost|mongo):\d+\//.test(uri)) {
    throw new Error(`Refusing to run integration tests against ${uri}`);
  }
  await mongoose.connect(uri, { dbName: 'integration' });
  // Build the real indexes (unique emails, one preference per person and project, ...).
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}

/** Empties every collection (call in `beforeEach`), keeping the indexes. */
async function resetDatabase() {
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
}

/** Disconnects and stops the in-memory MongoDB (call once, in `after`). */
async function stopDatabase() {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
}

/** The real middleware chain and routers, mounted the same way as server/index.js. */
function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(attachUser(User));
  app.use('/api/auth', require('../routes/authRoutes'));
  app.use('/api/projects', require('../routes/projectRoutes'));
  app.use('/api/projects/:projectId/members', require('../routes/memberRoutes'));
  app.use('/api/invitations', require('../routes/invitationRoutes'));
  app.use('/api/projects/:projectId', require('../kanban/router')(require('../kanban/models')));
  app.use('/api/dashboard', require('../routes/dashboardRoutes')());
  // Same error mapping as server/index.js.
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    const status =
      error.status || (error.name === 'ValidationError' ? 400 : error.code === 11000 ? 409 : 500);
    res.status(status).json({ ok: false, error: error.message });
  });
  return app;
}

/** Creates a real user in the database. */
async function createUser({ name, email, handle }) {
  const user = new User({ name, email, handle: handle || name.toLowerCase().replace(/\s+/g, '') });
  await user.setPassword('Password1!');
  await user.save();
  return user;
}

/** Puts a user straight into a project with a role (skips the invitation flow). */
async function addMember(projectId, user, role) {
  await Project.updateOne(
    { _id: projectId },
    { $push: { members: { userId: user._id, name: user.name, email: user.email, role, joinedAt: new Date() } } },
  );
}

/** Signs a user in the real way (single-browser session lock) and returns request headers. */
async function signIn(user) {
  const browserId = `browser-${user._id}`;
  const { token } = bindUserSession(user, { remember: true, browserId });
  await user.save();
  return { Authorization: `Bearer ${token}`, 'X-Browser-Id': browserId };
}

/** A tiny HTTP client: starts the app on a free port and sends real requests to it. */
async function startClient(app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(method, path, { headers = {}, body, redirect = 'follow' } = {}) {
    const res = await fetch(`${base}${path}`, {
      method,
      redirect,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: res.status,
      body: await res.json().catch(() => null),
      location: res.headers.get('location'),
    };
  }
  return { request, close: () => new Promise((resolve) => server.close(resolve)) };
}

/** Polls until `check()` returns something truthy (for work done after the response is sent). */
async function waitFor(check, { timeout = 3000, interval = 25 } = {}) {
  const start = Date.now();
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

module.exports = {
  startDatabase,
  resetDatabase,
  stopDatabase,
  buildApp,
  createUser,
  addMember,
  signIn,
  startClient,
  waitFor,
  models: {
    User,
    Project,
    ProjectPreference,
    ActivityLog,
    InvitationHistory,
    get Task() {
      return mongoose.models.KanbanTask;
    },
    get TaskComment() {
      return require('../kanban/models').TaskComment;
    },
  },
};
