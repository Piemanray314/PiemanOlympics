# Reaction - Grid — Approved design and implementation

Read [Minigame Development Standards](MINIGAME_DEVELOPMENT_STANDARDS.md) before changing this game. Reaction - Simple is the reference for presentation and lifecycle, not a dependency of Grid's implementation.

## Gameplay

The owner approved a borderless 2×2 playfield. All four quadrants initially use Simple's default blue. Each round has one uniformly random red target. Only clicking or tapping that target ends the round. Early clicks and clicks on another quadrant incur the same penalty, without changing the red deadline or resetting the reaction timer. No keyboard gameplay is implemented; menu, navigation, and result buttons remain keyboard accessible.

- **Normal:** wait 1.5–6 seconds, then show one red quadrant; the others stay blue. Each early/wrong click costs 1 point.
- **Hard:** wait 1–6 seconds without fake changes, then show red and three distinct distractor colors simultaneously. Each early/wrong click costs 1 point. Add 2 points to each reaction award before rounding.
- **Pieman:** wait 0.5–8 seconds. For a red wait of `X` seconds, choose a fake-change count uniformly from 0 through `floor((X + 1) / 2)`, matching **Simple's Hard** count rules. Enforce 0.5 seconds between the initial blue state, every fake change, and red. Each fake set has four distinct distractor colors and no red. At the reaction moment, generate one red and three freshly randomized, distinct distractors. Each early/wrong click costs 2 points. Add 4 points to each reaction award before rounding.

Distractors match Simple's pool: light blue, white, yellow, lime, and pink. No quadrant separators, quadrant labels, or hover color changes appear during play. “Click on red” disappears at Pieman's first fake set, or at red if no fake set was selected. In Normal/Hard it disappears when red appears. Score, round, and difficulty remain visible continuously through waiting and red, in their existing positions. They do not intercept gameplay input.

Five successful rounds finish a run. A separate click/tap continues immediately after each intermediate result. Results Return opens the title menu; Play Again starts a fresh run in the selected mode. Hiding the tab or losing window focus discards only the current round and its penalties. Completed rounds remain; Retry Round explicitly restarts the same round number with a fresh schedule. No automatic resume or reaction-time disqualifications.

## Current scoring version 3

Use the approved [shared PCHIP reaction curve](REACTION_SCORING.md) with **t = 300**. It gives 11 base points through 100ms, 5 at 300ms, and 0 at 900ms, approaching −5 with an original-coordinate exponential decay length of 1500ms. Bonuses remain +2/+4, applied before half-away-from-zero rounding. Penalties, raw times, and five-round maximum scores are unchanged. Versions 1 and 2 records remain validated with the legacy formula and stored separately from current rankings.

## Legacy scoring version 2

Version 2 uses the shared PCHIP curve with t = 250. Existing scores remain unchanged; current rankings use version 3. Future scoring/t changes must preserve version 3 and later scores under their original rules.

## Legacy scoring version 1

Interpolate linearly between these base awards, capped at 11 points for 100ms or faster:

| Reaction time | Base points |
| --- | --- |
| 100ms | 11 |
| 140ms | 10 |
| 150ms | 9 |
| 160ms | 8 |
| 175ms | 7 |
| 190ms | 6 |
| 210ms | 5 |
| 240ms | 4 |
| 300ms | 3 |
| 350ms | 2 |
| 400ms | 1 |
| 450ms | 0 |

Beyond 450ms, lose one point per additional 50ms, continuing into negative awards. Add the mode bonus before explicit half-away-from-zero rounding to one decimal. Store awards as integer tenths. Subtract penalties from the running total; clamp only the final run score to zero. Maximum five-round scores are 55/65/75. Raw reaction measurements and averages remain unrounded in storage.

The owner's default for future games is a Hard bonus of 2 and Pieman bonus of 4 unless a game's design specifies otherwise. These are configured locally rather than enforced as a global scoring system.

