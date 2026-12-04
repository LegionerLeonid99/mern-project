// Authorizes a task creator to finish saving the initial briefing after assignment.
const { createHash } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../middleware/auth');

const audience = 'kanban-initial-briefing';
// Bind the grant to the original fields so it cannot authorize a different briefing.
const fingerprint = (fields) => createHash('sha256').update(JSON.stringify(fields)).digest('hex');

function issueInitialBriefingGrant(userId, scope, fields) {
  return jwt.sign({ ...scope, briefingHash: fingerprint(fields) }, getJwtSecret(), {
    audience,
    subject: String(userId),
    expiresIn: '1h',
  });
}

function allowsInitialBriefing(token, userId, scope, fields) {
  if (typeof token !== 'string') return false;
  try {
    const claims = jwt.verify(token, getJwtSecret(), {
      audience,
      subject: String(userId),
      algorithms: ['HS256'],
    });
    return (
      claims.projectId === scope.projectId &&
      claims.taskId === scope.taskId &&
      claims.briefingHash === fingerprint(fields)
    );
  } catch {
    return false;
  }
}

module.exports = { issueInitialBriefingGrant, allowsInitialBriefing };
