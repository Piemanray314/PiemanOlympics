# Pieman Olympics — Implement Reaction - Simple

I want to implement the first complete minigame for Pieman Olympics: **Reaction - Simple**.

Read `AGENTS.md`, the existing project structure, game registry, components, navigation, local storage implementation, and development conventions before making changes.

Follow the existing minigame development standards. If those standards are not yet present, tell me before proceeding.

This task has two objectives:

1. Create the reusable infrastructure for individual minigame pages, game lifecycle management, and local leaderboards.
2. Implement Reaction - Simple as the first complete playable game.

Prioritize correctness, maintainability, responsiveness, and faithful implementation of the specified gameplay.

Do not unnecessarily redesign the existing website or introduce unrelated features.

---

## 1. General Minigame Architecture

Each minigame must have its own self-contained directory.

Game-specific logic, UI, configuration, styles, assets, and tests should remain separate from shared website functionality.

Selecting a game from the library should navigate to a dedicated game page within the existing website.

Only one game should be mounted and active at a time.

Prefer lazy loading game implementations so the homepage does not load the implementation of every game.

When navigating away from a game:

- Stop timers and animation loops.
- Remove game-specific event listeners.
- Cancel pending asynchronous work where appropriate.
- Prevent background gameplay.
- Unmount the active game.
- Preserve previously completed local records.

The architecture should scale to many independent games without requiring major modifications to the shared application.

## 2. Shared Game Page Layout

Create a reusable page layout for individual games.

### Top section

Display:

- Return-to-library button.
- Game title.
- Reserved area for future profile statistics.

### Main section

Display the game's interactive play area.

The game should control the appearance and content of its own play area.

Do not force every game to use the same aspect ratio or controls.

### Desktop side regions

Reserve the left and right regions for leaderboards.

These should visually integrate with the existing geometric Pieman Olympics design.

### Mobile layout

The gameplay area should appear first.

Leaderboards should appear below the game area, accessible through vertical scrolling.

Avoid horizontal overflow, excessively small controls, or layouts that make gameplay difficult.

The shared game-page shell should be reusable without duplicating its implementation for each game.

## 3. Leaderboard Infrastructure

Create reusable leaderboard components with two sets of filters.

**Geographic filters:**
- Global
- Country
- Local

**Time filters:**
- Daily
- Weekly
- Monthly
- Yearly
- All Time

Each leaderboard displays at most 10 entries.

Do not implement a backend, real online leaderboards, user authentication, or geolocation.

For now, use browser storage for personal top-10 records.

Personal records are not the same as the future geographic Local leaderboard. Clearly distinguish them.

If geographic or time-based leaderboard views are not implemented, display an honest unavailable or coming-soon state. Do not fabricate rankings or players.

Each difficulty mode has separate personal records.

The leaderboard should support different scoring systems in future games, including games where lower values are better.

For Reaction - Simple, higher final scores are better.

## 4. Game Identity

**Name:** Reaction - Simple

**Category:** Reaction

**Description:** Test your reaction speed across five rounds. Choose a difficulty, wait for red, and react as quickly as possible.

**Difficulty modes:**
- Normal
- Hard
- Pieman

Every difficulty consists of exactly five successful reaction rounds.

Register the game using the existing typed game registry.

## 5. Title Screen

Inside the play area, display:

- Title: Reaction - Simple
- Three difficulty buttons: Normal, Hard, Pieman
- A short description that changes based on the selected difficulty
- A centered Play button near the bottom

Descriptions:

**Normal:** Wait for the screen to turn red, then react as quickly as possible. Five rounds with no distracting colors.

**Hard:** Ignore the changing colors and click only when the screen turns red. Premature clicks cost 1 point.

**Pieman:** More unpredictable timing and color changes. Premature clicks cost 2 points.

The selected difficulty must be visually distinguishable.

Do not start any game timers before Play is pressed.

## 6. Game States

Use explicit game states appropriate for:

1. Title screen
2. Waiting for red
3. Red visible / reaction active
4. Round result / waiting to continue
5. Final results

Prevent invalid state transitions and duplicate inputs.

The Play click must not also count as a gameplay click.

The click used to continue must not count as a premature click in the next round.

After the fifth successful reaction, transition to the final results screen rather than starting a sixth round.

## 7. Core Gameplay

The play area is primarily a flat colored surface.

At the beginning of each round, it starts blue.

At a randomized time, it turns red.

The player clicks or taps anywhere inside the gameplay area as quickly as possible after red appears.

Upon a successful reaction:

- Record the reaction time in milliseconds.
- Calculate reaction points.
- Apply any accumulated premature-click penalties.
- Restore the blue background.
- Display the reaction time prominently in the center, such as "156ms".
- Display the reaction points underneath, such as "+7.4 points".
- Display "Click to Continue" at the top.

During active gameplay:

**Bottom left:** Difficulty: Normal / Hard / Pieman

**Bottom right:** Round: X/5

Between rounds:

**Top center:** Click to Continue

Clicking to continue begins the next round.

The player must complete five successful reactions.

