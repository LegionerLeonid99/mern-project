const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Project = require('../models/Project');
const ProjectPreference = require('../models/ProjectPreference');
const kanbanModels = require('../kanban/models');
const githubImport = require('../utils/githubImport');
const projectRoutes = require('../routes/projectRoutes');

const {
  parseGithubRepoInput,
  deriveBoardName,
  mapGithubIssueToTask,
  fetchUserGithubRepos,
  fetchGithubRepoAndIssues,
} = githubImport;

// ---- Pure utility tests ----

test('parseGithubRepoInput: parses owner/repo and GitHub URLs, rejects invalid hosts/paths', () => {
  assert.deepEqual(parseGithubRepoInput('octocat/Hello-World'), {
    owner: 'octocat',
    repo: 'Hello-World',
    fullName: 'octocat/Hello-World',
  });
  assert.deepEqual(parseGithubRepoInput('https://github.com/cardiff-team/kardex.git'), {
    owner: 'cardiff-team',
    repo: 'kardex',
    fullName: 'cardiff-team/kardex',
  });
  assert.deepEqual(parseGithubRepoInput('github.com/acme/web-app/issues'), {
    owner: 'acme',
    repo: 'web-app',
    fullName: 'acme/web-app',
  });

  assert.throws(() => parseGithubRepoInput(''), /repository/i);
  assert.throws(() => parseGithubRepoInput('only-one-part'), /owner\/repo/i);
  assert.throws(() => parseGithubRepoInput('https://gitlab.com/org/repo'), /github\.com/i);
  assert.throws(() => parseGithubRepoInput('owner/..'), /not valid/i);
});

test('deriveBoardName: uses custom name or falls back cleanly to repo name', () => {
  assert.equal(deriveBoardName('Custom Board', 'ignored'), 'Custom Board');
  assert.equal(deriveBoardName('', 'my-repo'), 'my-repo');
  assert.equal(deriveBoardName('', 'x'), 'x Board');
  assert.throws(() => deriveBoardName('A', 'repo'), /between 2 and 60/i);
});

