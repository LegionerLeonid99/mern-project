const httpError = require('./httpError');

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_FETCH_TIMEOUT_MS = 10_000;
const VALID_ISSUE_STATES = new Set(['all', 'open', 'closed']);

function validIsoDatePrefix(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const candidate = value.slice(0, 10);
  const parsed = new Date(`${candidate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== candidate) {
    return null;
  }
  return candidate;
}

function githubHeaders(token) {
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  return {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'cm6311-group-10',
    ...(cleanToken ? { Authorization: `Bearer ${cleanToken}` } : {}),
  };
}

async function readJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function githubApiError(response, payload, { hasToken = false } = {}) {
  const msg = typeof payload?.message === 'string' ? payload.message : '';
  if (response.status === 404) {
    return httpError(
      404,
      hasToken
        ? 'GitHub repository not found or your token does not have access to it.'
        : 'GitHub repository not found (if it is private, provide a GitHub personal access token).',
    );
  }
  if (response.status === 401) {
    return httpError(401, 'GitHub rejected the access token. Reconnect GitHub or supply a valid token.');
  }
  const rateLimited =
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers?.get?.('x-ratelimit-remaining') === '0' || /rate limit/i.test(msg)));
  if (rateLimited) {
    return httpError(
      429,
      'GitHub API rate limit reached. Sign in with GitHub or provide a personal access token and try again.',
    );
  }
  if (response.status === 403) {
    return httpError(403, msg || 'GitHub denied access to this repository.');
  }
  return httpError(502, msg || 'GitHub API request failed.');
}

/**
 * Parses "owner/repo" or a "https://github.com/owner/repo" URL into validated slugs.
 * Rejects non-GitHub hosts and path traversal segments.
 */
function parseGithubRepoInput(rawInput) {
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    throw httpError(
      400,
      'Please enter a GitHub repository (for example, owner/repo or https://github.com/owner/repo).',
    );
  }

  let candidate = rawInput.trim();
  if (/^github\.com\//i.test(candidate) || /^www\.github\.com\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let pathPart = candidate;
  if (/^https?:\/\//i.test(candidate)) {
    let parsed;
    try {
      parsed = new URL(candidate);
    } catch {
      throw httpError(400, 'Please enter a valid GitHub repository URL or owner/repo.');
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') {
      throw httpError(400, 'Only github.com repositories can be imported.');
    }
    pathPart = parsed.pathname;
  }

  const segments = pathPart
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean);

  if (segments.length < 2) {
    throw httpError(400, 'Enter a repository as owner/repo or https://github.com/owner/repo.');
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, '');

  const validOwner = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner);
  const validRepo =
    repo !== '.' && repo !== '..' && /^[A-Za-z0-9._-]{1,100}$/.test(repo);

  if (!validOwner || !validRepo) {
    throw httpError(400, 'That GitHub owner or repository name is not valid.');
  }

  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
  };
}

function deriveBoardName(customName, repoName) {
  if (customName !== undefined && customName !== null && String(customName).trim() !== '') {
    const trimmed = String(customName).trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      throw httpError(400, 'Project name must be between 2 and 60 characters.');
    }
    return trimmed;
  }
  const base = String(repoName || '').trim();
  if (base.length >= 2) return base.slice(0, 60);
  return `${base || 'GitHub'} Board`.slice(0, 60);
}

function inferStatusFromIssue(issue, labelNames) {
  if (String(issue?.state || '').toLowerCase() === 'closed') {
    return 'done';
  }
  if (labelNames.some((label) => /\b(review|pr|qa|testing|awaiting[-\s]?review)\b/i.test(label))) {
    return 'review';
  }
  if (
    labelNames.some((label) =>
      /\b(in[-\s_]?progress|doing|wip|active|started|working)\b/i.test(label),
    )
  ) {
    return 'in-progress';
  }
  return 'todo';
}

const BUG_TYPE_PATTERN = /\b(bug|bugfix|defect|crash|regression|error|fix|hotfix|incident)\b/i;
const FEATURE_TYPE_PATTERN = /\b(feature|enhancement|story|improvement)\b/i;

function inferTaskType(issue, labelNames) {
  const rawIssueType =
    typeof issue?.type === 'string'
      ? issue.type
      : issue?.type?.name || issue?.issue_type?.name || '';
  const issueType = String(rawIssueType).trim();

  if (issueType) {
    if (BUG_TYPE_PATTERN.test(issueType)) return 'bug';
    if (FEATURE_TYPE_PATTERN.test(issueType)) return 'feature';
  }

  return labelNames.some((label) => BUG_TYPE_PATTERN.test(label)) ? 'bug' : 'feature';
}

function inferPriorityFromLabels(labelNames) {
  if (labelNames.some((label) => /\b(urgent|critical|blocker|p0|p1|high|sev[-\s]?1)\b/i.test(label))) {
    return 'high';
  }
  if (labelNames.some((label) => /\b(medium|normal|p2|sev[-\s]?2)\b/i.test(label))) {
    return 'medium';
  }
  if (
    labelNames.some((label) =>
      /\b(low|minor|trivial|p3|p4)\b|good first issue/i.test(label),
    )
  ) {
    return 'low';
  }
  return null;
}

/**
 * Converts a GitHub issue object into a KanbanTask document payload.
 * Leaves AI fields empty (context: '', contextTool: null, contextUpdatedAt: null).
 */
function mapGithubIssueToTask(
  issue,
  { projectId, fullName, taskNumber, ownerHandle = '', ownerEmail = '', today } = {},
) {
  const labelNames = Array.isArray(issue?.labels)
    ? issue.labels
        .map((label) => (typeof label === 'string' ? label : label?.name))
        .filter((name) => typeof name === 'string' && name.trim())
        .map((name) => name.trim())
    : [];

  const title = String(issue?.title || '').trim().slice(0, 200) || 'Untitled GitHub issue';
  const issueNumber = Number(issue?.number) || taskNumber || 1;
  const issueUrl = typeof issue?.html_url === 'string' ? issue.html_url : '';

  const headerParts = [
    `Imported from GitHub: ${fullName}#${issueNumber}${issueUrl ? ` (${issueUrl})` : ''}`,
  ];
  if (labelNames.length > 0) {
    headerParts.push(`Labels: ${labelNames.join(', ')}`);
  }
  const bodyText = typeof issue?.body === 'string' ? issue.body.trim() : '';
  const description = (
    bodyText ? `${headerParts.join('\n')}\n\n${bodyText}` : headerParts.join('\n')
  ).slice(0, 10000);

  const normalizedHandle = String(ownerHandle || '').trim().replace(/^@+/, '').toLowerCase();
  const normalizedEmail = String(ownerEmail || '').trim().toLowerCase();
  const rawAssignees = Array.isArray(issue?.assignees) && issue.assignees.length > 0
    ? issue.assignees
    : issue?.assignee
      ? [issue.assignee]
      : [];

  const assignedToOwner =
    Boolean(normalizedHandle && normalizedEmail) &&
    rawAssignees.some(
      (person) => String(person?.login || '').trim().toLowerCase() === normalizedHandle,
    );

  const fallbackDate = today || new Date().toISOString().slice(0, 10);

  return {
    projectId: String(projectId),
    taskNumber,
    title,
    description,
    type: inferTaskType(issue, labelNames),
    status: inferStatusFromIssue(issue, labelNames),
    archived: false,
    archivedAt: null,
    assigneeUserId: assignedToOwner ? normalizedEmail : null,
    priority: inferPriorityFromLabels(labelNames),
    dueDate: validIsoDatePrefix(issue?.milestone?.due_on),
    createdDate: validIsoDatePrefix(issue?.created_at) || fallbackDate,
    // Intentionally leave AI context unpopulated on GitHub import.
    context: '',
    contextTool: null,
    contextUpdatedAt: null,
    githubIssue: {
      repo: fullName,
      number: issueNumber,
      url: issueUrl,
    },
  };
}

