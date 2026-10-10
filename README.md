# Pieman Olympics

A collection of fun, silly browser minigames for casual or competitive play, built with React, TypeScript, and Vite. Four reaction games are playable, with personal records saved in your browser. Profiles and online leaderboards are coming soon. The site is entirely client-side.

## Run locally

Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite.

## Production

```sh
npm run build
npm run preview
```

The build outputs to `dist/`. The public site uses the existing Cloudflare Workers deployment.

## Checks

```sh
npm run lint
npm test
npm run typecheck
npm run build
```
