# Spec 05: Explorer Challenge task generators

Task: JB05
Depends: 01
Verify: packages/atlas-core/src/challenge.test.ts

## Goal

Pure functions that turn an `AtlasContract` into the Explorer Challenge questions and answers for levels 1 to 3. No PDF, no I/O, no clock.
The wording is our own and is fixed in the README: use those strings verbatim.

## Read

- `project/specs/README.md`: "Binding names / challenge.ts" and decisions 5 to 7 (read the worked example twice)
- `packages/atlas-core/src/challenge.ts` (stub from spec 01: keep the exports)
- `packages/atlas-core/src/worksheet.ts` (`worksheetLegs`: reuse it for grid azimuth), `projection.ts` (`geodesicDistanceMeters`)
- `vault/progressive-map-skills-curriculum.md` section "The Four Levels" (levels 1 to 3 only; do not read level 4 into the output)

## Allowed files

- `packages/atlas-core/src/challenge.ts`, `packages/atlas-core/src/challenge.test.ts`
- `project/specs/reports/05.md`

## Rules

- `challengeStops(contract)`: pages whose id matches `^L(\d+)([a-z]+)?$` are location pages. Group by the number; the stop for number n has `label` `L${n}`, `pageId` the first page of that number in contract order, `center` the middle of that page's bbox (`[west, south, east, north]`: average the longitudes and the latitudes). Return stops sorted by n.
- `buildChallenges(contract, {level, usngSquare})`: for each consecutive pair of stops (k, k+1 by sorted position, not by number gaps) one `PageChallenge`: `from` and `to` labels, `pageIds` every contract page id whose number is the `from` stop's number (so `L1a` and `L1b` both), `tasks` in this order:
  grid-square, direction, and (levels 2 and 3 only) distance. Texts exactly as the README lists. Fewer than two stops returns `[]`.
- Direction uses `worksheetLegs([{label, center}, {label, center}], new Date("2026-01-01"))[0].gridAzimuth` (the date does not matter for grid azimuth) and `compassPoint`.
- `compassPoint(az, 4)`: normalise to `[0, 360)`; north is `[315, 360) U [0, 45)`, east `[45, 135)`, south `[135, 225)`, west `[225, 315)`. `compassPoint(az, 8)`: sectors of 45 degrees centred on `north`, `northeast`, `east`, `southeast`, `south`, `southwest`, `west`, `northwest`, so north is `[337.5, 360) U [0, 22.5)`, northeast `[22.5, 67.5)`. Non-finite input throws `Azimuth must be a number.`
- `distanceAnswer(m)`: `km = Math.round(m / 500) / 2`, minimum 0.5, printed `about ${km} km` with `km` as `String(km)` (`2`, `2.5`, `0.5`). Negative or non-finite throws `Distance must be zero or more.`
- Level 3 grid-square answer is `options.usngSquare(center of the to stop)`. Levels 1 and 2 answer with the `to` stop's `pageId`.
- Must not mutate the contract. Same input gives the same output.

## Tests (use the worked-example contract: three `buildLocationPage` pages, `usgs-7-5-min`, `LETTER_PORTRAIT`, tier 3, ids `L1 L2 L3`; a stub `usngSquare` that maps by rounding the longitude: `-96.68` to `14T PL 9520`, `-96.66` to `14T PL 9719`, anything else `"?"`, so atlas-core needs no `mgrs`)

1. T01: `challengeStops` gives three stops `L1 L2 L3` with centres within 1e-4 degrees of the three points.
2. T02: level 3 gives exactly two `PageChallenge`s as in the README table: prompts and answers compared as full strings (grid `14T PL 9520`/`14T PL 9719`, directions `northeast`/`southeast`, distance `about 2 km` both).
3. T03: level 1 gives two tasks each (no distance); L1: grid-square prompt `Which page of the atlas shows L2?` answer `L2`, direction prompt the four-word wording, answer `east`; L2 page: answer `L3` and `east`.
4. T04: level 2 gives three tasks with page-id grid squares, 8-point direction wording and the distance task.
5. T05: a zoom ladder: pages `L1a, L1b, L2a, L2b` give one challenge with `pageIds` `["L1a","L1b"]`, `to` `L2`, grid-square answer (level 1) `L2a`.
6. T06: one location page, or none (`A1` grid pages only), gives `[]`; grid pages `A1`, corridor pages `R1` mixed in are ignored.
7. T07: `compassPoint` table with `it.each`: 4-point: 0 `north`, 44.9 `north`, 45 `east`, 134.9 `east`, 180 `south`, 270 `west`, 315 `north`, 360 `north`, -90 `west`; 8-point: 0 `north`, 22.5 `northeast`, 67.5 `east`, 112.5 `southeast`, 157.5 `south`, 202.5 `southwest`, 247.5 `west`, 292.5 `northwest`, 337.5 `north`.
8. T08: `distanceAnswer` table: 0 is `about 0.5 km`, 200 `about 0.5 km`, 749 `about 0.5 km`, 750 `about 1 km`, 2020.2 `about 2 km`, 2300 `about 2.5 km`, 12345 `about 12.5 km`; -1 and NaN throw.
9. T09: determinism and no mutation: calling twice gives deep-equal results; the contract deep-equals a structured clone made before.
10. T10: the source file `challenge.ts` does not import `mgrs` or `./index.js` (read the file text in the test).

## Acceptance

Numbered tests pass; the README's golden table is reproduced exactly; complete suite passes; no other file changed.
