# Pieman Olympics

A collection of fun, silly browser minigames for casual or competitive play, built with React, TypeScript, and Vite. Twenty-six minigames are playable, with personal records saved in your browser. The optional Cloudflare Worker/D1 backend supports Discord profiles and global leaderboards; guests can keep playing locally.

AI-assissted implementation.

## Run locally

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite.

For the local API, build assets and initialize the local database, then start the Worker in a second terminal:

```sh
npm run build
npm run db:local
npm run dev:api
```

Vite uses `http://localhost:5173` and proxies API/OAuth requests to the local Worker on port 8787. Discord login needs local credentials in ignored `.dev.vars` (see `.dev.vars.example`) and the matching callback registered with Discord. `npm run test:local-api` checks the running local API using disposable test accounts.

## Build and static preview

```sh
npm run build
npm run preview
```

The build outputs to `dist/`. `npm run preview` previews static assets locally. The public site uses the existing Cloudflare Worker and domain.

Environment files are explicitly named `wrangler.local.jsonc`, `wrangler.staging.jsonc`, `wrangler.production.jsonc` and `wrangler.preview.jsonc`. `npm run check:environments` validates isolation. Local secrets and generated databases are Git-ignored; `.dev.vars.example` contains empty placeholders only. Remote migrations and production release operations require separate owner approval.

## Discord announcements

Discord world-record announcements use the existing Worker and a D1 outbox (migration `0016`). They are disabled by default. After separately approved target migration/secret setup, pin a distinct `DISCORD_RECORD_WEBHOOK_ID` per environment and enable `RECORD_ANNOUNCEMENTS_ENABLED` in its explicit config. Store `DISCORD_RECORD_WEBHOOK_URL` only as that Worker's Cloudflare secret (local test values go in ignored `.dev.vars`); use separate test and production channels. OAuth is unchanged. Pending events are sent after commit and recovered by the hourly schedule. Rate-limit rejections retry with a persisted cooldown; ambiguous timeouts/server failures are retained as `uncertain` for inspection using the event ID in the embed, rather than automatically posting duplicates. Permanent failures remain in the outbox. Account deletion cascades to these events.

## Checks

```sh
npm run lint
npm test
npm run typecheck
npm run build
npm run check:environments
```

`npm run check` runs all of these checks.
