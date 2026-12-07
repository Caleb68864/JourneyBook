# Spec 09: render a prebuilt atlas (trip seam in `render.ts`)

Task: JT09
Depends: 08
Locks: render-cli
Verify: packages/render-cli/src/render-prebuilt.test.ts, services/render-worker/src/wire-contract.test.ts

## Goal

Let a caller hand `renderAtlas` a contract it built itself (the trip planner) and still get everything the renderer adds:
panels, grids, overview, contents, landmarks, locator inset, the Explorer Challenge, plus the new leg table, with the route
line drawn on every page. Existing renders must not change.

## Read

- `project/specs/README.md`: decision 13; "render-cli `render.ts`"; "Shared facts" (render.ts paragraph); soft spots 1 and 2
- `packages/render-cli/src/render.ts`: `RenderAtlasInput`, `NON_WIRE_INPUT_FIELDS`, `validateInput`, `assembleContract`, `AssembledAtlas`,
  `planAtlasRender` and `RenderPlan`, and in `renderAtlas` the route overlay loop (anchor: `if (!page.id.startsWith("R")) continue;`) and the
  `renderAtlasPdfToFile({` call
- `services/render-worker/src/wire-contract.test.ts` (it parses `RenderAtlasInput` and checks `NON_WIRE_INPUT_FIELDS`)
- `packages/render-cli/src/index.ts` (public exports), `packages/pdf-client/src/index.ts` (`LegTable`, spec 08)
- `packages/render-cli/src/dry-run.test.ts`, `render.test.ts` (headless render tests to copy)

## Allowed files

- `packages/render-cli/src/render.ts`, `packages/render-cli/src/index.ts` (export `PrebuiltAtlas` and `buildRouteOverlays`)
- `packages/render-cli/src/render-prebuilt.test.ts` (new)
- `project/specs/reports/09.md`

## Rules

- `RenderAtlasInput` gains `prebuilt?: PrebuiltAtlas`, `legTable?: LegTable`, `routeOnAllPages?: boolean`, each with a doc comment, placed in the
  "Not wire fields" part of the interface. Append `"prebuilt"`, `"legTable"`, `"routeOnAllPages"` to `NON_WIRE_INPUT_FIELDS` (keep whatever is
  already there). The worker's wire contract test must keep passing without editing the worker.
- `assembleContract`: after `validateInput(input)`, if `input.prebuilt` is set: refuse a contract with more than `MAX_ATLAS_PAGES` pages
  (`Invalid request: this atlas has <n> pages, exceeding the 200-page limit.`), refuse duplicate page ids (`Invalid request: page id "<id>" appears twice.`),
  and return `{ contract, locationList: prebuilt.locations, routePolyline: prebuilt.polyline }` (omit `routePolyline` when undefined or under
  2 points). Nothing else in `assembleContract` runs. With `prebuilt` the caller still passes `mode: "location"`, `locations` (the same list),
  `scalePresetId` (the contract's scale id) and `tier`, so `validateInput`'s existing checks (including the challenge checks) apply unchanged.
- Move the route-overlay loop out of `renderAtlas` into an exported pure function in `render.ts`:
  `export function buildRouteOverlays(pages: readonly AtlasPage[], polyline: readonly LngLat[], locations: readonly RenderLocation[], allPages = false): Record<string, RouteOverlay>`,
  which with `allPages` false returns exactly what the loop builds today (same clipping, same `stops`), and `renderAtlas` calls it with
  `input.routeOnAllPages ?? false`. With `allPages` true every page gets an overlay where the line crosses it; non-`R` pages get `points`
  only (no `stops`, because a stop page already has its pin). Import `RouteOverlay` from wherever `render.ts` gets it today.
- Pass `legTable` to `renderAtlasPdfToFile` when it has rows.
- `planAtlasRender`: `RenderPlan` gains `legTable: boolean` (true when `input.legTable?.rows.length`), and `pdfPages` adds 1 for it.
  `formatRenderPlan` in `cli.ts` is not yours; it keeps working because it reads `pdfPages`.

## Tests (`render-prebuilt.test.ts`; no basemap, no network; outputs in a temp dir)

Build the prebuilt contract by hand: `L1` and `L2` with `buildLocationPage` at `1-50000` (Aurora NE and Hampton NE coordinates from the README,
titles set), one corridor page `R1` with `pageBBoxAround` at `1-100000` centred at (-97.8887, 40.8207), `scale` set, tier 2. Locations:
the two stops with labels. Polyline: Aurora, exit 332, exit 338, Hampton.

1. T01: `assembleContract({ mode: "location", locations, scalePresetId: "1-100000", tier: 2, outputPath: "", prebuilt })` returns the same contract
   object contents (deep-equal), the locations, and the polyline.
2. T02: prebuilt with 201 pages and with a duplicate id each throw their exact texts; a prebuilt with `challenge: true, tier: 4` throws the existing
   challenge tier error (validateInput still runs).
3. T03: `renderAtlas` of the prebuilt atlas with `legTable` (two rows), `challenge: true`, `locatorInset: true`: the PDF has overview, LEGS, CONTENTS,
   `L1`, `L2`, `R1`, then the answer key; `result.pageCount` is 3; page `L1` contains `EXPLORER CHALLENGE`.
4. T04: `buildRouteOverlays(contract.pages, polyline, locations)` gives an overlay for `R1` only, with `stops` where a location lies inside it;
   with `allPages` true, `L1`, `L2` and `R1` all have overlays and `L1`'s has no `stops`; every point is within `[0, 1]`.
5. T05: `planAtlasRender` with the prebuilt input and a leg table: `pdfPages` is 3 map + overview + legs + contents = 6, `legTable` true; without
   the table, 5 and false.
6. T06: unchanged behaviour: an existing-style route render (`--route` with three `--location`s through `inputFromArgs`, no prebuilt) gives the same
   page ids and the same `planAtlasRender` result as before your change (take the expected values from running it before you edit, and write them into the test).
7. T07: `NON_WIRE_INPUT_FIELDS` contains the three new names and still contains every name it had (read them before editing; assert by name).

## Acceptance

Numbered tests pass; `python3 project/specs/run-tests.py packages/render-cli services/render-worker` passes; complete suite passes.
