# Reaction - Circles — Approved design and implementation

Read [Minigame Development Standards](MINIGAME_DEVELOPMENT_STANDARDS.md) and [Shared reaction scoring](REACTION_SCORING.md) before changing this game.

## Approved gameplay

Five successful rounds per run; clicks and taps only. Each spawn replaces the previous visible set. Clicking an incorrect circle incurs a penalty; clicking empty space never does. Only hitting red ends a round. Wrong hits after red do not reset its reaction timer. Red remains until hit and no further circles spawn. Score, round, and difficulty remain visible in their existing positions throughout waiting and red; these overlays do not intercept circle clicks.

- Normal: one white circle every second. Uniformly choose spawn 2–5 to be red. Penalty 1.
- Hard: one circle every second. Uniformly choose spawn 1–6 to be red. Other circles use the existing reaction distractor pool: light blue, white, yellow, lime, pink. Penalty 1; award bonus +2.
- Pieman: two circles per spawn, with independent uniformly random intervals of 500–1000ms. Uniformly choose pair 1–9 to contain red and choose its target circle uniformly. The partner still appears and is never red. Other colors use the same distractor pool. Penalty 2; award bonus +4.

The first spawn waits for its first interval. Each circle radius is exactly one fifth of the inner playfield height. Circles are fully enclosed. Positions can overlap previous spawns; the two simultaneously visible Pieman circles do not overlap so neither blocks a target. Positions are sampled within the valid center region. Bounded rejection sampling falls back to separated top/bottom positions if needed. Other colors may repeat within a pair; no extra uniqueness restriction was requested.

## Scoring and records

Scoring version 2 uses the shared unrounded PCHIP curve with **t = 360**. Version 1 retains t = 300 for validating original stored scores. Current rankings and Library Best use version 2; version 1 records remain unchanged in storage. Add mode bonuses before explicit half-away-from-zero rounding to integer tenths. Maximum five-round totals are 55/65/75. Running totals may be negative; only the final run score is clamped to zero.

Records are independent under `piemanolympics:records:reaction-circles:v1`. Store complete five-round runs with raw times, raw average, target-circle indices, awards, penalties, difficulty, scoring version, and UTC completion timestamp. Validate awards, totals, average, penalty multiples, and target indices. Keep the best ten per mode/version; tie order is score descending, raw average ascending, earlier completion, then run ID. Library Best uses the current version across modes. Future formula or t changes must preserve original scores under their original versions. Unavailable, malformed, incompatible, and quota-failed storage is handled without falsely reporting a save.

## Architecture and timing

The game is self-contained in `src/games/reaction-circles/`: metadata, pure state/scoring logic, geometry and schedules, record validation, React UI, scoped CSS, and Node tests. Registry metadata never imports gameplay. The explicit lazy loader mounts only the selected game. Shared shell, records, leaderboards, and approved reaction scoring are reused; no runtime imports from other games or new dependencies.

One cancellable animation-frame loop replaces the SVG circle set directly, then records actual red onset with `performance.now()`. A delayed frame shows the next scheduled set and starts its next interval from that actual presentation, preventing a burst of near-instant replacements. It does not claim hardware-level display precision.

Focus loss, hiding the tab, or resizing during a round discards only that round and its penalties. Previously completed rounds remain. Retry is explicit with a fresh schedule; never automatically resume. Resize interrupts so regenerated geometry stays fully enclosed. Navigation/unmount cancels the frame and removes listeners. Primary pointer-down counts hits once; a distinct pointer-up gesture can continue an intermediate result. Compatibility click events do not score. Mobile tap highlights and text selection are suppressed.

Results Return opens the title menu. Play Again starts a new run in the selected mode. Shared personal leaderboards show localized completion time while storage uses UTC. Online leaderboards remain unavailable placeholders.

## Verification

Tests cover scoring, rounding, lifecycle, free misses, incorrect hits, red-timer preservation, five rounds, interruption/retry, raw records, ranking, corruption/write failures, spawn ranges, intervals, colors, enclosure, non-overlap/fallback, hit testing, actual onset, delayed frames, and cancellation. Browser checks cover mouse/touch modes, responsive geometry, results, records, filtering, refresh, navigation cleanup, lazy loading, and resize interruption.