Premature clicks do not advance the round.

## 8. Reaction-Time Scoring

Reaction time should be measured using `performance.now()` and displayed to the nearest millisecond.

Internally, preserve the unrounded reaction time for scoring calculations.

Scores use a continuous, piecewise-linear function.

### Normal difficulty

Let `t` be reaction time in milliseconds.

The base scoring function is:

For t ≤ 100:

`base(t) = 13`

For 100 < t ≤ 160:

`base(t) = 13 - (t - 100) / 10`

For t > 160:

`base(t) = 7 - (t - 160) / 20`

This produces the following reference values:

| Reaction time | Base points |
|---|---:|
| 90ms | 13 |
| 100ms | 13 |
| 110ms | 12 |
| 120ms | 11 |
| 130ms | 10 |
| 140ms | 9 |
| 150ms | 8 |
| 160ms | 7 |
| 180ms | 6 |
| 200ms | 5 |
| 220ms | 4 |
| 240ms | 3 |
| 260ms | 2 |
| 280ms | 1 |
| 300ms | 0 |
| 320ms | -1 |

The base score may become negative for slow reactions. Do not clamp individual reaction awards unless instructed otherwise.

### Difficulty bonuses

- Normal: base(t)
- Hard: base(t) + 2
- Pieman: base(t) + 4

Thus, at 100ms or faster:

- Normal: 13 points
- Hard: 15 points
- Pieman: 17 points

### Score precision

Round reaction awards are rounded to one decimal place for scoring.

Penalties are exact integers.

Final scores are calculated from the rounded round awards and penalties, and displayed to one decimal place.

The minimum final leaderboard score is zero.

Do not clamp the running total during gameplay.

Different future games may use integer, tenth, or hundredth precision. Design the shared score formatting and leaderboard infrastructure to support configurable precision from zero to two decimal places.

Avoid floating-point accumulation problems where practical, such as storing tenths as integer units internally.

## 9. Premature Click Penalties

A premature click is a click or tap within the active gameplay surface before red appears.

Penalties:

- Normal: -1 point per premature click
- Hard: -1 point per premature click
- Pieman: -2 points per premature click

Each premature click deducts points from the current round.

Premature clicks do not end the round or change the scheduled red transition.

Multiple premature clicks may accumulate penalties.

The running score is allowed to become negative.

At the end of the run:

`Final Score = max(0, sum of rounded reaction awards - sum of penalties)`

A premature click must not trigger a new round, a successful reaction, or navigation.

Use intentional input handling to prevent accidental double-processing of pointer events.

## 10. Normal Difficulty Timing

At the beginning of each round:

1. Set the background to blue.
2. Randomly select a red transition time X between 1 and 6 seconds.
3. Keep the background blue until X seconds have elapsed.
4. Change the background instantly to red.
5. Wait for a successful reaction.

There are no distractor color transitions.

The red deadline must not be altered by premature clicks.

## 11. Hard Difficulty Timing and Color Partitions

Hard uses the following distractor colors:

- Light blue
- White
- Yellow
- Lime
- Pink

Red is the only valid reaction target.

At the beginning of each round:

1. Randomly choose a red transition time X between 1 and 6 seconds.
2. Randomly choose an integer N between 0 and `floor((X + 1) / 2)`, inclusive.
3. Generate N random partition locations, each uniformly distributed between 0 and X seconds.
4. Sort the partition locations chronologically.
5. If any two distractor partitions are less than 0.5 seconds apart, discard the partition set and generate a new one.
6. Once a valid set is generated, schedule the distractor color transitions at those times.
7. At exactly the selected red deadline X, transition to red.

Each distractor transition should choose a random color from the available distractor palette, preferably different from the immediately preceding color.

The initial background is blue.

Distractor transitions are instantaneous, without fades or CSS transitions.

**Important:**
- The red deadline X is selected first and must remain fixed.
- Distractor partitions must not postpone red.
- The 0.5-second spacing requirement applies between distractor partitions.
- There is no additional required separation between the last distractor partition and red.
- If N is zero, there are no distractor transitions.

The scheduler should be independently testable.

## 12. Pieman Difficulty Timing and Color Partitions

Pieman uses the same distractor palette as Hard.

At the beginning of each round:

1. Randomly choose a red transition time X between 0.5 and 8 seconds.
2. Randomly choose an integer N between 0 and `floor(X)`, inclusive.
3. Generate N independent random partition locations uniformly distributed between 0 and X seconds.
4. Sort the partition locations chronologically.
5. Do not impose a minimum spacing requirement between partitions.
6. Schedule the distractor transitions at the generated times.
7. At the fixed deadline X, transition to red.

As with Hard:

- Red is the only valid reaction target.
- The initial background is blue.
- Distractor transitions are instantaneous.
- The red deadline must never be postponed by distractor transitions or premature clicks.
- Each distractor transition should visibly change to a different color when possible.
- N may be zero.

Avoid unnecessary re-renders or timer resets that could change the scheduled timing.

## 13. Randomness and Scheduling

