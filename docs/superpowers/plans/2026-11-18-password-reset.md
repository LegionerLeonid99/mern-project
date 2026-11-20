# Password Reset Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the mock "Forgot password?" line on Login with a working, single-use-token password reset flow (API + two chrome-free pages).

**Architecture:** Mongoose `User` gains hashed reset-token fields; two new routes on the existing `/api/auth` router; client reuses the `request()` helper in `api/auth.js`; two new pages follow the existing chrome-free login/signup route pattern in `App.jsx`.

**Tech Stack:** Express 5 + Mongoose 9 (CommonJS), React 19 + Tailwind v4 (JSX), Node `crypto` (SHA-256), bcryptjs.

**Spec:** `docs/superpowers/specs/2026-11-18-password-reset-design.md`

## Global Constraints

- API envelope: `{ ok: true, data }` / `{ ok: false, error }`; Express 5 async handlers throw `httpError(status, msg)` (pattern already in `authRoutes.js`).
- No email transport: the raw token is returned in the forgot-password response and shown on screen.
- Reset tokens: 24 random bytes hex, stored as SHA-256 hash, 1-hour expiry, single-use, never revealed whether an email exists.
- Client pages are chrome-free full-viewport like `login`/`signup`; WCAG 2.2 AA: visible labels, `role="status"`/`role="alert"` live regions, `focus-visible` outlines, ≥44px targets via existing `min-h-9`/`min-h-10` classes.
- Client verification is `npm run lint` + `npm run build` (no test runner); server verification is `node --check` + curl smoke against `http://localhost:5001` (needs `server/.env` with `MONGO_URI` — already configured).
- Commit per task on branch `Daniil-Sprint2`; short lowercase messages (project convention).

## Review Focus

- Unknown email to `forgot-password` → same `{ sent: true }` response, no token (Task 1 smoke step pins it).
- Expired/tampered token to `reset-password` → one 400 message, password unchanged (Task 1).
- Reusing a token after a successful reset → rejected (Task 1).
- Opening `#resetpassword` with no token in the URL → paste-token field, no crash (Task 3 browser step).
- `#resetpassword?token=…` must resolve to the reset page, not fall back to home (Task 2 build + Task 3 browser step).

---

### Task 1: Server — User reset fields + two auth routes

**Files:**
- Modify: `server/models/User.js` (schema + methods)
- Modify: `server/routes/authRoutes.js` (two new routes before the error handler)

**Interfaces:**
- Consumes: existing `User.findOne(...).select('+passwordHash')`, `user.setPassword()`, `signToken(user)`, `User.checkSignupFields` password rule (min 8 chars).
- Produces:
  - `User.hashResetToken(rawToken) -> string` (static, SHA-256 hex) — used only inside `authRoutes.js` in this plan.
  - `user.setResetToken(rawToken)` — sets `resetPasswordToken = hash`, `resetPasswordExpires = now + 1h`.
  - `POST /api/auth/forgot-password` body `{ email }` → `{ ok: true, data: { sent: true } }`, plus `data.resetToken: "<raw>"` **only when the account exists**.
  - `POST /api/auth/reset-password` body `{ token, password }` → `{ ok: true, data: { user, token } }` (fresh JWT); invalid/expired/used token → 400 `That reset link is not valid or has expired.`; password < 8 chars → 400 with the signup message.

- [ ] **Step 1: Add schema fields and helpers to `User.js`** — fields `resetPasswordToken: { type: String, select: false, default: null }` and `resetPasswordExpires: { type: Date, default: null }`; static `hashResetToken` using `crypto.createHash('sha256').update(raw).digest('hex')`; method `setResetToken(raw)` using it. (Top-level `const crypto = require('crypto')`.)
- [ ] **Step 2: Syntax check** — `node --check models/User.js` → exit 0.
- [ ] **Step 3: Add the two routes to `authRoutes.js`** — `forgot-password`: validate email string, trim/lowercase, `User.findOne`, always respond `{ sent: true }`; when found: `const raw = crypto.randomBytes(24).toString('hex')`, `user.setResetToken(raw)`, save, include `resetToken: raw` in data. `reset-password`: require `token` + `password` strings; `User.findOne({ resetPasswordToken: User.hashResetToken(token), resetPasswordExpires: { $gt: new Date() } }).select('+passwordHash')`; not found → the single 400 above; password rule → 400 `'Your password must be at least 8 characters.'`; else `setPassword`, clear both reset fields, `lastLoginAt = new Date()`, save, respond `{ user: user.toPublic(), token: signToken(user) }`.
- [ ] **Step 4: Syntax check + restart API** — `node --check routes/authRoutes.js`; find/kill the running `node index.js` on port 5001 (it is NOT hot-reloading), start `node index.js` in background from `server/`; `curl -s localhost:5001/ping` → `ok: true`.
- [ ] **Step 5: Curl smoke (the test cycle)** —
  1. Unknown email: `POST /api/auth/forgot-password {"email":"nope-<random>@example.com"}` → `{"ok":true,"data":{"sent":true}}` with **no** `resetToken`.
  2. Seeded user: `forgot-password` for `demo@example.com` → capture `resetToken`.
  3. `reset-password` with that token + password `newpass123` → `{ ok: true, data: { user, token } }`.
  4. Reuse same token → 400 invalid message.
  5. Login `demo@example.com` / `newpass123` → ok; login with old `password123` → 401.
  6. Restore: `forgot-password` again, reset back to `password123`.
  All six assertions hold.
