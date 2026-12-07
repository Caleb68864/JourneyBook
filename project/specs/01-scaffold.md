# Spec 01: scaffold the trip modules and their exports

Task: JT01
Depends: none
Locks: atlas-core
Verify: packages/atlas-core/src/trip-scaffold.test.ts
Requires: packages/atlas-core/src/trip-yaml.ts, packages/atlas-core/src/trip-schema.ts, packages/atlas-core/src/trip-plan.ts, packages/atlas-core/src/trip-summary.ts

## Goal

Lay down the four new `atlas-core` modules as typed stubs and export them from the barrel, so the specs that fill them
in (02 to 05) never touch `index.ts`. This spec fixes names, types and constants; later specs replace the function bodies.

## Read

- `project/specs/README.md`: "Binding names" for `trip-yaml.ts`, `trip-schema.ts`, `trip-plan.ts`, `trip-summary.ts` (copy them exactly)
- `packages/atlas-core/src/index.ts` (barrel; note how `track-parse.js` and `challenge.js` were added)
- `packages/atlas-core/src/model.ts` (`LngLat`, `MapTier`, `AtlasContract`), `landmarks.ts` (`LandmarkMarker`), `page.ts` (`PageSpec`)

## Allowed files

- `packages/atlas-core/src/index.ts` (add four `export * from` lines, nothing else)
- `packages/atlas-core/src/trip-yaml.ts`, `trip-schema.ts`, `trip-plan.ts`, `trip-summary.ts` (new, stubs)
- `packages/atlas-core/src/trip-scaffold.test.ts` (new)
- `project/specs/reports/01.md`

## What to write

- Every type, interface, constant and function signature from the README, with the exact names and values
  (`DEFAULT_TRIP_SCALES`, the `MAX_TRIP_*` limits, `TRIP_SAMPLE_METERS`, `TRIP_COVER_REACH`, `TRIP_COVER_INSET`,
  `MAX_TRIP_STOP_PAGES`, `TRIP_KEY_PAIRS_PER_PAGE`, `TRIP_LEG_TABLE_TITLE`, `TRIP_LEG_NOTE`, `DEFAULT_TRIP_TITLE`, `DEFAULT_TRIP_TIER`,
  `DEFAULT_TRIP_PAGE_BUDGET`).
- `placeKey` gets its real body now (lower case; every `,` becomes a space; runs of white space become one space; trimmed),
  because specs 03 and 04 both rely on it.
- Every other function body is `throw new Error("not implemented: <name>")`. Unused parameters are prefixed `_` (lint).
- Imports only from leaf modules (`./model.js`, `./page.js`, `./landmarks.js`, and between the four new files by their own
  names, e.g. `trip-plan.ts` imports types from `./trip-schema.js`). Never `./index.js`.
- Declare `export const DEFAULT_TRIP_SCALES: Readonly<TripScales> = { ... }`. Callers copy it before merging (spec 03 tests that the
  default is never changed); do not freeze it (frozen arrays would not match the `string[]` fields).

## Tests (`trip-scaffold.test.ts`, importing from `./index.js` to prove the barrel)

Assert only that the exports exist with the right values. Never assert that a function throws or is unimplemented:
specs 02 to 05 replace the bodies and must not break this file.

1. T01: `readTripYaml`, `parseTripText`, `validateTrip`, `resolveTrip`, `placeKey` are functions.
2. T02: `buildTripAtlas`, `tripDistanceText`, `tripLegRows`, `estimateTripPages`, `tripBudgetWarning`, `formatTripPlan` are functions.
3. T03: constants: `DEFAULT_TRIP_TITLE` `Trip Atlas`, `DEFAULT_TRIP_TIER` 2, `DEFAULT_TRIP_PAGE_BUDGET` 40, `MAX_TRIP_ROUTE` 25,
   `MAX_TRIP_STOPS` 16, `MAX_TRIP_LEGS` 24, `TRIP_SAMPLE_METERS` 250, `TRIP_COVER_REACH` 0.8, `TRIP_COVER_INSET` 0.05, `MAX_TRIP_STOP_PAGES` 30,
   `TRIP_KEY_PAIRS_PER_PAGE` 10, `TRIP_LEG_TABLE_TITLE` `Trip legs`, and `TRIP_LEG_NOTE` equal to the README sentence.
4. T04: `DEFAULT_TRIP_SCALES` deep-equals the README object, and every id in it is a `SCALE_PRESETS` id.
5. T05: `placeKey` table (`it.each`): `"Grand Island NE"` and `"grand island, ne"` and `"  Grand   Island,NE "` all give
   `"grand island ne"`; `"Hastings"` gives `"hastings"`.
6. T06: the four source files do not import `./index.js` (read the file text in the test).

## Acceptance

Focused tests pass; the complete suite passes (typecheck and eslint included); no other file changed.