function mapGithubRepoSummary(repo) {
  return {
    id: repo.id,
    name: repo.name || '',
    fullName: repo.full_name || '',
    description: typeof repo.description === 'string' ? repo.description : '',
    private: Boolean(repo.private),
    openIssuesCount: Number(repo.open_issues_count || 0),
    htmlUrl: repo.html_url || '',
    updatedAt: repo.updated_at || null,
  };
}

/**
 * Lists up to 50 GitHub repositories for the authenticated user (or public repos by handle).
 */
async function fetchUserGithubRepos({ token = '', handle = '', fetchImpl = fetch } = {}) {
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  const cleanHandle = String(handle || '').trim().replace(/^@+/, '');

  if (!cleanToken && !cleanHandle) {
    return [];
  }

  if (cleanToken) {
    const res = await fetchImpl(
      `${GITHUB_API_BASE}/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator,organization_member`,
      {
        headers: githubHeaders(cleanToken),
        signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
      },
    );
    const payload = await readJsonSafe(res);
    if (res.ok && Array.isArray(payload)) {
      return payload.map(mapGithubRepoSummary);
    }
    if (!cleanHandle) {
      throw githubApiError(res, payload, { hasToken: true });
    }
  }

  const publicRes = await fetchImpl(
    `${GITHUB_API_BASE}/users/${encodeURIComponent(cleanHandle)}/repos?sort=updated&per_page=50`,
    {
      headers: githubHeaders(''),
      signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
    },
  );
  const publicPayload = await readJsonSafe(publicRes);
  if (!publicRes.ok || !Array.isArray(publicPayload)) {
    throw githubApiError(publicRes, publicPayload, { hasToken: false });
  }
  return publicPayload.map(mapGithubRepoSummary);
}

