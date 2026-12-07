# Spec 01: scaffold the new modules and their exports

Task: JB01
Depends: none
Verify: packages/atlas-core/src/scaffold-exports.test.ts, packages/map-sources/src/scaffold-exports.test.ts
Requires: packages/atlas-core/src/track-parse.ts, packages/atlas-core/src/track-stops.ts, packages/atlas-core/src/challenge.ts, packages/map-sources/src/usng-format.ts

## Goal

Lay down the four new modules as typed stubs and export them from the two barrels, so the specs that
fill them in never touch `index.ts`. Later specs replace the stub bodies; this spec fixes names and types.

## Read

- `project/specs/README.md` "Binding names" (the exact exports)
- `packages/atlas-core/src/index.ts`, `packages/map-sources/src/index.ts`

## Allowed files

- `packages/atlas-core/src/index.ts` (add three `export * from` lines)
- `packages/atlas-core/src/track-parse.ts`, `track-stops.ts`, `challenge.ts` (new, stubs)
- `packages/map-sources/src/index.ts` (add one export line), `packages/map-sources/src/usng-format.ts` (new, stub)
- `packages/atlas-core/src/scaffold-exports.test.ts`, `packages/map-sources/src/scaffold-exports.test.ts` (new)
- `project/specs/reports/01.md`

## What to write

Each stub declares every type, constant and function signature from the README with the exact names. Types and
constants (`MAX_TRACK_POINTS`, `DEFAULT_TRACK_STOPS`, `MIN_TRACK_STOPS`, `MAX_TRACK_STOPS`, `CHALLENGE_TITLE`,
`CHALLENGE_KEY_TITLE`) get their real values now. Functions throw `new Error("not implemented: <name>")`, except
`looksLikeTrackFile`, which gets its real body (text after a BOM and white space starts with `<`).
In `atlas-core`, modules import from `./model.js` only (`LngLat`, `AtlasContract`), never `./index.js`.
`atlas-core` must not import `mgrs`.

## Tests

The tests assert only that your own exports exist (never that stubs "do nothing", later specs replace them).

1. T01: `atlas-core` index exports `parseTrackFile`, `looksLikeTrackFile`, `MAX_TRACK_POINTS` (100000).
2. T02: `atlas-core` index exports `pickStops`, `simplifyToCount`, `stopsToCsv`, `trackToLocationCsv`, `trackPath` and the three stop-count constants (10, 2, 50).
3. T03: `atlas-core` index exports `buildChallenges`, `challengeStops`, `compassPoint`, `distanceAnswer`; `CHALLENGE_TITLE` is `Explorer Challenge`, `CHALLENGE_KEY_TITLE` is `Explorer Challenge Answers`.
4. T04: `looksLikeTrackFile("﻿  <?xml version=\"1.0\"?><gpx/>")` is true; `looksLikeTrackFile("name,lng,lat")` and `looksLikeTrackFile("[{\"lng\":1}]")` are false.
5. T05: `map-sources` index exports `formatUsng` and `usngSquare` as functions.

## Acceptance

Focused tests pass; the complete suite passes (typecheck included); no other file changed.
