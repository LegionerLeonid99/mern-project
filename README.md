# CM6311 Group 10 Project (KARDEX)

A Kanban board for AI-assisted dev teams that keeps each task's prompt, tool, and outcome attached to the work.

## Contents

1. [Quick links](#quick-links)
2. [What the app does](#what-the-app-does)
3. [Stack](#stack)
4. [Project structure](#project-structure)
5. [Setup and running the project](#setup-and-running-the-project)
6. [Environment variables](#environment-variables)
7. [Email](#email)
8. [Sign in with GitHub](#sign-in-with-github-optional)
9. [Test accounts and user roles](#test-accounts-and-user-roles)
10. [Testing](#testing)
11. [Available scripts](#available-scripts)
12. [Requirements](#requirements)
13. [Important assumptions](#important-assumptions)
14. [Architecture and design patterns](#architecture-and-design-patterns)
15. [CI/CD pipeline](#cicd-pipeline)
16. [Branching and workflow](#branching-and-workflow)
17. [Known limitations](#known-limitations)
18. [Team](#team)

---

## Quick links

| Page | What is in it |
|---|---|
| [Onboarding a New Developer](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Onboarding-a-New-Developer) | Full setup, every script, the repository map, common problems, learning resources |
| [Libraries used](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Libraries-used) | Every library with its version, documentation link and why we chose it |
| [Tech Stack and Learning Plan](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Group-10-Wiki) | The problem, our stack, the two alternatives we rejected, our expertise and learning plan |
| [C4 Diagrams](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/C4-Diagrams) | The C4 context, container and component diagrams |
| [Design Patterns](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Design-Patterns) | The patterns we used, where, and why |
| [MVP and Extra Features](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/MVP-and-Extra-Features) | Our MVP, the extra features and what we left out |
| [Manual Testing](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Examples-of-Manual-Testing) | The manual test table with results and screenshots |
| [Issues](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/work_items?sort=created_date&state=all&first_page_size=20) and [Milestones](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/milestones) | Our requirements |

`AGENTS.md` lists what every file does and which exports it has. Read it before you change a file.

---

## What the app does

KARDEX is a project tracker. A team makes a project, puts tasks on a Kanban board (To Do, In Progress, Review, Done), and saves the AI prompt used for each task together with the tool and the result. The Prompt Library collects those saved prompts across projects. Members have roles that the server enforces, and there is a dashboard, a calendar, notifications, and optional GitHub sign in and issue import. The full feature list is on the [MVP and Extra Features](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/MVP-and-Extra-Features) page.

---

## Stack

Every library, its version and the reason we chose it is on the [Libraries used](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Libraries-used) page. The main tools are below.

| Tool | Used for | Why |
|---|---|---|
| [React 19](https://react.dev) with [Vite](https://vite.dev) | The single page app in `client/` | Reusable components, and a fast dev server |
| [Tailwind CSS v4](https://tailwindcss.com/docs) | Styling and the themes | Utility classes and CSS variables give one look for light and dark |
| [Express 5](https://expressjs.com) on [Node.js 22](https://nodejs.org) | The API in `server/` | One language on both sides, and small routers that are easy to test |
| [MongoDB Atlas](https://www.mongodb.com/docs/atlas/) with [Mongoose 9](https://mongoosejs.com/docs) | The database and the models | A shared cloud database with no install, and schemas and validation |
| [Nodemailer](https://nodemailer.com) | Sending emails | Works with a local inbox and with real SMTP |
| [bcryptjs](https://www.npmjs.com/package/bcryptjs) and [jsonwebtoken](https://www.npmjs.com/package/jsonwebtoken) | Password hashing and sign-in tokens | Passwords are never stored as text |
| [node:test](https://nodejs.org/api/test.html), [Vitest](https://vitest.dev), [React Testing Library](https://testing-library.com/docs/react-testing-library/intro), [mongodb-memory-server](https://www.npmjs.com/package/mongodb-memory-server) | Server, client and integration tests | Built in or fits Vite, and the integration tests use a real database |
| [ESLint](https://eslint.org) | Checking the client code | Catches hook and React mistakes before a merge request |
| [GitLab](https://about.gitlab.com) (Cardiff) | Version control, merge requests, issues, CI/CD and the wiki | Required for the module |

The reasoning, the two alternative stacks we considered (Angular with NestJS and PostgreSQL, and Vue with Django and SQLite) and our learning plan are on the [Tech Stack and Learning Plan](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Group-10-Wiki) page.

---

## Project structure

```text
cm6311-group-10/
├── client/                  React 19 + Vite single page app
│   └── src/
│       ├── pages/           One file per screen (Projects, Prompts, Archived, Members, ...)
│       ├── components/      Shared UI, with folders for kanban, members, invitations,
│       │                    dashboard, notifications, profile and ui
│       ├── api/             Functions that call the server (auth, projects, prompts, tasks, ...)
│       ├── utils/           Plain helper functions and hooks, with tests next to them
│       ├── styles/          Page CSS
│       └── test/            Vitest setup and fetch mock
├── server/                  Express 5 API
│   ├── index.js             Starts the server and mounts the routers
│   ├── routes/              One router per area (auth, projects, members, invitations, ...)
│   ├── kanban/              Kanban router, models and rules (tasks, comments, milestones, prompt records)
│   ├── models/              Mongoose models (User, Project, ProjectPreference, ActivityLog, ...)
│   ├── middleware/          Sign-in, database and project checks, and role permissions
│   ├── services/            Email service
│   ├── jobs/                Reminder email job
│   ├── utils/               Helpers (mailer, tokens, GitHub import, ...)
│   ├── scripts/             One-off maintenance scripts and an API smoke test
│   ├── tests/               Unit tests (node:test)
│   ├── tests-integration/   Integration tests against a real MongoDB
│   └── seed.js              Demo data
├── docs/                    C4 diagrams (.png and .drawio) and the Atlas setup guide
├── .gitlab-ci.yml           CI/CD pipeline
├── package.json, dev.sh     Root scripts (dev, lint, test, build, check)
└── AGENTS.md                What every file does and which exports it has
```

---

## Setup and running the project

You need [Node.js](https://nodejs.org) 22 LTS and npm, Git, and a [MongoDB Atlas](https://www.mongodb.com/atlas) account with access to the team's project. (Vite 8, ESLint 10 and Mongoose 9 need Node `>=20.19` or `>=22.13`.)

### 1. Clone and install

```bash
git clone https://git.cardiff.ac.uk/c23120649/cm6311-group-10.git
cd cm6311-group-10
git checkout development
cd server && npm install
cd ../client && npm install
cd ..
```

### 2. Set up the environment file

```bash
cd server
cp .env.example .env      # on Windows PowerShell: Copy-Item .env.example .env
```

Fill in at least `MONGO_URI` (next step) and `JWT_SECRET` (see [Environment variables](#environment-variables)). The `.env` file is git-ignored, so never commit it.

### 3. Set up MongoDB Atlas

All of us use one shared Atlas project, and the database is called `group10`. Atlas makes the collections by itself the first time something is saved.

1. Make an account at [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas), or ask to be added to the team's project (**Project Access → Add New**, invite by email).
2. In **Database Access**, make a database user with a username and password. This is what goes into `MONGO_URI`.
3. In **Network Access**, add your IP address. For development `0.0.0.0/0` (anywhere) is easiest, because we work from different networks.
4. In **Connect → Drivers**, copy the connection string into `server/.env` as `MONGO_URI`, with the database name `group10` at the end.
5. Special characters in the password must be percent-encoded (`@` becomes `%40`, `/` becomes `%2F`).
6. Start the server (step 5). It should print `MongoDB connected`.

To look at the data, open [MongoDB Compass](https://www.mongodb.com/products/tools/compass) with the same connection string. The longer guide, with the problems we hit and how we fixed them, is in [`docs/mongodb-atlas-setup.md`](docs/mongodb-atlas-setup.md).

### 4. (Optional) Add the demo data

```bash
cd server
node seed.js
```

It is safe to run again, because it updates what exists and does not make copies.

### 5. Start the server and the client

```bash
cd server
node index.js
```

You should see `Server running on port 5001` and `MongoDB connected`. Check it at `http://localhost:5001/ping`.

In a second terminal:

```bash
cd client
npm run dev
```

Open `http://localhost:5173`. On macOS, Linux, WSL or Git Bash, `npm run dev` in the repository root starts both together.

If something does not work, see **Common problems** on the [Onboarding](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Onboarding-a-New-Developer) page.

---

## Environment variables

Create `server/.env` from `server/.env.example`. The server reads it on start, so restart after changing it.

| Variable | Required | Notes |
|---|---|---|
| `MONGO_URI` | Yes | Atlas connection string, ending in `/group10` |
| `JWT_SECRET` | Yes | A long random text that signs the sign-in tokens. Make one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `PORT` | No | Default `5001` |
| `CLIENT_URL` | No | `http://localhost:5173`. Used for email links and CORS in production |
| `SERVER_URL` | No | `http://localhost:5001`. Used for the OAuth callback and the dev inbox link |
| `EMAIL_ENABLED` | No | `true` by default. Set to `false` to turn emails off |
| `EMAIL_PROVIDER` | No | `local` (default in the example file), `gmail`, `smtp` or `auto` |
| `SMTP_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | No | Only for Gmail or a custom SMTP server |
| `REQUIRE_EMAIL_VERIFICATION` | No | `false` by default. `true` makes new users verify their email first |
| `EMAIL_REMINDER_INTERVAL_MS` | No | `900000` (15 minutes). How often the reminder job runs |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | No | Only for GitHub sign in |
| `GITHUB_OAUTH_SCOPE` | No | Default `read:user user:email`. The OAuth scopes requested from GitHub during sign in |
| `VITE_API_BASE_URL`, `VITE_API_URL` | No | In `client/.env`, only if the API is not at `http://localhost:5001`. Either one works, and `VITE_API_BASE_URL` wins if both are set |

---

## Email

By default **no real email is sent**. Every email is saved in a small inbox inside the server.

- **Option A, local dev inbox (default):** keep `EMAIL_PROVIDER=local`, start the server and open `http://localhost:5001/dev/emails`. It keeps the last 100 emails in memory and is off when `NODE_ENV=production`.
- **Option B, Gmail (real inboxes):** turn on 2-step verification, make an [App Password](https://support.google.com/accounts/answer/185833), then set `EMAIL_PROVIDER=gmail`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` in `server/.env`.
- **Option C, another SMTP server:** set `EMAIL_PROVIDER=smtp` and fill in the `SMTP_*` variables.

For the final demo we use Option B to show the invitation, password reset and mention emails arriving in a real inbox. The email service can send account verification, password reset, security alert, project invitation, pending invitation reminder, due tasks digest, task assigned and mention emails. If the email setting is wrong, the server does not crash, and sending an email never stops the request that asked for it.

---

## Sign in with GitHub (optional)

Email and password sign in works without this. To add the GitHub button, make a [GitHub OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app), set the callback URL to `http://localhost:5001/api/auth/github/callback`, put the client ID and secret in `server/.env`, and restart the server.

The **Import GitHub Issues** button (`client/src/components/ImportGithubModal.jsx`) imports a repository's issues into a new project. Public repositories need no token. Private repositories need a personal access token, entered in the modal or provided through GitHub sign in. The token is used once for that import (`server/utils/githubImport.js`) and is never stored.

---

## Test accounts and user roles

After `node seed.js`, every seeded account has the password `password123`. The simplest one to use is `demo@example.com` / `password123`, the owner of a demo project. You can also sign up with a new account. These accounts are for development only.

Every member of a project has a role, and the server checks permissions on protected project requests, so hiding a button in the client is never the only protection. The rules are in `server/middleware/projectPermissions.js`.

| Role | What the role can do |
|---|---|
| **Owner** | All Project Manager permissions, plus changing member roles, archiving the project and deleting the project. The creator of a project becomes its owner |
| **Project Manager** | All contributor permissions, plus editing and deleting any task, inviting and removing permitted members, and editing project details. Only an Owner can invite another Project Manager. A Project Manager cannot remove the Owner or other Project Managers |
| **Contributor roles** (Member, Senior Developer, Junior Developer, Designer, UI Designer, Tester) | View projects, members and tasks, create tasks, edit and delete their own tasks, assign tasks and edit deliverable links |
| **Observer** | View the project, members and tasks. Cannot change anything. In the activity feed an Observer only sees membership events (who joined or left), never task moves |

The legacy Developer role is still recognised and has the same permissions as the contributor roles.

A member who still has assigned tasks cannot be removed until those tasks are reassigned.

---

## Testing

The server unit tests need no database. The integration tests run the real routers and models against a real MongoDB.

```bash
# Server
cd server
npm test                   # unit tests (about 1,232 tests)
npm run test:coverage      # with a coverage report, fails below 70% of lines
npm run test:integration   # about 119 integration tests against a real MongoDB

# Client
cd client
npm test                   # Vitest and React Testing Library (1,077 tests in 60 files)
npm run test:node          # 43 Kanban helper tests with node:test
npm run lint
npm run build
```

The integration tests use `mongodb-memory-server`, which downloads a MongoDB binary the first time they run, so the first run needs internet. To use your own MongoDB, set `TEST_MONGO_URI` (the pipeline does this with a `mongo:7` service). From the repository root, `npm run check` runs the client lint, the server tests with coverage and the client build.

Manual tests, with steps, expected results, results and screenshots, are on the [Manual Testing](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Examples-of-Manual-Testing) page.

---

## Available scripts

Run these from the folder shown in the comment at the start of each block.

```bash
# Repository root
npm run dev               # Start the server and the client together (dev.sh)
npm run lint              # Client ESLint
npm test                  # Server unit tests with coverage
npm run build             # Client production build
npm run check             # Lint, server tests and build in one go

# client/
npm run dev               # Start the Vite dev server
npm run build             # Production build
npm run preview           # Serve the production build locally
npm run lint              # ESLint
npm test                  # Vitest and React Testing Library, run once
npm run test:node         # Kanban helper tests with node:test
npm run test:coverage     # Vitest with a coverage report

# server/
node index.js             # Start the API
node seed.js              # Add the demo data
npm test                  # Unit tests
npm run test:coverage     # Unit tests, fails below 70% of lines
npm run test:integration  # Integration tests against a real MongoDB
```

The pipeline also uses `test:ci`, `lint:ci` and `test:integration:ci`, which write the reports that GitLab shows.

---

## Requirements

Our requirements are the GitLab [issues](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/work_items?sort=created_date&state=all&first_page_size=20), grouped by sprint [milestone](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/milestones). Titles start with `(MVP/System)` or `(Non-MVP/System)`, and each issue has a user story, requirements and acceptance criteria. Our MVP and the extra features are described on the [MVP and Extra Features](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/MVP-and-Extra-Features) page.

---

## Important assumptions

The decisions we made as a team that a new developer should know about, grouped by area of the app.

### Projects, archive and Prompt Library

- **The Prompt Library has no collection of its own.** It only reads the Kanban tasks and their prompt records, so there is one source of truth and nothing to keep in sync.
- **Order and favourites are per person.** They are saved in the `ProjectPreference` collection, one row per person and project, with a unique index. Before this there was one shared order number on each project, and a plain member could not reorder at all.
- **Permissions are checked on the server and the client only hides buttons.** Each prompt and archived task comes with `canDelete` / `canRestore`, worked out from the person's role, so the page never shows a button that would not work.
- **The Prompt Library only shows prompts from projects you are a member of.** The server finds your projects by your email, then loads the prompts from those projects. Archived projects are included, because their prompts are still worth finding.
- **Archiving a project does not delete it.** It just sets `archived` and `archivedAt`, and archiving twice keeps the first date. Restoring puts the project back at the bottom of the active list. The trade-off is that archived projects pile up, because they cannot be deleted yet.
- **Archived tasks are hidden, not removed.** The Task Archive's Archive button moves every Done task off the board in one go, and a single task can be restored later. The board and dashboard counts skip archived tasks.
- **Deleting an archived task is permanent and also removes its prompt records and comments.** It only works on archived tasks, so a task on the board can never be deleted from the archive page.
- **A project keeps a small copy of each member's name and email (and fallback task numbers).** This makes the lists fast, and the trade-off is that a changed name is not updated everywhere automatically.
- **The invite list on a project repeats the emails in `inviteDetails`.** `invites` is a quick "already invited?" check, and `inviteDetails` (which has the role) is the source of truth.
- **Role names are written in several places (the Project schema, the permissions map and the client list).** A test checks that they agree.

### Dashboard, activity and email delivery

- **Activity is its own append-only collection, not an array on Project or Task.** Task moves/edits and project-join events are both "things that happened," not an attribute of any single document, so they live in ActivityLog with a projectId reference rather than being embedded. Embedding would mean an unbounded array on the Project document and awkward cross-project queries (for example "all activity across my projects").
- **Project name and task title are copied onto each activity row at write time, not looked up at read time.** A later project rename or task-title edit doesn't rewrite history, and the feed never needs an extra join per row. The trade-off: a renamed project won't retroactively update old activity text.
- **The feed's verb is a closed set of values, not free text.** The values are created, moved, marked_done, updated_description, joined_project, handed_off and assigned, so the phrase-builder on the client can safely switch on known values and a new event type can't silently go unrendered.
- **Whether a row reads as "you" or "they" is computed per viewer at read time (the "mine" flag), never stored.** The same joined_project row has to read as "You accepted the invitation to X" for the person who joined and "Inviter added accepter to X" for everyone else. Storing a fixed value on write would be wrong for every viewer except the one who triggered it.
- **Activity visibility is role-based and enforced on the server, not just hidden on the client.** An observer only sees membership events, never task moves. Visibility is filtered server-side by role, and looked up per project, since the same person can hold a different role on two different projects.
- **There is no notifications collection.** The notification bell derives everything live from data that already exists elsewhere (mentions, pending invitations, upcoming/overdue deadlines and activity-log rows), and "unread" is just "timestamp is after the user's last-seen time." The trade-off is a slightly heavier read on every bell load, in exchange for never having two copies of the same fact to keep in sync.
- **Email sending has three modes, chosen by one environment variable: a built-in Local Dev Inbox (no real credentials needed), Gmail SMTP (App Password), or generic SMTP.** This means the whole team can run and test invite/notification emails locally without anyone owning real mail credentials, and only the deployed/demo environment needs a real provider configured.
- **Sending an email never throws or crashes the route that triggered it.** Sending an invite or notification email is treated as fire-and-forget, the same pattern used for activity logging: a mail-delivery failure is logged and reported back, not allowed to break task/project mutations that happen to also trigger an email.

### Kanban board, calendars and prompt records

- **Task assignees and milestone reviewers are stored as lowercase email addresses and must be eligible project members.** Project membership is keyed by email, so using the same identifier avoids an extra lookup when matching people to tasks. Legacy task assignments stored as user IDs are still recognised, including in the Personal Calendar. The trade-off is that a changed email has to be copied to these fields: changing an account email updates linked memberships and matching task assignments, but milestone reviewer assignments may need to be updated separately.
- **Task comments and prompt records store the author's user ID instead, because authorship decides who can edit them and an ID never changes.** Comment editing is restricted to the author, while the project owner can delete comments. Published Prompt Library records can be edited by the project owner, or by the author if they still have permission to create tasks. Editing a task's current briefing follows the task's own permissions.
- **The Kanban client uses the project's permissions to decide which actions it offers, but the API independently authorises every action, so hiding a button is never the only protection.** Automated HTTP tests cover the server-side permission rules across five viewer roles, and client unit tests check the reassignment rule against the same role permissions.
- **Each task can have at most one current AI briefing (inLibrary = false, enforced by a unique index).** A normal save keeps the briefing on the task card, and publishing a record to the Prompt Library requires the explicit "Save to Prompt Library" action, so unfinished prompts are never published by accident.
- **Task due dates and milestone target dates are stored as calendar dates (YYYY-MM-DD), not exact times, because a deadline is a day rather than a moment.** Both calendar views place tasks on their saved dates, and the browser's local date decides whether an item is due today or overdue.
- **When a reassignment changes the assignee, the API makes the write conditional on the assignee it has just read.** If another request changes the assignee between that read and the write, the API returns 409 Conflict instead of silently overwriting the newer assignment.
- **Successful actions usually use toasts.** Errors are shown where the user can fix them, on the task card or inside the dialog, because a toast can be hidden behind an open dialog and dismisses itself after a few seconds. Some operations also show an error toast, but the inline message stays visible after it closes.

### Members, roles, invitations and profiles

- **Roles belong to individual projects rather than user accounts.** A user can be an Owner in one project and an Observer in another. This allows teams to assign responsibilities independently without giving users unnecessary access across other projects.
- **Permissions are managed through reusable server-side middleware.** The permission map in projectPermissions.js defines which actions each role can perform. Routes reuse these checks instead of implementing separate permission rules, reducing duplication and making future permission changes easier to maintain.
- **Contributor roles share the same permission set.** Member, Senior Developer, Junior Developer, Designer, UI Designer and Tester describe different team responsibilities without introducing unnecessary differences in access permissions. The legacy Developer role is also supported for compatibility.
- **Member management is restricted according to the current user's role.** Owners can change member roles, while authorised Owners and Project Managers can invite and remove permitted members. The frontend displays only permitted actions, but the backend independently validates each request.
- **Invitation tokens are stored as hashes rather than plain text.** Invitations use secure tokens with expiry dates and are associated with the intended recipient's email address. This reduces the risk of unauthorised project access if stored invitation data is exposed.
- **Pending invitations are separate from active project membership.** Sending an invitation does not immediately grant access to a project. The recipient must successfully accept the invitation before becoming a member.
- **Members cannot be removed while tasks remain assigned to them.** Their tasks must be reassigned first to prevent existing project responsibilities from being left without an appropriate team member.
- **Account profiles and project membership information serve different purposes.** Personal information is managed through the User model, while project membership stores project-specific roles and membership details. This allows users to maintain one account profile across multiple projects.
- **Profile pictures are stored with the user's account.** The shared UserAvatar component displays the saved picture across different parts of the application and falls back to initials when no picture is available. This avoids maintaining a separate profile picture for every project membership.
- **Profile pictures are cropped and resized before saving.** The image editor produces a 512 × 512 image and supports zooming and repositioning. File types and sizes are validated to reduce unnecessary storage and prevent unsupported uploads. Storing images directly in the database simplifies development but increases database storage and response sizes compared with dedicated image storage.
- **Sensitive account changes require the current password.** Changing an email address or password requires password verification. A successful password change invalidates existing sessions, reducing the risk of continued access through an older session.
- **Member profiles retrieve assigned tasks from the existing Kanban system.** Tasks are not duplicated into a separate member collection. Users can filter assigned tasks by status and open them directly in the existing Kanban workspace, keeping task information consistent across the application.
- **Outdated member requests are cancelled or ignored.** When users switch projects or open another member's profile, previous requests are prevented from overwriting the current view. This reduces the risk of displaying incorrect member information or tasks.
- **Membership and profile interfaces use reusable components.** Role badges, member tables, invitation dialogs, profile forms and avatar components are separated into reusable files. This improves maintainability, reduces repeated interface code and allows components to be tested independently.

### Sign in, sessions, shortcuts and GitHub import

- **Each account allows one active browser session at a time.** The session is stored on the user (the `activeSession*` fields) with a hashed browser ID, so a second browser gets a "log out from the other browser first" error and the login page offers a different account instead. We chose this so a forgotten or stolen sign-in cannot run next to yours. The trade-off is that someone who forgets to log out is locked out of other browsers until that session ends or expires. Sessions without "remember me" also end when the server restarts, which ties them to one API process.
- **A password reset does not sign you in.** It signs out every active session, sends a security alert email and takes you to the login page to use the new password. Signing in straight from the link would turn a forwarded or leaked reset email into a ready session. The trade-off is one extra step for the person resetting.
- **Switching to a saved account checks its token with the server first.** The browser keeps up to five saved accounts. If a saved token has expired, that account is removed and you go to the login page with the email filled in. After a successful switch the app goes to the dashboard and reloads the page, so nothing from the previous account stays on screen. The trade-off is that saved tokens live in this browser, so it should only be used on your own computer.
- **Recent logins are stored only in `localStorage`.** The browser saves your recent login cards locally (`g10.recentLogins`) so other users' accounts are never shown from the server.
- **Password reset emails go through the same email service as all other emails.** Outside production, the API also returns the reset token in its response, so a reset can be tested without real email. In production only the email is sent.
- **The notifications feed uses existing activity records.** The `/api/dashboard` endpoints aggregate `ActivityLog` entries and track unread items with the `notificationsSeenAt` field on the user.
- **Keyboard shortcuts are disabled on auth pages.** Global shortcuts work across the main workspace, but turn off on `#login` and `#signup` so they do not block text input.
- **GitHub imports target accessible repositories.** The import feature reads public repositories or repositories available with the configured credentials. A token is used once for that import and is never stored.

---

## Architecture and design patterns

The C4 diagrams (context, containers and components) are on the [C4 Diagrams](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/C4-Diagrams) wiki page. The `.png` and editable `.drawio` files are in `docs/`. The patterns we used, where and why are on the [Design Patterns](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/Design-Patterns) page.

---

## CI/CD pipeline

`.gitlab-ci.yml` runs on every merge request and branch push, using `node:22-alpine`.

| Stage | Jobs |
|---|---|
| `validate` | `client:lint` (ESLint and a Code Quality report), `server:syntax` (`node --check` on every server file), `server:test` (unit tests, at least 70% of lines), `server:integration` (integration tests against a `mongo:7` service), `client:test` (Vitest with coverage), `client:test:node` |
| `build` | `client:build` (the Vite production build) |
| `security` | `deps:audit` (`npm audit`, does not block a merge) |

Test results show on the **Tests** tab of each merge request. Run `npm run check` from the repository root to run the main checks before you push.

---

## Branching and workflow

- `main` is protected and holds production-ready code only. Each sprint is merged from `development` into `main` and tagged as a release (v1.0.0 for Sprint 1 up to v6.0.0 for Sprint 6).
- `development` is the active branch. All feature work is merged here first.
- Each person works on their own branch, named by sprint and person (for example `Sprint5-Gustas`), and opens a merge request into `development`.
- Another team member reviews and approves every merge request, and the pipeline must pass, before it is merged.
- Commit messages say what changed and why, in the style `feat: ...`, `fix: ...`, `test: ...`, `docs: ...`, `chore: ...`.

---

## Known limitations

- The screens for Projects, Prompt Library, Task Archive, Archived and Preferences, and the Home page wrapper, are covered by server unit and integration tests and by tests of their helper and API code, but not by page-level UI tests. The dashboard components and other pages (Login, Sign up, Members, Invitations and more) do have tests.
- Archived projects cannot be deleted yet, only restored.
- Favourite projects are not shown in the sidebar yet.
- Role names are written in more than one place (a test checks that they agree).
- Session-only sign-ins are tied to one API process, which suits a single server but would need a shared session store before running several instances behind a load balancer.
- Kanban card dragging is disabled at viewport widths below 768 px. Users with editing permission can still move a task by changing its status in the task dialog.
- Changing an account email updates matching task assignments but leaves existing milestone reviewer assignments tied to the old email. If a milestone requires review, an eligible reviewer must be reassigned before the milestone can be confirmed or its confirmation withdrawn.

---

## Team

| Person | Area |
|---|---|
| Gustas | Projects page, Archived projects, Prompt Library, Task Archive |
| Aiysha | Members page, role-based access control, member invitations, member profiles, My Profile and account settings |
| Fontaine | Kanban board, Project Calendar, Milestones, Personal Calendar and prompt records |
| Daniil | Sign in, navigation, keyboard shortcuts, GitHub import, email service, notifications and CI/CD |
| Laurat | Dashboard, activity, real email delivery and integration tests |