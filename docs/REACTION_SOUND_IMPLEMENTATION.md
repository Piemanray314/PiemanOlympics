# Reaction - Sound — Approved design and implementation

Read [Minigame Development Standards](MINIGAME_DEVELOPMENT_STANDARDS.md) and [Shared reaction scoring](REACTION_SCORING.md) before changing this game.

## Approved gameplay

Five rounds. Click or tap anywhere inside the playfield upon hearing the target Pop; no keyboard gameplay. A premature click penalizes without ending the round or changing its schedule. The playfield, listening text, score, round, and difficulty remain unchanged at sound onset. No visual signal marks either Pop.

- Normal: only Pop, after a uniformly random 1–6 second wait. Premature penalty 1, award bonus 0. The title menu has Preview Pop.
- Hard: select Pop's position uniformly from 1–5. Each sound, including the first, waits 0.8–2 seconds after the previous onset/start. Other sounds are sampled from the five non-Pop clips. Stop scheduling at Pop. Premature penalty 1, award bonus +2. The title menu has Preview Pop.
- Pieman: uniformly select two distinct Pop positions among ten potential sound slots. Each interval, including the first, is 0.5–1.5 seconds. React to the **second** Pop. Clicking the first Pop is premature. Stop at the second Pop; later slots never play. Sounds may overlap, and non-Pop clips may repeat. Premature penalty 2, award bonus +4. No title preview button was requested for this mode.

Correct reaction ends a round and stops remaining playback, including overlapping tails. A distinct next gesture continues an intermediate result. Return opens the title menu; Play Again starts a fresh run in the selected mode.

## Scoring and records

Scoring version 1 uses the shared unrounded PCHIP curve with **t = 220**. Bonuses are applied before explicit half-away-from-zero rounding to integer tenths. Maximum five-round totals are 55/65/75. Running totals can be negative; only the final score is clamped at zero. Future formula/t changes must preserve original version 1 scores under their original rules.

Independent storage key: `piemanolympics:records:reaction-sound:v1`. Completed runs contain raw reaction times, integer-tenths awards, penalties, raw average, difficulty, scoring version, UTC completion timestamp, and each round's timing method (`output-timestamp` or `estimated-output`). Validation recomputes awards, average, and final score and checks penalty multiples and timing metadata. Ranking is score descending, raw average ascending, earlier completion, then run ID. Keep ten per mode/version; Library Best uses the current version across modes. Storage errors never falsely report a save or overwrite malformed data.

## Audio architecture

All files are game-local in `src/games/reaction-sound/`: pure state/scoring logic, schedule generation, audio engine, clip URLs/assets, records, React UI, scoped CSS, and Node tests. No runtime imports from another game or additional dependencies. Metadata remains separate from gameplay; the library does not fetch Sound or its clips. Shared layout, leaderboards, persistence, and approved scoring are reused.

The owner supplied six clips: Pop, Click, brewing stand, door close, piston contract, and fence gate close. Pop is always the target; the other five are distractors. Original files are preserved. The two OGG files also have PCM WAV fallbacks generated locally from decoded audio, for browsers unable to decode OGG. Fallback selection follows actual decode success rather than user-agent detection.

Create/resume AudioContext directly from Play, Preview, Continue, or Retry gestures. Fetch and decode all clips before starting any timed round; show a preparation state meanwhile. Resume and loading have timeouts. Failed downloads, unsupported codecs, unavailable audio, or blocked playback show a recoverable error. Preparation failures discard only the active round; completed rounds remain. Stale asynchronous operations cannot start playback after interruption or navigation.

Predecoded buffers are cached for the mounted game. Each playback uses a fresh AudioBufferSourceNode and is scheduled on AudioContext.currentTime, independently of rendering and JS timers. Separate nodes allow overlapping clips. A fixed master gain of 0.4 provides headroom for overlapping supplied clips without modifying the original files. Starting gameplay stops preview audio; repeated previews replace previous previews. Naturally ended sources disconnect, and all pending/playing sources stop on reaction, interruption, or unmount.

Reaction onset is the scheduled target audio time mapped to performance.now()'s coordinate using AudioContext.getOutputTimestamp() when valid and recent. Otherwise, use the current audio/performance clocks and reported outputLatency (or baseLatency) as an explicitly labeled estimate. A click before that output onset incurs the premature penalty. Neither method measures physical audibility; audio hardware, Bluetooth, OS/browser buffering, clock precision, volume, and device load affect results. Muted hardware and inaudible speakers cannot be detected reliably. No reaction-time disqualification is added.

Hiding the tab, losing focus, or audio-context suspension/interruption cancels audio and discards the active round and its penalties. Retry is explicit with a new random schedule; no automatic resume. Unmount aborts pending loads, invalidates async callbacks, stops/disconnects sources, closes the context, and removes listeners.

## Verification and manual checks

Node tests cover schedules (including all 45 Pieman Pop pairs), scoring, preparation/input states, first-Pop penalties, interruption/retry, five rounds, records, malformed/blocked/full storage, timestamp mapping, fallback loading, cache reuse, overlapping sources, suspension, recovery, and disposal.

Browser checks exercise native decoding/playback and output clocks, mouse and emulated touch input, previews, all modes, persistent visuals/HUD, five-round scoring and records, navigation cleanup, error recovery, forced WAV fallbacks, suspension/visibility interruption, responsive layouts, search/filtering, and lazy loading. Automated playback checks verify API behavior; they do not verify perceived sound on a physical phone.

Manually check Preview Pop audibility on your phone, especially iOS/Safari; Pieman's first versus second Pop; and interruption when switching apps or locking the screen. Wired speakers/headphones generally introduce less variable latency than Bluetooth, but no laboratory-grade timing claim is made.
