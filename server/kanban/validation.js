/**
 * server/kanban/validation.js
 * Shared validation constants and functions for Kanban tasks and deliverables.
 * Exports: STAGES, DELIVERABLES, taskFields, deliverableLinks.
 * Used by router.js (route handlers) and router.test.js (contract tests).
 * Constants define the canonical enum values; taskFields validates create/update payloads;
 * deliverableLinks validates URL arrays for deliverable groups.
 *
 * Authorship (from git history across all team branches):
 * Created by Fontaine Wong (git author "Your Name") on 2026-11-16 (origin branch S1-Backup-Kanban-Fontaine, commit "feat: add prototype Kanban as a starting point for further development")
 * Contributors:
 *   - Fontaine Wong (git author "Your Name"): 2 commits
 */
const STAGES = ['todo', 'in-progress', 'review', 'done'];
// Display labels for STAGES — used when logging a task move to the activity feed.
const STAGE_LABELS = {
  todo: 'To Do',
  'in-progress': 'In Progress',
  review: 'Review',
  done: 'Done',
};
const PRIORITIES = ['low', 'medium', 'high'];
const DELIVERABLES = ['presentation', 'demo', 'report', 'documentation'];
const MAX_TOOL_NAME_LENGTH = 80;
const PROMPT_OUTCOMES = ['worked', 'partly', 'didnt_work'];
const BRIEFING_HEADING = /^\s*#{1,6}\s.*$/gm;

function hasRealBriefing(value) {
  return typeof value === 'string' && value.replace(BRIEFING_HEADING, '').trim().length > 0;
}

// Helper: throws a 400-status error with the given message.
function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

// Validates a string field: type check, max length, optional required+non-empty.
// Returns the raw value (caller may trim).
function text(value, name, limit, required = false) {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) {
    invalid(
      `${name} must be ${required ? 'non-empty text' : 'text'} of at most ${limit} characters.`,
    );
  }
  return value;
}

function toolName(value) {
  if (value == null) return null;
  const name = text(value, 'AI tool name', MAX_TOOL_NAME_LENGTH).trim();
  // The Prompt Library reserves these filter values and uses tool names as count keys.
  if (
    name === 'all' ||
    name === 'none' ||
    Object.hasOwn(Object.prototype, name) ||
    /[\r\n\t]/.test(name)
  )
    invalid('Choose a different AI tool name.');
  return name || null;
}

// Validates YYYY-MM-DD date string: format regex + real calendar date (rejects Feb 30, etc.).
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Validates and sanitizes a task payload (create or partial update).
 * @param {Object} body - Request body.
 * @param {boolean} partial - If true, only validates provided fields; otherwise requires title.
 * @returns {Object} Sanitized fields ready for Mongoose create/update.
 * @throws {Error} with status=400 on validation failure.
 * Fields validated:
 *   - title (req on create): string, max 200, trimmed.
 *   - description: string, max 10000.
 *   - context: string, max 50000.
 *   - status: enum STAGES, default 'todo'.
 *   - type: enum ['feature','bug'], default 'feature'.
 *   - assigneeUserId: string max 200 or null.
 *   - dueDate: YYYY-MM-DD string or null/empty (validated via validDate).
 *   - contextTool: optional AI tool name or null.
 * Excludes server-owned fields and update operators from the client payload.
 */
function taskFields(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('Expected a task object.');
  const result = {};
  const limits = { title: 200, description: 10000, context: 50000 };
  for (const [key, limit] of Object.entries(limits)) {
    if (key in body || !partial)
      result[key] = text(
        body[key] ?? (key === 'title' ? undefined : ''),
        key,
        limit,
        key === 'title',
      );
  }
  if ('title' in result) result.title = result.title.trim();
  for (const [key, allowed, fallback] of [
    ['status', STAGES, 'todo'],
    ['type', ['feature', 'bug'], 'feature'],
  ]) {
    if (key in body || !partial) {
      const value = body[key] ?? fallback;
      if (!allowed.includes(value)) invalid(`Invalid ${key}.`);
      result[key] = value;
    }
  }
  if ('assigneeUserId' in body || !partial) {
    result.assigneeUserId = body.assigneeUserId
      ? text(body.assigneeUserId, 'Assignee ID', 200, true)
      : null;
  }
  if ('priority' in body || !partial) {
    const priority = 'priority' in body ? body.priority : null;
    if (priority !== null && !PRIORITIES.includes(priority)) invalid('Invalid priority.');
    result.priority = priority;
  }
  if ('dueDate' in body || !partial) {
    if (body.dueDate != null && body.dueDate !== '' && !validDate(body.dueDate))
      invalid('Enter a valid due date (YYYY-MM-DD).');
    result.dueDate = body.dueDate || null;
  }
  if ('contextTool' in body || !partial) {
    result.contextTool = toolName(body.contextTool);
  }
  if ('archived' in body) {
    if (typeof body.archived !== 'boolean') invalid('Archived must be true or false.');
    result.archived = body.archived;
  }
  if (partial && !Object.keys(result).length) invalid('No editable task fields supplied.');
  return result;
}

/**
 * Validates and normalizes a deliverable links array.
 * @param {Object} body - Request body with { links: Array<{title?,url}> }.
 * @returns {Array<{title,url}>} Normalized links (title defaults to hostname).
 * @throws {Error} with status=400 on validation failure.
 * Rules:
 *   - body.links must be array, max 30 items.
 *   - Each url: required string, max 2048, valid http/https URL, no credentials, has hostname.
 *   - title: optional, max 120, defaults to url hostname.
 */
