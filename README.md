# CM6311 Group 10 Project

A Kanban board for AI-assisted dev teams that keeps each task's prompt, tool, and outcome attached to the work.

## Stack

- [**React 19**](https://react.dev) ([Vite](https://vitejs.dev))
- [**Express.js**](https://expressjs.com)
- [**MongoDB Atlas**](https://www.mongodb.com/atlas) + [**Mongoose**](https://mongoosejs.com)
- [**Tailwind CSS v4**](https://tailwindcss.com)
- React's built-in state (useState/useReducer) — no external state management library needed
- [**GitLab**](https://about.gitlab.com) — version control, branch protection, CI/CD (`.gitlab-ci.yml`)



---



## Prerequisites

- Node.js 22 LTS (`>=20.19` / `>=22.13` required by Vite 8, ESLint 10, and Mongoose 9)
- npm
- A [**MongoDB Atlas**](https://www.mongodb.com/atlas) account with access to the project cluster
- Access to the GitLab repository (`cm6311-group-10`)



---



## Local setup

### 1. Clone the repository

```bash
git clone https://git.cardiff.ac.uk/c23120649/cm6311-group-10.git
cd cm6311-group-10
git checkout development
```

### 2. Backend setup

```bash
cd server
npm install
```

Create a `.env` file inside `server/` (see [Environment variables](#environment-variables) below).

Start the backend:

```bash
node index.js
```

Server runs on `http://localhost:5000`.

### 3. Frontend setup

```bash
cd client
npm install
npm run dev
```

Frontend runs on `http://localhost:5173`.



---



## Environment variables

Create a `.env` file inside `server/`. Never commit this file — it's already in `.gitignore`.

| Variable | Where to get it | Notes |
|---|---|---|
| `MONGO_URI` | MongoDB Atlas → Connect → Drivers → copy the connection string | Replace `<password>` with your actual DB user password |
| `PORT` | Set by you, e.g. `5000` | Port the Express server runs on locally |

Example:
```
MONGO_URI=mongodb+srv://<username>:<password>@<cluster-url>/<dbname>
PORT=5000
```



---



## MongoDB Atlas setup

1. Create a free cluster at [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas).
2. Go to **Database Access** and create a database user with a username and password — this is what goes into `MONGO_URI`.
3. Go to **Network Access** and add an IP whitelist entry. For development, `0.0.0.0/0` (allow from anywhere) is easiest while the team works from different networks.
4. Go to **Connect → Drivers**, copy the connection string, and replace `<password>` with your database user's password.
5. To add a teammate: go to **Project Access → Add New** and invite them by email with the appropriate role.



---



## Branching

- `main` — protected, production-ready code only. Merges require approval.
- `development` — active development branch. All feature work merges here first, then into `main`.

---

## CI/CD & Local Checks

Before pushing, run the same lint, test coverage, and build checks locally from the repository root:

```bash
npm run check
```

Individual checks:
- `npm run lint` — ESLint on `client/`
- `npm test` — Node test suite on `server/` with coverage (`>= 70%` line threshold)
- `npm run build` — Vite production build in `client/`

### GitLab CI Pipeline (`.gitlab-ci.yml`)

Runs automatically on Merge Requests and branch pushes using `node:22-alpine` (with duplicate branch pipelines suppressed when an MR is open):

1. **`validate` (parallel on all MRs and branch pushes)**:
   - `client:lint` — runs `npm run lint:ci` and uploads `client/gl-code-quality-report.json` to MR Code Quality diffs.
   - `server:syntax` — runs `node --check` on all `.js` files in `server/`.
   - `server:test` — runs all `node --test` suites with coverage (`--test-coverage-lines=70`) and uploads `server/junit.xml` to the MR **Tests** tab.
2. **`build` (`development`, `main`, and MRs targeting `development` or `main`)**:
   - `client:build` — runs `vite build` after `client:lint` passes and stores `client/dist/` for 7 days.
3. **`security` (`development` and `main`, non-blocking)**:
   - `deps:audit` — runs `npm audit --omit=dev --audit-level=high` on `client/` and `server/`.

### Recommended GitLab Project Settings

- **Settings → Repository → Protected branches**: protect `main` and `development`.
- **Settings → Merge requests → Merge checks**: enable **Pipelines must succeed**.