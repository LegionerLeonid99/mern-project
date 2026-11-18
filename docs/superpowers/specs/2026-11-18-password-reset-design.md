# Password Reset Flow — Design (approved approach: live token flow, no email)

Date: 2026-11-18 · Branch: Daniil-Sprint2 · Size: small change

## Intent & why

Replace the mock "Forgot password?" status line on `Login.jsx` with a working
password reset flow for the CM6311 Kanban workspace. Coursework value: a real,
verifiable auth feature (backend + frontend), not a mock screen.

## Goals

- Request reset by email; set a new password via a single-use token.
- Sign the user in automatically after a successful reset.
- Match the existing chrome-free login/signup full-viewport design and WCAG 2.2 AA rules.

## Non-goals / anti-goals

- No email transport (none exists in the project) — the reset link is shown on screen instead.
- No "change password while signed in" page (option 3, out of scope).
- No password-change on the server for arbitrary admin flows.

## Constraints

- Same `{ ok, data | error }` envelope, Express 5 async handlers, Mongoose 9, JWT auth middleware already mounted.
- Hash routing in `App.jsx` (`pages` map, `resolvePageKey`, `chromeHidden`) — login/signup chrome exception pattern.
- No test runner in client (lint + build) and none in server (`node --check` + smoke script pattern).
- AGENTS.md File Index must be updated at the end.

## Approaches considered

1. **Mock page only** — no backend; rejected by user (wanted a working feature).
2. **Live token flow, link displayed on screen** — chosen; works offline, fully testable.
3. **Change-password while signed in** — different feature, not requested.

## Design

### Server

- `models/User.js`: add `resetPasswordToken` (String, `select: false`, stores **SHA-256 hash** of the token) and `resetPasswordExpires` (Date). Add helper `setResetToken(rawToken)` (sets hash + 1-hour expiry) and clearing on use.
- `routes/authRoutes.js`:
  - `POST /api/auth/forgot-password` `{ email }` → always `{ ok: true, data: { sent: true } }` (never reveals whether the email exists). When the user exists: `crypto.randomBytes(24)` token, store hash+expiry, and — because there is no email transport — also return `data.resetToken` (the raw token) so the client can build the link on screen.
  - `POST /api/auth/reset-password` `{ token, password }` → find user where `resetPasswordToken` equals SHA-256(token) AND `resetPasswordExpires > now`; validate new password via `User.checkSignupFields` password rules; `setPassword(password)`, clear both reset fields, save; respond `{ user, token }` (fresh JWT) so the client signs in immediately. Wrong/expired token → 400 `'That reset link is not valid or has expired.'` (one message, no enumeration).
- Tokens are single-use (cleared on success or on a new request), 1-hour TTL, stored hashed (safe if the DB leaks).

### Client

- `api/auth.js`: `requestPasswordReset({ email })` and `resetPassword({ token, password })` using the existing `request()` helper.
- New `pages/ForgotPassword.jsx` (`#forgot`): same split-panel visual language as Login (left welcome aside reused in compact form, right slim card): email field → on submit, success panel showing a clickable **reset link** (`#resetpassword?token=<raw>`) plus the raw token in a `<code>` block with a copy affordance; `role="status"` messaging; link back to `#login`.
- New `pages/ResetPassword.jsx` (`#resetpassword`): reads `token` from the hash query (`window.location.hash` after `?`); if missing, shows a "paste your reset token" field. New password + confirm fields (same rules as Signup), submit → `resetPassword()` → `saveSession()` → `#home`. Token missing/expired errors in a `role="alert"` live region.
- `App.jsx`: register `forgot` and `resetpassword` in `pages`, include both in `chromeHidden` (and the shortcuts-disabled check), and in `resolvePageKey` strip a `?...` query (`key.split("?")[0]`) so the token-carrying hash still resolves.
- `Login.jsx`: "Forgot password?" button navigates to `#forgot` (replaces mock status line).

### What's left to the builder

- Exact copy strings and spacing of the two new pages (follow Login.jsx conventions).
- Whether the copy-token block uses the Clipboard API with a graceful fallback (yes, with fallback selection).

## Verification plan

- Server: `node --check` on touched files; live curl smoke: forgot → reset → login with new password → old password rejected; expired/invalid token rejected; unknown email still returns `sent: true`.
- Client: `npm run lint` + `npm run build`; browser check of `#forgot` → link → `#resetpassword` happy path (desktop browser tool).
- AGENTS.md File Index updated.
