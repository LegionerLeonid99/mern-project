# CM6311 Group 10

Kanban board and project task manager built as a React 19 SPA with Vite and Tailwind CSS v4 (JavaScript only, no TypeScript) in `client/`, paired with an Express 5 + Mongoose 9 API in `server/`.

## Project Overview & Shell Architecture

- **Domain**: Kanban board manager for organizing project tasks across board stages/columns, tracking completed tasks (`TasksDone.jsx`), and viewing scheduled dates (`Calendar`).
- **Navigation (`Menu.jsx` only — no top navbar)**: All primary navigation lives in the collapsible left sidebar (`client/src/components/Menu.jsx`, `w-64` expanded ↔ `w-14` icon-only rail). Do **not** add a top navigation bar (`<header>` navbar) or duplicate navigation links inside `<Footer />`. The one allowed top bar is `<Header />`: a content-column context & workspace-search bar (carries page breadcrumb/blurb, the interactive `⌘K`/`Ctrl+K` workspace search input, and today's date — no primary nav links, brand, or account controls).
  - **Dashboard / Home menu** (`selectedProject === null`): `Home` (`#home`), `Projects` (`#projects`, expandable sub-list of `Project A`, `Project B`), and `Calendar`. Clicking `Projects` opens the Projects page while keeping the Dashboard menu.
  - **Selected Project menu** (`selectedProject !== null`): Clicking a project (`Project A`, `Project B`) switches the sidebar to a project-scoped menu with a `← All Projects` back button, the project title header (`Project A` / `Project B`), and `Home`, `Members`, `Calendar`.
- **Shell & Footer (`App.jsx`, `Header.jsx`, `Footer.jsx`)**: Full-width (`width: 100%`) viewport-fitted column shell (`min-h-svh`) where `<Menu />` and a content column (sticky `<Header />` above `<main>`) share the expanding middle flex row (`min-h-0 flex-1`), and `<Footer />` sits at the bottom as a minimal utility bar (copyright, repository link, and back-to-top button). **Login exception**: when the hash route is `login`, `App.jsx` renders a bare full-viewport centred `<main>` only — no `<Menu />`, `<Header />`, or `<Footer />` — so the sign-in card owns the screen.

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
- **Desktop two-column split (`max-w-5xl`, `lg:grid-cols-[1fr_minmax(0,32rem)]`)**: pairs a left-hand welcome & workspace overview `<aside>` panel (top-left brand identity, vertically centred two-line Kanban headline + 3 icon feature highlights, bottom project caption on `var(--code-bg)`) with the right-hand sign-in `<section>`.
- **Login-as-funnel order (right column)**: greet returning users (`Welcome back` + tagline), surface a `Recent logins` grid of standalone saved-account cards (circular initials avatars, name, e-mail, status line such as `Active now`) plus a dashed `Add account` card, and only then place manual email/password entry below a hairline `or` divider inside a dedicated sign-in card.
- **Card composition**: slim right column (`max-w-md sm:max-w-lg`) with brand identity top-left and a small floating utility square top-right (our version: theme toggle); separate cards for recent logins above the form card; stacked email/password fields with primary (filled) and secondary (outline) buttons centred within the form card; a compact `Sign up / Help` caption below the account cards; a muted fine-print reassurance line at the bottom.
- **CM6311 adaptations**: swap the reference coral (`#ff5d5d`) CTA/labels for the `--accent` / `--code-bg` token pair (contrast rule above); keep headings hierarchically clean (`<h2>` in `<aside>` so `Welcome back` remains the single `<h1>`); render mock recent-login tiles as static `<li>` cells (never `<a>`/`<button>`) until a user store exists; the `#login` route drops the sidebar/header/footer chrome (see [Shell & Footer](#shell--footer-appjsx-headerjsx-footerjsx)).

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
- `client/index.html` — HTML5 shell (`lang="en"`, title `client`, `#root` mount point, loads `/src/main.jsx`).
- `client/README.md` — Default Vite + React template README.
- `client/public/favicon.svg`, `client/public/icons.svg` — Static SVG assets served from `/`.
- `client/src/assets/hero.png`, `react.svg`, `vite.svg` — Default starter image/icon assets.
- `client/src/main.jsx` — Entry point; renders `<StrictMode><App /></StrictMode>` into `#root` and imports `./index.css`.
- `client/src/App.jsx` — Default export `App()`. Local state: `count` (`useState(0)`) and `page` (hash-routed view). Module-level `pages` map (`login`, `projects`, `tasksitems`, `tasksdone`, `tasksdue` → page components, with `kanban` → `KanbanDemo`) resolves `window.location.hash` (`slice(1).toLowerCase()`; unknown/empty hash → `home`); a `hashchange` listener (cleaned up in `useEffect`) updates `page`. Renders column shell `<div className="flex min-h-svh w-full flex-1 flex-col text-left">`: inner row (`flex min-h-0 w-full flex-1`) holds `<Menu />` + a content column (`flex min-w-0 flex-1 flex-col`) stacking `<Header page={page} />` above `<main>` (`min-w-0 flex-1`, `justify-start` when a `<Page />` is active and `justify-center` on the home starter view; renders selected `<Page />` or home greeting + `.counter` button + `nav aria-label="Test pages"` links `#login`/`#projects`/`#tasksitems`/`#tasksdone`/`#tasksdue`); `<Footer />` sits below the row so it fits within the viewport without unnecessary scrolling. No router dependency (hash routing only). **Bare login route**: when `page === 'login'` (`chromeHidden`), the shell short-circuits to a lone centred `<main className="flex min-w-0 flex-1 flex-col items-center justify-center p-4 sm:p-8">` — `Menu`, `Header`, and `Footer` do not render.
- `client/src/components/Footer.jsx` — Default export `Footer()`. Minimal utility footer pinned at the shell bottom (`shrink-0 border-t border-[var(--border)] bg-[var(--code-bg)]`). Left: `© 2026 CM6311 — Group 10`. Right: external `Repository` link to the GitLab repo (`target="_blank" rel="noreferrer"`) and `Top` scroll-to-top `<button>`. No duplicate navigation links (navigation lives solely in `Menu.jsx`). WCAG: 13px `var(--text)` token, `min-h-9` targets, `focus-visible` accent outlines, `aria-hidden="true"` icons. Stacks vertically below `md`.
- `client/src/components/Header.jsx` — Default export `Header({ page })`. Sticky context & workspace-search bar (`sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--bg)]`) stacked above `<main>` in the content column (no primary nav links, brand, or account controls). Module-level `pageMeta` (`home`, `login`, `projects`, `tasksitems`, `tasksdone`, `tasksdue` → `{ crumb, blurb }`; unknown falls back to `home`), `searchableItems` (`Home`, `Projects`, `Project A`, `Project B`, `Tasks Items`, `Tasks Done`, `Tasks Due`), and `isMac` platform detection (`⌘K` / `Meta+K` on Apple platforms vs. `Ctrl+K` / `Control+K` elsewhere, exposed via `<kbd>` and `aria-keyshortcuts`). Left: `nav aria-label="Breadcrumb"` with `<span aria-current="page">` page name, hairline divider, and muted blurb (hidden below `sm`). Right cluster: `<form role="search" aria-label="Workspace search">` with accessible `<label>` (`sr-only`), magnifying-glass icon, platform-aware `⌘K`/`Ctrl+K` shortcut (`Escape` or outside `mousedown` dismisses), clear button, and floating `<div role="region" aria-label="Search results">` link popover (plus `role="status"` empty state; pressing Enter navigates to first match), alongside uppercase `Today` label + `<time datetime="YYYY-MM-DD">` local en-GB date (`tabular-nums`). Local state: `query`, `open`; refs: `inputRef`, `searchWrapRef`.
- `client/src/components/Menu.jsx` — Default export `Menu()`. Two-mode collapsible sidebar (`w-64` ↔ `w-14` icon rail) using 16px stroke SVGs (`iconProps`). Local state: `active`, `collapsed`, `projectsOpen`, `selectedProject`, `projectTab`, and `theme` (`"light" | "dark"`, persisted in `localStorage` and synced to `document.documentElement.dataset.theme`), plus a `hashchange` listener syncing `#home` and `#projects`. Dashboard mode (`selectedProject === null`) renders `Home` (`#home`), `Projects` (`#projects`, expandable sub-list with `Project A` / `Project B`), and `Calendar`. Selecting a project switches to Project mode with `All Projects` back button, project title header, and `Home`, `Members`, `Calendar` items. Includes `G10` (`bg-[var(--accent)]`)/`CM6311` header + collapse toggle, active pill styling (`bg-[var(--accent-bg)] text-[var(--accent)]`), and `mt-auto` footer with theme toggle button and `Log out` link (`href="#login"`, routes to the chrome-free login screen). Workspace search lives in `Header.jsx`.
- `client/src/components/TaskWorkspace.jsx` — Default export `TaskWorkspace({ defaultTab, defaultSort, defaultSortDir, defaultTokens, pageTitle, pageCrumb, pageSubtitle, endpoint })` (4-space indentation). Shared GitLab Work Items workspace used by `TasksItems`, `TasksDone`, and `TasksDue`. Renders: (1) GitLab `Your work / {pageCrumb}` breadcrumb, `<h1>`, and split `Select project to create issue` dropdown + inline new work item form; (2) `Open` / `Closed` / `All` `role="tablist"` tabs with arrow-key navigation, live counts (`tabular-nums`), and `⋮` bulk actions menu; (3) scoped filter bar with recent searches dropdown (`↺ ▾`), removable 3-segment token chips (`Assignee`, `Project`, `Priority`, `Due`), `+ Filter` menu, search input (`key:value` shorthand supported), clear (`⊗`) & search (`🔍`) buttons, and sort selector + ascending/descending toggle; (4) interactive task rows (checkbox toggle, status icon, expandable inline detail row for priority/status edits, due badge, priority lozenge, clickable assignee/project filters) and GitLab circular empty state, plus a `role="status"` `aria-live="polite"` footer citing the Express endpoint. Local seed data (`buildInitialTasks`) anchors dates relative to today (`offsetIsoDate`).
- `client/src/pages/Projects.jsx` — Placeholder page component (default export `Projects()`) for `#projects` (Projects overview being built by Gustas).
- `client/src/pages/TasksItems.jsx`, `client/src/pages/TasksDone.jsx`, `client/src/pages/TasksDue.jsx` — Task pages (default exports `TasksItems()`, `TasksDone()`, `TasksDue()`) rendering `<TaskWorkspace />` configured for `#tasksitems` (`defaultTab="open"`, `defaultSort="created"`, `Assignee = Daniil Osadcenco` token, `GET /TasksItems`), `#tasksdone` (`defaultTab="closed"`, `defaultSort="updated"`, `GET /TasksDone`), and `#tasksdue` (`defaultTab="open"`, `defaultSort="due"` ascending, `Due = Due & overdue` token, `GET /TasksDue`). Note: `TasksItems.jsx` replaces the former empty `TasksProgress.jsx` to match the pre-existing `/TasksItems` stub route.
- `client/src/pages/Login.jsx` — Default export `Login()` (4-space indentation). Two-column split sign-in screen (`max-w-5xl lg:grid-cols-[1fr_minmax(0,32rem)]`). Left column `<aside aria-label="Workspace overview">` (`bg-[var(--code-bg)]`, `rounded-xl`, `border-[var(--border)]`) displays the `G10`/`CM6311` brand link, vertically centred `"Organise every project. / Keep every task flowing."` `<h2>` headline + 3 `welcomeFeatures` Kanban highlights (`Context saved with every task`, `Hand off without losing work`, `Stay ahead of every deadline` with `h-9 w-9` `var(--bg)` icon tiles), and bottom workspace caption. Right column `<section aria-labelledby="login-title">` preserves the slim sign-in flow (`max-w-md sm:max-w-lg`) adapted from Dribbble reference 6 ("Sign in : Sign up", Masud Rana): top bar with `G10`/`CM6311` `<a href="#home">` and theme toggle (same `localStorage.theme` + `document.documentElement.dataset.theme` logic as `Menu.jsx`; this route hides shell chrome in `App.jsx`), compact `Welcome back` `<h1>` greeting, module-level `mockUsers` rendering 3 standalone `Recent logins` cards (`bg-[var(--code-bg)]`, `h-10 w-10` initials avatar, name, `@cardiff.ac.uk` e-mail, last-seen line — static `<li>` cells, never clickable) + dashed `Add account` `<li aria-hidden="true">` card in a `grid-cols-2 sm:grid-cols-4` grid with a `Sign up / Help` caption, an `or sign in with email` divider, slim `bg-[var(--code-bg)]` form card (`login-email`/`login-password`, eye show/hide button, `Remember for 30 days` + `Forgot password?`, `Sign in` / `Create new account`, Google/Facebook/X mock buttons, `role="status"` `aria-live="polite"` box — no database; `GET /Login` stays a stub), and bottom fine print. Local state: `email`, `password`, `showPassword`, `remember`, `status`, `theme`.
- `client/src/index.css` — Imports Tailwind v4 (`@import "tailwindcss";`); defines MongoDB Atlas-inspired white (`:root`, `:root[data-theme="light"]`) and dark (`:root[data-theme="dark"]` and `@media (prefers-color-scheme: dark)` when not `data-theme="light"`) CSS tokens (`color-scheme: light` / `dark`; light: `--bg: #ffffff`, `--code-bg: #f9fbfa`, `--border: #e8edeb`, `--border-strong: #5c6c75`, `--text: #3d4f58`, `--text-h: #001e2b`, `--accent: #00684a`, `--accent-bright: #00ed64`, `--accent-bg`, `--accent-border: #00684a`, `--social-bg`; dark: `--bg: #0f0f10`, `--code-bg: #080808`, `--border: #2e2e2e`, `--border-strong: #636366`, `--text: #b3b3b3`, `--text-h: #ffffff`, `--accent: #00ed64`, `--accent-bright: #00ed64`, `--accent-bg`, `--accent-border: #00a35c`, `--social-bg`); base styles for `body`, `#root` (`width: 100%; min-height: 100svh; display: flex; flex-direction: column;`), `h1`, `h2`, `p`, `code`, `.counter`.
- `client/src/App.css` — Component/starter CSS rules for `.counter` (including `:hover` and `:focus-visible` outline), `.hero`, `#center`, `#next-steps`, `#docs`, `#spacer`, and `.ticks`.
- `client/src/tailwind.config.js` — Empty, unused tracked file (Tailwind v4 uses `@import "tailwindcss";` and `@theme` in CSS).

#### Kanban client

- `client/src/pages/KanbanDemo.jsx` — Entry point for `#kanban`. Supplies a demo project and members to `KanbanPage`, which loads board data from the API.
- `client/src/pages/KanbanPage.jsx` — Default export `KanbanPage({ projectId, projectName, members })`. Coordinates board loading, task and deliverable mutations, filters, and task dialogs.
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
- `server/package.json` — CommonJS (`"type": "commonjs"`, `"main": "index.js"`). Placeholder `"test"` script (`exit 1`). Deps: `cors@^2.8.6`, `dotenv@^18.0.10`, `express@^5.3.0`, `mongoose@^9.12.1`.
- `server/index.js` — Express 5 + Mongoose 9 entry point. Enables `cors()` and `express.json()`, loads `.env`, connects to `process.env.MONGO_URI`, listens on `process.env.PORT || 5001`. Routes:
  - `GET /` — returns plain text `'Server is running'`.
  - `GET /ping` — returns `503` `{ ok: false, error: 'MongoDB not connected' }` if `readyState !== 1`, `200` `{ ok, result }` on admin ping success, or `500` `{ ok: false, error }` on error.
  - `GET /Login`, `GET /TasksDone`, `GET /TasksItems`, `GET /TasksDue` — placeholder page routes generated from a module-level `pageRoutes` array; each returns `{ ok: true, data: { page, component, note }, meta: { route, method } }`.
  - `GET /pages` — lists all page routes (`{ ok: true, data: [{ name, route }], meta: { count } }`) for testing.
  - `/api/projects/:projectId` — mounts the Kanban router with the Mongoose models.
- `server/kanban/models.js` — Mongoose schemas and models for project tasks and deliverables.
- `server/kanban/router.js` — Exports `createKanbanRouter`. Handles `GET` and `POST /tasks`, `PATCH` and `DELETE /tasks/:taskId`, `GET /deliverables`, and `PUT /deliverables/:type` under the project mount.
- `server/kanban/validation.js` — Stage and deliverable constants, task field validation, and deliverable link validation.
- `server/kanban/router.test.js` — Node tests for input validation, HTTP CRUD, project isolation, deliverables, and database errors. Run from the repository root with `node --test server/kanban/router.test.js`.
