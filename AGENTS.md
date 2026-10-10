# PiemanOlympics agent guidance

## Goals and authority

PiemanOlympics is a personal collection of original casual browser minigames that may eventually grow into a competitive platform.

The project owner is the lead game designer and makes final decisions about gameplay mechanics, user experience, and visual design. Do not invent substantial features, game mechanics, scoring rules, progression systems, or a strong visual aesthetic without approval. Explain significant architectural decisions and respect the requested scope.

The current website is client-side only, with Reaction - Simple, Reaction - Grid, Reaction - Circles, and Reaction - Sound as playable minigames. There are no accounts, database, online score submissions, or multiplayer. Player level and skill rating are future concepts, not current implementation requirements.

## Minigame development standards

Before planning, implementing, or updating any minigame, read and follow [Minigame Development Standards](docs/MINIGAME_DEVELOPMENT_STANDARDS.md). Reference the relevant requirements in the implementation plan and verification. This document records the owner's standards for game architecture, lifecycle and cleanup, shared layout, leaderboards, local records, timing, scoring, design, testing, and approval workflow.

Apply shared infrastructure requirements as approved games need them; documenting future capabilities does not authorize implementing speculative systems now. Keep the current local data model minimal until an approved game's requirements call for mode IDs, scoring versions, or result metadata.

## Architecture

- `src/App.tsx` owns the shell and simple hash navigation.
- `src/pages/` composes pages; `src/components/` contains shared UI.
- Home is the default landing page with the centered welcome panel and destination links. Library is a separate page containing search, category filters, and the metadata-driven catalog; keep these page responsibilities separate.
- `src/games/registry.ts` holds metadata only; `categories.ts` defines categories.
- Future games live independently in `src/games/<game-id>/`, with their own metadata, logic, UI, and assets.
- Keep game logic separate from presentation. Prefer pure logic where useful.
- The homepage must not import gameplay implementations. Metadata modules must not import them, even through barrel exports. `src/games/loaders.ts` contains explicit React lazy loaders; `src/pages/GamePage.tsx` mounts only the selected game at `#game/<game-id>`.
- `GameLayout` supplies the shared game shell; leaderboard components distinguish personal browser records from unavailable online geographic/time views. Games own their play area, lifecycle, validation, ranking rules, and scoring precision.
- `src/types/` holds shared interfaces; `src/data/` owns local persistence.
- `src/assets/` is for imported shared assets; `public/` is for static assets served as-is.
- `tests/` and game-local `*.test.ts` files use Node's built-in test runner. `tsconfig.tests.json` type-checks them separately from the browser app.

## Conventions

Prefer simple, maintainable TypeScript and React implementations. Avoid unnecessary dependencies and speculative abstractions. Use semantic HTML, keyboard-accessible controls, visible focus states, and responsive layouts. Preserve the owner's flat blue geometric theme with a light Japanese print-inspired touch: compact labels, ruled sections, and occasional decorative kaomoji and stars, without information overload. Use the shared CSS variables for colors, spacing, borders, and hover states. Individual games may have their own styles within this general direction.

Use stable, unique game IDs and typed metadata. Placeholder library entries are not approved game designs. Register metadata explicitly; do not auto-discover or eagerly import all game modules.

Keep the site's voice chill, silly, and welcoming (for example, “Are YOU a certified pieman?”); keep game descriptions descriptive. Use occasional text symbols and kaomoji, never emoji. The base typeface is the self-hosted geometric Outfit font; preserve its bundled license and theme font variables.

Prefer geometric framing and color over redundant explanatory labels. Frame short playful phrases with symbols on both sides. Wide-screen margin decorations are static and hidden on smaller screens; do not add animations or leaderboard panels there without an approved design.

Keep local records limited to approved game requirements. The legacy player schema remains unchanged; `src/data/gameRecords.ts` stores versioned, per-game run records with game-supplied validation and deterministic ranking, partitioned by difficulty and scoring version. Do not add speculative XP, levels, or ratings. Validate storage input, handle blocked storage and write failures, and never claim a record was saved when persistence failed. Malformed or incompatible record storage must not be silently overwritten.

Keep score, round, and difficulty visible throughout active reaction rounds, including red, without hiding or removing the HUD at red onset. Gameplay cues may follow each game's approved rules.

Reaction games use the approved shared, unrounded PCHIP base curve in `src/scoring/reactionScore.ts`. Read [Shared reaction scoring](docs/REACTION_SCORING.md) before changing scoring. Simple uses t = 200 (version 4); Grid uses t = 300 (version 3). This is the default formula for the reaction category; other categories may use different formulas. Keep difficulty bonuses and rounding separate. The current Simple version 4 and Grid version 3 are the preservation baseline: future formula or t changes must retain original scores under their original versions. Keeping older records is optional; do not reinterpret their scores.

