# Luna spec queue: GPX/KML track import and Explorer Challenge pages

Written 2026-12-07 by Claude for a Luna run (`python3 /home/caleb/Projects/codex-luna/run_specs.py --repo /home/caleb/Projects/JourneyBook-luna`).
Nothing in this queue has been run. Baseline before any spec (complete suite via
`python3 project/specs/run-tests.py`, offline, under bwrap): build, typecheck and eslint clean; vitest
atlas-core 123, map-sources 130, pdf-client 98, render-cli 180, render-worker 46, web 240; .NET unit
(Docker-free) 272. The Docker integration tests (`JourneyBook.Tests.Api.*`) cannot run here.

Recommended concurrency: `--jobs 3`. The dependency chain is mostly serial and focused runs share one
`dist` (the runner script serialises builds with a file lock).

## Specs

| Spec | Owns | Depends |
|---|---|---|
| 01 scaffold | `atlas-core/src/index.ts`, `map-sources/src/index.ts`, stub modules | none |
| 02 track-parse | `atlas-core/src/track-parse.ts` + test, fixtures | 01 |
| 03 track-stops | `atlas-core/src/track-stops.ts` + test | 02 |
| 04 usng-format | `map-sources/src/usng-format.ts` + test | 01 |
| 05 challenge-tasks | `atlas-core/src/challenge.ts` + test | 01 |
| 06 pdf-waypoint-table | `pdf-client/src/waypoint-table.tsx`, `AtlasDocument.tsx` wiring, `pdf-client/src/index.ts` | 01 |
| 07 cli-track-import | `render-cli/src/track.ts`, `cli.ts`, `render.ts` | 03, 04, 06 |
| 08 pdf-challenge | `pdf-client/src/challenge-pages.tsx`, `AtlasDocument.tsx` wiring, `pdf-client/src/index.ts` | 05, 06 |
| 09 cli-challenge | `render-cli/src/cli.ts`, `render.ts` | 07, 08 |
| 10 worker-wire | `render-worker/src/render-route.ts`, C# render DTO and worker client | 09 |
| 11 project-persistence | C# `Project`, project DTOs and service, migration | none |
| 12 web-track-import | `apps/web/src/lib/location-import.ts`, `LocationList.tsx` | 03 |
| 13 web-challenge-switch | web render options, editor page, project transfer, API client | 10, 11 |
| 99 integration | roadmaps, `docs/decisions.md` | After: all |

## Decisions already made (owner-approved or decided by the agent; the owner may revisit)

1. **Track import** converts a GPX or KML file into the existing importer's CSV text, the same way
   `locationImportToCsv` (`apps/web/src/lib/location-import.ts`) does for JSON, so the C# `LocationService.ImportAsync`
   all-or-nothing validation stays the only validator. The parser lives in `atlas-core` so the CLI and the web app
   share one copy.
2. **Stops are chosen by Douglas-Peucker to a count**: keep both end points, then repeatedly keep the point farthest
   from the straight line of its span, until N points are kept. Default N is 10, allowed 2 to 50.
3. **Waypoint-only files** use every waypoint as a stop, in file order, never thinned. If a file has both a line (track
   or route) and waypoints, the line wins and the waypoints are ignored with a warning.
4. **Route atlas path seam**: the CLI passes the simplified track (up to 200 points) as `orderedCenters` to
   `buildRouteAtlas`, so corridor pages follow the walked track. The web/API path has no polyline field yet; it routes
   straight between the imported stops (recorded as a follow-up).
5. **Explorer Challenge is levels 1 to 3 only.** Level 4 waits for the owner's spot-check of the teaching text. Asking
   for a challenge at tier 4 is an error, not a silent skip.
6. **Which pages carry a challenge**: each location page `Lk` whose next stop `L(k+1)` exists asks about that next stop. The
   last stop has no box. (The owner's example "direction of L3 from L1" is generalised to consecutive stops; this keeps
   every question answerable from the page in front of the child. Revisit if non-consecutive pairs are wanted.)