test('mapGithubIssueToTask: maps stages, type, priority, dueDate, assignee, and leaves AI context empty', () => {
  const openReviewBug = mapGithubIssueToTask(
    {
      number: 42,
      title: 'Fix login redirect loop',
      body: 'Steps to reproduce...',
      state: 'open',
      html_url: 'https://github.com/acme/app/issues/42',
      created_at: '2026-10-15T09:30:00Z',
      labels: [{ name: 'bug' }, { name: 'in review' }, { name: 'P1' }],
      milestone: { due_on: '2026-11-30T00:00:00Z' },
      assignees: [{ login: 'OctoDev' }],
    },
    {
      projectId: 'proj-1',
      fullName: 'acme/app',
      taskNumber: 1,
      ownerHandle: 'octodev',
      ownerEmail: 'octo@example.com',
      today: '2026-11-01',
    },
  );

  assert.equal(openReviewBug.projectId, 'proj-1');
  assert.equal(openReviewBug.taskNumber, 1);
  assert.equal(openReviewBug.title, 'Fix login redirect loop');
  assert.equal(openReviewBug.status, 'review');
  assert.equal(openReviewBug.type, 'bug');
  assert.equal(openReviewBug.priority, 'high');
  assert.equal(openReviewBug.dueDate, '2026-11-30');
  assert.equal(openReviewBug.createdDate, '2026-10-15');
  assert.equal(openReviewBug.assigneeUserId, 'octo@example.com');
  assert.match(openReviewBug.description, /Imported from GitHub: acme\/app#42/);
  assert.match(openReviewBug.description, /Labels: bug, in review, P1/);
  assert.match(openReviewBug.description, /Steps to reproduce/);
  // AI fields intentionally left unpopulated
  assert.equal(openReviewBug.context, '');
  assert.equal(openReviewBug.contextTool, null);
  assert.equal(openReviewBug.contextUpdatedAt, null);
  assert.deepEqual(openReviewBug.githubIssue, {
    repo: 'acme/app',
    number: 42,
    url: 'https://github.com/acme/app/issues/42',
  });

  const closedFeature = mapGithubIssueToTask(
    {
      number: 7,
      title: 'Add dark mode',
      state: 'closed',
      labels: [{ name: 'enhancement' }, { name: 'low' }],
      assignees: [{ login: 'someone-else' }],
    },
    {
      projectId: 'proj-1',
      fullName: 'acme/app',
      taskNumber: 2,
      ownerHandle: 'octodev',
      ownerEmail: 'octo@example.com',
      today: '2026-11-01',
    },
  );
  assert.equal(closedFeature.status, 'done');
  assert.equal(closedFeature.type, 'feature');
  assert.equal(closedFeature.priority, 'low');
  assert.equal(closedFeature.assigneeUserId, null);
  assert.equal(closedFeature.createdDate, '2026-11-01');
  assert.equal(closedFeature.context, '');
  assert.equal(closedFeature.contextTool, null);

  const inProgressIssue = mapGithubIssueToTask(
    {
      number: 9,
      title: 'Implement CSV export',
      state: 'open',
      labels: [{ name: 'in-progress' }, { name: 'medium' }],
    },
    {
      projectId: 'proj-1',
      fullName: 'acme/app',
      taskNumber: 3,
      today: '2026-11-01',
    },
  );
  assert.equal(inProgressIssue.status, 'in-progress');
  assert.equal(inProgressIssue.priority, 'medium');

  const nativeBugTypeIssue = mapGithubIssueToTask(
    {
      number: 15,
      title: 'Button does not submit',
      state: 'open',
      type: { name: 'Bug' },
      labels: [],
    },
    {
      projectId: 'proj-1',
      fullName: 'acme/app',
      taskNumber: 4,
      today: '2026-11-01',
    },
  );
  assert.equal(nativeBugTypeIssue.type, 'bug');

  const nativeFeatureTypeIssue = mapGithubIssueToTask(
    {
      number: 16,
      title: 'Support hotfix workflow',
      state: 'open',
      type: { name: 'Feature' },
      labels: [{ name: 'hotfix' }],
    },
    {
      projectId: 'proj-1',
      fullName: 'acme/app',
      taskNumber: 5,
      today: '2026-11-01',
    },
  );
  assert.equal(nativeFeatureTypeIssue.type, 'feature');
});

test('fetchGithubRepoAndIssues: filters out pull requests and surfaces 404 / rate limits', async () => {
  const mockFetch = async (url) => {
    if (url.endsWith('/repos/acme/app')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            name: 'app',
            full_name: 'acme/app',
            description: 'Main app repo',
            html_url: 'https://github.com/acme/app',
          };
        },
      };
    }
    if (url.includes('/repos/acme/app/issues')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return [
            { id: 1, number: 10, title: 'Real issue', state: 'open', labels: [] },
            { id: 2, number: 11, title: 'A pull request', state: 'open', pull_request: { url: '...' } },
            { id: 3, number: 12, title: 'Second issue', state: 'closed', labels: [] },
          ];
        },
      };
    }
    if (url.endsWith('/repos/acme/missing')) {
      return { ok: false, status: 404, async json() { return { message: 'Not Found' }; } };
    }
    return {
      ok: false,
      status: 403,
      headers: { get: (name) => (name === 'x-ratelimit-remaining' ? '0' : null) },
      async json() { return { message: 'API rate limit exceeded' }; },
    };
  };

  const { repoMeta, issues } = await fetchGithubRepoAndIssues({
    owner: 'acme',
    repo: 'app',
    fetchImpl: mockFetch,
  });
  assert.equal(repoMeta.full_name, 'acme/app');
  assert.deepEqual(issues.map((i) => i.number), [10, 12]);

  await assert.rejects(
    () => fetchGithubRepoAndIssues({ owner: 'acme', repo: 'missing', fetchImpl: mockFetch }),
    /not found/i,
  );
  await assert.rejects(
    () => fetchGithubRepoAndIssues({ owner: 'acme', repo: 'limited', fetchImpl: mockFetch }),
    /rate limit/i,
  );
});

test('fetchUserGithubRepos: uses authenticated /user/repos when token present and /users/:handle/repos otherwise', async () => {
  const seenUrls = [];
  const mockFetch = async (url) => {
    seenUrls.push(url);
    return {
      ok: true,
      status: 200,
      async json() {
        return [
          {
            id: 101,
            name: 'kardex',
            full_name: 'octo/kardex',
            description: 'Kanban board',
            private: false,
            open_issues_count: 4,
            html_url: 'https://github.com/octo/kardex',
            updated_at: '2026-11-20T10:00:00Z',
          },
        ];
      },
    };
  };

  const authed = await fetchUserGithubRepos({ token: 'tok-1', handle: 'octo', fetchImpl: mockFetch });
  assert.equal(authed[0].fullName, 'octo/kardex');
  assert.match(seenUrls[0], /\/user\/repos/);

  const pub = await fetchUserGithubRepos({ token: '', handle: '@octo', fetchImpl: mockFetch });
  assert.equal(pub[0].openIssuesCount, 4);
  assert.match(seenUrls[1], /\/users\/octo\/repos/);
});