function deliverableLinks(body) {
  if (!Array.isArray(body?.links) || body.links.length > 30)
    invalid('Supply at most 30 deliverable links.');
  return body.links.map((link) => {
    const url = text(link?.url, 'URL', 2048, true).trim();
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      invalid('Enter a complete http:// or https:// URL.');
    }
    if (
      !['http:', 'https:'].includes(parsed.protocol) ||
      !parsed.hostname ||
      parsed.username ||
      parsed.password
    ) {
      invalid('Enter a complete http:// or https:// URL without credentials.');
    }
    return { title: text(link.title ?? '', 'Link title', 120).trim() || parsed.hostname, url };
  });
}

function milestoneFields(body, updating = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    invalid('Expected a milestone object.');
  const fields = {};
  if (['completedAt', 'completedBy', 'achievedTaskIds'].some((field) => field in body))
    invalid('Confirmation details are set by the server.');
  if ('status' in body) {
    if (!updating) invalid('Confirm a milestone after creating it.');
    if (!['incomplete', 'complete'].includes(body.status)) invalid('Invalid milestone status.');
    const confirming = body.status === 'complete';
    if (
      Object.keys(body).some((key) => key !== 'status' && !(confirming && key === 'reviewerNotes'))
    )
      invalid('Save milestone edits separately from confirmation or withdrawal.');
    return confirming
      ? {
          status: body.status,
          reviewerNotes: text(
            'reviewerNotes' in body ? body.reviewerNotes : '',
            'Reviewer notes',
            2000,
          ),
        }
      : { status: body.status };
  }
  if ('reviewerNotes' in body) invalid('Reviewer notes can only be set when confirming.');
  const title = text(body.title, 'Title', 200, true).trim();
  const description = text(body.description ?? '', 'Description', 10000);
  const targetDate = body.targetDate ?? '';
  if (targetDate !== '' && !validDate(targetDate)) invalid('Enter a valid target date.');
  Object.assign(fields, { title, description, targetDate: targetDate || null });
  if ('definitionOfDone' in body)
    fields.definitionOfDone = text(body.definitionOfDone, 'Definition of Done', 1000);
  if ('requiresReview' in body) {
    if (typeof body.requiresReview !== 'boolean') invalid('Requires review must be true or false.');
    fields.requiresReview = body.requiresReview;
  }
  if ('reviewerId' in body) {
    if (
      body.reviewerId !== null &&
      (typeof body.reviewerId !== 'string' || !body.reviewerId.trim())
    )
      invalid('Choose a valid reviewer or leave the reviewer unassigned.');
    fields.reviewerId = body.reviewerId;
  }
  if ('taskIds' in body) {
    if (
      !Array.isArray(body.taskIds) ||
      body.taskIds.some((id) => typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id))
    )
      invalid('Choose valid tasks for this milestone.');
    fields.taskIds = [...new Set(body.taskIds.map((id) => id.toLowerCase()))];
  }
  return fields;
}

function commentFields(body, members, previousMentions = []) {
  const supplied = text(body?.text, 'Comment', 5000, true);
  const content = supplied.trim();
  const leadingSpace = supplied.length - supplied.trimStart().length;
  const requested = body.mentions ?? [];
  if (!Array.isArray(requested) || requested.length > 100) invalid('Invalid comment mentions.');
  const names = new Map(members.map(({ email, name }) => [email, name]));
  const mentions = requested
    .map((mention) => {
      if (!mention || typeof mention.memberId !== 'string' || !Number.isInteger(mention.start))
        invalid('Invalid comment mention.');
      const { memberId } = mention;
      const start = mention.start - leadingSpace;
      const namesForMember = [
        names.get(memberId),
        ...previousMentions.filter((item) => item.memberId === memberId).map(({ name }) => name),
      ];
      const name = namesForMember.find(
        (item) =>
          item &&
          start >= 0 &&
          content.startsWith(`@${item}`, start) &&
          !/[\p{L}\p{N}_]/u.test(content[start + item.length + 1] ?? ''),
      );
      if (!name) invalid('Choose a project member for each mention.');
      return { memberId, name, start, end: start + name.length + 1 };
    })
    .sort((a, b) => a.start - b.start);
  if (mentions.some((mention, index) => index > 0 && mention.start < mentions[index - 1].end))
    invalid('Comment mentions cannot overlap.');
  return { text: content, mentions };
}

function promptRecordFields(body, partial = false, library = true) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    invalid('Expected a prompt record object.');

  const fields = {};
  if ('briefing' in body || !partial) {
    const briefing = text(body.briefing, 'Briefing', 50000, true).trim();
    if (library && !hasRealBriefing(briefing))
      invalid('Enter briefing content, not only template headings.');
    fields.briefing = briefing;
  }
  if ('tool' in body || !partial) {
    fields.tool = toolName(body.tool);
  }
  if ('outcome' in body || !partial) {
    if (body.outcome && !PROMPT_OUTCOMES.includes(body.outcome)) invalid('Invalid prompt outcome.');
    fields.outcome = body.outcome || null;
  }
  if ('note' in body || !partial) {
    fields.note = text(body.note ?? '', 'Note', 5000).trim();
  }
  if (partial && !Object.keys(fields).length) invalid('No editable prompt record fields supplied.');
  return fields;
}

module.exports = {
  STAGES,
  STAGE_LABELS,
  PRIORITIES,
  DELIVERABLES,
  MAX_TOOL_NAME_LENGTH,
  PROMPT_OUTCOMES,
  hasRealBriefing,
  taskFields,
  deliverableLinks,
  milestoneFields,
  commentFields,
  promptRecordFields,
};