7. **The box takes the notes block's reserved slot** (`FURNITURE.notesBlock`, 66 pt), so the map box and printed scale
   cannot change. On a page with a challenge box, the notes lines are not drawn.
8. **Saved render choice**: a project boolean `challenge`, default false, like `worksheet`.

## Binding names

### atlas-core: `track-parse.ts` (spec 02)

```ts
export interface TrackPoint { lng: number; lat: number }
export interface TrackWaypoint { name: string; lng: number; lat: number; desc: string }
export interface ParsedTrack {
  format: "gpx" | "kml";
  kind: "track" | "route" | "waypoints";
  name: string;                 // trk/rte/Document/Placemark name, else "Track"; control chars removed, max 80 chars
  line: TrackPoint[];           // [] when kind is "waypoints"
  waypoints: TrackWaypoint[];   // every named point in file order (a stop list when kind is "waypoints")
  warnings: string[];
}
export function looksLikeTrackFile(text: string): boolean;   // after a BOM and white space the text starts with "<"
export function parseTrackFile(text: string): ParsedTrack;   // throws Error
export const MAX_TRACK_POINTS = 100000;
```

Errors thrown by `parseTrackFile` (exact text):
- not well-formed XML: `That file is not valid GPX or KML, so it could not be imported.`
- XML but the root is not `gpx` or `kml`: `That XML file is not GPX or KML.`
- nothing usable: `That GPX/KML file has no track, route or waypoints.`
- a coordinate that is missing, not a number, or out of range (lat -90..90, lng -180..180) in the data that was chosen:
  `<where>: needs a numeric latitude and longitude in range.` where `<where>` is like `trkpt 3`, `rtept 2`, `wpt 1`, `Placemark 4`.
- more than `MAX_TRACK_POINTS` points: `That track has more than 100000 points; trim it first.`

### atlas-core: `track-stops.ts` (spec 03)

```ts
export const DEFAULT_TRACK_STOPS = 10, MIN_TRACK_STOPS = 2, MAX_TRACK_STOPS = 50;
export interface TrackStop { name: string; lng: number; lat: number; notes: string; sourceIndex: number }
export function simplifyToCount(line: readonly TrackPoint[], count: number): number[];  // sorted indexes
export function pickStops(track: ParsedTrack, count?: number): TrackStop[];
export function stopsToCsv(stops: readonly TrackStop[]): string;
export function trackToLocationCsv(track: ParsedTrack, count?: number): string;
export function trackPath(track: ParsedTrack, maxPoints?: number): LngLat[];  // default 200
```

CSV header is exactly `name,lng,lat,notes,scale,pin,color,zoom`; each row has all 8 fields; fields containing a comma,
quote or line break are RFC 4180 quoted; the text ends with one `\n`. Coordinates print as `String(Number(v.toFixed(6)))`.

### map-sources: `usng-format.ts` (spec 04)

```ts
export function formatUsng(point: LngLat, digits?: 1 | 2 | 3 | 4 | 5): string;   // default 5: "14T PL 94024 19100"
export function usngSquare(point: LngLat): string;                                 // 4 digits: "14T PL 9520"
```

`digits` is digits per axis (5 means 1 m). Values are truncated, not rounded (that is how MGRS works and how the map
grid labels read). A point in a polar region (UPS) throws `USNG needs a UTM location; this point is in a polar region.`

### atlas-core: `challenge.ts` (spec 05)

```ts
export type ChallengeLevel = 1 | 2 | 3;
export interface ChallengeTask { kind: "grid-square" | "direction" | "distance"; prompt: string; answer: string }
export interface PageChallenge { from: string; to: string; pageIds: string[]; tasks: ChallengeTask[] }
export interface ChallengeOptions { level: ChallengeLevel; usngSquare: (point: LngLat) => string }
export const CHALLENGE_TITLE = "Explorer Challenge";
export const CHALLENGE_KEY_TITLE = "Explorer Challenge Answers";
export function compassPoint(azimuthDegrees: number, points: 4 | 8): string;
export function distanceAnswer(meters: number): string;
export function challengeStops(contract: AtlasContract): { label: string; pageId: string; center: LngLat }[];
export function buildChallenges(contract: AtlasContract, options: ChallengeOptions): PageChallenge[];
```

