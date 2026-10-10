# Reaction - Simple — Implementation decisions

Read the [owner's original specification](REACTION_SIMPLE_SPECIFICATION.md) and [minigame development standards](MINIGAME_DEVELOPMENT_STANDARDS.md) before changing this game.

## Approved clarifications

- Losing window focus or hiding the tab discards the active round and its penalties. Completed rounds are preserved. Show **Round interrupted** with **Retry Round**; retry the same round number with a fresh schedule. Never automatically resume.
- Reaction awards use explicit round-half-away-from-zero at one decimal place, including negative halfway awards. Preserve raw reaction times for scoring and records; round only displayed milliseconds.
- No reaction-time disqualifications or anti-cheat restrictions are implemented.
- Subsequent owner revisions: results **Return** opens the game's title screen; input uses clicks/taps/Space only; a fresh pointer gesture can continue immediately, without a double-click cooldown. Red has no central instruction text; score, round, and difficulty remain visible continuously through waiting and red. Zero penalties are omitted.
- Hard partitions must now be at least 500ms from the initial blue state, one another, and red. Invalid sets are rerolled. After bounded retries, uniform slack sampling produces a valid set without freezing near the one-second limit. Late distractors are deferred or skipped if they cannot maintain the visible gap; red is never postponed.
- Leaderboard scope options are now Global, Country, and Friends. Wide-screen leaderboards overlay the decorative gutters; narrower layouts place them below the centered gameplay area. The game header aligns with the normal central content.
- Keep the existing Reaction and reflexes category. Normal premature clicks cost 1 point, as explicitly specified, even though its original short description does not mention penalties.
- Pieman has no “Wait for red” cue. Play areas suppress mobile tap highlights, selection, and long-press callouts during gameplay while retaining keyboard focus indication.

## Current shared scoring

The current scoring version is **4**, using the approved [shared PCHIP reaction curve](REACTION_SCORING.md) with **t = 200**. Add game-local difficulty bonuses before half-away-from-zero rounding. Current rankings and catalog Best use version 4; versions 1–3 remain validated and stored under their original formulas. Raw times, penalties, and maximum five-round scores are unchanged.

## Earlier scoring and catalog revisions

Scoring version **3** was the previous curve. Awards through 220ms remain identical to version 2 (including 5 points at 200ms and 4 at 220ms). Between 220ms and 300ms, subtract one point per 40ms: 3 at 260ms and 2 at 300ms. Above 300ms, subtract one point per 50ms: 1 at 350ms, 0 at 400ms, continuing into negative awards. Interpolate linearly before adding the unchanged difficulty bonuses and applying half-away-from-zero rounding. At that time, rankings and catalog Best used version 3; versions 1 and 2 remain validated and stored under their original formulas.

The title menu reserves the longest difficulty description's wrapped height at each screen width, keeping the play area and controls steady when changing modes. Final results center reaction time and award as two equal columns, with penalties immediately to the award's right without changing either column's position.

Scoring version 2 caps the Normal award at 11 points through 100ms. Between 100ms and 130ms, subtract `(reactionMs - 100) / 30` points from 11; from 130ms through 160ms, subtract `(reactionMs - 130) / 10` from 10. Above 160ms the existing 20ms-per-point curve remains unchanged. Add the existing Hard/Pieman bonuses of 2/4 before rounding. Five-round maxima are 55/65/75. The Normal random wait is now 1.5–6 seconds; Hard remains 1–6 and Pieman 0.5–8.

Version 1 records are validated against their original formula and retained. Version 2 was used for the preceding catalog/scoring revision. Best is the highest score across all difficulties under the current rules; missing/unavailable records display an em dash. The catalog reads only the shared record envelope and score fields, without importing gameplay. Available cards are whole-card links. Instructions show penalties, Space input, and the selected mode's maximum in three compact lines.

## Reference structure

- `metadata.ts`: registry-only metadata, with no implementation imports.
- `logic.ts`: pure scoring, integer-tenths totals, explicit state transitions, and result types.
- `schedule.ts`: complete random schedules and a cancellable single animation-frame loop.
- `records.ts`: completed-run validation and deterministic comparison.
- `ReactionGame.tsx` / `reaction.css`: state presentation, scoped surface colors, input, focus/visibility handling, and integration with the shared shell and records.
- Game-local `*.test.ts`: Node tests; they are excluded from the application build and separately type-checked.

The shared `GamePage` lazy-loads the selected implementation. `GameLayout` places gameplay first in DOM order and keeps its width/alignment identical to the Home and Library content. At 1500px and wider, personal records float over the left decorative gutter and online placeholders over the right; below that width, both appear below gameplay to preserve readable panels. Games control their play area's dimensions; the shared shell imposes no aspect ratio.

## Timing and input

Each round gets its complete schedule before execution. The red deadline never changes after a premature input. A single `requestAnimationFrame` loop reads `performance.now()` and updates the surface DOM directly. Red onset is recorded immediately after applying red during that rendering opportunity, rather than pretending the scheduled deadline was the actual onset.

This is not a hardware measurement of when pixels reach the monitor. Display refresh, paint/compositor delays, browser clock precision, device input latency, and system load affect results. Several close Pieman partitions can fall in the same frame; the last due distractor is displayed, and red takes precedence at its deadline. The generated schedule retains the specified partition rules even when the display cannot present every transition.

Pointer-down records reactions and penalties once per primary left-button/touch gesture. Pointer-up can continue only if that same gesture began on a round-result screen. The resulting compatibility click does nothing. A separate click/tap can continue immediately, including within a browser double-click sequence. Space provides keyboard input with held-key repeat suppressed; Enter is ignored inside the play area. No numeric reaction-time threshold is used.

Navigation cancels the frame callback and removes the game's visibility/blur listeners. Title, interrupted, round-result, and final screens have no gameplay frame loop.

Mobile compatibility: a visible user action can start/retry/continue without requiring `document.hasFocus()`, which can report false in mobile browsers or embedded views. Actual window blur and tab hiding still interrupt the active round. Shared run-ID generation uses native UUIDs when available, random bytes otherwise, with a local-only fallback if crypto is unavailable; missing `crypto.randomUUID()` on HTTP phone previews cannot block Play.

## Records and ranking

Existing `piemanolympics:player:v1` data is untouched. Game records use `piemanolympics:records:<game-id>:v1` with a versioned envelope and game-specific validation. The shared repository reuses the existing safe browser-storage accessor and injection interface.

Reaction records include run ID, game/difficulty IDs, completion timestamp, scoring version, final score, raw average reaction time, and all five raw round times with integer-tenths awards and integer penalties. Only completed runs are submitted, once per run. Keep the best 10 for each difficulty/scoring version.

Completion timestamps are stored as ISO 8601 UTC strings from `toISOString()`. Personal leaderboard entries show Points and the completion date/time in the viewer's locale and timezone, to minute precision. Display formatting never rewrites stored timestamps.

Ranking is descending final score, ascending raw average reaction time, ascending completion timestamp, then lexicographic run ID. Final scores are clamped to zero; running totals and individual awards are not clamped. Unrounded times are preserved through JSON round trips.

Malformed/incompatible storage is unavailable and is never silently overwritten. Write failures are reported on results. A future scoring update must explicitly validate/migrate or preserve old versions; do not reinterpret them using a new formula. Geographic and time-filtered online views remain honest coming-soon placeholders; personal records are All Time for this browser only.

## Verification and manual checks

Run `npm run lint`, `npm test`, `npm run typecheck`, and `npm run build`. Browser checks should cover all three modes, five-round completion, premature and rapid inputs, keyboard/touch, visibility/focus interruption, explicit retry, restart, navigation cleanup, persistence, unavailable storage, and responsive layout.

Manually check color distinction and tap comfort on actual phones, behavior when switching apps/windows, and timing feel on the intended monitors and browsers. Automated browser clocks make interaction checks repeatable but do not measure real display/input latency.