## Architecture, timing, and records

All implementation files live in `src/games/reaction-grid/`: metadata, pure scoring/state/hit-testing logic, schedule generation and execution, record validation, React presentation, scoped CSS, and Node tests. Registry metadata imports no gameplay. The separate lazy loader fetches Grid only when opened. Grid shares the approved pure reaction-scoring function, site shell, and persistence utilities, with no runtime imports from Reaction - Simple.

Each round's schedule is selected once. Invalid Pieman change times are rerolled; a bounded uniform-slack fallback avoids freezing near the one-second boundary. A cancellable animation-frame loop updates all four cells during one rendering opportunity, then records red onset using `performance.now()`. Late fake sets are deferred or skipped if a 500ms visible gap cannot be maintained; red is never delayed to fit a fake set. Navigation cancels the loop and removes focus/visibility listeners.

Pointer-down counts once per primary left-button/touch gesture. Coordinates relative to the playfield identify the quadrant; exact center lines belong to the right/bottom quadrant. Pointer-up can continue only if the gesture began on an intermediate result. Compatibility click events have no gameplay handler.

Mobile compatibility matches Simple: visible user actions are not blocked by `document.hasFocus()` polling. Actual blur/hidden events still interrupt and cancel the round. Shared run-ID creation falls back when native UUIDs are unavailable, including HTTP phone previews, so record-ID generation cannot prevent Play.

The play area suppresses mobile tap highlights, text selection, and long-press callouts during gameplay. Keyboard focus indicators on menu/navigation controls remain intact. Personal leaderboard entries label Points and show completion date/time in the viewer's locale/timezone; stored completion timestamps remain ISO 8601 UTC.

Records use `piemanolympics:records:reaction-grid:v1`, separate from Simple and legacy player data. Store only completed runs, keeping the best 10 per difficulty/scoring version. Each record includes raw round times, target quadrants, integer-tenths awards, penalties, and the raw average. Ranking is descending final score, ascending raw average, earlier completion timestamp, then lexicographic run ID. The Library's Best is the highest current-version score across difficulties.

Validation recomputes awards, totals, and average and checks modes, target indices, and penalty multiples. Malformed/incompatible data is preserved without overwriting it; blocked storage and failed writes are reported honestly. Online Global/Country/Friends and time filters remain coming-soon placeholders.

## Verification and limitations

Implementation checks passed: all 40 Node tests (including Simple's existing tests), lint, type checking, and production build. Edge browser checks covered mouse and emulated touch in all three modes, all four target positions, completed runs and retries, cue removal, storage corruption/blocking/quota failures, navigation cleanup, refresh, catalog search/category filtering and lazy loading. Layouts were checked at 320, 375, 768, 1366, 1500, 1759, and 1920 pixels. Desktop/mobile title, colored grids, and results were inspected visually. A run with the real browser clock confirmed fractional raw times survive persistence. Simple's existing browser gameplay/layout checks also passed.

Run lint, Node tests, type checking, and production build. Tests cover all scoring anchors and interpolation, negative halves, hit regions, wrong-click timer preservation, five-round transitions, interruptions, bounded scheduling, unique colors, visible gaps, stale callback cancellation, raw records, ranking, storage failures, and isolation from other games.

Browser checks should cover mouse/touch in all modes, immediate continuation, wrong clicks after red, no keyboard reactions, first-fake cue removal, interrupted retries, menu/restart, navigation cleanup, persistence failures, lazy loading, category/search filtering, refresh, and desktop/mobile layouts.

Browser/display/input latency still limits timing accuracy. `performance.now()` records the rendering opportunity, not hardware pixel onset. Real phones and physical window/app switching should be checked manually; automated browser clocks and synthetic visibility events do not establish hardware timing or real mobile app-switch behavior. Color recognition is part of the approved game, so no alternate visual target cue or keyboard quadrant mapping is added.