`usngSquare` is injected so `atlas-core` stays free of the `mgrs` package; the CLI passes map-sources' `usngSquare`.

Exact task wording (`${to}` and `${from}` are labels such as `L2`; numbers are added by the printer, not stored):
- grid-square, levels 1 and 2: prompt `Which page of the atlas shows ${to}?` answer `${page id of to}` (for a zoom ladder the first page, e.g. `L2a`)
- grid-square, level 3: prompt `Which grid square is ${to} in? Read right, then up, and write the four numbers.` answer `usngSquare(centre of to)`
- direction, level 1: prompt `Stand at ${from}. Which way is ${to}? Pick one: north, east, south or west.` answer one of the four words
- direction, levels 2 and 3: prompt `Stand at ${from}. Which way is ${to}? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.` answer one of the eight words
- distance, levels 2 and 3 only: prompt `Use the scale bar. About how far is it from ${from} to ${to}, in kilometres?` answer `distanceAnswer(geodesic metres)`

Worked example (the "fixed contract"): three location pages built with `buildLocationPage` at `usgs-7-5-min`, Letter portrait,
tier 3, ids `L1`, `L2`, `L3`, centres L1 (-96.70, 40.80), L2 (-96.68, 40.81), L3 (-96.66, 40.80). Measured on 2026-12-07:
L1 to L2 is 2020.2 m at grid azimuth 55.1 degrees; L2 to L3 is 2020.2 m at 121.8 degrees; L2 is in square `14T PL 9520`,
L3 in `14T PL 9719` (4-digit truncation of 14TPL9568220255 and 14TPL9739919190). Level 3 gives:

| Page ids | tasks (answers) |
|---|---|
| `["L1"]`, from L1, to L2 | grid-square `14T PL 9520`; direction `northeast`; distance `about 2 km` |
| `["L2"]`, from L2, to L3 | grid-square `14T PL 9719`; direction `southeast`; distance `about 2 km` |
| (L3 has no next stop) | no entry |

Level 1 for the same contract gives L1: grid-square `L2`, direction `east` (55.1 degrees is nearer east than north); L2: grid-square
`L3`, direction `east` (121.8 is nearer east than south). Level 2 gives page-id grid squares, 8-point directions, and the distance task.
`distanceAnswer(2020.2)` is `about 2 km`; it rounds to the nearest 0.5 km with a minimum of `0.5`, printed without a trailing `.0`.

### pdf-client (specs 06 and 08)

```ts
// spec 06: AtlasDocument prop and RenderPdfOptions field
waypointTable?: { title: string; rows: { label: string; name: string; usng: string }[] }
// spec 08: AtlasDocument prop and RenderPdfOptions field
challenge?: { level: 1 | 2 | 3; pages: PageChallenge[] }
```

Page order at the end of the atlas: map pages, waypoint table pages (header word `WAYPOINTS`), azimuth worksheet pages
(existing), answer key page for the challenge (header words `ANSWER KEY`, title `Explorer Challenge Answers`). The
challenge box itself is on the map pages (heading `EXPLORER CHALLENGE`).

### render-cli (specs 07 and 09)

- `--track FILE` (GPX or KML) and `--track-stops N` (default 10): the track becomes the location list (any `--locations`
  or `--location` given with it is an error: `--track cannot be combined with --locations or --location.`). `--route` then
  follows the track through the path seam. `--waypoint-table` prints the USNG table (on by default when `--track` is given;
  `--no-waypoint-table` turns it off).