// ---- Route tests for /api/projects/github/repos and /api/projects/import-github ----

async function withProjectsServer(check) {
  const savedProjects = [];
  const savedTasks = [];
  const origProjectFindOne = Project.findOne;
  const origProjectCreate = Project.create;
  const origPrefFindOne = ProjectPreference.findOne;
  const origTaskInsertMany = kanbanModels.Task.insertMany;
  const origTaskFind = kanbanModels.Task.find;
  const origFetchRepos = githubImport.fetchUserGithubRepos;
  const origFetchIssues = githubImport.fetchGithubRepoAndIssues;

  Project.findOne = () => ({ sort: async () => null });
  ProjectPreference.findOne = () => ({ lean: async () => null });
  Project.create = async (data) => {
    const doc = new Project(data);
    doc.save = async () => doc;
    doc.deleteOne = async () => {
      const idx = savedProjects.indexOf(doc);
      if (idx !== -1) savedProjects.splice(idx, 1);
    };
    savedProjects.push(doc);
    return doc;
  };
  kanbanModels.Task.insertMany = async (docs) => {
    savedTasks.push(...docs);
    return docs;
  };
  kanbanModels.Task.find = () => ({
    select: () => ({
      lean: async () => savedTasks,
    }),
  });

  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = {
      _id: '64f0a0a0a0a0a0a0a0a0a0a0',
      email: 'octo@example.com',
      name: 'Octo Cat',
      handle: 'octocat',
      githubId: '77',
    };
    next();
  });
  app.use('/api/projects', projectRoutes);

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/projects`;
  const call = async (path, method = 'GET', body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: res.status, body: await res.json() };
  };

  try {
    await check({ call, savedProjects, savedTasks });
  } finally {
    Project.findOne = origProjectFindOne;
    Project.create = origProjectCreate;
    ProjectPreference.findOne = origPrefFindOne;
    kanbanModels.Task.insertMany = origTaskInsertMany;
    kanbanModels.Task.find = origTaskFind;
    githubImport.fetchUserGithubRepos = origFetchRepos;
    githubImport.fetchGithubRepoAndIssues = origFetchIssues;
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

test('GET /api/projects/github/repos and POST /api/projects/import-github create a separate Kanban board & tasks', () =>
  withProjectsServer(async ({ call, savedProjects, savedTasks }) => {
    githubImport.fetchUserGithubRepos = async () => [
      { id: 1, name: 'demo-repo', fullName: 'octocat/demo-repo', private: false, openIssuesCount: 2 },
    ];
    githubImport.fetchGithubRepoAndIssues = async () => ({
      repoMeta: {
        name: 'demo-repo',
        full_name: 'octocat/demo-repo',
        description: 'Sample GitHub repository',
        html_url: 'https://github.com/octocat/demo-repo',
      },
      issues: [
        {
          number: 1,
          title: 'Crash on startup',
          body: 'Fix null pointer',
          state: 'open',
          html_url: 'https://github.com/octocat/demo-repo/issues/1',
          labels: [{ name: 'bug' }, { name: 'high' }],
          assignees: [{ login: 'octocat' }],
        },
        {
          number: 2,
          title: 'Add docs page',
          body: '',
          state: 'closed',
          html_url: 'https://github.com/octocat/demo-repo/issues/2',
          labels: [],
        },
      ],
    });

    const reposRes = await call('/github/repos');
    assert.equal(reposRes.status, 200);
    assert.equal(reposRes.body.data.githubConnected, true);
    assert.equal(reposRes.body.data.handle, 'octocat');
    assert.equal(reposRes.body.data.repos.length, 1);

    const importRes = await call('/import-github', 'POST', {
      repo: 'https://github.com/octocat/demo-repo',
      boardName: 'Demo Repo Board',
    });
    assert.equal(importRes.status, 201);
    assert.equal(importRes.body.data.importedCount, 2);
    assert.equal(importRes.body.data.repoFullName, 'octocat/demo-repo');
    assert.equal(importRes.body.data.project.name, 'Demo Repo Board');
    assert.equal(importRes.body.data.project.githubRepo.fullName, 'octocat/demo-repo');
    assert.equal(savedProjects.length, 1);
    assert.equal(savedTasks.length, 2);
    assert.equal(savedTasks[0].taskNumber, 1);
    assert.equal(savedTasks[0].type, 'bug');
    assert.equal(savedTasks[0].status, 'todo');
    assert.equal(savedTasks[0].assigneeUserId, 'octo@example.com');
    assert.equal(savedTasks[0].context, '');
    assert.equal(savedTasks[0].contextTool, null);
    assert.equal(savedTasks[1].status, 'done');
  }));
