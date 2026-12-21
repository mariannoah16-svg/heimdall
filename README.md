# Heimdall — What Changed?

In an outage the first question is **"what changed?"**.

Heimdall receives alerts on a webhook and groups repeats into incidents. It also records deploys. Each incident lists the deploys to the same service in the 30 minutes before its first alert, with the newest marked **"most recent change"**. That deploy is a lead to check first, not a proven cause.

## Try it in 60 seconds

1. Open <https://heimdall-bgle.onrender.com> (free hosting: the first load after idle can take up to a minute).
2. Click **Simulate an incident**. Heimdall records a deploy to a demo service, then receives 3 identical alerts.
3. You land on the new incident: **Occurrences 3** (repeats grouped into one incident), and a **What changed?** panel showing the deploy from a few minutes before the first alert, marked **most recent change**.
4. Type a **Note**, click **Acknowledge**, then **Resolve**, and watch the **Timeline**.
5. Click **← Incidents** to go back to the board, and set **Status** to **All** to see your resolved incident. Its **What changed?** column shows the suspect deploy (`⚠ v2.4.1 · 3 min before`), and the **All active incidents** strip at the top sums up what's still open or acknowledged.
6. Alerts and deploys from outside need a token. Without it you get `401`:

   ```sh
   curl -i -X POST https://heimdall-bgle.onrender.com/api/alerts -H "Content-Type: application/json" -d "{}"
   ```

   `/api/alerts//` gets `401` too (see [Security](#security)).

## Features

- **Incidents board** with status and service filters. Each row shows the newest deploy before the first alert (`⚠ v2.4.1 · 3 min before`) or `no recent deploy`.
- **Summary strip** above the table: open critical, open warning, acknowledged, and the share of active incidents with a recent deploy. It covers all open and acknowledged incidents, whatever the filters.
- **Incident page** with every suspect deploy, the timeline, owner and runbook, and acknowledge/resolve with a note.
- **Deploys and services** pages to browse and register them.
- **Demo mode** (`DEMO_MODE=true`): a **Simulate an incident** button creates a deploy and a matching incident on made-up `demo-*` services, then opens it.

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
npm run seed -- --yes   # optional: sample services, deploys and incidents
npm run dev             # API on :3000, client on Vite's dev port with /api proxied
```

Keep `NODE_ENV=development` in `.env` (as in `.env.example`). If `NODE_ENV` is not set at all the server assumes **production**, which requires `INGEST_TOKEN`.

After seeding, open the board and click **Checkout 5xx rate above 5%**. Its "What changed?" panel lists the `v1.42.1` deploy (3 min before, marked most recent) and `v1.42.0` (12 min before). It leaves out the 40-minute-old deploy and the `payments` deploy.

## Scripts (run from the repo root)

| Script | What it does |
|---|---|
| `npm run dev` | Server (watch mode) and client dev server together |
| `npm run build` | Type-checks and builds the client into `client/dist` |
| `npm start` | Starts the server. With `NODE_ENV=production` it also serves `client/dist` |
| `npm test` | Server tests, then client tests |
| `npm run seed -- --yes` | **Deletes** all services, deploys and incidents, then loads sample data. Without `--yes` it only explains what it would do. Prints the target database name and host before wiping. Refuses when `NODE_ENV=production` |

### Environment

| Variable | Default | |
|---|---|---|
| `MONGODB_URI` | — | Required |
| `NODE_ENV` | `production` | `production` serves the client, hides stack traces in errors, trusts one proxy hop (Render) for client IPs, and requires `INGEST_TOKEN`. Use `development` locally |
| `INGEST_TOKEN` | — | Shared secret for `POST /api/alerts` and `POST /api/deploys`. **Required in production**; optional in development and test (empty = off). At least 24 characters: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `RATE_LIMIT_INGEST_PER_MIN` | `600` | Per client IP, for `POST /api/alerts` and `POST /api/deploys` |
| `RATE_LIMIT_WRITE_PER_MIN` | `60` | Per client IP, for `POST /api/services` and `PATCH /api/incidents/:id/status` |
| `DEMO_MODE` | `false` | `true` enables `POST /api/demo/simulate` and the "Simulate an incident" button. Only `true` or `false`; anything else stops the server at start-up. **`render.yaml` sets it to `true`** |
| `PORT` | `3000` | Render sets this itself |

### Tests

Server tests run against an in-memory MongoDB (mongodb-memory-server). Its `mongod` binary downloads on the first `npm test`, not during `npm install`, into `.cache/mongodb-binaries`. Test data goes in `.cache/mongodb-data` and is deleted after each run. Both folders are git-ignored. MongoDB needs about 500 MB free on that drive.

Overlapping test runs are safe: each uses its own `run-<pid>-…` data folder (about 200 MB), and folders left by interrupted runs are cleared at the start of the next one.

## How it works

- **Incidents.** An alert's fingerprint is `sha256(service + ":" + lowercase(alertname))`. While an incident with that fingerprint is open or acknowledged, repeats increment its `occurrences` and don't add timeline entries. Once it's resolved, the next matching alert opens a new incident.
- **Statuses.** The allowed moves are `open → acknowledged`, `open → resolved` and `acknowledged → resolved`. Anything else is a 409.
- **What changed?** Deploys to the same service with `firstSeenAt − 30 min ≤ deployedAt ≤ firstSeenAt`, inclusive at both ends, newest first. The board shows the newest one per row; one deploy query covers all rows and the summary.
- **Demo simulator.** Each click records a deploy 2–10 minutes old on `demo-checkout`, `demo-payments` or `demo-search` (created if missing), then sends the same uniquely named alert three times through the normal ingest path. The result is one new incident with 3 occurrences and that deploy as its suspect. At most 50 simulated incidents stay open (acknowledged ones count); beyond that the oldest are resolved with the note "auto-resolved by demo cap". Rapid clicks can also add a newer suspect to a slightly older demo incident on the same service.
- **Times.** Everything is stored and returned in UTC, and the UI shows local time. Timestamps more than 5 minutes in the future are rejected.

## API

All endpoints are under `/api` and use JSON.

| Method & path | Body / query | Success |
|---|---|---|
| `GET /api/health` | | `200 { status, db, uptimeSeconds, ingestAuth, demoMode }` (`503` if the DB is down) |
| `POST /api/services` | `{ name, ownerTeam, onCall, runbookUrl? }` | `201 { service }` |
| `GET /api/services` | | `200 { services }` |
| `POST /api/deploys` 🔑 | `{ service, version, commitSha, author, deployedAt? }` | `201 { deploy }` |
| `GET /api/deploys` | `?service=` | `200 { deploys }` |
| `POST /api/alerts` 🔑 | `{ service, alertname, severity, title?, labels?, startsAt? }` | `201` new incident / `200` deduplicated: `{ incident, created }` |
| `GET /api/incidents` | `?status=open,acknowledged&service=` | `200 { incidents, summary }` (no timelines; see below) |
| `GET /api/incidents/:id` | | `200 { incident, service, suspectDeploys }` |
| `PATCH /api/incidents/:id/status` | `{ status, note? }` | `200 { incident }` |
| `POST /api/demo/simulate` | none (any body is ignored) | `201 { incidentId }`; `404` unless `DEMO_MODE=true` |

Lists are newest first and capped at 100.

In `GET /api/incidents`:
- Each incident has `suspectDeploy`: `{ version, commitSha, minutesBeforeAlert }`, or `null` if nothing was deployed to that service in its window.
- `summary` is `{ openCritical, openWarning, acknowledged, openWithSuspectPct }` over **all** open and acknowledged incidents, ignoring the filters and the 100-row cap. `openCritical` and `openWarning` exclude acknowledged incidents. `openWithSuspectPct` is the whole-number percentage of open and acknowledged incidents with a suspect deploy, `0` when there are none.

🔑 **Ingest endpoints** need `Authorization: Bearer <INGEST_TOKEN>` whenever a token is configured (always in production). `ingestAuth` in `/api/health` says whether it is; when it is, the UI hides its "Record a deploy" form and shows the curl command instead, because the browser has no token to send.

**Rate limits** are per client IP over a one-minute window: 600 for the ingest endpoints, 60 for `POST /api/services` and `PATCH /api/incidents/:id/status` (see [Environment](#environment)), and a fixed 6 for `POST /api/demo/simulate`. Responses carry `RateLimit` and `RateLimit-Policy` headers; a `429` adds `Retry-After`.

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
| 401 | `UNAUTHORIZED` | Ingest endpoint called without the right `Authorization: Bearer` token (with `WWW-Authenticate: Bearer`) |
| 404 | `NOT_FOUND` | Unknown route or id |
| 409 | `DUPLICATE` | Service name already taken |
| 409 | `INVALID_TRANSITION` | Status change not allowed (`details.currentStatus`, `details.requestedStatus`) |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 100 kB |
| 422 | `UNKNOWN_SERVICE` | An alert or deploy names a service that isn't registered |
| 429 | `RATE_LIMITED` | Per-IP rate limit used up (`details.limit`, `details.windowSeconds`; see `Retry-After`) |
| 500 | `INTERNAL_ERROR` | Anything else (stack trace only outside production) |

### Examples

```sh
# The same token the server has in INGEST_TOKEN (leave it empty in development if you didn't set one)
export INGEST_TOKEN=...

# Register a service, record a deploy, then send an alert
curl -X POST localhost:3000/api/services -H 'Content-Type: application/json' \
  -d '{"name":"checkout-api","ownerTeam":"Payments","onCall":"payments-oncall@example.com"}'

curl -X POST localhost:3000/api/deploys -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -d '{"service":"checkout-api","version":"v1.42.1","commitSha":"e2d5b88","author":"alex"}'

curl -X POST localhost:3000/api/alerts -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -d '{"service":"checkout-api","alertname":"HighErrorRate","severity":"critical","labels":{"env":"prod"}}'
```

Send the same alert again and the response is `200` with `occurrences: 2`. Without the header (when a token is configured) the ingest calls get `401`.

## Deploy to Render

`render.yaml` is a Render Blueprint for a single web service:

1. In Render, choose **New → Blueprint** and pick this repository.
2. When prompted, set **`MONGODB_URI`** and **`INGEST_TOKEN`**. MongoDB Atlas works; allow Render's outbound IPs in Atlas network access. Generate the token with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and give the same value to whatever sends alerts and deploys. Without it the server refuses to start.
3. Render runs the build and start commands below, and health-checks `/api/health`.

| | |
|---|---|
| Build | `npm ci --include=dev && npm run build && npm prune --omit=dev` |
| Start | `npm start` |
| Env | `NODE_VERSION=24`, `NODE_ENV=production`, `MONGODB_URI`, `INGEST_TOKEN`, `DEMO_MODE=true` |

The Blueprint turns **demo mode on**, so any visitor can create demo incidents. For real use, set `DEMO_MODE` to `"false"` in `render.yaml`.

`--include=dev` matters: with `NODE_ENV=production`, a plain `npm ci` skips the devDependencies (Vite, TypeScript) that the client build needs. `npm prune --omit=dev` then removes them, and the test-only packages, so only production dependencies are deployed.

Render puts one proxy in front of the app; in production the server trusts exactly that one hop (`trust proxy` = 1), so rate limits are keyed on each caller's real IP rather than the proxy's.

Indexes, including the partial unique index that prevents duplicate open incidents, are built automatically when the server starts.

## Security

What each finding from the security review became:

| # | Finding | Outcome | Reason / what was done |
|---|---|---|---|
| 1 | Write endpoints have no authentication | **Fixed** for ingest; **accepted** for UI writes | `POST /api/alerts` and `POST /api/deploys` need `Authorization: Bearer <INGEST_TOKEN>`, compared in constant time (`crypto.timingSafeEqual` on SHA-256 digests); `401` otherwise, and production won't start without a token. UI writes (`POST /api/services`, `PATCH /api/incidents/:id/status`) stay open, because user login was out of scope; they are rate-limited, and the "Record a deploy" form is hidden when a token is required. See [Limitations](#limitations) |
| 2 | No rate limiting | **Fixed** | `express-rate-limit`: 600/min per IP for ingest, 60/min for UI writes, both configurable; `trust proxy` = 1 in production so the key is the real client IP behind Render's proxy |
| 3 | No security headers | **Fixed** | `helmet` with a Content-Security-Policy of `default-src 'self'` (plus helmet's defaults such as `script-src 'self'`, `object-src 'none'`); a test checks the built client has no inline scripts and loads only same-origin assets |
| 4 | Stack traces leak if `NODE_ENV` is unset | **Fixed** | `NODE_ENV` defaults to `production`; `.env.example` keeps `development` for local work |
| 5 | Vulnerable `mongodb` driver (dev-only) shipped to production | **Fixed** | Root `overrides` pins mongodb-memory-server's driver to `~7.9.1`; Render's build ends with `npm prune --omit=dev`. `npm audit` reports 0 vulnerabilities |
| 6 | `npm run seed` can wipe the wrong database | **Fixed** | Requires `--yes`, and prints the target database name and host before deleting anything |
| 7 | GitHub Actions pinned by tag, not commit SHA | **Rejected** | The workflow has read-only `contents` permission and uses no secrets, so a hijacked action tag could not push code or leak credentials. Listed under Future work |
| — | `npm audit`: GHSA-qmhq-mh7j-xr7c, GHSA-77w5-j825-v4qm, GHSA-c5cf-gf4q-92vj | **Fixed** | Only ever affected the dev-only `mongodb@7.5.0` used by the in-memory test server; the app's Mongoose already used 7.9.1. Cleared by #5 |
| — | `POST /api/demo/simulate` needs no token (added after the review) | **Accepted** | Demo only: off by default (the route doesn't exist unless `DEMO_MODE=true`, which `render.yaml` sets), reads nothing from the request, writes only to the synthetic `demo-*` services, is limited to 6/min per IP, and keeps at most 50 simulated incidents open. Each call resets the demo services' owner, on-call and runbook, so registering a `demo-*` name first can't plant a link |
| — | Path variants skipped the ingest token and rate limits (found by Security Reviewer after #1 and #2) | **Fixed** | `POST /api/alerts//` and `/api/deploys//` were accepted without a token, and those and `/api/services//` without a rate limit, because the checks matched exact paths in `app.js` while the routes matched more loosely. The checks now sit on the routes themselves. Tests send `//`, `/`, `/./`, upper-case and encoded variants of every write route: each gets `401`, `429` or `404`, never the handler |
| — | Demo incidents could slow the board and crowd out real ones (found by Security Reviewer) | **Fixed** | The 50-incident cap above, and a faster deploy lookup; a test matches 5,000 incidents to 5,000 deploys in under 500 ms |

### Future work

- Pin GitHub Actions to commit SHAs (with Dependabot to keep them current).
- Authenticate people using the UI, then require it for UI writes.

## Limitations

- **UI writes are not authenticated** (user login was out of scope). Anyone who can reach the app can register services and change incident status, within the rate limit. Put Heimdall behind a private network or an authenticating proxy before exposing it publicly.
- Rate-limit counters live in memory, per server process: they reset on restart and aren't shared if you run more than one instance.
- Simulated incidents share the board and summary with real ones, and resolved ones and their deploys are kept in the database, so don't turn on demo mode where real alerts arrive.
- No notifications and no pagination beyond the newest 100 items per list.
