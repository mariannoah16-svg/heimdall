# Heimdall — What Changed?

In an outage the first question is **"what changed?"**.

Heimdall receives alerts on a webhook and groups repeats into incidents. It also records deploys. Each incident lists the deploys to the same service in the 30 minutes before its first alert, with the newest marked **"most recent change"**. That deploy is a lead to check first, not a proven cause.

## Stack

- **server/**: Express 5, Mongoose 9, zod 4 (plain JavaScript, ES modules)
- **client/**: Vite, React 19, TypeScript, Tailwind CSS, react-router
- Tests: Vitest, Supertest, mongodb-memory-server, React Testing Library

In production a single Node process serves the API and the built client from the same origin, so no CORS setup is needed. In development Vite proxies `/api` to the server.

## Getting started

Requirements: Node 24 (see `.nvmrc`) and a MongoDB you can reach (local or Atlas).

```sh
npm install
cp .env.example .env    # then set MONGODB_URI
npm run seed            # optional: sample services, deploys and incidents
npm run dev             # API on :3000, client on Vite's dev port with /api proxied
```

After seeding, open the board and click **Checkout 5xx rate above 5%**. Its "What changed?" panel lists the `v1.42.1` deploy (3 min before, marked most recent) and `v1.42.0` (12 min before). It leaves out the 40-minute-old deploy and the `payments` deploy.

## Scripts (run from the repo root)

| Script | What it does |
|---|---|
| `npm run dev` | Server (watch mode) and client dev server together |
| `npm run build` | Type-checks and builds the client into `client/dist` |
| `npm start` | Starts the server. With `NODE_ENV=production` it also serves `client/dist` |
| `npm test` | Server tests, then client tests |
| `npm run seed` | **Deletes** all services, deploys and incidents, then loads sample data. Refuses when `NODE_ENV=production` |

### Environment

| Variable | Default | |
|---|---|---|
| `MONGODB_URI` | — | Required |
| `PORT` | `3000` | Render sets this itself |
| `NODE_ENV` | `development` | `production` serves the client and hides stack traces in errors |

### Tests

Server tests run against an in-memory MongoDB (mongodb-memory-server). Its `mongod` binary downloads on the first `npm test`, not during `npm install`, into `.cache/mongodb-binaries`. Test data goes in `.cache/mongodb-data` and is deleted after each run. Both folders are git-ignored. MongoDB needs about 500 MB free on that drive.

## How it works

- **Incidents.** An alert's fingerprint is `sha256(service + ":" + lowercase(alertname))`. While an incident with that fingerprint is open or acknowledged, repeats increment its `occurrences` and don't add timeline entries. Once it's resolved, the next matching alert opens a new incident.
- **Statuses.** The allowed moves are `open → acknowledged`, `open → resolved` and `acknowledged → resolved`. Anything else is a 409.
- **What changed?** Deploys to the same service with `firstSeenAt − 30 min ≤ deployedAt ≤ firstSeenAt`, inclusive at both ends, newest first.
- **Times.** Everything is stored and returned in UTC, and the UI shows local time. Timestamps more than 5 minutes in the future are rejected.

## API

All endpoints are under `/api` and use JSON.

| Method & path | Body / query | Success |
|---|---|---|
| `GET /api/health` | | `200 { status, db }` (`503` if the DB is down) |
| `POST /api/services` | `{ name, ownerTeam, onCall, runbookUrl? }` | `201 { service }` |
| `GET /api/services` | | `200 { services }` |
| `POST /api/deploys` | `{ service, version, commitSha, author, deployedAt? }` | `201 { deploy }` |
| `GET /api/deploys` | `?service=` | `200 { deploys }` |
| `POST /api/alerts` | `{ service, alertname, severity, title?, labels?, startsAt? }` | `201` new incident / `200` deduplicated: `{ incident, created }` |
| `GET /api/incidents` | `?status=open,acknowledged&service=` | `200 { incidents }` (no timelines) |
| `GET /api/incidents/:id` | | `200 { incident, service, suspectDeploys }` |
| `PATCH /api/incidents/:id/status` | `{ status, note? }` | `200 { incident }` |

Lists are newest first and capped at 100.

Field rules:
- `name` and `service` are lowercase kebab-case, e.g. `checkout-api`.
- `commitSha` is 7–40 hex characters.
- `runbookUrl` must be http(s).
- `severity` is `critical`, `warning` or `info`.
- `labels` is an object of string values whose keys match `[A-Za-z_][A-Za-z0-9_]*`.
- Timestamps are ISO 8601 with `Z` or an offset.

### Errors

Every error has the same shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed",
             "details": { "fieldErrors": { "commitSha": ["Commit SHA must be 7–40 hexadecimal characters"] }, "formErrors": [] } } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_ID`, `BAD_REQUEST` | Invalid body, query or id; malformed JSON |
| 404 | `NOT_FOUND` | Unknown route or id |
| 409 | `DUPLICATE` | Service name already taken |
| 409 | `INVALID_TRANSITION` | Status change not allowed (`details.currentStatus`, `details.requestedStatus`) |
| 422 | `UNKNOWN_SERVICE` | An alert or deploy names a service that isn't registered |
| 500 | `INTERNAL_ERROR` | Anything else (stack trace only outside production) |

### Examples

```sh
# Register a service, record a deploy, then send an alert
curl -X POST localhost:3000/api/services -H 'Content-Type: application/json' \
  -d '{"name":"checkout-api","ownerTeam":"Payments","onCall":"payments-oncall@example.com"}'

curl -X POST localhost:3000/api/deploys -H 'Content-Type: application/json' \
  -d '{"service":"checkout-api","version":"v1.42.1","commitSha":"e2d5b88","author":"alex"}'

curl -X POST localhost:3000/api/alerts -H 'Content-Type: application/json' \
  -d '{"service":"checkout-api","alertname":"HighErrorRate","severity":"critical","labels":{"env":"prod"}}'
```

Send the same alert again and the response is `200` with `occurrences: 2`.

## Deploy to Render

`render.yaml` is a Render Blueprint for a single web service:

1. In Render, choose **New → Blueprint** and pick this repository.
2. When prompted, set **`MONGODB_URI`**. MongoDB Atlas works; allow Render's outbound IPs in Atlas network access.
3. Render runs the build and start commands below, and health-checks `/api/health`.

| | |
|---|---|
| Build | `npm ci --include=dev && npm run build` |
| Start | `npm start` |
| Env | `NODE_VERSION=24`, `NODE_ENV=production`, `MONGODB_URI` |

`--include=dev` matters: with `NODE_ENV=production`, a plain `npm ci` skips the devDependencies (Vite, TypeScript) that the client build needs.

Indexes, including the partial unique index that prevents duplicate open incidents, are built automatically when the server starts.

## Limitations

- **No authentication** (out of scope). Anyone who can reach `/api/alerts` or `/api/deploys` can create incidents and deploys. Put Heimdall behind a private network or an authenticating proxy before exposing it.
- No notifications and no pagination beyond the newest 100 items per list.
