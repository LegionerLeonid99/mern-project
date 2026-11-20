# MongoDB Atlas / Compass Setup & Troubleshooting

Guide for wiring this project's login, signup, and workspace data to a remote
MongoDB Atlas cluster. It records the exact steps and the fixes for problems we
actually hit while bringing this app online.

## How the app uses the database

- The Express API in `server/` talks to Atlas with Mongoose 9. The React client
  in `client/` never touches MongoDB; it calls the API at `http://localhost:5001`.
- Database name: `cm6311-group-10` (the part of the connection string after the
  last `/`). Atlas creates collections on first insert, so no manual creation is
  required.
- Collections and their models:
  - `users` — `server/models/User.js` (login accounts; `email` has a **unique
    index**; `passwordHash` stores a bcrypt hash, never the plain password)
  - `projects` — `server/models/Project.js`
  - `tasks`, `deliverables` — `server/models/KanbanTask.js`,
    `server/models/KanbanDeliverable.js`
- Authentication: `POST /api/auth/register` and `/api/auth/login` return a JWT
  signed with `JWT_SECRET`. The client saves it under the storage key
  `g10.session` (localStorage when "Remember for 30 days" is ticked, otherwise
  sessionStorage). Requests then send `Authorization: Bearer <jwt>`; the
  middleware in `server/middleware/auth.js` resolves `req.user`.

## Step 1 — Create the Atlas resources

1. In Atlas, open (or create) a free **M0 cluster**.
2. Create a **Database User** (username + password).
3. Under **Data Access → Network Access**, add your public IP (or `0.0.0.0/0`
   for any network while developing).
4. Copy the connection string from **Connect → Drivers** (the "SRV" form).

## Step 2 — Configure `server/.env`

The server reads three keys (the file is git-ignored, never commit it):

```bash
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/cm6311-group-10
PORT=5001                                # optional, default 5001
JWT_SECRET=<64-char hex>                 # required for login/JWT
```

Generate a secret with:

```bash
node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))'
```

Notes (both bit us):

- Percent-encode special characters in the password inside the URI
  (for example `@` becomes `%40`, `/` becomes `%2F`).
- Keep the database name (`/cm6311-group-10`) at the end of the URI, or the
  seed script and queries land in the wrong database.

## Step 3 — Seed and start

```bash
cd server
npm install
node seed.js      # idempotent: upserts demo users, projects, tasks, deliverables
node index.js     # starts the API; prints "MongoDB connected"
```

Verify the connection:

```bash
curl -s http://localhost:5001/ping   # {"ok":true,"result":{"ok":1}}
```

A `503` here means Mongoose is not connected (bad URI, IP not allowed, or DNS).

## Step 4 — Check in Compass

1. In Compass, connect with the same SRV string (choose the SRV tab, so DNS
   resolution matches the server).
2. Open database `cm6311-group-10`. You should see `users`, `projects`, `tasks`,
   `deliverables`.
3. Open `users` → **Indexes** tab: there must be a unique index on `email`
   (`_1_` plus `email_1` unique). Mongoose builds it automatically on server
   start (`autoIndex`); if it is missing, restart the server once.
4. The seeded account for testing is `seed@cm6311.example` / `cm6311-seed`
   (created by `node seed.js`).

## Step 5 — Try the auth loop

1. Open `http://localhost:5173` → sidebar **Sign in** (route `#login`).
2. Sign in with the seeded account, or use **Create account** (`#signup`).
3. The greeting appears in the sidebar and the Header menu. Reload the page: the
   session must survive (it is read back with `GET /api/auth/me`).
4. **Sign out** clears the saved session and returns to `#login`.

## Troubleshooting (problems we actually hit)

| Symptom | Cause | Fix |
| --- | --- | --- |
| Login form shows "Could not reach the API." / browser console shows `Failed to fetch` | The API process died or was never started; nothing listens on port 5001 | `lsof -nP -iTCP:5001 -sTCP:LISTEN` then restart `node index.js` from `server/` |
| `/ping` returns 503 | Mongoose not connected | Check `MONGO_URI` host, password encoding, and the Atlas IP allow list |
| `MongoDB connection error` mentioning DNS/SRV at startup | Local DNS resolver issue | Re-check the network, or paste the same SRV string into Compass to confirm it resolves |
| Login/register fail with 500 and a JWT error | Missing `JWT_SECRET` in `server/.env` | Generate one (command above) and restart the server |
| `/api/auth/me` returns 401 even with a fresh token | `attachUser(User)` mounted after the auth router, so `req.user` was never set for `/api/auth` routes | `app.use(attachUser(User))` must come **before** every API router in `server/index.js` (fixed) |
| Script says `db.listDatabases is not a function` | MongoDB Node driver 6 / Mongoose 9 moved the command | Call `connection.db.admin().listDatabases()` instead |
| Signup says "An account with this email already exists." | The unique `email` index rejected a duplicate | Expected behaviour — sign in instead, or use another address |
| Duplicate junk accounts after testing | Smoke/E2E runs register throwaway emails | Delete them in Compass or `deleteMany({ email: { $regex: "^(auth-smoke-|debug-|e2e-|cors-probe-)" } })` in the `users` collection |

## Auth smoke test

`auth-smoke.py` (kept in the agent scratch area; recreate if lost) exercises:
register → login → `/me` with Bearer token → bad password → duplicate email.
Run it while the API is up:

```bash
python3 auth-smoke.py   # prints "RESULT: 10/10 checks passed"
```

Remember to clean the throwaway accounts afterwards (see table above).