Keep random schedule generation separate from rendering.

Use testable functions to generate:

- Red deadlines.
- Number of distractor partitions.
- Partition locations.
- Distractor color sequences.

Avoid maintaining multiple independent recurring random timers.

Generate the round schedule first, then execute it.

Use a monotonic clock for elapsed-time measurement.

Browser timers may be delayed by rendering, tab throttling, or system load. Do not falsely claim the visual transition occurred at the scheduled deadline if it was actually delayed.

Prefer a rendering-aware approach for recording the effective red onset time.

Handle browser visibility changes safely. If the tab becomes hidden during an active round, cancel or invalidate that round and return to an appropriate ready state without awarding a reaction score.

Do not count reactions against a red state that was never visibly presented.

## 14. Results Screen

After the fifth successful reaction, display:

**Heading:** Your Results

Below the heading, display a five-row table.

No visible table headers or gridlines.

Each row contains:

- Reaction time, such as `187ms`
- Reaction award, such as `+5.7`
- Premature-click penalty, such as `-2`

Align the columns consistently.

Below the table:

**Average: X ms**

Calculate the arithmetic mean of the five measured reaction times, displayed to the nearest millisecond.

Below that, more prominently:

**Final Score: X.X**

Use the agreed scoring formula and final score clamping.

At the bottom, display two buttons:

- Left: Return
- Right: Play Again

Return navigates to the game library.

Play Again starts a fresh run using the currently selected difficulty.

The results screen must not have active gameplay timers.

## 15. Local Record Saving

After a completed five-round run, create a result record containing:

- Unique run ID
- Game ID
- Difficulty ID
- Completion timestamp
- Scoring version
- Final score
- Average reaction time
- Five individual round results
- Reaction awards and penalties

Save the run if it qualifies for the player's top 10 scores for that difficulty.

Keep at most 10 records per difficulty.

Ranking:

1. Higher final score wins.
2. If tied, lower average reaction time wins.
3. If still tied, earlier completion timestamp wins.
4. Use a stable final tie-breaker if necessary.

Only completed runs qualify.

Do not save abandoned or interrupted runs.

Prevent duplicate submissions.

Use the existing local storage utilities and validation conventions.

Handle corrupted or unavailable browser storage gracefully.

The leaderboard UI should update after a qualifying result is saved.

## 16. Visual Presentation

Follow the existing Pieman Olympics design language for the shared page.

The game itself should remain visually simple.

Prioritize:

- Flat, clearly distinguishable background colors.
- Large centered reaction-time text.
- Readable score text.
- Minimal visual clutter.
- Clear difficulty selection.
- Responsive layout.
- Consistent button styling.

Do not animate or fade the color changes.

Avoid decorative effects that could interfere with reaction measurement.

Keep game-specific styling scoped to Reaction - Simple.

The play area should be large enough to click comfortably on desktop and tap comfortably on mobile.

## 17. Testing Requirements

Create focused tests for:

### Scoring

- 100ms maximum base score.
- 110ms through 160ms at 10ms intervals.
- 160ms through 300ms at 20ms intervals.
- Times faster than 100ms.
- Times slower than 300ms.
- Fractional reaction awards.
- Rounding to tenths.
- Hard and Pieman bonuses.
- Premature-click penalties.
- Negative running scores.
- Final score clamping.
- Average reaction-time calculation.

### Schedule generation

- Hard X within 1–6 seconds.
- Pieman X within 0.5–8 seconds.
- Correct N bounds for each difficulty.
- All partition times within 0–X.
- Hard partition spacing of at least 0.5 seconds.
- Pieman permits closely spaced partitions.
- Sorted partition order.
- Red deadline remains unchanged.
- No distractor transitions after red.

### Gameplay

- Exactly five successful rounds.
- Premature clicks do not complete rounds.
- Rapid repeated clicks do not skip states.
- Play click is not counted as a reaction.
- Continue click is not counted as a premature click.
- Navigation cancels active timers.
- Restart creates a clean run.
- Visibility changes are handled safely.

### Persistence

- Top 10 sorting.
- Difficulty separation.
- Tie-breakers.
- Duplicate prevention.
- Corrupted storage.
- Unavailable storage.
- Score-version preservation.

Run linting, TypeScript checks, tests, and the production build.

Use browser automation if available to verify actual interactions and responsive layouts.

Do not claim browser verification if it was not performed.

## 18. Implementation Workflow

Before implementing:

1. Inspect the repository and existing conventions.
2. Propose the reusable game-page architecture.
3. Explain the scoring implementation.
4. Explain the partition-based random scheduler.
5. Identify any remaining important ambiguities or technical concerns.
6. Wait for my approval.

After approval:

1. Implement the shared game-page infrastructure.
2. Implement the reusable leaderboard components.
3. Implement Reaction - Simple.
4. Integrate local records.
5. Add automated tests.
6. Run quality checks.
7. Summarize the changes, test results, and any limitations.

Do not implement unrelated features.

This first game should establish a clean reference pattern for implementing future Pieman Olympics minigames.