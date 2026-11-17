# CM6311 Group 10 Project

A Kanban board for AI-assisted dev teams that keeps each task's prompt, tool, and outcome attached to the work.

## Stack

- [**React 19**](https://react.dev) ([Vite](https://vitejs.dev))
- [**Express.js**](https://expressjs.com)
- [**MongoDB Atlas**](https://www.mongodb.com/atlas) + [**Mongoose**](https://mongoosejs.com)
- [**Tailwind CSS v4**](https://tailwindcss.com)
- React's built-in state (useState/useReducer) — no external state management library needed
- [**GitLab**](https://about.gitlab.com) — version control, branch protection, CI/CD (pipeline not yet set up)



---



## Prerequisites

- Node.js 18+
- npm
- A [**MongoDB Atlas**](https://www.mongodb.com/atlas) account with access to the project cluster
- Access to the GitLab repository (`cm6311-group-10`)



---



## Local setup

### 1. Clone the repository

```bash
git clone https://git.cardiff.ac.uk/c23120649/cm6311-group-10.git
cd cm6311-group-10
git checkout develop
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
- `develop` — active development branch. All feature work merges here first, then into `main`.