- [ ] **Step 6: Commit** — `git add server/models/User.js server/routes/authRoutes.js && git commit -m "feat: password reset token api"` (include `docs/superpowers/` files in the first commit too).

### Task 2: Client — API helpers + routing wiring

**Files:**
- Modify: `client/src/api/auth.js` (two exports)
- Modify: `client/src/App.jsx` (pages map, chrome/shortcuts sets, `resolvePageKey`)
- Modify: `client/src/pages/Login.jsx` (Forgot-password button navigates)

**Interfaces:**
- Consumes: Task 1 route shapes exactly as above.
- Produces:
  - `requestPasswordReset({ email }) -> Promise<{ sent, resetToken? }>` and `resetPassword({ token, password }) -> Promise<{ user, token }>` in `client/src/api/auth.js` (via existing `request()`).
  - Page keys `forgot` and `resetpassword` exist in `App.jsx`; a shared `const chromePages = new Set(["login", "signup", "forgot", "resetpassword"])` replaces the two inline `page === 'login' || page === 'signup'` checks (chromeHidden + shortcuts-disabled). `resolvePageKey` strips a query: `window.location.hash.slice(1).split("?")[0].toLowerCase()`.
  - Login's "Forgot password?" button: `window.location.hash = "#forgot"`.

- [ ] **Step 1: Implement the two helpers + wiring** (App.jsx imports for the two pages don't exist yet — add the imports in Task 3 Step 4? No: ESLint/Build must pass at the end of THIS task, so stub pages are not acceptable; instead create the two page files as minimal `export default function ForgotPassword() { return null }` stubs inside this task's commit, replaced in Task 3.)
- [ ] **Step 2: Verify** — `cd client && npm run lint && npm run build` → both pass.
- [ ] **Step 3: Commit** — `git commit -m "feat: client wiring for password reset"`.

### Task 3: Client — ForgotPassword + ResetPassword pages

**Files:**
- Create (overwrite stubs from Task 2): `client/src/pages/ForgotPassword.jsx`, `client/src/pages/ResetPassword.jsx`

**Interfaces:**
- Consumes: `requestPasswordReset`, `resetPassword`, `saveSession` from `../api/auth`; page keys from Task 2.
- Produces: final pages (no consumers).

- [ ] **Step 1: `ForgotPassword.jsx`** — layout mirrors Login's right column only (centered `max-w-md` card on the page background — simpler than duplicating the aside; header row: G10 mark linking `#login`, theme toggle reused from Login). Card: `<h1>` "Forgot your password?", visible `<label htmlFor>` email input (`autoComplete="email"`), submit → `requestPasswordReset`; success state shows `role="status"` confirmation + (when `resetToken` returned) a real `<a href={"#resetpassword?token=" + token}>Open reset link</a>` and the token in a `<code>` block with a copy button (Clipboard API, `role="status"` "Copied"); error state shows the server message. Footer link "Back to sign in" → `#login`.
- [ ] **Step 2: `ResetPassword.jsx`** — reads the token at mount: `new URLSearchParams(window.location.hash.split("?")[1] || "")`.get("token")`. Card: `<h1>` "Choose a new password"; if no token, show a labeled "Reset token" text input (paste fallback); new password + confirm fields (`autoComplete="new-password"`, same `min-h-9` + `--border-strong` input style as Login, show/hide toggle reused pattern); client check `password === confirm` → inline error `role="alert"`; submit → `resetPassword` → `saveSession({ user, token }, true)` → `window.location.hash = "#home"`; server errors in the live region.
- [ ] **Step 3: Verify build** — `npm run lint && npm run build` pass.
- [ ] **Step 4: Browser happy path** (dev server on 5173, API on 5001 — start if down) — go to `#login`, click "Forgot password?"; enter `demo@example.com`; click "Open reset link"; land on `#resetpassword?token=…` (NOT home); set `newpass123`+confirm; land on `#home` signed in as demo. Then restore `password123` via the same flow. Also visit bare `#resetpassword` (no token) → paste-token field renders, no console crash.
- [ ] **Step 5: Commit** — `git commit -m "feat: password reset pages"`.

### Task 4: Docs — AGENTS.md file index

**Files:**
- Modify: `AGENTS.md` (Repository File Index: two new pages, two new client API helpers, auth route additions, spec/plan docs)

- [ ] **Step 1: Update index entries** for `client/src/pages/ForgotPassword.jsx`, `ResetPassword.jsx`, `client/src/api/auth.js` (new helpers), `server/routes/authRoutes.js` (new routes), `server/models/User.js` (reset fields), and note the token design (hashed, 1h, single-use, link shown on screen because no email transport).
- [ ] **Step 2: Commit** — `git commit -m "docs: update file index for password reset"`.
