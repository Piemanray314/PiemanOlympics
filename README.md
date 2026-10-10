# Pieman Olympics

A party-games-esque collection of fun, silly browser minigames for casual or competitive play, built with React, TypeScript, and Vite. Reaction - Simple, Reaction - Grid, Reaction - Circles, and Reaction - Sound are playable in three difficulties, with personal top-10 records saved in this browser. Other game entries, profiles, and online leaderboards are coming soon. Everything remains client-side, without accounts, database, online scores, or multiplayer.

The project owner is the lead designer and decides gameplay mechanics, user experience, and visual direction.

## Setup and development

Use Node.js 24 LTS and npm. Node 24 runs the TypeScript tests directly with its built-in test runner; no test framework is installed.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. To inspect the production bundle locally:

```sh
npm run build
npm run preview
```

## Checks

```sh
npm run lint
npm test
npm run typecheck
npm run build
```

Tests cover registry integrity, storage, game scoring, rounding, schedules, state transitions, and personal rankings. `typecheck` checks both application and test code. Production builds retain the existing TypeScript check and Vite output in `dist/`. Tests use Node's built-in runner and are excluded from the browser bundle. Manually verify category filters, keyboard navigation, browser back/forward, refresh, and narrow screen layouts after UI changes.

## Architecture

- `src/App.tsx`: small application shell with hash navigation (`#home`, `#library`, `#profile`, `#leaderboards`, `#game/<game-id>`). The default landing page is Home. Hash navigation requires no server route rewrites or routing dependency.
- `src/pages/HomePage.tsx`: centered welcome panel and navigation cards for Library, Profile, and Leaderboards.
- `src/pages/LibraryPage.tsx`: searchable, category-filtered game catalog. The welcome panel is kept on Home so the catalog stays focused.
- `src/components/`: shared presentation components.
- `src/pages/`: page composition and page-local UI state.
- `src/games/categories.ts`: category identifiers and labels.
- `src/games/registry.ts`: explicit, typed metadata registry.
- `src/games/loaders.ts`: separate explicit lazy loaders, invoked only when a game is opened.
- `src/pages/GamePage.tsx` and `src/components/GameLayout.tsx`: selected-game loading and reusable responsive game shell.
- `src/games/reaction-simple/`: the first game's UI, scoped styles, pure scoring/state/schedule logic, record validation, and tests.
- `src/games/reaction-grid/`: independent 2×2 reaction game with its own UI, styles, scoring, schedules, hit testing, validation, and tests.
- `src/games/reaction-circles/`: independent timed-circle game with geometry, spawning, UI, validation, and tests.
- `src/games/reaction-sound/`: independent audio reaction game with supplied clips, decoded-buffer playback, schedules, UI, validation, and tests.
- `src/games/placeholders.ts`: temporary entries, not approved game designs.
- `src/types/`: shared game metadata, local-record interfaces, and score formatting.
- `src/data/`: browser storage access and validation.
- `src/assets/`: imported shared assets, as needed.
- `public/`: static files served as-is, as needed.
- `tests/`: lightweight registry and storage tests.

Keep each future game in `src/games/<game-id>/`, with its metadata, pure game logic, presentation, and game-specific assets together. Do not create empty game modules ahead of approved designs.

### Registering a future game

1. Agree on the game's design with the project owner.
2. Create a metadata module that satisfies `GameMetadata`, with a unique stable ID, display name, description, category, icon, optional thumbnail, and status.
3. Import only that metadata into `registry.ts`. The homepage automatically displays registered entries.
4. Add a React lazy loader to `src/games/loaders.ts`, for example `lazy(() => import('./<game-id>/Game'))`. Use `GameLayout` for the shared shell; define the game's record validator and comparator separately from UI.

Metadata must never import game implementation modules, including through barrel files. Available game cards link to their dedicated page and display the best current-version score across difficulties; unknown IDs show a return-to-library state. Games must cancel their resources when unmounted.

## Game development standards

Read [Minigame Development Standards](docs/MINIGAME_DEVELOPMENT_STANDARDS.md) before planning or changing a game. It contains the owner's requirements for implementation, scoring, lifecycle cleanup, local records, shared layout, and testing. [AGENTS.md](AGENTS.md) makes this a required reference for future coding agents.

## Visual theme

