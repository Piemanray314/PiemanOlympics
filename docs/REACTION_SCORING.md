# Shared reaction scoring

Approved base scoring lives in `src/scoring/reactionScore.ts`. Use `reactionScore(x, t)` for reaction games; it returns unrounded points and validates finite `x`, finite `t`, and `t > 100`. Negative finite inputs receive the same 11-point cap as all inputs through 100ms. Games still validate measured reaction times as nonnegative.

Reaction - Simple uses **t = 200**, scoring version **4**. Reaction - Grid uses **t = 300**, scoring version **3**. Reaction - Circles uses **t = 360**, scoring version **2**; its preserved version 1 uses t = 300. Reaction - Sound uses **t = 220**, scoring version **1**. Difficulty bonuses remain game-local: Normal +0, Hard +2, Pieman +4. Add the bonus before explicit half-away-from-zero rounding to integer tenths. Penalties, five-round totals, raw measurements, and final-score clamping are unchanged. Maximum run scores remain 55/65/75.

## Reference curve and scaling

| Reference milliseconds z | Base points |
| --- | --- |
| 100 | 11 |
| 130 | 10 |
| 140 | 9 |
| 150 | 8 |
| 165 | 7 |
| 180 | 6 |
| 200 | 5 |
| 230 | 4 |
| 270 | 3 |
| 330 | 2 |
| 420 | 1 |
| 600 | 0 |

Precomputed PCHIP derivatives use weighted harmonic means for interior slopes and the standard constrained one-sided endpoint slopes. Cubic Hermite evaluation preserves monotonicity without overshooting. Ordinary cubic splines are not appropriate.

For `100 < x < 3t`, evaluate the reference curve at:

```text
z = 100 + 100(x − 100)/(t − 100)   when x ≤ t
z = 200x/t                        when x > t
```

For `x ≤ 100`, return 11. For `x ≥ 3t`, return `−5 + 5 exp(−(x − 3t)/(5t))`. The tail uses the original x-coordinate and decay length **5t**, not the transformed z-coordinate. Thus `f(t) = 5`, `f(3t) = 0`, and `f(8t) = −5 + 5/e`. The soft cap occurs at `100 + 0.3(t − 100)`.

The implementation rearranges ratios to avoid overflow for extreme finite inputs and uses `expm1` for accuracy near the tail boundary. At extremely large times, floating-point arithmetic would otherwise round to exactly −5; the return value is bounded at the nearest representable number above −5 to preserve the specified strict lower bound. Boundary derivatives need not match; function values are continuous.

## Records and verification

This formula is the default for the reaction category, not for unrelated categories. Simple version 4, Grid version 3, and Circles version 1 form the owner-approved preservation baseline. Future formula or per-game t changes must preserve scores under their original scoring versions. Retaining pre-baseline records is optional; existing Simple versions 1–3 and Grid versions 1–2 remain supported without converting or deleting them. Grid version 2 retains t = 250. Current leaderboards and catalog Best use only the current scoring version. Do not reinterpret old scores under the new curve or overwrite incompatible storage.

`tests/reactionScore.test.ts` verifies every reference anchor, independent cubic midpoint values, scaled anchors, continuity, strict bounds, monotonicity, no overshoot, near-100 parameters, extreme finite inputs, original-coordinate tails, game parameters, difficulty bonuses, and symmetric rounding. Game-local tests protect legacy formulas and record partitions. Run lint, tests, type checking, and production build after changes.
