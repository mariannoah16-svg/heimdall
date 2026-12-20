# Heimdall — What Changed?

In an outage the first question is **"what changed?"**.

Heimdall receives alerts on a webhook and groups repeats into incidents. It also records deploys. Each incident lists the deploys to the same service in the 30 minutes before its first alert, with the newest marked **"most recent change"**. That deploy is a lead to check first, not a proven cause.

## Stack

- **server/**: Express 5, Mongoose 9, zod 4 (plain JavaScript, ES modules)
- **client/**: Vite, React 19, TypeScript, Tailwind CSS, react-router
- Tests: Vitest, Supertest, mongodb-memory-server, React Testing Library

In production a single Node process serves the API and the built client.

## Getting started

Requirements: Node 24 (see `.nvmrc`) and a MongoDB you can reach (local or Atlas).

```sh
npm install
cp .env.example .env    # then set MONGODB_URI
npm run seed            # optional: sample services, deploys and incidents
npm run dev             # API on :3000, client on Vite's dev port with /api proxied
```

## Scripts (run from the repo root)

| Script | What it does |
|---|---|
| `npm run dev` | Server (watch mode) and client dev server together |
| `npm run build` | Builds the client into `client/dist` |
| `npm start` | Starts the server, which also serves `client/dist` in production |
| `npm test` | Server tests, then client tests |
| `npm run seed` | Resets the database to sample data (refuses in production) |

The API, deployment and usage sections are added as those parts land.