For Reaction - Simple, consult [the original specification](docs/REACTION_SIMPLE_SPECIFICATION.md) and [the approved implementation decisions](docs/REACTION_SIMPLE_IMPLEMENTATION.md). Later owner revisions in the implementation document take precedence over the original brief, including Hard's start/end spacing, Space-only keyboard input, Return to title, and Friends scope. Preserve unrounded reaction times, use explicit half-away-from-zero rounding for reaction awards, and discard only the active round (including its penalties) on visibility/focus loss. Retry is explicit; no automatic resume or reaction-time disqualifications.

For Reaction - Grid, consult [its approved design and implementation](docs/REACTION_GRID_IMPLEMENTATION.md). Keep each game self-contained; Simple is a reference, not a runtime dependency for other games. Grid reactions use clicks/taps only; wrong clicks leave the red timer running. Pieman uses Simple's Hard change-count and 500ms spacing rules. Games in the same category use the same icon. Unless the owner specifies otherwise, Hard adds 2 points and Pieman adds 4 to each base reaction award; keep this game-local and do not invent bonuses for games with unrelated scoring.

Follow existing formatting: single quotes, no semicolons, type-only imports where appropriate. Keep changes small and reviewable. Do not make unrelated changes.

For Reaction - Circles, consult [its approved design and implementation](docs/REACTION_CIRCLES_IMPLEMENTATION.md). Spawns replace earlier circles; misses are free, wrong-circle hits penalize, and only red ends a round. Pieman counts pairs (1–9) and has exactly one red with a non-red partner. Circle radius is one fifth of playfield height; keep circles enclosed and simultaneous pairs non-overlapping. Use t = 360 (version 2) and preserve original version 1 records with t = 300.

For Reaction - Sound, consult [its approved design and implementation](docs/REACTION_SOUND_IMPLEMENTATION.md). Use t = 220 (version 1), clicks/taps inside the playfield, and 1/1/2 premature penalties. Normal/Hard react to Pop; Pieman reacts to the second Pop and stops there. Keep all visuals/HUD unchanged at audio onsets. Decode before starting, resume audio from user gestures, support overlapping sources and WAV fallbacks, and stop/dispose audio on completion, interruption, or navigation. Preserve original scores if scoring changes; document audio latency limitations.

## Deployment and verification

Preserve the working Cloudflare Workers deployment. The Vite build command is `npm run build`; the output directory is `dist/`. No tracked Wrangler configuration or deployment workflow currently exists. Inspect actual external deployment settings before proposing deployment changes; never replace the scaffold or infer missing settings.

After relevant changes run:

```sh
npm run lint
npm test
npm run typecheck
npm run build
```

Use Node.js 24 LTS for the direct TypeScript tests. Add focused behavioral tests when they meaningfully protect changes; do not introduce a large framework without explaining why. For UI work, check category filtering, navigation, refresh, keyboard access, and narrow layouts in a browser. Report checks performed and any limitations honestly.

## Tooling and Workflow Recommendations

The project owner is relatively new to modern web development and AI-assisted development. They are familiar with programming concepts but may not know which development tools, integrations, or workflows are available.

Proactively identify opportunities where development tools or integrations would meaningfully improve the project.

Consider the following when relevant:

- **Codex Skills:** Suggest specialized skills when they could improve recurring workflows, frontend development, testing, deployment, documentation, or other project tasks.
- **MCP Servers:** Suggest external tool integrations when they would provide useful capabilities, such as browser automation, repository management, database inspection, or deployment diagnostics.
- **Git Worktrees and Branches:** Recommend isolated development environments when multiple agents or independent features are being developed simultaneously, or when experimental changes could interfere with stable code.
- **Automations:** Suggest automated workflows when recurring maintenance, testing, monitoring, or repetitive development tasks justify them.
- **GitHub Integrations:** Recommend pull requests, GitHub Actions, issue tracking, or other repository features when they would meaningfully improve collaboration, testing, deployment, or project organization.
- **Browser Testing:** Recommend Playwright or equivalent browser automation when testing visual layouts, responsiveness, navigation, and gameplay interactions becomes important.
- **Other Tools:** If a useful tool or workflow has not been explicitly mentioned, feel free to recommend it.

### Recommendation Guidelines

1. Do not assume the project owner knows these tools exist.
2. Briefly explain what a recommended tool does, why it would help, and whether it is free or paid.
3. Recommend tools at the point when they become useful, not months in advance.
4. Do not install new dependencies, connect external services, or substantially modify workflows without approval.
5. Avoid unnecessary tooling and overengineering.
6. Prefer existing tools and simple solutions when they are sufficient.
7. Do not repeatedly recommend tools that have already been considered and rejected unless circumstances materially change.
8. Distinguish between essential tools and optional improvements.

The goal is to help the project owner discover useful capabilities without requiring them to research or remember every available development tool.

**Important:** Tool recommendations should not interrupt routine coding tasks unnecessarily. Mention them when there is a concrete benefit, not in every response.
