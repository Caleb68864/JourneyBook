# Spec 07: `render-cli` track import (CLI first)

Task: JB07
Depends: 03, 04, 06
Verify: packages/render-cli/src/track.test.ts, packages/render-cli/src/cli-track.test.ts
Requires: packages/render-cli/src/track.ts

## Goal

`render --track route.gpx --track-stops 8 --route --tier 3 --out atlas.pdf` renders a route atlas from a GPX or KML file, with the stops' USNG table.

## Read

- `project/specs/README.md`: decisions 1 to 4, "render-cli" names, "Fixtures"
- `packages/render-cli/src/cli.ts` (`inputFromArgs`, `contractFromArgs`, help text, how `--locations` is loaded), `locations.ts` (`loadLocations`, the CSV loader and its validation: the track CSV must go through this same loader)
- `packages/render-cli/src/render.ts` (`RenderInput`, `validateInput`, the `buildRouteAtlas` call near line 853; the stderr progress style)
- `packages/atlas-core/src/route.ts` (seam: `orderedCenters`)

## Allowed files

- `packages/render-cli/src/track.ts` (new), `packages/render-cli/src/cli.ts`, `packages/render-cli/src/render.ts`
- `packages/render-cli/src/track.test.ts`, `packages/render-cli/src/cli-track.test.ts` (new)
- `project/specs/reports/07.md`

Spec 09 edits `cli.ts` and `render.ts` after you; keep your additions small and well separated (one helper block each) and do not add anything for `--challenge`.

## Rules

- `track.ts`: `loadTrack(path, stopCount)` reads the file (UTF-8; error `Cannot read the track file.` without the path text in the message beyond the file name), checks the size is at most 5 MB
  (`That track file is larger than 5 MB.`), calls `parseTrackFile` and `trackToLocationCsv`, then loads the CSV **through the existing locations loader**, so the track gets the same validation as `--locations`. `locations.ts` is not yours to edit: if its loader only reads files, write the CSV to a temp file (`mkdtempSync` under `os.tmpdir()`), load it, and delete the directory in `finally`. Returns `{ locations: RenderLocation[], path: LngLat[], waypoints: {label, name, usng}[], warnings: string[] }`.
  `label` is `L1`, `L2`, ... by position; `usng` is `formatUsng(point)` from `@journeybook/map-sources`.
  A polar point (formatUsng throws) puts `not available` in `usng` for that row; it does not fail the render.
- Flags: `--track FILE`, `--track-stops N` (integer, default 10; passing it without `--track` is an error `--track-stops needs --track.`), `--no-waypoint-table`. `--track` with `--locations` or `--location` throws the README text.
  Warnings from the parser go to stderr, one `warning: ...` line each. Add the flags to the `--help` text.
- `RenderInput` gets `routePath?: LngLat[]`, `waypointTable?: boolean`, plus the waypoint rows it needs (`trackWaypoints?: {label,name,usng}[]`, set by `inputFromArgs`). When `route` is on and `routePath` is set, pass it as `orderedCenters` to `buildRouteAtlas` (it must contain at least 2 points; else ignored).
  When `waypointTable` is on and rows exist, pass `waypointTable: { title: "Waypoints", rows }` to the PDF renderer. The default for `waypointTable` is true when `--track` is given.
- Everything else (validation, page cap, tiers, caches) is the existing code path; a track with 10 stops and `--route` at a fine scale that exceeds `MAX_ATLAS_PAGES` fails with the existing message.
- `--track` works with `grid` and `validate` commands exactly like `--locations` does (they share `contractFromArgs`).

## Tests

1. T01: `loadTrack` on `data/fixtures/tracks/three-point.gpx` with 10 returns 3 locations labelled `Ridge Walk 1..3` with centres lng/lat as in the README, `path` of 3 points, and waypoints rows with the README USNG strings and labels `L1 L2 L3`.
2. T02: `loadTrack` on `three-waypoints.kml` returns 3 locations (`Trailhead` notes `Park here`, `Overlook, east`, `Creek`); the comma name survives the CSV round trip through the loader.
3. T03: a 120-point GPX (build in the test, in a temp dir) with `stopCount` 8 returns exactly 8 locations, first and last equal to the file's first and last point; `path` has 120 points when 120 <= 200.
4. T04: errors: a non-GPX text file, a missing file, a 6 MB file each throw the documented message (the missing-file message contains no directory path).
5. T05: `inputFromArgs(["--track", fixture, "--route", "--tier", "3", "--scale", "usgs-7-5-min"])` gives `mode` `location`, 3 `locations`, `route` true, `routePath` of 3 points, `waypointTable` true; `--no-waypoint-table` makes it false.
6. T06: `--track` with `--locations x.csv`, and with `--location -96.7,40.8`, throws `--track cannot be combined with --locations or --location.`; `--track-stops 8` alone throws `--track-stops needs --track.`; `--track-stops 1` and `51` throw the track-stops error from spec 03.
7. T07: `contractFromArgs([...--track fixture --scale usgs-7-5-min --route])` has pages `L1 L2 L3` and corridor pages `R1...` and the corridor pages follow the path seam: with a 5-point fixture whose middle point bends 3 km off the straight line between its end points, the corridor page centres include one within 600 m of the bend, which the straight-line route does not give (compare with `--locations`).
8. T08: `--help` text mentions `--track`, `--track-stops` and `--no-waypoint-table`.
9. T09: end to end, no network: render the fixture with `--basemap` off (`render` command through `runCli` with `--out` in a temp dir), read the PDF with `measurePdfPages` (import from `@journeybook/pdf-client`): the last page text contains `WAYPOINTS` and `14T PL 95682 20255`; with `--no-waypoint-table` there is no `WAYPOINTS` page.
10. T10: a polar point (`lat` 85 in a KML) gives `not available` in the table and the render still completes.
11. T11: stderr shows `warning: Ignored 2 waypoint(s): the track is used for the stops.` for a GPX with a track and two waypoints.

## Acceptance

Numbered tests pass; complete suite passes; existing CLI behaviour unchanged (`--locations` tests untouched); the one headless command in T09 is documented in the report.
Not verified: real GPX files from devices, live tile rendering.
