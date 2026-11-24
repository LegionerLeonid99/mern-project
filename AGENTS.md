# CM6311 Group 10

Kanban board and project task manager built as a React 19 SPA with Vite and Tailwind CSS v4 (JavaScript only, no TypeScript) in `client/`, paired with an Express 5 + Mongoose 9 API in `server/`.

## Project Overview & Shell Architecture

- **Domain**: Kanban board manager for organizing project tasks across board stages/columns, tracking completed tasks (`TasksDone.jsx`), and viewing scheduled dates (`Calendar`).
- **Navigation (`Menu.jsx` only — no top navbar)**: All primary navigation lives in the collapsible left sidebar (`client/src/components/Menu.jsx`, `w-64` expanded ↔ `w-14` icon-only rail). Do **not** add a top navigation bar (`<header>` navbar) or duplicate navigation links inside `<Footer />`. The one allowed top bar is `<Header />`: a content-column context, workspace-search, and user profile menu bar (carries page breadcrumb/blurb, the interactive `⌘K`/`Ctrl+K` workspace search input, today's date, and the user avatar dropdown with status, profile edit, `#preferences`, and `#login` sign out — no primary nav links or brand).
  - **Dashboard / Home menu** (`selectedProject === null`): `Home` (`#home`), `Projects` (`#projects`, expandable sub-list of `Project A`, `Project B` linking to `#kanban`), `Kanban Board` (`#kanban`), `Tasks Items` (`#tasksitems`), `Tasks Done` (`#tasksdone`), `Members` (`#members`), and `Calendar` (`#tasksdue`), plus `Preferences` (`#preferences`) in the footer. Clicking `Projects` opens the Projects page while keeping the Dashboard menu.
  - **Selected Project menu** (`selectedProject !== null`): Clicking a project (`Project A`, `Project B`) switches the sidebar to a project-scoped menu with a `← All Projects` back button (`#projects`), the project title header (`Project A` / `Project B`), and `Home` (`#kanban`), `Members` (`#members`), `Calendar` (`#tasksdue`).
- **Shell & Footer (`App.jsx`, `Header.jsx`, `Footer.jsx`)**: Full-width (`width: 100%`) viewport-fitted column shell (`min-h-svh`) where `<Menu />` and a content column (sticky `<Header />` above `<main>`) share the expanding middle flex row (`min-h-0 flex-1`), and `<Footer />` sits at the bottom as a minimal utility bar (copyright, repository link, and back-to-top button). **Login exception**: when the hash route is `login` or `signup`, `App.jsx` renders a bare full-viewport centred `<main>` only — no `<Menu />`, `<Header />`, or `<Footer />` — so the sign-in/sign-up card owns the screen (global keyboard shortcuts are also disabled on both routes).

## Agent Operating Protocol (Claude Code & AI Agents)

Follow these steps on every task to avoid redundant file reads and keep project context accurate:

1. **Read the File Index first**: Consult the [Repository File Index & Content Summary](#repository-file-index--content-summary) below before opening any project files. Do **not** scan or read files unrelated to your task.
2. **Targeted reads only**: Open only the exact files (or line ranges) you need to modify or directly integrate with.
3. **Apply project standards**: Ensure all UI and backend changes adhere to [UI/UX Design References](#uiux-design-references), [WCAG 2.2 Compliance (Level AA Target)](#wcag-22-compliance-level-aa-target), and [Recommended Design Patterns](#recommended-design-patterns).
4. **Verify before finishing**:
   - In `client/`: run `npm run lint` and `npm run build` (there is no test runner).
   - In `server/`: verify syntax (`node --check index.js` or modified modules) and test affected endpoints when MongoDB/env is configured.
5. **MANDATORY — Update the File Index**: Before finishing any task that creates, deletes, renames, or alters a file's exports, component props, state/hooks, API routes, Mongoose schemas, or CSS tokens, **update the "Repository File Index & Content Summary" section in `AGENTS.md`** (and add a brief note on new patterns/decisions if relevant). Future agents rely on this index so they do not have to re-read unchanged files.

---

## Commands (run inside `client/`)

- `npm install` — install dependencies.
- `npm run dev` — Vite dev server at `http://localhost:5173` (HMR).
- `npm run lint` — ESLint flat config (`eslint.config.js`); enforces `react-hooks` and `react-refresh` rules; `dist/` is globally ignored.
- `npm run build` — production build into `dist/` (git-ignored, never hand-edit).
- `npm run preview` — serve the built `dist/`.

There is **no test runner** in `client/` (no `test` script). Do not claim "tests pass"; run lint and build instead.

## Backend (from `../server/`)

- `node index.js` starts the Express 5 + Mongoose 9 server (CommonJS). Default port **5001** (`PORT` overrides).
- Requires `server/.env` with `MONGO_URI` (git-ignored; without it the DB connection fails and `/ping` returns 503).
- Server has no test script and no dev script.

## Conventions (observed in code)

- Components: PascalCase `.jsx` files in `src/components/`, default-exported named functions (see `src/components/Menu.jsx`).
- Styling: Tailwind utility classes in JSX. Theme colors come from CSS variables defined in `src/index.css` (`--accent`, `--border`, `--code-bg`, ...) and work in light and dark mode — use them via arbitrary values, e.g. `bg-[var(--code-bg)]`.
- Indentation is mixed (2 spaces in `App.jsx`/`main.jsx`, 4 in `Menu.jsx`). Match the file you edit.
- Git: GitLab at `git.cardiff.ac.uk`. Per-feature personal branches (e.g. `BigD-Week1`) target `development`, then `main`. Commit messages are short free-form, mostly lowercase.

## Pitfalls

- **Tailwind is v4**: there is no `tailwind.config.js` `content` array to edit. Wiring is `@import "tailwindcss";` in `src/index.css` plus `@tailwindcss/vite` in `vite.config.js`. The tracked file `src/tailwind.config.js` is **empty and unused** — do not add config to it expecting an effect; use `@theme` in CSS instead.
- No Vite proxy is configured. API calls must use the absolute URL `http://localhost:5001` (the server enables CORS).
- Do not commit `client/dist/` or `server/.env`; both are git-ignored.

---

## UI/UX Design References

Use the following product systems as concrete visual and interaction benchmarks when designing pages, sidebars, data tables, and record workflows:

### 1. Overall Design & Record Management — Attio
Reference: `https://attio.com/help/reference/managing-your-data/records/merge-and-delete-records`
- **Workspace aesthetic**: High-craft, calm data workspace built on crisp `1px solid var(--border)` hairlines, generous whitespace, and restrained surface layering (`var(--bg)` for primary workspace surfaces, `var(--code-bg)` for navigation/secondary panels).
- **Record detail headers & overflow menus**: Place primary record identity on the left and a top-right three-dot overflow menu (`⋮`, `aria-label="Record actions"`) for secondary or destructive actions (`Merge records`, `Delete record`).
- **Side-by-side Merge Records modal**: When combining duplicate records, present `Source` and `Target` columns side by side with a clear `=` resultant preview and an explicit swap-direction toggle button so users see which values take precedence before confirming. Explicitly inform users when a merge is irreversible or archives source records.
- **Safeguarded Delete confirmation**: Gate destructive actions behind an explicit confirmation modal stating permanent impact, listing affected items, and disabling/hiding mutations for read-only roles.

### 2. Sidebar Architecture — Toolfolio
Reference: `https://toolfolio.com/`
- **Persistent vertical rail**: Anchor a fixed/sticky left sidebar at `224px–256px` width (`w-56` to `w-64`, matching `Menu.jsx`) with `shrink-0 border-r border-[var(--border)] bg-[var(--code-bg)]`.
- **3-zone vertical hierarchy**:
  1. **Brand / workspace header** at the top to anchor context.
  2. **Grouped navigation sections** with concise category labels, pairing minimalist 16–18px vector icons with text labels and distinct active pill states (`bg-[var(--accent-bg)] text-[var(--accent)]`).
  3. **Pinned utility footer** (`mt-auto`) for secondary workspace/project metadata, settings, or account actions.
- **Responsive collapse**: Below `1024px` (`lg`), collapse the persistent sidebar into a toggleable slide-over drawer triggered by an accessible hamburger button.

### 3. Dense Data Views, Scoped Filtering & Badges — GitLab (Pajamas Design System)
- **Structured lists & tables**: Use sticky column headers, crisp row dividers (`var(--border)`), breadcrumb navigation trails for nested views, and `tabular-nums` for counts, IDs, timestamps, and metrics.
- **Scoped search & filter bars**: Place filter/token controls cleanly above data tables/lists with clear active filter chips and a one-click reset control.
- **Semantic status badges**: Pair concise text labels with an icon or shape indicator (never color alone) to represent states cleanly in both light and dark modes.

### 4. Workflows, Detail Drawers & Inline Editing — Jira (Atlassian Design System)
- **Split-pane / slide-over drawers**: Allow inspecting and updating record details in a right-hand drawer or modal without losing list/board scroll context.
- **Status lozenges & transitions**: Display lifecycle stages with consistent, scannable status lozenges and clear state transition controls.
- **Inline field editing**: Support click-to-edit / focus-to-edit attributes with explicit keyboard save (`Enter`) and cancel (`Escape`) feedback.
- **Non-drag alternatives**: Any kanban/list reordering or status movement must also be operable via single-pointer menus or keyboard buttons (never drag-only).

### 5. Colour Palette & Accent System — MongoDB Atlas
Reference: `https://www.mongodb.com/products/platform/atlas-database`
- **Brand & semantic palette**: Pair crisp neutral workspace surfaces with MongoDB Atlas / LeafyGreen accent greens (`#00684a` Forest Green on light surfaces, `#00ed64` Spring Green on dark surfaces, `#001e2b` Deep Navy for light-mode headings).
- **White (Light) Theme (`:root`, default)**:
  - `--bg: #ffffff` (primary canvas), `--code-bg: #f9fbfa` (sidebar, footer, cards, code), `--border: #e8edeb` (hairlines), `--border-strong: #5c6c75` (control borders, `5.41:1` on `#ffffff`).
  - `--text-h: #001e2b` (Deep Navy headings, `17.58:1`), `--text: #3d4f58` (body copy, `8.71:1`).
  - `--accent: #00684a` (Forest Green links, active nav states, focus rings — `6.82:1` on `#ffffff`, `6.19:1` on `--accent-bg`), `--accent-bright: #00ed64`, `--accent-bg: rgba(0, 104, 74, 0.1)`, `--accent-border: #00684a`.
- **Dark Theme (`@media (prefers-color-scheme: dark)`)**:
  - `--bg: #0f0f10` (primary canvas), `--code-bg: #080808` (sidebar, footer, cards, code), `--border: #2e2e2e` (hairlines), `--border-strong: #636366` (control borders, `3.16:1` on `#0f0f10`).
  - `--text-h: #ffffff` (`19.16:1`), `--text: #b3b3b3` (`8.89:1`).
  - `--accent: #00ed64` (Spring Green links, active nav states, focus rings — `12.85:1` on `#0f0f10`, `8.00:1` on `--accent-bg`), `--accent-bright: #00ed64`, `--accent-bg: rgba(0, 237, 100, 0.12)`, `--accent-border: #00a35c` (`6.48:1`).
- **Accessibility rule**: Never use `--accent-bright` (`#00ed64`) directly as text on white/light backgrounds (fails contrast); reserve `#00684a` for light-mode text/borders and `#00ed64` for dark-mode accents or dark-text-on-green badges.

### 6. Authentication & Recent Logins — Dribbble (Masud Rana, "Sign in : Sign up") & Split Welcome Panel
Reference: `https://dribbble.com/shots/17808725-Sign-in-Sign-up`
- **Desktop two-column full-width split (`w-full`, `lg:grid-cols-2`)**: pairs a full-width left-hand welcome & workspace overview `<aside>` panel (top-left brand identity, vertically centred two-line Kanban headline + 3 icon feature highlights, bottom project caption on `var(--code-bg)`) with an equal-width right-hand sign-in `<section>`.
- **Login-as-funnel order (right column)**: greet returning users (`Welcome back` + tagline), surface a compact `Recent logins` grid of minimalistic horizontal cards backed by `GET /api/auth/recent` (small initials avatar, user name, relative last-login label) plus a dashed `Add account` (`#signup`) card, and place manual email/password entry below a hairline `or` divider inside a dedicated sign-in card.
- **Card composition**: slim right column (`max-w-md sm:max-w-lg` centered within the right half) with brand identity top-left and a small floating utility square top-right (theme toggle); compact selectable recent-login buttons above the form card that prefill the email field and focus the password input; stacked email/password fields with primary (filled) and secondary (outline) buttons within the form card; and a muted fine-print reassurance line at the bottom.
- **CM6311 adaptations**: swap the reference coral (`#ff5d5d`) CTA/labels for the `--accent` / `--code-bg` token pair (contrast rule above); keep headings hierarchically clean (`<h2>` in `<aside>` so `Welcome back` remains the single `<h1>`); use native `<button type="button">` / `<a href="#signup">` targets in `Recent logins`; the `#login` route drops the sidebar/header/footer chrome (see [Shell & Footer](#shell--footer-appjsx-headerjsx-footerjsx)).

---

## WCAG 2.2 Compliance (Level AA Target)

All client UI components and pages must conform to **WCAG 2.2 Level AA**:

- **Color & Contrast (`1.4.3`, `1.4.11`)**:
  - Maintain `≥ 4.5:1` contrast for normal text and `≥ 3:1` for large text (`≥ 18pt` or `14pt bold`), UI icons, borders, and active/selected states across **both** light and dark themes (`:root` and `@media (prefers-color-scheme: dark)`).
  - Never use color alone to convey status, errors, or active state; pair color with text, icons, underlines, or borders.
- **Keyboard Navigation & Focus (`2.1.1`, `2.4.7`, `2.4.11`, `2.4.13`)**:
  - Use native semantic interactive elements (`<button type="button">`, `<a href>`, `<input>`, `<select>`); avoid clickable `<div>`/`<span>` elements.
  - Ensure 100% keyboard operability (`Tab` / `Shift+Tab`, `Enter`, `Space`, `Escape` to close modals/menus/drawers, arrow keys inside composite menus).
  - **Focus Appearance (`2.4.13`)**: Never suppress outlines (`outline: none`) without an explicit high-visibility replacement. Standardize on `:focus-visible` (`outline: 2px solid var(--accent); outline-offset: 2px;` or Tailwind `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]`).
  - **Focus Not Obscured (`2.4.11`)**: Sticky headers, fixed sidebars, and floating bars must never cover a focused element (use `scroll-margin` or proper flex layout containers).
  - **Modals & Drawers**: Trap keyboard focus inside open dialogs/drawers, support `Escape` to close, and restore focus to the triggering element on close.
- **Pointer & Target Size (`2.5.7`, `2.5.8`)**:
  - **Target Size Minimum (`2.5.8`)**: All clickable controls (buttons, icon triggers, checkboxes, nav links) must be at least `24×24px` (prefer `≥ 36px` height, e.g. `py-2`, for sidebar and toolbar actions) or provide sufficient spacing around smaller inline targets.
  - **Dragging Movements (`2.5.7`)**: Any action using drag-and-drop must offer an equivalent single-pointer click/button/menu alternative.
- **Semantics, Landmarks & ARIA (`1.3.1`, `2.4.1`, `3.2.6`, `4.1.2`)**:
  - Structure pages with proper HTML5 landmarks (`<aside>`, `<nav aria-label="...">`, `<main>`, `<header>`) and a single logical heading hierarchy (`<h1>` → `<h2>` → `<h3>`).
  - Apply `aria-current="page"` to the active navigation item.
  - Provide descriptive `aria-label` attributes on all icon-only buttons (e.g. `⋮` menu, close `×`, mobile menu toggle) and `aria-expanded` / `aria-controls` on toggles/dropdowns.
  - Associate every form input with a visible `<label htmlFor="...">` and link validation errors using `aria-invalid="true"` and `aria-describedby`.
  - Announce async updates, toast notifications, and errors with `role="status"` (`aria-live="polite"`) or `role="alert"`.
- **Forms & Authentication (`3.3.7`, `3.3.8`)**:
  - **Redundant Entry (`3.3.7`)**: Do not force users to re-enter previously provided information within the same session/flow.
  - **Accessible Authentication (`3.3.8`)**: Never block paste (`onPaste`) or browser autofill/password managers on login or verification inputs, and avoid cognitive-function puzzles.

---

## Recommended Design Patterns

### Client (`client/src/`)
Follow a clean, modular feature-and-UI separation (JavaScript + JSX only):

- **Recommended directory structure** (create folders incrementally as features grow):
  - `src/components/layout/` — App shell, collapsible persistent sidebar (`Menu.jsx`, sole navigation — no top navbar), and minimal utility footer (`Footer.jsx`).
  - `src/components/ui/` — Reusable, WCAG-compliant primitives (`Button.jsx`, `Modal.jsx`, `Drawer.jsx`, `DropdownMenu.jsx`, `Badge.jsx`, `DataTable.jsx`).
  - `src/features/<domain>/` — Domain-specific views, forms, and workflows (e.g., record list, record detail, merge/delete dialogs).
  - `src/hooks/` — Custom hooks (`useFetch.js`, `useFocusTrap.js`, domain state hooks) separating stateful/API logic from pure JSX presentation.
  - `src/services/` — Centralized API client (`api.js`) targeting `http://localhost:5001` (or `import.meta.env.VITE_API_URL || "http://localhost:5001"`), handling JSON parsing, abort signals, and structured error extraction.
- **React & State Patterns**:
  - **Container / Presentational split**: Keep presentational components pure and prop-driven; move `fetch` calls and complex mutations into `services/` + `hooks/`.
  - **Explicit async state machine**: Model requests with explicit status (`idle | loading | success | error`) and clean up in-flight requests with `AbortController` in `useEffect`.
  - **Composition over prop-drilling**: Use `children` and slot props for layouts, modals, and drawers before introducing React Context; introduce Context only for truly cross-cutting state (e.g., active navigation/view, auth session, toast queue).
  - **Design tokens first**: Consume CSS custom properties from `src/index.css` via Tailwind v4 arbitrary values (`bg-[var(--bg)]`, `border-[var(--border)]`, `text-[var(--text-h)]`) instead of hardcoding hex colors.

### Backend (`server/`)
Follow a layered MVC/Service architecture in CommonJS (`require`/`module.exports`):

- **Recommended directory structure** (adopt as routes and models expand beyond `index.js`):
  - `server/config/db.js` — Isolated MongoDB/Mongoose connection helper and connection state guards.
  - `server/models/` — Mongoose 9 schemas (`timestamps: true`, field-level validation, indexes, lean/virtual conventions).
  - `server/services/` — Pure business logic and multi-step database operations (e.g., transactional/atomic record merge & cascading cleanup, duplicate checks).
  - `server/controllers/` — Thin Express 5 route handlers that parse validated input, call services, and format responses.
  - `server/routes/` — Express `Router` modules mounted under `/api/<resource>` in `index.js`.
  - `server/middleware/` — Database readiness guard (returning `503` if `mongoose.connection.readyState !== 1`), request validation, and centralized 4-arg Express error handler `(err, req, res, next)`.
- **API Response & Error Patterns**:
  - **Consistent JSON envelope**: Return `{ ok: true, data, meta }` on success and `{ ok: false, error, details }` on failure (matching the existing `{ ok, ... }` pattern in `/ping`).
  - **Express 5 async error handling**: Express 5 automatically forwards rejected promises from `async` route handlers to the error middleware — throw/pass typed status errors rather than duplicating `try/catch` boilerplate in every controller.
  - **Input validation & sanitization**: Validate `req.params.id` (`mongoose.isValidObjectId`) and whitelist allowed `req.body` fields before passing data to Mongoose queries or updates.

---

## Repository File Index & Content Summary

> **Agent rule**: Keep this section synchronized whenever files are added, deleted, or meaningfully modified.

### Root
- `package.json` — Root convenience manifest (private, no deps). Script `dev` runs `sh dev.sh`.
- `dev.sh` — Executable POSIX shell script: starts Express API (`node index.js`, port 5001) and Vite client (`npm run dev`, port 5173) together; `Ctrl-C` (or `kill 0` trap) stops both. Run from repo root: `./dev.sh` or `npm run dev`.
- `AGENTS.md` — Project instructions, Claude Code / AI agent protocol, commands, conventions, UI/UX design references (Attio, Toolfolio, GitLab, Jira), WCAG 2.2 AA rules, recommended client/backend patterns, and this file index.
- `README.md` — Default GitLab project template README referencing `https://git.cardiff.ac.uk/c23120649/cm6311-group-10.git`.

### Client (`client/`)
- `client/package.json` — ESM (`"type": "module"`). Scripts: `dev` (`vite`), `build` (`vite build`), `lint` (`eslint .`), `preview` (`vite preview`). Deps: `react@^19.3.1`, `react-dom@^19.3.1`, `tailwindcss@^4.3.5`, `@tailwindcss/vite@^4.3.5`. DevDeps: `vite@^8.3.6`, `eslint@^10.14.0`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `@vitejs/plugin-react`, `@types/react`, `@types/react-dom`, `globals`.
- `client/vite.config.js` — Exports Vite config with `react()` and `tailwindcss()` plugins; no proxy configured.
- `client/eslint.config.js` — ESLint flat config ignoring `dist/`, extending `js.configs.recommended`, `reactHooks.configs.flat.recommended`, and `reactRefresh.configs.vite` for `**/*.{js,jsx}` (`globals.browser`, JSX enabled).
- `client/index.html` — HTML5 shell (`lang="en"`, title `KARDEX`, `favicon.png`, `#root` mount point, loads `/src/main.jsx`).
- `client/README.md` — Default Vite + React template README.
- `client/public/favicon.png`, `client/public/favicon.svg`, `client/public/icons.svg` — Static favicon/SVG assets served from `/`.
- `client/src/assets/kardex-logo.png`, `hero.png`, `react.svg`, `vite.svg` — KARDEX logo and starter image/icon assets.
- `client/src/main.jsx` — Entry point; renders `<StrictMode><App /></StrictMode>` into `#root` and imports `./index.css`.
- `client/src/App.jsx` — Default export `App()`. Hash-routed shell connecting all workspace pages (`home` → `Home`, `login` → `Login`, `signup` → `Signup`, `oauth` → `OAuthCallback`, `forgot` → `ForgotPassword`, `resetpassword` → `ResetPassword`, `projects` → `Projects`, `archived` → `Archived`, `kanban` → `KanbanDemo`, `members` → `Members`, `invitations` → `Invitations`, `activity` → `Activity`, `tasksitems` → `TasksItems`, `tasksdone` → `TasksDone`, `tasksdue` → `TasksDue`, `preferences` → `Preferences`). Consumes `usePreferences()` to honor `defaultLandingPage` when the URL hash is empty and to handle global keyboard shortcuts (`1`, `2`, `3`, `P`, `N`) when `allowShortcuts` is enabled. Renders `<Menu />` + content column (`<Header page={page} />` + `<main>`) + `<Footer />`, except when `page` is in `chromePages` (`chromeHidden`), which renders a bare centred `<main>`; `resolvePageKey` strips `?token=***` / `?code=***` from the hash before page matching and `selfPaddedPages` avoids double padding on self-padded pages.
- `client/src/components/Footer.jsx` — Default export `Footer()`. Minimal utility footer pinned at the shell bottom (`shrink-0 border-t border-[var(--border)] bg-[var(--code-bg)]`). Left: `© 2026 CM6311 — Group 10`. Right: external `Repository` link to the GitLab repo (`target="_blank" rel="noreferrer"`) and `Top` scroll-to-top `<button>`. No duplicate navigation links (navigation lives solely in `Menu.jsx`). WCAG: 13px `var(--text)` token, `min-h-9` targets, `focus-visible` accent outlines, `aria-hidden="true"` icons. Stacks vertically below `md`.
- `client/src/components/Header.jsx` — Default export `Header({ page, currentUserRole })`. Sticky context, workspace-search, and account menu bar (`sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--bg)]`). Module-level `pageMeta` (`home`, `login`, `projects`, `archived`, `kanban`, `members`, `memberprofile`, `invitations`, `activity`, `tasksitems`, `tasksdone`, `tasksdue`, `preferences`) and dynamic `searchableItems` fetch projects from `GET /api/projects` (and record project visits via `recordProjectVisit`); detects `.member-profile-page` and queries `/api/projects/:id/members` with `authHeaders()` for role-aware `Members` blurb. Left: breadcrumb + blurb. Right: `<form role="search">` (`⌘K`/`Ctrl+K` gated by `prefs.allowShortcuts`), `Today` date, and the circular user profile picture button opening the account dropdown (`name`, `@handle`, inline `Set status`, inline `Edit profile`, `Preferences` → `#preferences`, and `Sign out` → `#login`).
- `client/src/components/Menu.jsx` — Default export `Menu()`. Two-mode collapsible KARDEX sidebar (`w-64` ↔ `w-14` icon rail) wired to all hash routes (`#home`, `#projects`, `#kanban`, `#tasksitems`, `#tasksdone`, `#members`, `#invitations`, `#activity`, `#tasksdue`, `#preferences`), synchronized via `hashchange`, `usePreferences()`, and `auth` session checks (`fetchMe`). Dynamically loads database projects from `GET /api/projects`, sorts them by recent visit (`lastVisitedAt` + `localStorage` visit map), and limits the sidebar list to at most 5 projects (`MAX_SIDEBAR_PROJECTS`); selecting a project calls `recordProjectVisit(project.id, project.name)` and opens `#kanban`.
- `client/src/components/TaskWorkspace.jsx` — Default export `TaskWorkspace(...)`. Shared GitLab Work Items workspace used by `TasksItems`, `TasksDone`, and `TasksDue`. Syncs projects and tasks with MongoDB (`GET /api/tasks`, `POST /api/tasks`, `PATCH /api/tasks/:taskId`, `GET /api/projects`) and persists locally-created task status/edits in `localStorage` (`cm6311_workspace_tasks_v2`, bumped from `v1` to drop everyone's old cached hardcoded demo tasks) so closed tasks stay closed across tabs and reloads. `buildInitialTasks()` now returns `[]` (no more hardcoded "Daniil Osadcenco"/"Project A" demo data); `projectOptions` is sourced only from real `GET /api/projects` data (no `DEFAULT_PROJECTS` fallback), and the create-work-item button/empty-state CTA shows "Create a project to get started" linking to `#projects` when the account has no real projects yet. Consumes `usePreferences()` to adapt container width (`max-w-6xl` vs `max-w-full`). `mapDbTask()` also carries a `hasContext` flag (non-empty `context` field on the DB task) rendered as an `AIContextBadge` ("AI context" / "No AI context" pill, purple when logged) next to `DueBadge`/`PriorityBadge` on every real (`isDbTask`) row — this is what `AIContextPanel`'s "View all" link (now `#tasksitems?mine=1`, previously unfiltered `#tasksitems`) sends people to, so the task list doubles as an AI-context coverage view.
- `client/src/components/Breadcrumb.jsx`, `ConfirmNameDialog.jsx`, `CreateProjectDialog.jsx` — Shared breadcrumb trail, type-to-confirm destructive action dialog, and project creation modal (name, description, initial invite emails) used by `Projects`, `Archived`, and `ProjectBoard`.
- `client/src/components/ProjectPopup.jsx` — Native `<dialog>` (`useKanbanDialog`) project overview modal inside `Projects.jsx` with member/invite list, task stats, invite form, delete rule, `Enter` button, and links to `#kanban`, `#members`, `#archived`, `#tasksitems`, and `#tasksdone`.
- `client/src/components/members/*` — Project member UI components (`MembersTable.jsx`, `InviteMemberModal.jsx`, `MemberRoleBadge.jsx`) supporting all workspace member roles and accessible table/modal actions.
- `client/src/components/dashboard/*` — Dashboard components (`MainContent.jsx`, `WelcomeStrip.jsx`, `InvitationsBar.jsx`, `StatCardsRow.jsx`, `StatCard.jsx`, `ForYouSection.jsx`, `TaskRow.jsx`, `AIContextPanel.jsx`, `ProjectProgressCard.jsx`, `UpcomingCard.jsx`, `RecentActivity.jsx`, `dashboardColors.js`, `dashboardIcons.jsx`) wired to `#kanban`, `#projects`, `#invitations`, `#activity`, `#tasksitems`, and `#tasksdue`; `ProjectProgressCard` (records project visits) and `StatCardsRow` dynamically fetch live project and task counts from `/api/projects` and `/api/tasks`. `StatCardsRow`'s "My tasks", "Due this week", and "Overdue" cards are all wired to `GET /api/dashboard/my-tasks` (`fetchMyTaskStats()`, kept independent of `loadStats`/`liveStats`, which still backs "Active projects") so their values/subtitles reflect tasks actually assigned to the signed-in user, not every task across every project the account is a member of; `my-tasks` already returns `dueThisWeek`/`overdue` splits, so no new endpoint was needed for the latter two. Hrefs: `#tasksitems?mine=1` ("My tasks"), `#tasksdue?mine=1&due=soon` ("Due this week"), `#tasksdue?mine=1&due=overdue` ("Overdue") — the `due` param picks which single Due-token bucket `TasksDue.jsx` pre-applies, so the two cards open scoped to just their own bucket instead of both combined. `MainContent` greets the signed-in user via `getSessionIdentity()` and supports dismissing the inline `InvitationsBar` pill. `ForYouSection`'s "Assigned to me" tab is real data: `GET /api/tasks` filtered client-side to `assigneeUserId === <signed-in email>` and `status !== 'done'`, sorted so overdue/due-within-7-days tasks surface first (capped at 4 rows), with loading/error/empty states, every state/tab rendering the same fixed number of row-height slots so the card never resizes. "Recently viewed" is also real now, backed by `utils/recentViews.js`'s localStorage visit log (see that file's bullet below) rather than hardcoded rows; "Mentions" is still hardcoded (no comments/mentions model yet). Each tab has its own empty-state message (`EMPTY_TAB_MESSAGE`) instead of one generic line, since "Recently viewed" can genuinely be empty for a user who hasn't opened anything yet. `AIContextPanel` is likewise wired to `GET /api/tasks` (same scope: `assigneeUserId === <signed-in email>`, `status !== 'done'`) — `activeTaskCount`/`totalTaskCount` come from how many of those have a non-empty `context` field logged (the task modal's real, already-working per-task AI-prompt field — see `TaskModal.jsx`), and "Most recent" lists the 2 with the newest `contextUpdatedAt`; has its own loading/error/empty states. Real task rows in both widgets (ForYouSection's "Assigned to me" and "Recently viewed", AIContextPanel's "Most recent") link straight to that task on the Kanban board rather than a generic page — `utils/taskLinks.js`'s `openTaskOnBoard(task)` calls `recordProjectVisit()` (selects the task's project, with `{ logView: false }` so this incidental selection isn't itself logged as a "viewed this project" entry) and sets a `kanban_pending_open_task` sessionStorage flag (same pattern as the existing `kanban_pending_new_task` "press N" flag) before navigating to `#kanban`; `KanbanPage.jsx` reads and clears that flag once its board loads and auto-opens that task's edit modal, logging the view via `recordView()` at that point (and likewise whenever an existing task is opened by clicking it directly on the board). `TaskRow.jsx` takes optional `taskId`/`projectId` props to opt into this (absent on the still-hardcoded "Mentions" rows, which keep linking to `#tasksitems`).
- `client/src/components/kanban/*` — Kanban board components (`KanbanBoard.jsx`, `TaskCard.jsx`, `TaskFilters.jsx`, `TaskModal.jsx`, `DeliverablesBoard.jsx`, `kanban.css`). `KanbanBoard` and `TaskCard` support optional `showWipLimits` and `showDeadlineBadges` preferences (`true` by default); `kanban.css` honors `data-layout-width` (`fixed` vs `fluid`).
- `client/src/utils/recentProjects.js` — Recent project visit tracker (`MAX_SIDEBAR_PROJECTS = 5`, `PROJECT_VISITS_KEY`, `getProjectVisitMap()`, `recordProjectVisit(id, name, { logView = true })` syncing `localStorage` + `POST /api/projects/:id/visit` — `logView: false` skips also logging a "Recently viewed" project-view entry, used by `taskLinks.js` when the project selection is only incidental to opening one of its tasks — and `sortAndLimitRecentProjects()`).
- `client/src/utils/recentViews.js` — Shared "recently viewed" log backing `ForYouSection`'s "Recently viewed" tab: `recordView({ type: 'task'|'project', id, title, subtitle, projectId })` writes to a capped, de-duplicated (by `type`+`id`) localStorage list, newest first, and dispatches `recentviewschange`; `getRecentViews(limit)` reads it back. Called by `recordProjectVisit()` (project views) and by `KanbanPage.jsx` (task views, whenever an existing task's edit modal opens).
- `client/src/utils/preferences.js` — Centralized `localStorage` preferences (`g10.preferences`) and user profile (`g10.profile`) store with DOM attribute sync (`data-theme`, `data-contrast`, `data-layout-width`, `data-card-density`, `data-reduce-motion`), `usePreferences()`, and `useUserProfile()` React hooks. `getSessionIdentity()` reads the auth session (`getSession()` from `api/auth.js`) and `getUserProfile()` bases profile name/handle on the signed-in user (saved personal edits still override), so the header/menu/dashboard never show a different person than the signed-in account.
- `client/src/utils/platform.js` — Shared platform detection (`isMac`, `shortcutLabel`, `shortcutAria`).
- `client/src/utils/taskLinks.js` — `openTaskOnBoard(task)`: navigates to `#kanban` with a specific task's project selected (via `recordProjectVisit()`) and its edit modal set to auto-open once that project's board loads (a `kanban_pending_open_task` sessionStorage flag, read and cleared by `KanbanPage.jsx`). Used by dashboard widgets that list individual tasks.
- `client/src/utils/formatDate.js`, `client/src/utils/projectView.js`, `client/src/utils/projectView.test.js` — Date formatting helpers and project list sort/active-filter utilities with Node unit tests (`node --test client/src/utils/projectView.test.js`).
- `client/src/pages/Home.jsx`, `client/src/pages/Invitations.jsx`, `client/src/pages/Activity.jsx` — Dashboard home wrapper (`#home`), received project invitations page with preview modal (`#invitations`), and workspace activity feed (`#activity`). `Invitations.jsx` now fetches real data on both tabs: "Received" from `GET /api/dashboard/my-invitations` (accept/decline via `POST /api/dashboard/my-invitations/:projectId/accept|decline`), "Sent" from `GET /api/dashboard/my-sent-invitations` (every pending invite across every project the signed-in user owns, cancellable via the same `DELETE /api/projects/:projectId/members/invites/:email` the Members page's pending-invites table uses) — both via `client/src/api/dashboard.js`. Loading/error/empty states cover each tab independently. `Activity.jsx`'s `ACTIVITY_FEED` still starts as `[]` (no backend endpoint yet — see its in-file comment); its "No activity yet" empty state handles the zero-length case.
- `client/src/pages/Preferences.jsx` — Default export `Preferences()` (`#preferences`). Settings page with Accessibility & Contrast Themes (`Light`/`Dark`/`Match system`, `Standard`, `High Contrast`, `Colorblind-Safe Kanban`, `Reduce motion`), Behaviour & Keyboard Shortcuts (`Allow keyboard shortcuts`, shortcut reference table, `Confirm before deleting tasks`, `Default landing page`), and Layout Width & Kanban Board Display (`Fixed` vs `Fluid`, `Comfortable` vs `Compact` card density, deliverables banner, column count/WIP badges, and card deadline highlight toggles).
- `client/src/pages/Projects.jsx`, `client/src/pages/Archived.jsx`, `client/src/pages/ProjectBoard.jsx`, `client/src/pages/Projects.css` — Projects list, create, manage, reorder, archive/restore, sort/filter (`#projects`, `#archived`), and inline project Kanban view (`ProjectBoard`), syncing active project visits and dispatching `projectschange`.
- `client/src/pages/KanbanDemo.jsx` & `client/src/pages/KanbanPage.jsx` — Kanban board route (`#kanban`) loading database projects from `GET /api/projects` (falling back to `demoProject()` only when none exist), recording visits on project change, rendering a project selector dropdown in the board header, dispatching `taskschange` on mutations, and honoring `usePreferences()`.
- `client/src/pages/Members.jsx`, `client/src/pages/MemberProfile.jsx`, `client/src/styles/Members.css`, `client/src/styles/MemberProfile.css` — Project members management and member profile views (`#members`) wired to `/api/projects` and `/api/projects/:projectId/members` (invite, role changes, removal, and member task profiles with Kanban status filters) using `authHeaders()` and dynamic active-project sync. Members.jsx also loads and shows real pending invites from `GET /invites` (a "Pending invites" table below the members table, reusing the `.members-table-section` style) — replaces the old `invitedEmails` local-only state, which forgot every invite on reload; owners can cancel a pending invite (`DELETE /invites/:email`).
- `client/src/pages/TasksItems.jsx`, `client/src/pages/TasksDone.jsx`, `client/src/pages/TasksDue.jsx` — Task pages rendering `<TaskWorkspace />` for `#tasksitems` ("My tasks"), `#tasksdone`, and `#tasksdue`. `TasksItems.jsx` and `TasksDue.jsx` both read hash query params (safe past `App.jsx`'s `resolvePageKey`, which only strips them for page matching) and, when `mine=1` is present and a session email is available (`getSession()` from `api/auth.js`), AND an `Assignee` `defaultTokens` filter for that email onto whatever else is pre-applied. `TasksDue.jsx` also reads `due` (`soon` → the "Due this week" `Due`-token value, `overdue` → "Overdue", anything else/missing → the original "Due & overdue" combined value used by the sidebar's plain `#tasksdue` link).
- `client/src/api/auth.js` — Client auth API helper for `/api/auth/*` (register, login, `fetchRecentUsers`, `fetchMe`, logout, **`forgotPassword(email)`, `resetPassword(token, password)`**, **`oauthStartUrl(provider, from)`, `fetchOAuthProviders()`, `exchangeOAuthCode(code)`** with StrictMode deduplication), JWT session storage under `g10.session` (localStorage when "Remember for 30 days", otherwise sessionStorage), `getSession()`, `clearSession()`, and `authHeaders()` (`Authorization: Bearer ***`) used across `Projects`, `Members`, `TaskWorkspace`, `Header`, and `Menu`.
- `client/src/api/projects.js`, `client/src/api/membersApi.js`, `client/src/api/dashboard.js` — API helpers for `/api/projects/*`, `/api/projects/:projectId/members/*`, and `/api/dashboard/*` (`fetchMyTaskStats`, `fetchMyInvitations`, `acceptInvitation`, `declineInvitation`, `fetchMySentInvitations`, `cancelSentInvitation`) on port `5001` with `authHeaders()`.
- `client/src/pages/Login.jsx` & `client/src/pages/Signup.jsx` — Split sign-in and sign-up screens (`#login`, `#signup`, chrome-free in `App.jsx`) with KARDEX branding. `Login.jsx` uses a full-width two-column layout (`lg:grid-cols-2`) and minimalistic `Recent logins` cards fetched live from `GET /api/auth/recent` (`fetchRecentUsers`), prefilling the email input and focusing password on click, alongside an `Add account` link to `#signup`; the 'Forgot password?' control is a real link to `#forgot`. Both pages talk to `/api/auth/*`, fetch OAuth metadata (`GET /api/auth/providers`), surface `?oauthError=...` redirects, and route **Cardiff GitLab (`git.cardiff.ac.uk`)** and **GitHub** buttons to `/api/auth/gitlab` and `/api/auth/github`.
- `client/src/pages/OAuthCallback.jsx` — Chrome-free callback route (`#oauth?code=...`) that redeems the single-use exchange code via `exchangeOAuthCode()`, saves the JWT session, and redirects to `#home` (or renders a `role="alert"` error with a link back to `#login`).
- `client/src/pages/ForgotPassword.jsx` — Centered chrome-free card (`#forgot`); email form submits to `forgotPassword()` and renders an on-screen single-use reset link with a copyable token (no email transport); unknown email shows the same generic "sent" message to prevent enumeration.
- `client/src/pages/ResetPassword.jsx` — Reads the one-time token from the `#resetpassword?token=***` hash query or a manual paste field; new password + confirm with show/hide toggle, validates against Signup rules, calls `resetPassword()` which on success auto-signs-in (stores session like login) and redirects to `#home`.
- `client/src/index.css` — Tailwind v4 entry plus MongoDB Atlas light/dark tokens, `--ai-ctx-*` AI Context panel tokens, High Contrast (`data-contrast="high-contrast"`), Colorblind-Safe Kanban (`data-contrast="colorblind-safe"` including `--kanban-green`/`--kanban-yellow`/`--kanban-red`), Reduce Motion (`data-reduce-motion="true"`), Fluid Layout Width (`data-layout-width="fluid"`), and Compact Card Density (`data-card-density="compact"`) rules.
- `client/src/App.css` — Component/starter CSS rules for `.counter` and legacy starter classes.

#### Kanban client

- `client/src/pages/KanbanDemo.jsx` — Entry point for `#kanban`. Supplies a demo project and members to `KanbanPage`, which loads board data from the API.
- `client/src/pages/KanbanPage.jsx` — Default export `KanbanPage({ projectId, projectName, members })`. Coordinates board loading, task and deliverable mutations, filters, and task dialogs. After each board load, checks sessionStorage for a `kanban_pending_open_task` flag (set by `utils/taskLinks.js`'s `openTaskOnBoard()`) and, if the matching task is in this project's board, opens its edit modal automatically — same mechanism as the pre-existing `kanban_pending_new_task` "press N" flag, checked after it. Both this auto-open and `edit(task)` (an existing task opened by clicking it directly on the board) call `utils/recentViews.js`'s `recordView()`, logging the task for the dashboard's "Recently viewed" tab.
- `client/src/components/kanban/KanbanBoard.jsx` — Stage columns, task cards, drag-and-drop, and task feedback.
- `client/src/components/kanban/TaskCard.jsx` — Default export `TaskCard` displays task, assignee, and deadline details. Named export `TaskType` renders Feature and Bug icons and labels. Deadline state takes priority over task type for the card stripe.
- `client/src/components/kanban/TaskFilters.jsx` — Controlled search, assignee, type, and overdue filters.
- `client/src/components/kanban/TaskModal.jsx` — Task creation, editing, stage changes, and deletion confirmation.
- `client/src/components/kanban/DeliverablesBoard.jsx` — Deliverable link groups and editing controls. Group indicators use the shared Kanban green in both themes.
- `client/src/components/kanban/kanban.css` — Scoped board and dialog styles. Update status colours here through `--kanban-green`, `--kanban-yellow`, and `--kanban-red`. Each uses `light-dark(light, dark)` and follows the shell's CSS `color-scheme`. “Kanban light green” means the first value of `--kanban-green`, and “Kanban dark green” means the second. Use the same convention for yellow and red. Deadline labels, card stripes, task-type labels and icons, and deliverable indicators consume these variables.
- `client/src/api/tasks.js` — Project-scoped board loading, task CRUD, and deliverable saves.
- `client/src/utils/deadline.js` — Deadline states and display labels based on local calendar dates.
- `client/src/utils/kanban.js` — Board stages, deliverable types, default filters, demo data, and task and link helpers.
- `client/src/utils/taskFilters.js` — Composes the board filters and checks overdue status.
- `client/src/utils/useKanbanDialog.js` — Shared dialog hook for native dialog lifecycle and focus restoration.
- `client/src/utils/kanban.test.js` — Node tests for deadline states, filters, and task Markdown. Run from the repository root with `node --test client/src/utils/kanban.test.js`.

### Server (`server/`)
- `server/package.json` — CommonJS (`"type": "commonjs"`, `"main": "index.js"`). Deps: `cors@^2.8.6`, `dotenv@^18.0.10`, `express@^5.3.0`, `mongoose@^9.12.1`, `bcryptjs`, `jsonwebtoken`.
- `server/models/Project.js` — Mongoose `Project` schema with `name`, `description`, `archived`, `archivedAt`, `order`, `lastVisitedAt`, `members` (including `userId`, `username`, `joinedAt`, `lastActivityAt`, and union role enum), `invites`, `inviteDetails`, and `archive()` / `restore()` / task stats / delete rule methods.
- `server/.env.example` — Environment template listing `MONGO_URI`, `PORT`, `CLIENT_URL`, `SERVER_URL`, `JWT_SECRET`, Cardiff GitLab (`GITLAB_BASE_URL=https://git.cardiff.ac.uk`, `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET`), and GitHub (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`) OAuth credentials.
- `server/models/User.js` — Mongoose `User` schema (`users` collection): unique `email`, optional bcrypt `passwordHash` (required unless `gitlabId`/`githubId` is set; `checkPassword()` returns `false` when absent), sparse unique `gitlabId` and `githubId`, `name`, `createdAt`, `lastLoginAt`; SHA-256-hashed `resetPasswordToken` (`select: false`) and `resetPasswordExpires` (1-hour TTL) with `setResetToken()` instance method and `hashResetToken()` static helper; never returns the hash via `toJSON()`.
- `server/utils/oauth.js` — OAuth 2.0 helper module for Cardiff GitLab (`https://git.cardiff.ac.uk` default) and GitHub: config builder (`getOAuthConfig`), single-use CSRF `state` and exchange code stores, authorize URL and client redirect builders, and `fetchProviderProfile` using Node `fetch`.
- `server/utils/inviteEmails.js` — Invite email parsing, deduplication, and validation helper (`EMAIL_PATTERN`, `cleanInviteEmails`) used on project creation.
- `server/middleware/auth.js` — `signToken`/`verifyToken` (JWT via `JWT_SECRET`, 30-day expiry) and `attachUser(User)` middleware that reads `Authorization: Bearer ***` and sets `req.user`. Must be mounted before every API router.
- `server/routes/authRoutes.js` — Express router for `/api/auth`: `POST /register` (validation, duplicate email → 409), `POST /login` (bcrypt compare, updates `lastLoginAt`), `GET /me` (current user from JWT), `GET /recent` (public list of recently signed-in users via `toPublic()`, filtering smoke-test accounts when real accounts exist), `POST /forgot-password` (unknown email → generic `sent: true`; known user returns on-screen `resetToken`), `POST /reset-password` (validates single-use token + expiry, applies Signup password rules, clears token, returns fresh JWT), `GET /providers` (public OAuth config metadata), `POST /oauth/exchange` (redeems single-use exchange code), `GET /:provider`, and `GET /:provider/callback` (`gitlab` / `github`).
- `server/routes/projectRoutes.js` — Express router for `/api/projects`: lists non-archived (`GET /`) and archived (`GET /archived`) projects **scoped to the acting user's own membership** (`'members.email': userEmail(req)` — a brand-new account sees an empty list until it creates or is invited into a project; uses the `members.email` index already on the schema), creates projects with initial invite validation (`POST /`), reorders (`PATCH /reorder`), updates/archives/restores (`PATCH /:id`), deletes (`DELETE /:id`), records visits (`POST /:id/visit`), saves invites (`POST /:id/invite`), migrates orphaned `demo-project` Kanban tasks/deliverables, and queries `KanbanTask` counts using `String(p._id)`.
- `server/routes/dashboardRoutes.js` — Express router (`createDashboardRouter`) for `/api/dashboard`: `GET /my-tasks` aggregates open, due-this-week, and overdue `KanbanTask` counts for the acting user (`req.user` or demo fallback); `GET /my-invitations` lists projects where the acting user's email is in `Project.invites` (reading the matching `inviteDetails` entry for the offered role and the `owner` member for who invited them), and `POST /my-invitations/:projectId/accept` / `/decline` move the user from `invites`/`inviteDetails` into `members` (accept) or just drop the pending invite (decline). `GET /my-sent-invitations` flattens `inviteDetails` across every project the signed-in user owns (`members.role: 'owner'`) into one list, newest first, for the Invitations page's "Sent" tab.
- `server/routes/memberRoutes.js` — Express router mounted at `/api/projects/:projectId/members` for listing members (`GET /`), owner-only invitations (`POST /invite`), listing pending invites (`GET /invites`, anyone in the project), cancelling a pending invite (`DELETE /invites/:email`, owner-only), role updates (`PATCH /:memberId`), member removal (`DELETE /:memberId`), member profile details (`GET /:memberId`), and assigned Kanban tasks (`GET /:memberId/tasks`). `/invites` and `/invites/:email` are registered before the `:memberId` routes so "invites" is never read as a member id.
- `server/kanban/models.js` — Mongoose schemas and models for project tasks and deliverables.
- `server/kanban/router.js` — Exports `createKanbanRouter`. Handles `GET` and `POST /tasks`, `PATCH` and `DELETE /tasks/:taskId`, `GET /deliverables`, and `PUT /deliverables/:type` under the project mount.
- `server/kanban/validation.js` — Stage and deliverable constants, task field validation, and deliverable link validation.
- `server/kanban/router.test.js`, `server/tests/auth.test.js`, `server/tests/project.test.js`, `server/tests/inviteEmails.test.js`, `server/tests/dashboard.test.js` — Node unit test suites (`node --test ...`).
- `server/seed.js` — Idempotent MongoDB seeder (`node seed.js`) populating `users` (9 accounts; backfills `passwordHash` with `setPassword('password123')` for accounts seeded without one, so `demo@example.com` etc. can always sign in), `projects` (7 projects with staggered `lastVisitedAt`), `tasks` (26 seeded `KanbanTask` items across stages), and `deliverables` (28 `KanbanDeliverable` groups).
- `server/scripts/api_smoke_visibility.py` — API smoke test (`python3 scripts/api_smoke_visibility.py`, needs the server on port 5001): registers a fresh user, asserts that the new account sees every project and its board tasks, and logs in as the seeded demo account (`demo@example.com` / `password123`).
- `server/index.js` — Express 5 + Mongoose 9 entry point. Mounts `attachUser(User)` (before `/api/auth` and every other API router so `req.user` is available), `/api/auth`, `/api/projects` (`projectRoutes`), `/api/projects/:projectId/members` (`memberRoutes`), `/api/projects/:projectId` (`createKanbanRouter`), `/api/dashboard` (`createDashboardRouter`), and `/api/tasks` (`GET`, `POST`, `PATCH /:taskId`, `DELETE /:taskId`), plus `GET /`, `GET /ping`, `GET /pages`, and page routes (`/Login`, `/Projects`, `/Kanban`, `/Members`, `/TasksDone`, `/TasksItems`, `/TasksDue`, `/Preferences` with live snapshot data on task routes). Connects via `mongoose.connect(process.env.MONGO_URI)`.

### Root
- `docs/mongodb-atlas-setup.md` — MongoDB Atlas/Compass setup and troubleshooting guide: required collections and unique email index, `server/.env` keys (`MONGO_URI`, `PORT`, `JWT_SECRET`), seeding, Compass verification, and the auth smoke checklist with fixes for the failures we hit (dead API on port 5001, missing `JWT_SECRET`, `attachUser` mount order, driver 6 `listDatabases` move).