The base visual theme uses flat blue surfaces, crisp borders, and simple geometric accents. Theme variables at the top of `src/index.css` control colors, spacing, borders, and hover states. Individual games can use their own styles within this general direction. Hover highlights are immediate; there are no decorative animations or click transitions.

The library adds a light Japanese print-inspired touch with compact labels, ruled notes, and decorative kaomoji. Search matches game names and descriptions, ignoring case and surrounding whitespace, and combines with the selected category. Clear search keeps the category; the empty-state reset clears both.

Geometric framing and paired symbols add detail without extra explanatory text. Static pale-blue shape rails fill the outer margins on wide screens and are hidden below 1240px; suit cards with matching connectors appear from 1500px where there is room. They follow the document when scrolling, are decorative, are excluded from assistive navigation, and never intercept input. The small chaos caption shares the library title's baseline and wraps naturally when needed.

The site's voice is casual and playful; game descriptions stay informative. Decorations use text symbols and kaomoji, not emoji. The geometric Outfit variable font is self-hosted in `public/fonts/`, with its SIL Open Font License included in `OFL.txt`. The Latin webfont came from [Fontsource Outfit 5.1.0](https://cdn.jsdelivr.net/npm/@fontsource-variable/outfit@5.1.0/files/outfit-latin-wght-normal.woff2); kaomoji and non-Latin symbols use system fallbacks.

## Local records

The `piemanolympics:player:v1` localStorage entry contains only a schema version and score records (`gameId`, finite numeric `score`, and `recordedAt`). There are no XP, level, rating, percentile, or score-comparison rules. Games will define score meaning later.

`loadLocalPlayerData()` validates data and returns an empty record for missing, corrupt, incompatible, or inaccessible storage without rewriting it. `saveLocalPlayerData(data)` returns a boolean so future callers can report persistence failures. Nothing writes player data simply by visiting a page. Records are specific to this browser and origin; clearing site data removes them. There is no online submission.

Completed games use separate versioned `piemanolympics:records:<game-id>:v1` storage, preserving the legacy player schema above. Shared record utilities validate, rank, deduplicate, and retain the best 10 per difficulty/scoring version. Games define their own details and ranking direction. Malformed/incompatible data is left untouched; unavailable storage or failed writes are reported honestly.

Reaction - Simple preserves raw round times, awards, penalties, and average time. See [its implementation decisions and limitations](docs/REACTION_SIMPLE_IMPLEMENTATION.md) and [original specification](docs/REACTION_SIMPLE_SPECIFICATION.md). Its exact halfway awards round away from zero. Hiding the tab or losing focus interrupts only the current round and requires an explicit retry.

Reaction - Grid uses clicks/taps to select the red quadrant, with early/wrong-click penalties and its own parameter for the shared reaction scoring curve. See [its approved design, controls, and limitations](docs/REACTION_GRID_IMPLEMENTATION.md). Its records are independent of Simple, with the same raw-timing, rounding, interruption, and storage-failure safeguards.

## Cloudflare deployment

The existing public deployment is hosted on Cloudflare Workers. This repository contains no Wrangler configuration, deployment script, or CI workflow; deployment settings are managed outside the tracked source and were not changed during foundation setup.

The existing production build command remains `npm run build`, with output in `dist/`. Keep the existing Cloudflare project's build, asset publishing, and deployment settings. Use its established deployment process; verify the library, filters, hash navigation, and refresh on the deployed site afterward. Do not introduce or replace Workers configuration without inspecting the actual deployment settings first.

Reaction games use the parameterized, unrounded PCHIP curve in `src/scoring/reactionScore.ts`. See [Shared reaction scoring](docs/REACTION_SCORING.md) for parameters, rounding, numerical behavior, and legacy record compatibility.

[Reaction - Circles](docs/REACTION_CIRCLES_IMPLEMENTATION.md) replaces circles at timed intervals. Click/tap only red; misses are free. Its self-contained implementation lives in `src/games/reaction-circles/` and uses the shared reaction curve with t = 360.

[Reaction - Sound](docs/REACTION_SOUND_IMPLEMENTATION.md) uses t = 220. Normal/Hard react to Pop; Pieman reacts to the second Pop. Its game-local Web Audio engine handles preparation, codec fallbacks, overlapping playback, interruptions, and cleanup without new dependencies. Physical audio latency and audibility require device testing.