/**
 * Fetches repository metadata and issues (filtering out pull requests) from GitHub.
 */
async function fetchGithubRepoAndIssues({
  owner,
  repo,
  state = 'all',
  limit = 50,
  token = '',
  fetchImpl = fetch,
} = {}) {
  const normalizedState = String(state || 'all').toLowerCase();
  if (!VALID_ISSUE_STATES.has(normalizedState)) {
    throw httpError(400, 'Issue state must be all, open, or closed.');
  }

  const parsedLimit = Number(limit);
  const safeLimit = Number.isFinite(parsedLimit)
    ? Math.max(1, Math.min(100, Math.trunc(parsedLimit)))
    : 50;

  const cleanToken = typeof token === 'string' ? token.trim() : '';
  const headers = githubHeaders(cleanToken);

  const repoRes = await fetchImpl(
    `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    {
      headers,
      signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
    },
  );
  const repoMeta = await readJsonSafe(repoRes);
  if (!repoRes.ok || !repoMeta?.full_name) {
    throw githubApiError(repoRes, repoMeta, { hasToken: Boolean(cleanToken) });
  }

  const issues = [];
  for (let page = 1; page <= 3 && issues.length < safeLimit; page += 1) {
    const issuesRes = await fetchImpl(
      `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=${encodeURIComponent(normalizedState)}&per_page=100&page=${page}&sort=created&direction=desc`,
      {
        headers,
        signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
      },
    );
    const items = await readJsonSafe(issuesRes);
    if (!issuesRes.ok || !Array.isArray(items)) {
      throw githubApiError(issuesRes, items, { hasToken: Boolean(cleanToken) });
    }

    for (const item of items) {
      if (!item || item.pull_request) continue;
      issues.push(item);
      if (issues.length >= safeLimit) break;
    }

    if (items.length < 100) break;
  }

  return { repoMeta, issues };
}

module.exports = {
  parseGithubRepoInput,
  deriveBoardName,
  mapGithubIssueToTask,
  fetchUserGithubRepos,
  fetchGithubRepoAndIssues,
};
