# Pieman Olympics — Minigame Development Standards

## Purpose

Pieman Olympics is a browser-based collection of independent minigames. Each game may have different mechanics, controls, visuals, difficulty levels, and scoring systems, but all games must integrate with the shared website infrastructure.

The project owner designs the gameplay mechanics and makes final decisions about scoring, presentation, and user experience. Codex is responsible for implementing those designs, identifying ambiguities, maintaining code quality, and suggesting improvements when appropriate.

## 1. Game Architecture

- Each minigame must be self-contained in its own directory under the existing game structure.
- Keep game-specific logic, UI, styles, assets, configuration, and tests together when practical.
- Avoid modifying other games when adding or updating a game.
- Register games through the existing typed game registry.
- Use the existing application architecture, navigation, theme, and conventions.
- Do not introduce a new framework or major dependency without explaining why and obtaining approval.
- Separate game logic from rendering wherever practical, especially scoring, randomization, and state transitions.
- Games should be independently maintainable and removable without breaking unrelated games.

## 2. Game Navigation and Lifecycle

Selecting an available game from the library must open that game's dedicated page within Pieman Olympics.

Only one game may be active at a time.

- Load or mount only the selected game's implementation when practical.
- Prefer lazy loading for game implementations.
- Unmount the previous game when navigating away.
- Stop timers, animation loops, event listeners, audio, and other resources when leaving a game.
- Prevent background gameplay after navigation.
- Avoid duplicate game instances.
- Do not allow inactive games to consume unnecessary resources.

The shared game page should include:

- A return-to-library button.
- The game's title.
- A reserved area for future player/profile statistics.
- A central gameplay area.
- Reserved leaderboard areas on desktop.
- Leaderboards below the gameplay area on mobile.

Each game may customize its internal play area without replacing the shared website shell.

## 3. Shared Game Page Layout

The game page should be responsive.

On desktop:

- The main game area should receive visual priority.
- Side regions should accommodate future leaderboards.
- Game controls and score displays must remain easy to read.
- Avoid advertisements or decorative elements interfering with gameplay.

On mobile:

- The game area should remain usable.
- Leaderboards should appear below the game area.
- Avoid horizontal overflow.
- Account for touch controls where appropriate.
- Do not assume every game can use the same aspect ratio.

Each game may have a different preferred aspect ratio or minimum practical size. The shared layout must accommodate this without forcing all games into an identical canvas.

## 4. Leaderboard Architecture

Prepare a reusable leaderboard interface with:

- Top 10 entries.
- Geographic filters: Global, Country, Local.
- Time filters: Daily, Weekly, Monthly, Yearly, All Time.
- A clear score display and ranking order.
- Space for future usernames, profiles, and other metadata.

Do not implement a real online leaderboard, authentication, geolocation, or database until requested.

For now, implement local personal records where applicable.

Important distinctions:

- Local browser storage is not the same as the future geographic "Local" leaderboard.
- Do not pretend locally stored results represent global, national, or regional rankings.
- Do not fabricate online players or scores.
- Unavailable leaderboard scopes should be clearly labeled as unavailable or coming soon.
- Different games and difficulty modes may require separate leaderboards.
- Each game must explicitly define whether higher or lower scores are better.
- Ties should use a documented, deterministic ordering rule.

Design score records so that online leaderboards can be introduced later without requiring game-specific UI rewrites.

## 5. Local Score Persistence

Use the existing local storage infrastructure.

Every completed game result should be represented by a structured record when applicable.

Potential fields include:

- Game ID.
- Difficulty or mode ID.
- Final score.
- Completion timestamp.
- Relevant summary statistics.
- Game-specific result details.
- Scoring version.

Do not require every game to use exactly the same game-specific result fields.

For games with personal top-10 rankings:

- Save only valid completed runs.
- Keep the best 10 scores per game and difficulty, unless otherwise specified.
- Sort according to the game's ranking rules.
- Use deterministic tie handling.
- Preserve relevant result metadata.
- Validate data read from storage.
- Handle malformed data and storage failures gracefully.
- Never allow one game's storage errors to break the entire website.

Use versioned data structures where appropriate. Do not silently reinterpret old scores if a game's scoring system changes.

Local records are personal records, not trustworthy competitive submissions. Future online scores will require separate validation and anti-cheat measures.

## 6. Standard Game Lifecycle

Unless the game's design specifies otherwise, use the following conceptual states:

