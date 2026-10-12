# Pieman Olympics

A collection of fun, silly browser minigames for casual or competitive play, built with React, TypeScript, and Vite. Nineteen minigames are playable, with personal records saved in your browser. The optional Cloudflare Worker/D1 backend supports Discord profiles and global leaderboards; guests can keep playing locally.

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

Environment files are explicitly named `wrangler.local.jsonc`, `wrangler.staging.jsonc`, `wrangler.production.jsonc` and `wrangler.preview.jsonc`. Staging is active; production configuration is prepared with submissions disabled, awaiting approved activation. `npm run check:environments` checks isolation; `node tooling/environments.ts staging` or `production` checks the verified account, origin and database. Named remote deploy/migration scripts require explicit owner approval before use. Deployments require `dev` for staging or `main` for production; approved migrations can run from the reviewed checkout before a release is merged. Every production push/merge requires owner approval; GitHub rulesets are not enforced on the current private-repository plan. Local secrets, environment files and generated databases are Git-ignored; `.dev.vars.example` contains empty placeholders only.

## Checks

```sh
npm run lint
npm test
npm run typecheck
npm run build
npm run check:environments
```

`npm run check` runs all of these checks.