- `--challenge`: add the Explorer Challenge. Needs `--tier 1|2|3` and at least two locations. Tier 4 error text:
  `Invalid challenge: the Explorer Challenge is for levels 1 to 3 (use --tier 1, 2 or 3).` Fewer than two locations:
  `Invalid challenge: it needs at least two locations (L1 and L2).`
- `RenderInput` gains `challenge?: boolean`, `waypointTable?: boolean`, `routePath?: LngLat[]`.
- Worker and API wire name: `challenge` (boolean). Project field: `Challenge` (C#) / `challenge` (JSON).

### Fixtures (spec 02 creates them under `data/fixtures/tracks/`)

All coordinates are invented points on open prairie west of Lincoln, Nebraska.
- `three-point.gpx`: one `trk` named `Ridge Walk`, one `trkseg`, points (lat, lon): (40.80, -96.70) with `<ele>360</ele>`, (40.81, -96.68), (40.80, -96.66).
  `trackToLocationCsv` gives exactly:
  ```
  name,lng,lat,notes,scale,pin,color,zoom
  Ridge Walk 1,-96.7,40.8,,,,,
  Ridge Walk 2,-96.68,40.81,,,,,
  Ridge Walk 3,-96.66,40.8,,,,,
  ```
- `three-waypoints.kml`: a `Document` with three `Placemark` `Point`s (KML order is lng,lat,alt): `Trailhead` (-96.70,40.80,0) with description `Park here`,
  `Overlook, east` (-96.68,40.81,0), `Creek` (-96.66,40.80,0). `trackToLocationCsv` gives:
  ```
  name,lng,lat,notes,scale,pin,color,zoom
  Trailhead,-96.7,40.8,Park here,,,,
  "Overlook, east",-96.68,40.81,,,,,
  Creek,-96.66,40.8,,,,,
  ```
- USNG (1 m) of the three Ridge Walk points: `14T PL 94024 19100`, `14T PL 95682 20255`, `14T PL 97399 19190`.
- Five-point Douglas-Peucker case (inline in tests): (lng, lat) = (-96.70,40.80), (-96.69,40.80), (-96.68,40.81), (-96.67,40.80), (-96.66,40.80).
  `simplifyToCount(line, 3)` is `[0, 2, 4]`; `simplifyToCount(line, 2)` is `[0, 4]`; `simplifyToCount(line, 10)` is `[0, 1, 2, 3, 4]`.

## Shared facts (checked 2026-12-07, copied here so specs do not rediscover them)

- The CSV import header and field order are in `apps/web/src/lib/location-import.ts` (`CSV_HEADER`) and
  `packages/render-cli/src/locations.ts`; both parsers read RFC 4180 quoting.
- `buildRouteAtlas({ stops, orderedCenters?, scale, page, tier? })` in `packages/atlas-core/src/route.ts` already has the path seam
  (`orderedCenters`); `render.ts` calls it near line 853. `MAX_ATLAS_PAGES` is 200.
- The map pages' notes block is `FURNITURE.notesBlock` (66 pt, from `atlas-core/src/page.ts`) and is reserved even when notes are off;
  `NotesArea` and the empty reserved `View` are in `packages/pdf-client/src/AtlasDocument.tsx`. The scale bar prints at tier 2 and up.
- Worksheet precedent to copy for a saved render choice: `worksheet` in `Project.cs`, `ProjectDtos.cs`, `ProjectService.cs`,
  migration `20261122093429_AddProjectRenderChoices`, `apps/web/src/lib/render-options.ts`, `project-transfer.ts`, `api/client.ts`,
  `ProjectEditorPage.tsx` (`saveRenderChoice`), `services/render-worker/src/render-route.ts`.
- `worksheetLegs(stops, date)` in `atlas-core/src/worksheet.ts` returns `gridAzimuth` and `distanceMeters`; the challenge reuses it for direction.
- `pdf-measure.ts` (`measurePdfPages`, `mapBoxOf`, `largestRect`) reads a rendered PDF back; use it for every printed claim.
