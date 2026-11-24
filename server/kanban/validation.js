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
const TOOLS = ['Claude', 'ChatGPT', 'Cursor', 'Lovable', 'Replit', 'Other'];

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function text(value, name, limit, required = false) {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) {
    invalid(
      `${name} must be ${required ? 'non-empty text' : 'text'} of at most ${limit} characters.`,
    );
  }
  return value;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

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
    if (body.contextTool && !TOOLS.includes(body.contextTool)) invalid('Invalid AI tool.');
    result.contextTool = body.contextTool || null;
  }
  if ('archived' in body) {
    if (typeof body.archived !== 'boolean') invalid('Archived must be true or false.');
    result.archived = body.archived;
  }
  if (partial && !Object.keys(result).length) invalid('No editable task fields supplied.');
  return result;
}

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
  if (updating && 'status' in body) {
    if (!['incomplete', 'complete'].includes(body.status)) invalid('Invalid milestone status.');
    fields.status = body.status;
    if (Object.keys(body).length === 1) return fields;
  }
  const title = text(body.title, 'Title', 200, true).trim();
  const description = text(body.description ?? '', 'Description', 10000);
  const targetDate = body.targetDate ?? '';
  if (targetDate !== '' && !validDate(targetDate)) invalid('Enter a valid target date.');
  Object.assign(fields, { title, description, targetDate: targetDate || null });
  if ('taskIds' in body) {
    if (!Array.isArray(body.taskIds) || body.taskIds.some((id) => typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id)))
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
  const mentions = requested.map((mention) => {
    if (!mention || typeof mention.memberId !== 'string' || !Number.isInteger(mention.start))
      invalid('Invalid comment mention.');
    const { memberId } = mention;
    const start = mention.start - leadingSpace;
    const namesForMember = [
      names.get(memberId),
      ...previousMentions.filter((item) => item.memberId === memberId).map(({ name }) => name),
    ];
    const name = namesForMember.find((item) =>
      item && start >= 0 && content.startsWith(`@${item}`, start)
      && !/[\p{L}\p{N}_]/u.test(content[start + item.length + 1] ?? ''),
    );
    if (!name) invalid('Choose a project member for each mention.');
    return { memberId, name, start, end: start + name.length + 1 };
  }).sort((a, b) => a.start - b.start);
  if (mentions.some((mention, index) => index > 0 && mention.start < mentions[index - 1].end))
    invalid('Comment mentions cannot overlap.');
  return { text: content, mentions };
}

module.exports = {
  STAGES,
  STAGE_LABELS,
  PRIORITIES,
  DELIVERABLES,
  taskFields,
  deliverableLinks,
  milestoneFields,
  commentFields,
};