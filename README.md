# CM6311 Group 10 Project

A Kanban board for AI-assisted dev teams that keeps each task's prompt, tool, and outcome attached to the work.

> ⭐ **HOW TO READ THIS DRAFT (delete this box before submitting)**
>
> - `⭐ TO FINISH (name)` means a section that one person still has to write or check.
> - `📷 SCREENSHOT` means a picture still has to be added (the box says which one).
> - Everything without a marker was written from the real code and `AGENTS.md`, but please still read your own part.
> - The full list of things left to do is in the checklist at the bottom of this file.

## Contents

1. [What the app does](#what-the-app-does)
2. [Stack](#stack)
3. [Prerequisites](#prerequisites)
4. [Local setup](#local-setup)
5. [Environment variables](#environment-variables)
6. [MongoDB Atlas setup](#mongodb-atlas-setup)
7. [Email setup](#email-setup)
8. [Sign in with GitHub (optional)](#sign-in-with-github-optional)
9. [Test accounts and seed data](#test-accounts-and-seed-data)
10. [User roles](#user-roles)
11. [Testing](#testing)
12. [Available scripts](#available-scripts)
13. [Project structure](#project-structure)
14. [API overview](#api-overview)
15. [Requirements](#requirements)
16. [Important assumptions](#important-assumptions)
17. [Libraries and why we used them](#libraries-and-why-we-used-them)
18. [Architecture and design patterns](#architecture-and-design-patterns)
19. [CI/CD pipeline](#cicd-pipeline)
20. [Wiki and onboarding](#wiki-and-onboarding)
21. [Branching and workflow](#branching-and-workflow)
22. [Known limitations](#known-limitations)
23. [Team](#team)
24. [README to-do checklist](#readme-to-do-checklist)

---

## What the app does

The app is a project tracker. A team makes a project, puts tasks on a Kanban board, and saves the AI prompt that was used for each task together with the tool and the result. Nothing about the prompts lives in a separate place: the Prompt Library only reads the prompts that are saved on the tasks.

| Area | What a user can do | Main files |
|---|---|---|
| Sign up and sign in | Make an account, sign in with email and password or with GitHub, stay signed in for 30 days, see recent logins | `server/routes/authRoutes.js`, `client/src/pages/Login.jsx` |
| Projects | See their projects, create one, search, filter (all, active, inactive, favourites), sort, open a quick overview popup, star favourites, reorder their own list, rename, archive and delete (with typed confirmation) | `client/src/pages/Projects.jsx`, `server/routes/projectRoutes.js` |
| Archived projects | See archived projects and restore them | `client/src/pages/Archived.jsx` |
| Kanban board | Create, edit, move, assign, comment on and archive tasks, with a calendar view and milestones | `client/src/components/kanban/`, `server/kanban/` |
| Prompt Library | Browse the saved prompts of one project or of all projects, filter by tool, outcome, project and person, copy a prompt, delete a prompt (author or owner only) | `client/src/pages/Prompts.jsx`, `server/routes/promptRoutes.js` |
| Task Archive | See archived tasks, restore them or delete them for good (role checks on the server) | `client/src/pages/TaskArchive.jsx`, `server/routes/taskArchiveRoutes.js` |
| Members and roles | See members, invite people with a role, change roles, remove members | `client/src/pages/Members.jsx`, `server/routes/memberRoutes.js` |
| Invitations and emails | Accept or decline invitations, get invite and reminder emails | `client/src/pages/Invitations.jsx`, `server/services/emailService.js` |
| Dashboard and activity | See task numbers, tasks due, mentions and a recent activity feed | `client/src/pages/Home.jsx`, `server/routes/dashboardRoutes.js` |
| Preferences and shortcuts | Light or dark theme, page width, keyboard shortcuts | `client/src/pages/Preferences.jsx` |
| GitHub import | Import the issues of a GitHub repository into a new project | `client/src/components/ImportGithubModal.jsx`, `server/utils/githubImport.js` |

> ⭐ **TO FINISH (everyone):** check the row for your own area and fix it if something is wrong or missing. Add a screenshot of the main page of your area if you can.
>
> 📷 **SCREENSHOT:** one picture of the Projects page, one of the Kanban board and one of the Prompt Library (dark theme is fine).

---

## Stack

| Tool | What it is used for | Why we chose it |
|---|---|---|
| [**React 19**](https://react.dev) with [**Vite**](https://vite.dev) | The single page app in `client/` | Components make the pages easy to share between the team, and Vite starts fast and reloads on every save |
| [**Express 5**](https://expressjs.com) on [**Node.js 22**](https://nodejs.org) | The API in `server/` | The same language (JavaScript) on both sides, and small route files that are easy to test |
| [**MongoDB Atlas**](https://www.mongodb.com/atlas) with [**Mongoose 9**](https://mongoosejs.com) | The database and the models | A shared cloud database for the whole team with no install, and Mongoose gives us schemas and validation |
| [**Tailwind CSS v4**](https://tailwindcss.com) | Styling | Utility classes and CSS variables give one look for the light and dark theme |
| [**Nodemailer**](https://nodemailer.com) | Sending emails | Works with a local inbox for development and with a real SMTP server later |
| [**bcryptjs**](https://www.npmjs.com/package/bcryptjs) and [**jsonwebtoken**](https://www.npmjs.com/package/jsonwebtoken) | Password hashing and sign-in tokens | Passwords are never stored as text, and a token lets the client prove who it is on each request |
| [**node:test**](https://nodejs.org/api/test.html) | Unit and route tests | Built into Node, so there is nothing extra to install |
| [**ESLint**](https://eslint.org) | Checking the client code | Catches hook and React mistakes before they reach a merge request |
| [**GitLab**](https://about.gitlab.com) (Cardiff) | Version control, merge requests, issues and the wiki | Required for the module |

React's own state (`useState`, `useReducer`) is used, so we did not need a state library.

> ⭐ **TO FINISH (everyone):** the "why" column is a first draft. Make it sound like your own reasons, and add the alternatives we looked at (for example PostgreSQL instead of MongoDB, or Next.js instead of Vite).

---

## Prerequisites

- [Node.js](https://nodejs.org) 22 LTS and npm (Vite 8, ESLint 10 and Mongoose 9 need `>=20.19` or `>=22.13`, so we developed with Node 22)
- Git, and access to the GitLab repository `cm6311-group-10`
- A [MongoDB Atlas](https://www.mongodb.com/atlas) account with access to the team's project (see [MongoDB Atlas setup](#mongodb-atlas-setup))
- Optional: [MongoDB Compass](https://www.mongodb.com/products/tools/compass) to look at the data

The database runs fully on Atlas. There is nothing to install for it.

---

## Local setup

### 1. Clone the repository

```bash
git clone https://git.cardiff.ac.uk/c23120649/cm6311-group-10.git
cd cm6311-group-10
git checkout development
```

### 2. Install the packages

The server and the client each have their own `package.json`, so install both:

```bash
cd server
npm install
cd ../client
npm install
cd ..
```

### 3. Set up the environment file

```bash
cd server
cp .env.example .env      # on Windows PowerShell: Copy-Item .env.example .env
```

Open `server/.env` and fill in at least `MONGO_URI` and `JWT_SECRET`. The full list is in [Environment variables](#environment-variables). The `.env` file is git-ignored, so never commit it.

### 4. (Optional) Add the demo data

```bash
cd server
node seed.js
```

It adds demo users, projects and tasks. You can run it again safely, because it updates what exists and does not make copies. See [Test accounts and seed data](#test-accounts-and-seed-data).

### 5. Start the server

```bash
cd server
node index.js
```

You should see:

```
Server running on port 5001
Local Dev Inbox: http://localhost:5001/dev/emails
MongoDB connected
```

Check it with `http://localhost:5001/ping`. It answers `{"ok":true,...}` when the database is connected, and `503` when it is not.

### 6. Start the client

In a second terminal:

```bash
cd client
npm run dev
```

Open `http://localhost:5173`.

> Start both at once: `npm run dev` in the repo root runs `dev.sh`, which starts the server and the client together. It needs a shell that can run `sh` (Git Bash, WSL, macOS or Linux). On Windows PowerShell use the two terminals above.

### Common problems

| What you see | Why | Fix |
|---|---|---|
| `Cannot find module 'nodemailer'` (or another package) | A teammate added a package after your last install | Run `npm install` in `server/` (and in `client/`) again |
| The page says it could not reach the API | The server is not running, or it is on another port | Start `node index.js` in `server/`, and check the port is 5001 |
| `/ping` gives 503 | The database is not connected | Check `MONGO_URI`, the password, and the Atlas IP allow list |
| Login fails with a token error | `JWT_SECRET` is missing | Add it to `server/.env` and restart the server |
| `git checkout development` says the branch does not exist | You cloned an old copy | Run `git fetch origin` first |

---

## Environment variables

Create `server/.env` (copy it from `server/.env.example`). The server reads it when it starts, so restart after changing it.

### Required

| Variable | Where to get it | Notes |
|---|---|---|
| `MONGO_URI` | Atlas → Connect → Drivers → copy the connection string | Replace `<password>` with the database user's password. Keep the database name `group10` at the end |
| `JWT_SECRET` | You make it up. Use a long random text | Used to sign the sign-in tokens. In development the server warns and uses a fallback if it is missing, and in production it refuses to start |
| `PORT` | You choose. We use `5001` | The port of the Express server |
| `CLIENT_URL` | `http://localhost:5173` | Where the client runs. Used for links in emails and for CORS in production |
| `SERVER_URL` | `http://localhost:5001` | Where the server runs. Used for the OAuth callback and the dev inbox link |

To make a secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Email (all optional, see [Email setup](#email-setup))

| Variable | Default | Notes |
|---|---|---|
| `EMAIL_ENABLED` | `true` | Set to `false` to turn all emails off |
| `EMAIL_PROVIDER` | `local` in the example file | `local`, `gmail` or `smtp` |
| `SMTP_FROM` | `KARDEX <no-reply@kardex.local>` | The "from" name and address |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | none | Only for a custom SMTP server |
| `SMTP_USER`, `SMTP_PASS` | none | Only for Gmail or a custom SMTP server |
| `REQUIRE_EMAIL_VERIFICATION` | `false` | `true` makes new users verify their email first |
| `EMAIL_REMINDER_INTERVAL_MS` | `900000` (15 minutes) | How often the reminder job runs |

### Sign in with GitHub (optional)

| Variable | Notes |
|---|---|
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | From your GitHub OAuth app, see [Sign in with GitHub](#sign-in-with-github-optional) |
| `GITHUB_OAUTH_SCOPE` | `read:user user:email` | OAuth scopes requested from GitHub during sign-in |

### Client (optional)

| Variable | Default | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:5001` | Put it in `client/.env` only if the API runs somewhere else |

---

## MongoDB Atlas setup

All of us use one shared Atlas project, and the database is called `group10`. Atlas makes the collections by itself the first time something is saved, so there is nothing to create by hand.

1. Make an account at [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas), or ask to be added to the team's project (**Project Access → Add New**, invite by email).
2. In **Database Access**, make a database user with a username and password. This is what goes into `MONGO_URI`.
3. In **Network Access**, add your IP address. For development `0.0.0.0/0` (anywhere) is easiest, because we work from different networks.
4. In **Connect → Drivers**, copy the connection string and put it in `server/.env` as `MONGO_URI`.
5. Special characters in the password must be percent-encoded inside the string (`@` becomes `%40`, `/` becomes `%2F`).
6. Start the server. It should print `MongoDB connected`.

To look at the data, open [MongoDB Compass](https://www.mongodb.com/products/tools/compass), paste the same connection string, and open the `group10` database.

The longer guide, with the problems we hit and how we fixed them, is in [`docs/mongodb-atlas-setup.md`](docs/mongodb-atlas-setup.md).

> 📷 **SCREENSHOT TO ADD (anyone who set up Atlas):** (1) the **Network Access** page with the IP entry, (2) the **Database Access** page with the user, (3) the **Connect → Drivers** page with the connection string (blur the password), (4) Compass showing the `group10` collections.
>
> ⭐ **TO FINISH (whoever set up the shared Atlas project):** confirm the steps above match what you did, and add who to ask for access to the team project. A model diagram of the collections (users, projects, projectpreferences, tasks and so on) would also go well here.

---

## Email setup

The server sends emails for invitations, reminders and password resets. By default **no real email is sent**. In development, every email is saved in a small inbox that runs inside the server, so nobody needs an account or a password.

### Option A: local dev inbox (default, use this for development)

1. Keep `EMAIL_PROVIDER=local` in `server/.env`.
2. Start the server. It prints `Local Dev Inbox: http://localhost:5001/dev/emails`.
3. Do something that sends an email, for example invite someone to a project.
4. Open `http://localhost:5001/dev/emails` in the browser to read the email.

The inbox keeps the last 100 emails in memory, so it is empty again after a restart. It is turned off when `NODE_ENV=production`.

### Option B: Gmail (for a live demo with real inboxes)

1. Turn on 2-step verification on the Google account, then make an [App Password](https://support.google.com/accounts/answer/185833).
2. Put this in `server/.env`:

```
EMAIL_PROVIDER=gmail
SMTP_USER=your.demo.account@gmail.com
SMTP_PASS=your-16-character-app-password
SMTP_FROM="KARDEX <your.demo.account@gmail.com>"
```

3. Restart the server.

### Option C: another SMTP server

Set `EMAIL_PROVIDER=smtp` and fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER` and `SMTP_PASS`.

If the email setting is wrong, the server does not crash. Sending an email never stops the request that asked for it.

> 📷 **SCREENSHOT TO ADD:** the dev inbox page (`/dev/emails`) showing an invitation email.
>
> ⭐ **TO FINISH (Laurat, who set up the real sending, and Daniil, who built the email service):** say which option the team uses for the final demo, which emails are sent (invitation, reminder, verify, reset, task assigned, mention, digest), and whether the invite email contains the accept link.

---

## Sign in with GitHub (optional)

Email and password sign in works without this. To add the GitHub button:

1. In GitHub go to **Settings → Developer settings → OAuth Apps** and make a [new OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app).
2. Set the callback URL to `http://localhost:5001/api/auth/github/callback`.
3. Copy the client ID and a new client secret into `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `server/.env`.
4. Restart the server.


## Daniil's important GitHub Issues Button note:

The Import GitHub Issues button (client/src/components/ImportGithubModal.jsx) opens a modal where:

1. Public repositories can be imported without a token.
2. Private repositories require a personal access token (entered in the optional token field in the modal, or via GitHub OAuth sign-in). 
3. The token is used 3 once for that import (Authorization: Bearer <token> in server/utils/githubImport.js) and is never stored.

---

## Test accounts and seed data

After `node seed.js` (in `server/`) the database has demo users, projects, tasks and deliverables. Every seeded account has the password `password123`.

| Account | Email | Password | Notes |
|---|---|---|---|
| Demo user | `demo@example.com` | `password123` | Owner of the demo project |

You can also just sign up with a new account on the sign up page.

These accounts are for development only. Do not use them anywhere public.

> ⭐ **TO FINISH (anyone):** check that `demo@example.com` really signs in after the seed, and add a deployed link here if we host the app. Add one account per role if you want the markers to see each role.

---

## User roles

Every member of a project has a role. The server checks the role on every request, so hiding a button in the client is never the only protection. The rules are in `server/middleware/projectPermissions.js`.

| Role | What the role can do |
|---|---|
| **Owner** | Everything a project manager can do, and also change roles, archive the project and delete it. The creator of a project is its owner |
| **Project Manager** | Edit and delete any task, invite and remove members, edit the project name and description. Only an owner can invite another project manager |
| **Contributor roles** (Member, Senior Developer, Junior Developer, Designer, UI Designer, Tester) | Create tasks, edit and delete the tasks assigned to them, assign tasks, and edit the deliverable links |
| **Observer** | Look at the project, members and tasks. Cannot change anything |

The old role **Developer** is still accepted so old accounts keep working, but it is not offered for new invitations.

The Task Archive and the Prompt Library use the same rules:

- Archived tasks can be restored or deleted by an owner or project manager (any task), or by a member for their own tasks. Observers can only look.
- A prompt can be deleted by its author or by the project owner.

> ⭐ **TO FINISH (Aiysha):** check this table against the Members page and add a screenshot of the role picker.

---

## Testing

The tests need no database and no internet, because the route tests use fake models.

### Server (Node's built-in test runner)

```bash
cd server
npm test
```

At the time of writing this runs about 300 tests (permissions matrix for the Kanban API, projects, invites, prompt library, task archive, sign in, tokens, email).

### Client (unit tests of the page logic)

The client has no `test` script yet. Run the tests with Node directly:

```bash
cd client
node --test "src/**/*.test.js"
```

At the time of writing this runs 66 tests (filters, sorting, roles, assignees, shortcuts, sessions).

### Code checks

```bash
cd client
npm run lint
npm run build
```

### Manual tests

> ⭐ **TO FINISH (Gustas):** add the manual test table here, or link to it in the wiki. Columns: test, steps, expected result, result, date.
>
> ⭐ **TO FINISH (whoever runs it):** add the test coverage figure from the pipeline (`server:test` fails below 70% of lines).

---

## Available scripts

| Where | Command | What it does |
|---|---|---|
| repo root | `npm run dev` | Starts server and client together (needs `sh`, see above) |
| repo root | `npm run check` | Runs lint, the server tests with coverage and the client build, like the pipeline does |
| `server/` | `node index.js` | Starts the API on port 5001 |
| `server/` | `node seed.js` | Adds the demo data (safe to repeat) |
| `server/` | `npm test` | Runs all the server tests |
| `client/` | `npm run dev` | Starts the Vite dev server on port 5173 |
| `client/` | `npm run build` | Makes the production build in `client/dist/` |
| `client/` | `npm run preview` | Serves the built files |
| `client/` | `npm run lint` | Runs ESLint |
| `client/` | `node --test "src/**/*.test.js"` | Runs the client unit tests |

---

## Project structure

```
cm6311-group-10/
├── client/                    # React 19 + Vite + Tailwind v4 single page app
│   └── src/
│       ├── api/               # fetch helpers for the API (projects, tasks, prompts, auth ...)
│       ├── components/        # shared components, with folders for kanban, members, dashboard ...
│       ├── pages/             # one file per page (Projects, Prompts, TaskArchive, Members ...)
│       ├── utils/             # plain helper functions and their *.test.js files
│       ├── App.jsx            # hash routing between the pages
│       └── index.css          # theme colours as CSS variables
├── server/                    # Express 5 + Mongoose 9 API
│   ├── index.js               # starts the server and mounts all the routers
│   ├── models/                # Mongoose schemas (User, Project, ProjectPreference ...)
│   ├── routes/                # one router per area (projects, prompts, archive, members ...)
│   ├── kanban/                # the Kanban board API (tasks, comments, prompt records, milestones)
│   ├── middleware/            # sign-in check and role permissions
│   ├── services/              # email service
│   ├── utils/                 # helpers (mailer, dev inbox, project access, project order ...)
│   ├── jobs/                  # the email reminder job
│   ├── tests/                 # server tests (node:test)
│   └── seed.js                # demo data
├── docs/                      # extra guides (MongoDB Atlas setup)
├── AGENTS.md                  # index of every file, conventions and design rules
├── dev.sh                     # starts server and client together
└── README.md
```

`AGENTS.md` lists what every file does and which exports it has. Read it before you change a file.

---

## API overview

All routes answer in the same shape: `{ ok: true, data }` or `{ ok: false, error }`.

| Prefix | What it is for |
|---|---|
| `/api/auth` | Sign up, sign in, GitHub sign in, password reset, current user |
| `/api/profile` | The signed-in user's profile and settings |
| `/api/projects` | Projects: list, create, rename, archive, delete, reorder, favourite, invite |
| `/api/projects/:projectId/members` | Members and roles of a project |
| `/api/projects/:projectId/prompts` | Prompt Library of one project |
| `/api/prompts` | Prompt Library of all the user's projects |
| `/api/projects/:projectId/archive` | Task Archive: list, archive all done, restore, delete |
| `/api/projects/:projectId/...` | Kanban board: tasks, comments, prompt records, milestones, deliverables |
| `/api/invitations` | The signed-in user's invitations |
| `/api/dashboard` | Task numbers, tasks due, mentions, activity |
| `/ping` | Checks the database connection |
| `/dev/emails` | Local dev inbox (development only) |

> ⭐ **TO FINISH (everyone):** add one line for any route of yours that is missing.

---

## Requirements

Our requirements are the GitLab issues, grouped by sprint milestone.

- Issues: [git.cardiff.ac.uk/c23120649/cm6311-group-10/-/issues](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/issues)
- Milestones: [git.cardiff.ac.uk/c23120649/cm6311-group-10/-/milestones](https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/milestones)

Issue titles start with `(MVP/System)` or `(Non-MVP/System)`, so you can see what is part of the minimum viable product. Each issue has a user story, requirements and acceptance criteria with tick boxes.

> ⭐ **TO FINISH (team):** confirm the two links open, and add a short list of the MVP features here (login, projects, Kanban board with prompt records, members and roles, dashboard) and why we chose that scope.

---

## Important assumptions

The decisions each of us made that a new developer should know about.

### Gustas (Projects page, Prompt Library, Task Archive)

- **The Prompt Library has no collection of its own.** It only reads the Kanban tasks and their prompt records, so there is one source of truth and nothing to keep in sync.
- **Order and favourites are per person.** They are saved in the `ProjectPreference` collection, one row per person and project, with a unique index. Before this there was one shared order number on each project, and a plain member could not reorder at all.
- **Permissions are checked on the server.** The client only hides buttons. Each prompt and archived task comes with `canDelete` / `canRestore`, worked out from the person's role, so the page never shows a button that would not work.
- **Deleting an archived task is permanent** and also removes its prompt records and comments. It only works on archived tasks, so a task on the board can never be deleted from the archive page.
- **A project keeps a small copy of each member's name and email** (and fallback task numbers). It makes the lists fast, and the trade-off is that a changed name is not updated everywhere automatically.
- **The invite list on a project repeats the emails in `inviteDetails`.** `invites` is a fast "already invited?" check, and `inviteDetails` (with the role) is the source of truth.
- **Role names are written in several places** (the Project schema, the permissions map and the client list). A test checks that they agree.

### Laurat

> ⭐ **TO FINISH (Laurat):** your assumptions here (dashboard, and how the real email sending was set up).

### Fontaine

> ⭐ **TO FINISH (Fontaine):** your assumptions here (Kanban board, prompt records, how a prompt is saved).

### Aiysha

> ⭐ **TO FINISH (Aiysha):** your assumptions here (members, roles, invitations).

### Daniil

- **Each account allows one active browser session at a time.** When you sign in from a second browser, the server detects the conflict and lets you switch or replace the session.
- **Recent logins are stored only in `localStorage`.** The browser saves your recent login cards locally (`g10.recentLogins`) so other users' accounts are never shown from the server.
- **Password reset emails use `nodemailer` over SMTP.** The server requires SMTP settings in `.env` and has no development fallback when email sending is not configured.
- **The notifications feed uses existing activity records.** The `/api/dashboard` endpoints aggregate `Activity` entries and track unread items with the `notificationsSeenAt` field on the user.
- **Keyboard shortcuts are disabled on auth pages.** Global shortcuts work across the main workspace, but turn off on `#login` and `#signup` so they do not block text input.
- **GitHub imports target accessible repositories.** The import feature reads public repositories or repositories available with the configured credentials.
- **GitLab CI/CD checks every push and merge request.** The `.gitlab-ci.yml` pipeline runs `client:lint`, `server:syntax`, `server:test`, `client:test`, and `client:build` automatically.

---

## Libraries and why we used them

The main tools and the reason for each are in [Stack](#stack). Here are the links to the documentation, and what each person added for their area.

| Library | Documentation |
|---|---|
| React | [react.dev](https://react.dev) |
| Vite | [vite.dev](https://vite.dev) |
| Tailwind CSS | [tailwindcss.com/docs](https://tailwindcss.com/docs) |
| Express | [expressjs.com](https://expressjs.com) |
| Mongoose | [mongoosejs.com/docs](https://mongoosejs.com/docs) |
| MongoDB Atlas | [mongodb.com/docs/atlas](https://www.mongodb.com/docs/atlas/) |
| Nodemailer | [nodemailer.com](https://nodemailer.com) |
| jsonwebtoken | [npmjs.com/package/jsonwebtoken](https://www.npmjs.com/package/jsonwebtoken) |
| bcryptjs | [npmjs.com/package/bcryptjs](https://www.npmjs.com/package/bcryptjs) |
| dotenv | [npmjs.com/package/dotenv](https://www.npmjs.com/package/dotenv) |
| Node.js test runner | [nodejs.org/api/test.html](https://nodejs.org/api/test.html) |
| ESLint | [eslint.org](https://eslint.org) |
| WCAG 2.2 (the accessibility rules we follow) | [w3.org/TR/WCAG22](https://www.w3.org/TR/WCAG22/) |

### Gustas

I used React and Express for the Projects page, the Prompt Library and the Task Archive. I used Mongoose for the `Project` and `ProjectPreference` models, and `node:test` so the route tests run with fake models and no database.

> ⭐ **TO FINISH (Laurat, Fontaine, Aiysha):** add a short line each. Which library did you add for your area, what does it do, and why that one and not another?


### Daniil

I added nodemailer (^10.6.1, updated to ^10.6.2) in server/package.json. It sends emails (such as password reset emails) from the Node.js server over SMTP.
It is the standard, zero-dependency Node.js email library and works directly with any SMTP server without needing a paid third-party API service.

---

## Architecture and design patterns

> ⭐ **TO FINISH (whoever does the diagrams):** add the C4 diagrams here (context, containers and components, see [c4model.com](https://c4model.com)), as pictures in a `docs/` folder.
>
> 📷 **DIAGRAMS TO ADD:** (1) C4 context, (2) C4 containers (React client, Express API, MongoDB Atlas, email), (3) C4 components for the API.

A short description of the containers, written from the code:

- **React client** (`client/`): the pages, talks to the API with `fetch`, keeps the sign-in token in the browser.
- **Express API** (`server/`): routers per area, a sign-in middleware that sets `req.user`, and a role check in `projectPermissions.js`.
- **MongoDB Atlas**: the shared `group10` database.
- **Email**: Nodemailer, either the local dev inbox or a real SMTP server.

Patterns we used (details and examples are in `AGENTS.md` and the wiki):

- Layered structure on the server: route, then helper or service, then model.
- Dependency injection for routers (models are passed in), so the tests can use fake models.
- Plain helper functions for rules (sorting, filtering, permissions), so they are easy to unit test.
- Role-based access control with one permissions map.

> ⭐ **TO FINISH (design patterns owner):** link the wiki page on design patterns (What / Where / Why) and add the trade-offs we made (performance, scalability, security).

---

## CI/CD pipeline

Before pushing, run the same lint, test coverage and build checks locally from the repository root:

```bash
npm run check
```

The single checks are:

- `npm run lint` runs ESLint on `client/`
- `npm test` runs the Node test suite on `server/` with coverage (line threshold of at least 70%)
- `npm run build` makes the Vite production build in `client/`

### GitLab CI pipeline (`.gitlab-ci.yml`)

It runs on merge requests and branch pushes, using `node:22-alpine`. Duplicate branch pipelines are switched off when a merge request is open.

| Stage | Job | What it does |
|---|---|---|
| `validate` (all merge requests and branch pushes, in parallel) | `client:lint` | Runs `npm run lint:ci` and uploads `client/gl-code-quality-report.json` to the Code Quality diff of the merge request |
| | `server:syntax` | Runs `node --check` on every `.js` file in `server/` |
| | `server:test` | Runs all `node --test` suites with coverage (`--test-coverage-lines=70`) and uploads `server/junit.xml` to the **Tests** tab of the merge request |
| `build` (`development`, `main`, and merge requests into them) | `client:build` | Runs `vite build` after `client:lint` passes and keeps `client/dist/` for 7 days |
| `security` (`development` and `main`, does not block) | `deps:audit` | Runs `npm audit --omit=dev --audit-level=high` on `client/` and `server/` |

### Recommended GitLab project settings

- **Settings → Repository → Protected branches**: protect `main` and `development`.
- **Settings → Merge requests → Merge checks**: turn on **Pipelines must succeed**.

> 📷 **SCREENSHOT TO ADD:** a passing pipeline on GitLab, and the Tests tab of a merge request.
>
> ⭐ **TO FINISH (pipeline owner):** check the table above against `.gitlab-ci.yml`, and say why we chose these jobs and the 70% threshold.

---

## Wiki and onboarding

> ⭐ **TO FINISH (team):** link the wiki: `https://git.cardiff.ac.uk/c23120649/cm6311-group-10/-/wikis/home` (check the link). The wiki should have:
>
> - Learning resources that would help a new developer (React, Express, Mongoose, Tailwind, Git).
> - The example application we began in the class sessions in weeks 4 to 6.
> - The design patterns page.
> - The manual test table.

A new developer should read, in this order: this README, `AGENTS.md`, then the files of the area they will work on.

---

## Branching and workflow

- `main` is protected and holds production-ready code only. Merges into it need approval.
- `development` is the active branch. All feature work is merged here first, then into `main` when a sprint is finished.
- Each person works on their own branch, named by sprint and person (for example `Sprint5-Gustas`), and opens a merge request into `development`.
- Another team member reviews every merge request before it is merged.
- Commit messages say what changed and why, in the style `feat: ...`, `fix: ...`, `chore: ...`, `docs: ...`.

> ⭐ **TO FINISH (team):** confirm the branch rules (at least one Sprint 4 merge request went into a `Testing` branch), and say how we version and release (for example a Git tag such as `v1.0.0` on `main` and the release notes).

---

## Known limitations

These are things we know are not finished or not perfect.

- The client unit tests cover the page logic, but there are no component tests for the React pages.
- Archived projects cannot be deleted yet, only restored.
- Favourite projects are not shown in the sidebar yet.
- Role names are written in more than one place (a test checks that they agree).

> ⭐ **TO FINISH (everyone):** add your own known limits.

---

## Team

| Person | Area |
|---|---|
| Gustas | Projects page, Archived projects, Prompt Library, Task Archive |
| Aiysha | Members, roles and invitations |
| Fontaine | Kanban board and prompt records |
| Daniil | Sign in, navigation, keyboard shortcuts, GitHub import, email service and notifications |
| Laurat | Dashboard and real email delivery |

AI tools were used to help write some of the code. Each person ran, tested and changed the code they used and can explain it.

> ⭐ **TO FINISH (team):** check the names and areas, and confirm the sentence about AI matches what the group agreed.

---

## README to-do checklist

Delete this part when everything is done.

- [ ] Laurat: assumptions, library line, check the dashboard and email rows
- [ ] Fontaine: assumptions, library line
- [ ] Aiysha: assumptions, library line, role picker screenshot
- [ ] Daniil: assumptions, library line, check env variables, GitHub sign in and import
- [ ] Laurat and Daniil: which email option we use for the demo (real emails or the dev inbox), which provider was set up, list of emails
- [ ] Whoever set up Atlas: Atlas screenshots, who to ask for access
- [ ] Pipeline owner: check the CI/CD section against `.gitlab-ci.yml`, add the screenshot
- [ ] Diagrams owner: C4 diagrams
- [ ] Design patterns owner: wiki link and trade-offs
- [ ] Gustas: manual test table, check the seed login works
- [ ] Team: wiki link, issues and milestones links, MVP list, release/version note
- [ ] Everyone: read your own row in "What the app does"
- [ ] Update the test numbers (about 300 server tests and 66 client tests at the time of writing)
- [ ] Remove the "how to read this draft" box at the top