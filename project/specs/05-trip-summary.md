# Spec 05: leg table rows, distances, page estimate and budget warning

Task: JT05
Depends: 04
Locks: atlas-core
Verify: packages/atlas-core/src/trip-summary.test.ts

## Goal

From a `TripAtlas`, produce the strings the leg table prints, the page-count estimate (before any render or tile fetch),
the budget warning, and the dry-run plan text. Pure functions in `atlas-core`.

## Read

- `project/specs/README.md`: decisions 6, 7, 12; "atlas-core `trip-summary.ts`" (exact formulas and texts); the three-stop worked example
  (its legs table and the 12-page estimate)
- `packages/atlas-core/src/trip-summary.ts` (stub from spec 01), `trip-plan.ts` (`TripAtlas`, spec 04)
- `packages/render-cli/src/cli.ts` `formatRenderPlan` (the dry-run text style to match)

## Allowed files

- `packages/atlas-core/src/trip-summary.ts`, `packages/atlas-core/src/trip-summary.test.ts`
- `project/specs/reports/05.md`

## Rules

- Formulas and texts exactly as the README. Stop pages are contract pages whose id matches `^L\d+[a-z]*$`; corridor pages match `^R\d+$`.
- `formatTripPlan(atlas, estimate)` returns lines joined with `\n` and ending in `\n`:
  1. `Trip plan: <title> (tier <tier>). Nothing fetched, nothing written.`
  2. `Stops:` then one line per stop: two spaces, the stop's first page id without its letter (`L1`), two spaces, the label, two spaces,
     the kind, two spaces, its pages as `<id> <scale label>` joined `", "` (scale labels from `SCALE_PRESETS`, e.g. `L1a 1:100,000, L1b 1:50,000`).
  3. `Legs:` then one line per leg: two spaces, the leg id, two spaces, `<from> to <to>`, two spaces, the roads text or `-`, two spaces, the
     distance text, two spaces, `pages <pages>`.
  4. The README summary line `About <total> PDF pages: ...`.
  5. When over budget, the budget warning as the last line.
- `estimateTripPages` counts from the atlas only; it renders nothing and is fast (well under 50 ms for the three-stop trip).

## Tests (`trip-summary.test.ts`; the three-stop atlas from `buildTripAtlas` on the fixture, as in spec 04's tests)

1. T01: `tripDistanceText` table: 29155 `about 18 mi (29 km)`, 25619 `about 16 mi (26 km)`, 5082 `about 3 mi (5 km)`, 0 `about 1 mi (1 km)`,
   1609.344 `about 1 mi (2 km)`; -1 and NaN throw `Distance must be zero or more.`
2. T02: `tripLegRows` on three-stop: three rows; row 1 `{ leg: "1", from: "Grand Island NE", to: "Aurora NE", roads: "US-34", via: "",
   distance: "about 18 mi (29 km)", pages: "L1a, R1, R2, L2" }`; row 2 roads `NE-14, I-80`, via `I-80 exit 332, I-80 exit 338`;
   row 3 leg `A1`, from `Hampton NE`, to `100 Example Rd, Testville`, pages `L3, L4`.
3. T03: a leg with `distance: "about 20 miles by road"` in the file prints that text unchanged in its row.
4. T04: `estimateTripPages(atlas, { budget: 40, titlePage: false })` on three-stop: stopPages 5, corridorPages 3, mapPages 8, frontPages 3,
   answerKeyPages 1, total 12, overBudget false; with `titlePage: true` the total is 13.
5. T05: answer-key pages: with the challenge off, 0; with 11 stops (10 pairs) 1; with 12 stops (11 pairs) 2 (build small atlases from
   inline trips of towns on a line, or construct `TripAtlas` values directly: only `stops`, `contract` and `challenge` are read).
6. T06: `tripBudgetWarning`: undefined when `total <= budget`; with budget 10 on three-stop, exactly
   `This trip atlas is about 12 pages, over the 10-page budget. To shorten it, make a city a town, use a coarser corridor scale (scales.corridor), or drop an address.`
7. T07: `formatTripPlan` on three-stop contains the lines `Trip plan: Three Stop Test (tier 2). Nothing fetched, nothing written.`,
   `  L1  Grand Island NE  city  L1a 1:100,000, L1b 1:50,000`, `  L4  100 Example Rd, Testville  address  L4 7.5-minute (1:24,000)`,
   `  1  Grand Island NE to Aurora NE  US-34  about 18 mi (29 km)  pages L1a, R1, R2, L2`, and ends with
   `About 12 PDF pages: 8 map pages (5 stop, 3 corridor), 3 front, 1 answer key. Budget 40.\n`.
8. T08: over budget, `formatTripPlan` ends with the warning line.
9. T09: a one-page atlas (route of two stops so close that no corridor page is made and both kinds are towns): the overview is not counted
   (`frontPages` 2 when there is exactly 1 map page; build the `TripAtlas` value directly with a one-page contract).

## Acceptance

Numbered tests pass; complete suite passes; only the Allowed files changed.
Not verified: that the estimate equals a real render's page count (spec 11 checks that end to end).
