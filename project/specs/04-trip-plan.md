# Spec 04: trip page plan (stop pages, coverage walk, contract)

Task: JT04
Depends: 03
Locks: atlas-core
Verify: packages/atlas-core/src/trip-plan.test.ts

## Goal

`buildTripAtlas(resolvedTrip)` turns a checked trip into the atlas contract: zoomed stop pages by kind, corridor pages that
cover every leg (a road driven twice gets its pages once), the route polyline and the via/address markers. Pure geometry
in `atlas-core`; no PDF, no I/O.

## Read

- `project/specs/README.md`: decisions 3, 4, 5; "atlas-core `trip-plan.ts`" (the algorithm, steps 1 to 9: implement exactly these);
  "Fixtures and worked examples" (the three-stop page plan, the variant, the loop); "Shared facts"
- `packages/atlas-core/src/trip-plan.ts` (stub from spec 01), `trip-schema.ts` (`ResolvedTrip`, spec 03)
- `packages/atlas-core/src/grid.ts` (`buildLocationPage`), `projection.ts` (`createProjector`, `pageBBoxAround`, `geodesicDistanceMeters`),
  `page.ts` (`groundFootprintMeters`, `LETTER_PORTRAIT`), `route.ts` (read for conventions only: corridor ids, west/east neighbours;
  do **not** call `buildRouteAtlas`, see decision 4)
- `packages/atlas-core/src/challenge.ts` `challengeStops` (stop ids must keep matching `^L(\d+)([a-z]+)?$`)

## Allowed files

- `packages/atlas-core/src/trip-plan.ts`, `packages/atlas-core/src/trip-plan.test.ts`
- `project/specs/reports/04.md`

## Rules

- Follow the README algorithm step by step, with its constants (`TRIP_SAMPLE_METERS`, `TRIP_COVER_REACH`, `TRIP_COVER_INSET`).
  Do not "improve" page placement: the worked examples are the contract, and later specs and the owner's budget depend on them.
- Imports only from leaf modules (`./model.js`, `./grid.js`, `./projection.js`, `./page.js`, `./landmarks.js`, `./trip-schema.js`).
- Resolve scale ids with `SCALE_PRESETS`; an unknown id here is a programming error (`validateTrip` already checked), throw
  `Unknown scale preset "<id>".`
- Corridor pages: `{ id, bbox, orientation: page.orientation, tier: trip.tier, scale, neighbors }`, no `title`, no `pin`.
  Stop pages: `buildLocationPage(center, scale, page, id, trip.tier, label, undefined, note || undefined)`; city and town labels are the
  route spelling (`Grand Island NE`), address labels the address `label`.
- The function is deterministic and does not mutate the trip.

## Tests (`trip-plan.test.ts`; build the trip with `resolveTrip(validateTrip(parseTripText(<fixture text>, "three-stop.yaml")))`
## from `data/fixtures/trips/three-stop.yaml`, or from inline objects for the variants)

1. T01: three-stop stops: numbers 1 to 4, labels `Grand Island NE`, `Aurora NE`, `Hampton NE`, `100 Example Rd, Testville`, kinds
   city, town, town, address, `near` `Hampton NE` on the address, `pageIds` `[L1a, L1b]`, `[L2]`, `[L3]`, `[L4]`.
2. T02: three-stop contract page ids in order are exactly `L1a L1b R1 R2 L2 R3 L3 L4`; page scales by id: L1a `1-100000`, L1b `1-50000`,
   L2 and L3 `1-50000`, L4 `usgs-7-5-min`, R pages `1-100000`; `contract.scale.id` is `1-100000`; every page's tier is 2.
3. T03: three-stop legs: ids `1`, `2`, `A1`; kinds route, route, approach; `newPageIds` `[R1, R2]`, `[R3]`, `[]`; `pageIds`
   `[L1a, R1, R2, L2]`, `[L2, R2, R3, L3]`, `[L3, L4]`; `distanceMeters` 29155, 25619, 5082 each within 5 m; leg 2 `path` has 4 points
   (Aurora, the two exits, Hampton).
4. T04: corridor centres (bbox middles) within 0.002 degrees of the README: R1 (-98.1824, 40.8978), R2 (-98.0238, 40.8705), R3 (-97.8887, 40.8207);
   R1 `neighbors` `{ east: "R2" }`, R2 `{ west: "R1" }`, R3 `{}`.
5. T05: coverage: for every leg, every point sampled every 100 m along its path lies inside (not inset) the bbox of at least one page whose
   scale ratio is at most the leg's scale ratio.
6. T06: the variant address (40.9500, -97.8000), label `200 Sample Ln, Testville`: order `L1a L1b R1 R2 L2 R3 L3 R4 L4`, R4 at `1-50000`,
   A1 `newPageIds` `[R4]` and `pageIds` `[L3, R4, L4]`.
7. T07: the loop `[Aurora NE, Hampton NE, Aurora NE]` with the exits (leg 1 via 332 then 338, leg 2 via 338 then 332), no addresses:
   pages `L1 R1 L2`; leg 2 `newPageIds` `[]`, `pageIds` `[L2, R1, L1]`; Aurora's page appears once.
8. T08: polyline for three-stop equals Grand Island, Aurora, exit 332, exit 338, Hampton, address, Hampton (7 points, exact coordinates);
   markers are exactly `I-80 exit 332` (score 100), `I-80 exit 338` (score 100), `100 Example Rd, Testville` (score 90), category `""`.
9. T09: scale overrides: `trip.scales.town = ["usgs-7-5-min"]` makes L2 and L3 1:24,000 pages; a place with `scales: ["1-50000"]` on the
   city gives it one page `L1` (no letter suffix); `challengeStops(contract)` on the three-stop contract gives labels `L1 L2 L3 L4` with
   `L1`'s centre within 1e-4 degrees of Grand Island.
10. T10: a trip whose pages exceed `MAX_ATLAS_PAGES` (corridor scale `usgs-7-5-min`, route `Grand Island NE` to an invented `Test West` at (40.9, -108.0); the prototype gives about 250 pages) throws the
    README `Invalid request: this trip atlas produces ...` text; a trip of 16 stops that are all cities (32 stop pages) throws the README
    `... the contents page holds 30 ...` text before any corridor page is made.
11. T11: determinism and no mutation: two calls give deep-equal results; the input deep-equals a `structuredClone` taken before.
12. T12: `trip-plan.ts` does not import `./index.js` or `./route.js` (read the source text).

## Acceptance

Numbered tests pass; the README worked example is reproduced; complete suite passes; only the Allowed files changed.
Not verified: how the pages look printed; whether 1:100,000 corridors read well for children (owner's review).
