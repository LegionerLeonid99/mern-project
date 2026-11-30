# Plan: Audit — deprecated code & bugs across the codebase (2026-11-30)

## Context

CM6311 Group 10 kanban app: React 19 + Vite 8 + Tailwind CSS v4 SPA in `client/`
(JavaScript only, no TypeScript), Express 5 + Mongoose 9 CommonJS API in `server/`.
The working tree on branch `Daniil-Sprint-5` contains uncommitted in-progress
keyboard-shortcuts work: modified `client/src/App.jsx`, `components/Footer.jsx`,
`components/Header.jsx`, `components/Menu.jsx`, `pages/Projects.jsx`,
`utils/platform.js`; untracked `components/KeyboardShortcutsModal.jsx`,
`utils/shortcuts.js`, `utils/shortcuts.test.js`. Audit the working tree **as it
currently stands**, including those uncommitted files.

This is a READ-ONLY audit. Auditors make NO code edits and NO commits. Deliverable
per task is a findings report written to its assigned report file.

## Global Constraints

- Client: JavaScript + JSX only; Tailwind v4 (no tailwind.config.js content array;
  theme tokens live in `client/src/index.css` via `@theme`/CSS vars; the tracked
  `client/src/tailwind.config.js` is empty/unused). No Vite proxy — API calls must
  use absolute `http://localhost:5001` (or `import.meta.env.VITE_API_URL`).
- Mongoose 9: `findOneAndUpdate`/`findOneAndReplace` must use
  `returnDocument: 'after'|'before'`, never deprecated `new: true|false`
  (migrated 2026-11-29; any remaining site is a finding). Also Mongoose 9 removed
  other deprecated APIs — flag any usage the installed version deprecates/removes.
- Express 5: no `res.render(status,...)`, no `req.body` without a json/urlencoded
  parser mounted before the route, async handler rejections auto-forward to error
  middleware (redundant try/catch → next(e) boilerplate is a minor finding).
- React 19: flag deprecated/removed APIs and patterns (legacy context types,
  string refs, `ReactDOM.render`/`ReactDOM.hydrate`, `defaultProps` on function
  components, `propTypes` removal churn, `findDOMNode`, UMD/react-dom/test-utils,
  `<datalist>`-era antipatterns), plus real bugs: stale closures in effects,
  missing/incorrect effect cleanup or AbortController use, unsafe state updates,
  event-listener leaks, key misuse.
- WCAG 2.2 AA rules from AGENTS.md bind UI code; violations found while auditing
  are reportable as findings.
- No test runner in client (verification is `npm run lint` + `npm run build` in
  `client/`). Server verification: `node --check`, `node --test` suites in
  `server/` (DB-free unit tests; skip/annotate DB-dependent failures, don't stall).
- Every finding must carry: severity (Critical / Important / Minor), exact
  `path:line`, one-line evidence (quoted code), and a one-line suggested fix.
  Speculation without a quoted line is not a finding.

## Tasks

### Task 1 — Client app-code audit (`client/src/**`, excluding `index.css`, `styles/`, config files)

Scope: every component, page, hook, util, and API client under `client/src/`,
including the uncommitted keyboard-shortcuts files. Hunt:
1. React 19 deprecated/removed APIs and patterns.
2. Real bugs: stale-closure effects, missing cleanup (listeners, timers,
   AbortController), race conditions on unmount, incorrect memo deps that change
   behavior, unsafe async state updates, broken hash-router handling, promise
   rejections unhandled, localStorage/JSON parse without guards.
3. API-call hygiene vs the absolute-URL constraint and error handling.
4. WCAG AA defects visible in code (missing labels/aria on icon-only controls,
   outline:none without replacement, drag-only interactions).
5. In particular review the uncommitted keyboard-shortcuts diff for bugs
   (key handling, event leaks, modal focus trap).
Run `npm run lint` in `client/` and report any warnings/errors as evidence.
Report file: `task-1-report.md`.

### Task 2 — Server audit (`server/**`, excluding `node_modules/`)

Scope: `index.js`, `seed.js`, `routes/`, `kanban/`, `models/`, `controllers/`,
`services/`, `middleware/`, `jobs/`, `utils/`, `tests/`. Hunt:
1. Mongoose 9 deprecated/removed usage — especially any remaining `new: true` /
   `new: false`, plus other deprecated options the installed version flags.
2. Express 5 pitfalls: missing body parser before routes, unhandled async throws
   (no central 4-arg error handler for a mounted router), redundant catch boilerplate.
3. Real bugs: unvalidated ObjectId params, injection via unchecked query fields,
   missing await, race/read-modify-write hazards, auth/role checks missing on a
   mutating route, fire-and-forget promises without .catch, timezone/date bugs.
4. Security: JWT handling, secret fallbacks, password hashing, CORS config.
Run `node --check` on entry files and `node --test tests/ kanban/` (or the suites
that exist); report results as evidence, annotating any DB-dependent failures.
Report file: `task-2-report.md`.

### Task 3 — Config, deps, styles, dead-code audit

Scope: root/`client/`/`server/` `package.json` + lockfiles, `vite.config.js`,
`eslint.config.js`, `dev.sh`, `client/src/index.css` and `client/src/styles/**`,
the empty `client/src/tailwind.config.js`, `.gitignore`, and a repo-wide dead-code
scan (files/components/exports never imported anywhere — e.g. check that every
file in `client/src/components/`, `pages/`, `utils/` is reachable; unused deps in
package.json; `client/README.md` staleness). Run `npm run build` in `client/` as
evidence the current tree builds. Also flag dependency-level deprecations surfaced
by `npm install --dry-run` / `npm outdated` output if available offline.
Report file: `task-3-report.md`.
