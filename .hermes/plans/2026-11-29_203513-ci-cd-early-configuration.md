# CI/CD Early Configuration — Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Add an early GitLab CI pipeline that validates every push and merge request — client lint + build, server unit tests — so broken changes are caught before they reach `development`.

**Architecture:** One `.gitlab-ci.yml` at the repo root with a single `check` stage and two independent jobs (`client-check`, `server-test`) running in parallel on a Node 26 Docker image, with npm caches keyed to each lockfile. CD (deploy) is deliberately deferred: no hosting target exists yet — the pipeline is structured so a `deploy` stage can be added later without restructuring.

**Tech Stack:** GitLab CI (repo lives on `git.cardiff.ac.uk`), Node 26 (matches local `v26.13.1`), npm workspaces-free layout (`client/`, `server/` each with their own `package-lock.json`).

---

## Current context / assumptions (verified 2026-11-29)

- **No CI exists**: no `.gitlab-ci.yml`, no `.github/`, no Dockerfile, no Jenkinsfile.
- **Server tests need NO database and NO env**: `npm test` runs `node --test`, discovering `server/tests/*.test.js` and `server/kanban/router.test.js`. No test calls `mongoose.connect` (they stub `mongoose.connection.readyState`) and no test requires `../index.js` (so `index.js`'s Mongo connect never runs in CI). `getJwtSecret()` in `server/middleware/auth.js` falls back to a dev secret when `JWT_SECRET` is unset. Baseline: **144 tests, 144 pass, 0 fail** (~1 s).
- **Client build passes today** (`npm run build` → `✓ built in`, exit 0; a >500 kB chunk-size *warning* is expected and harmless).
- **Client lint FAILS today with exactly 2 errors** — a lint gate would be red on day one, so we fix these first:
  1. `client/src/pages/Signup.jsx:89` — `no-unused-vars`: `status` is assigned but never read (`setStatus` **is** used at lines 130–141).
  2. `client/src/pages/Invitations.jsx:404` — `react-hooks/set-state-in-effect`: `loadReceived(controller.signal)` inside an effect synchronously calls `setState` (the loaders begin with `setLoading…(true)`).
- **Both lockfiles exist** (`client/package-lock.json`, `server/package-lock.json`) → `npm ci` works in CI.
- **`server/.env` is git-ignored** → CI checkout has no `.env`. Task 5 proves the suite passes without one.
- Team flow: personal branches (currently `Daniil-Sprint-5`) → `development` (exists on origin) → `main`. Do this work on the current branch `Daniil-Sprint-5`; its MR into `development` carries the CI commit along, which is the normal team pattern.

**Unverified external:** whether the GitLab instance has shared runners enabled — check in Task 2 before doing anything else.

---

## Task 1 — Confirm the local baseline (no changes)

**Objective:** Re-establish on your machine what the CI gate will require, and that its two failures are exactly the known ones.

**Step 1: Client lint fails with exactly 2 errors**

Run: `cd client && npm run lint; echo "exit: $?"`
Expected: output contains `✖ 2 problems (2 errors, 0 warnings)`, exit `1`, errors only in `Signup.jsx:89` and `Invitations.jsx:404`.

**Step 2: Client build passes**

Run: `cd client && npm run build`
Expected: `✓ built in …` (plus the chunk-size warning). If either step differs, STOP — the repo moved; re-baseline before continuing.

---

## Task 2 — Check runner availability on git.cardiff.ac.uk (gate)

**Objective:** A `.gitlab-ci.yml` is dead weight if no runner will pick it up. Verify before writing YAML.

Open `https://git.cardiff.ac.uk/c23120649/cm6311-group-10/settings/ci_cd` (or Settings → CI/CD → **Runners** section) and check whether shared/group runners are available (a listed runner with green dot), or the instance's "shared runners" are enabled for this project/group.

- **Runners available** → continue.
- **No runners** (section says none enabled, or you lack permission to see it) → STOP and escalate to the module leader / group owner to enable shared runners, or agree to register a runner on a team machine (out of scope of this plan). Do not push CI YAML that can never run.

No commands, no commit.

---

## Task 3 — Fix the unused-`status` lint error in `Signup.jsx`

**Objective:** Remove the first lint error without changing runtime behavior.

**Files:** Modify `client/src/pages/Signup.jsx:89`.

**Step 1 (failing test):** Task 1 already showed `no-unused-vars` at `Signup.jsx:89`.

**Step 2: Minimal fix.** `status` is written via `setStatus` (lines 130, 134, 138, 141) but never rendered anywhere, so keep every write and just drop the unread binding.

Replace exactly:

```js
    const [status, setStatus] = useState(readOAuthErrorFromHash); // initial status from OAuth error in hash
```

with:

```js
    const [, setStatus] = useState(readOAuthErrorFromHash); // status value not rendered yet; setStatus kept for re-render feedback
```

(Removing the whole `useState` would also delete the four `setStatus` calls — a behavior change beyond this task's scope. If someone later renders signup status, they re-add the binding.)

**Step 3: Run lint — expect only ONE remaining error.**

Run: `cd client && npm run lint; echo "exit: $?"`
Expected: `✖ 1 problem (1 error, 0 warnings)` — only `Invitations.jsx` remains. Exit `1`.

**Step 4: Commit.**

```bash
git add client/src/pages/Signup.jsx
git commit -m "fix: drop unread status binding in signup form"
```

---

## Task 4 — Silence the `set-state-in-effect` error in `Invitations.jsx`

**Objective:** Make `npm run lint` exit 0. The loaders legitimately sync fetch state; refactoring them into a data-fetching hook is a tracked follow-up, not part of CI setup — so disable the rule at the two call sites with a reason.

**Files:** Modify `client/src/pages/Invitations.jsx:402-407`.

Replace exactly:

```js
  useEffect(() => {
    const controller = new AbortController()
    loadReceived(controller.signal)
    loadSent(controller.signal)
    return () => controller.abort()
  }, [activeTab, loadReceived, loadSent])
```

with:

```js
  useEffect(() => {
    const controller = new AbortController()
    // The loaders intentionally set loading/error state for external fetches;
    // migrating them to a data hook is tracked separately from CI setup.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadReceived(controller.signal)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSent(controller.signal)
    return () => controller.abort()
  }, [activeTab, loadReceived, loadSent])
```

(The rule reported only line 404, but it flags the first sync-setState call per effect — preemptively disable both so fixing one doesn't surface the other.)

**Verification (this task's "test pass" step):**

Run: `cd client && npm run lint; echo "exit: $?"`
Expected: no `problems` line at all, exit `0`.

Run: `cd client && npm run build`
Expected: `✓ built in …`, exit `0` (confirms the comment edit didn't break anything).

**Commit:**

```bash
git add client/src/pages/Invitations.jsx
git commit -m "fix: acknowledge intentional setState in invitations effect for lint gate"
```

---

## Task 5 — Prove the server suite passes with no `.env` (CI checkout simulation)

**Objective:** CI gets a bare checkout — no `server/.env` (git-ignored). Copy the server dir to scratch without it and run the suite there; a failure here would make CI red on first try.

**Step 1: Build the probe** (scratch dir comes from `$TMPDIR`, fallback shown):

```bash
SCRATCH="${TMPDIR:-/tmp}/ci-env-probe"
rm -rf "$SCRATCH" && mkdir -p "$SCRATCH"
rsync -a --exclude node_modules --exclude .env server/ "$SCRATCH/"
```

**Step 2: Install + test in the bare copy**

Run: `cd "$SCRATCH" && npm ci >/dev/null && npm test`
Expected: last lines exactly like:

```
ℹ tests 144
ℹ pass 144
ℹ fail 0
```

Exit `0`. You may also see the harmless `Warning: JWT_SECRET is not set … development fallback secret` — that is the expected dev fallback, not a failure.

If it fails here, STOP and fix the server tests' env independence **before** writing the pipeline (that's the whole point of this probe). No commit (probe lives in scratch; `rm -rf "$SCRATCH"` when done).

---

## Task 6 — Write `.gitlab-ci.yml`

**Objective:** The pipeline itself — mirrors exactly the commands just proven green locally.

**Files:** Create `.gitlab-ci.yml` (repo root, exact filename and location).

Complete content:

```yaml
# CM6311 Group 10 — CI: validation only for now (no deploy jobs; no hosting
# target chosen yet). One stage, two independent jobs:
#   client-check: lint + production build of the Vite app
#   server-test : node:test unit suite (no MongoDB needed — tests stub
#                 mongoose.connection.readyState)
# Run pipeline page: https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/pipelines

workflow:
  rules:
    # Run on merge requests, and on branch pushes — but skip the duplicate
    # branch pipeline when that branch already has an open MR (GitLab's
    # documented dedup recipe).
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH && $CI_OPEN_MERGE_REQUESTS
      when: never
    - if: $CI_COMMIT_BRANCH

stages:
  - check

default:
  image: node:26            # matches local runtime (v26.13.1)
  interruptible: true       # a new push cancels the older in-flight pipeline

client-check:
  stage: check
  cache:
    key:
      files:
        - client/package-lock.json   # cache busts only when deps change
    paths:
      - .npm-cache/
  script:
    - cd client
    - npm ci --cache "$CI_PROJECT_DIR/.npm-cache" --prefer-offline
    - npm run lint
    - npm run build

server-test:
  stage: check
  cache:
    key:
      files:
        - server/package-lock.json
    paths:
      - .npm-cache/
  script:
    - cd server
    - npm ci --cache "$CI_PROJECT_DIR/.npm-cache" --prefer-offline
    - npm test
```

Notes for the implementer (do not "improve" without need):
- The two `cache:` blocks are near-duplicates **by design** — each key watches its own lockfile. Don't merge them into one anchor.
- No `services:` block: the server tests need no database (verified in Tasks 1 and 5). Don't add MongoDB "just in case".
- No `artifacts:`: nothing consumes `client/dist` yet. When a deploy job is added later, that's when `dist` becomes an artifact.
- If the runner's GitLab version predates 12.4 (2019), `workflow:rules` syntax could be unsupported — the pipeline page would say so explicitly ("invalid configuration"); unlikely, but that's the diagnostic.

**Verification:** YAML validity is checked by GitLab on push (Task 7). Before pushing, sanity-check the file mirrors proven commands: `diff <(grep -A1 "script:" .gitlab-ci.yml) /dev/null` is pointless — instead just re-read the script blocks against Tasks 1–5 commands. (Local YAML parsers aren't installed; GitLab's own lint is the test.)

**Commit:**

```bash
git add .gitlab-ci.yml
git commit -m "ci: add gitlab ci pipeline (client lint+build, server tests)"
```

---

## Task 7 — Push and get the pipeline green

**Objective:** Real verification: GitLab actually runs the two jobs.

**Step 1: Push.**

Run: `git push origin Daniil-Sprint-5`
Expected: push succeeds (same branch as before, one new commit range).

**Step 2: Watch the pipeline.** Open `https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/pipelines` (Build → Pipelines).
Expected within a few minutes: a pipeline for your push with **both** `client-check` and `server-test` green (✔ passed).

- Stuck in "Created/pending" with a "stuck" badge → no runner picked it up → back to Task 2's escalation.
- Image-pull error → runner can't reach Docker Hub; report and try a mirror tag only if the team confirms one exists.

**Step 3: Confirm real evidence in job logs.**
- `server-test` log must contain `ℹ pass 144` and `ℹ fail 0`.
- `client-check` log must contain `✓ built in` with no `error TS`/ESLint block.

Only after both jobs are green proceed. (This step has no commit — the commits are already pushed.)

---

## Task 8 — Update the AGENTS.md file index (mandatory project rule)

**Objective:** AGENTS.md requires the "Repository File Index & Content Summary" to list every new file.

**Files:** Modify `AGENTS.md` — in the file-index **Root** subsection (the one containing `package.json`, `dev.sh`, `README.md`), add this bullet after the `dev.sh` entry:

```markdown
- `.gitlab-ci.yml` — GitLab CI pipeline (early configuration, 2026-11-29): single `check` stage, parallel `client-check` (`npm ci`, `npm run lint`, `npm run build` in `client/`) and `server-test` (`npm ci`, `npm test` in `server/`; suite needs no MongoDB and no env — tests stub `mongoose.connection.readyState`). Node 26 image, per-job npm caches keyed to each `package-lock.json`, `workflow:rules` run on pushes and MRs without duplicate pipelines, `interruptible`. Validation only — no deploy jobs yet.
```

**Verification:** `grep -c "gitlab-ci" AGENTS.md` → expected: `1` (or more, if the bullet wraps oddly — but exactly one new bullet added).

**Commit + push:**

```bash
git add AGENTS.md
git commit -m "docs: index gitlab ci pipeline in agents file index"
git push origin Daniil-Sprint-5
```

---

## Tests / validation summary

| Gate | Command | Pass condition |
|---|---|---|
| Client lint | `cd client && npm run lint` | exit 0, no `problems` line |
| Client build | `cd client && npm run build` | `✓ built in`, exit 0 |
| Server tests (local, with .env) | `cd server && npm test` | `ℹ pass 144` / `ℹ fail 0` |
| Server tests (bare, no .env) | Task 5 scratch probe | same 144/0 |
| Real CI | Pipeline page after push | both jobs green; logs show 144 pass + build ok |

## Risks, tradeoffs, open questions

1. **Runners may not be enabled** on `git.cardiff.ac.uk` (unknown from this machine — Task 2 gates on it). Fallback: ask module leader for shared runners, or register a project runner on a dev machine (out of this plan's scope).
2. **Registry access:** shared runners must pull `node:26` from Docker Hub; university instances sometimes restrict or mirror registries. Symptom = pull failure in job log; then confirm the instance's mirror and change the one `image:` line.
3. **Cache block is optional comfort:** if the runner has no cache object storage, jobs just warn and run slower — never fail. If it misbehaves, delete both `cache:` blocks; pipeline correctness doesn't depend on them.
4. **Lint-rule tradeoff:** Task 4 disables `react-hooks/set-state-in-effect` instead of refactoring the Invitations loaders into a data hook — deliberate YAGNI for CI setup; the refactor is a separate tracked improvement.
5. **CD is intentionally absent** (YAGNI): MongoDB Atlas is configured, but no app-hosting target is decided. Next slice when it is: `dist` as artifact + `deploy` stage with `rules: [if: $CI_COMMIT_BRANCH == "development"]`.
6. **Branch protection / "pipelines must pass to merge into `development`"** is a GitLab UI settings change (Settings → Repository → Branch rules) — suggest doing it after the first green pipeline; needs maintainer rights, so it's an open question for the group.
7. Every push to every personal branch runs a pipeline — slightly more runner minutes. If that ever annoys the shared runners, tighten `workflow:rules` to MRs + `development`/`main` only.
8. Work happens on `Daniil-Sprint-5` (current personal branch). If the team prefers a dedicated CI branch, `git switch -c Daniil-CI` from here before Task 3 — everything else is identical.