1. Title/Menu
2. Ready/Waiting
3. Active Gameplay
4. Round Result
5. Final Results

Games may add or omit states as necessary.

A game should support:

- Starting a new run.
- Completing its defined rounds.
- Displaying intermediate feedback when appropriate.
- Displaying final results.
- Restarting.
- Returning to the library.
- Cleaning up correctly when the player leaves.

Avoid invalid state transitions, overlapping timers, repeated score submissions, or accidental double inputs.

## 7. Timing and Input Accuracy

For reaction-time, rhythm, precision, and other timing-sensitive games:

- Use a monotonic high-resolution clock such as performance.now() for elapsed-time measurements.
- Do not use Date.now() for precision timing.
- Distinguish scheduled events from the actual time a visual state changes.
- Account for browser rendering and scheduling limitations.
- Prevent duplicate inputs from being counted.
- Handle pointer, mouse, touch, and keyboard input intentionally.
- Prevent accidental scrolling, text selection, or default browser interactions when they would disrupt gameplay.
- Do not count inputs made while a game is inactive.
- Avoid introducing predictable timing patterns when randomness is part of the game.

Browser timing is not laboratory-grade. Do not claim precision beyond what the browser can reasonably measure.

## 8. Scoring Rules

Scoring must be deterministic, testable, and faithful to the owner's specifications.

- Keep scoring formulas separate from visual components.
- Do not silently invent missing scoring rules.
- Ask for clarification when an ambiguity materially affects gameplay or scoring.
- Clearly distinguish raw results, bonuses, penalties, round scores, and final scores.
- Define rounding behavior explicitly.
- Apply score caps and minimums exactly as specified.
- Do not introduce hidden multipliers or balancing changes without approval.
- Preserve scoring-version information for stored records.

Whenever practical, create automated tests for boundary values and unusual cases.

## 9. Visual Design

Follow the existing Pieman Olympics visual identity for the shared website shell.

Individual games may have their own colors, layouts, effects, and visual styles.

- Keep game-specific CSS scoped to that game.
- Avoid leaking styles into other games.
- Prioritize readability and responsiveness.
- Provide visible interactive states.
- Avoid unnecessary animations that interfere with timing-sensitive gameplay.
- Maintain reasonable keyboard accessibility.
- Avoid making important game information depend on color alone when practical.

The owner may supply mockups, images, or descriptions. Treat these as design references and implement them faithfully.

Do not redesign unrelated website sections without permission.

## 10. Testing and Quality Assurance

For each new game:

- Test scoring formulas.
- Test state transitions.
- Test restart behavior.
- Test navigation away during gameplay.
- Test timer and event-listener cleanup.
- Test local record persistence.
- Test corrupted or unavailable storage.
- Test desktop and mobile layouts where practical.
- Test rapid or repeated input.
- Test edge cases specific to the game.
- Run the repository's existing lint, test, type-check, and build commands.

Use browser automation when available and useful. Do not claim to have visually tested the game if no browser inspection occurred.

## 11. Workflow for Adding a New Game

When the owner describes a new game:

1. Inspect the current repository and existing game conventions.
2. Identify the intended mechanics, controls, difficulty modes, scoring, and result presentation.
3. Identify any material ambiguities or contradictions.
4. Reuse shared infrastructure wherever appropriate.
5. Propose a concise implementation plan.
6. Ask only the questions necessary to avoid implementing the wrong behavior.
7. Implement the game in its own directory.
8. Register it in the library.
9. Integrate it with the shared game page and local records.
10. Add relevant automated tests.
11. Run appropriate checks.
12. Summarize the changes, tests, assumptions, and any limitations.

For substantial new games, present the implementation plan and wait for approval before coding, unless the owner explicitly requests immediate implementation.

Do not turn every small change into a lengthy planning exercise.

## 12. Long-Term Maintainability

The website may eventually contain dozens or hundreds of games.

Favor:

- Independent game modules.
- Reusable shared UI.
- Small, understandable interfaces.
- Lazy loading.
- Minimal dependencies.
- Explicit game metadata.
- Stable storage formats.
- Clear documentation.
- Testable game logic.

Avoid building speculative systems for multiplayer, anti-cheat, achievements, currencies, accounts, or online infrastructure before those features are needed.

The goal is a flexible, enjoyable minigame arcade, not an unnecessarily complicated software framework.