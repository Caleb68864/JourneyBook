# Luna spec queue: the trip atlas

Written 2026-12-07 by Claude for a Luna run, from the owner's requirements in
`owner-review-artifacts/journeybook-trip-atlas/DESIGN.md`. Nothing in this queue has been run.

**Before running.** This queue builds on the GPX/KML track import and Explorer Challenge queue
(`luna/2026-12-07-features`). Merge that queue to `master` first, then:

```
git worktree add ../JourneyBook-trip -b luna/trip-atlas master
cp -r <this folder> ../JourneyBook-trip/project/specs      # replace the old queue's specs folder
rm -rf ../JourneyBook-trip/project/specs/{reports,state,logs}
# symlink node_modules as for the previous queue, then:
python3 project/specs/run-tests.py            # baseline: record the counts in this README
python3 /home/caleb/Projects/codex-luna/run_specs.py --repo ../JourneyBook-trip --dry-run
python3 /home/caleb/Projects/codex-luna/run_specs.py --repo ../JourneyBook-trip --jobs 3
```

Then check the "Soft spots" list below against `master` (ten minutes of grep) before the real run.

Recommended concurrency: `--jobs 3`. The `Locks:` headers name the package whose `src` a spec edits
(`atlas-core`, `pdf-client`, `render-cli`); two specs that edit one package never overlap, so one agent's
half-written file cannot break another's focused build. No spec touches .NET.

## Specs

| Spec | Owns | Depends | Locks |
|---|---|---|---|
| 01 scaffold | `atlas-core/src/index.ts`, stubs `trip-yaml.ts`, `trip-schema.ts`, `trip-plan.ts`, `trip-summary.ts` | none | atlas-core |
| 02 trip-yaml | `atlas-core/src/trip-yaml.ts` + test | 01 | atlas-core |
| 03 trip-schema | `atlas-core/src/trip-schema.ts` + test, `data/fixtures/trips/*` | 02 | atlas-core |
| 04 trip-plan | `atlas-core/src/trip-plan.ts` + test | 03 | atlas-core |
| 05 trip-summary | `atlas-core/src/trip-summary.ts` + test | 04 | atlas-core |
| 06 places | `render-cli/src/places.ts` + test, `data/fixtures/places/*`, `scripts/fetch-census-places.sh` | none | render-cli |
| 07 census | `render-cli/src/census.ts` + test | none | render-cli |
| 08 pdf-leg-table | `pdf-client/src/leg-table.tsx` + test, `AtlasDocument.tsx` front matter, `pdf-client/src/index.ts` | none | pdf-client |
| 09 render-seam | `render-cli/src/render.ts` (prebuilt atlas, leg table, route on all pages), `render-cli/src/index.ts` | 08 | render-cli |
| 10 trip-cli | `render-cli/src/trip-cli.ts` + tests, `render-cli/src/cli.ts` | 05, 06, 07, 09 | render-cli |
| 11 trip-example | `data/trips/central-nebraska-example.yaml`, `render-cli/src/trip-example.test.ts` | 10 | render-cli |
| 99 integration | roadmaps, `docs/decisions.md` | After: all | |

## Decisions (Decided by agent, owner may revisit)

Each is written up in `docs/decisions.md` by spec 99 with the heading suffix "(decided by agent; owner may revisit)".

1. **CLI only in this queue.** `journeybook trip <file>` renders; `journeybook trip-lookup <file> --census` looks
   addresses up; `journeybook places-import` builds the bundled places list. **Web/API wiring is deferred**: it is not
   cheap. The API has no trip model (legs, kinds, via points), the worker would need either a trip on the wire or a
   prebuilt contract on the wire, and the web needs an editor. Recorded as a follow-up.
2. **Trip files are YAML or JSON, one schema.** YAML is read by a small reader in `atlas-core` that supports the subset
   trip files need (block mappings and sequences, one-line flow `[ ]` and `{ }`, quoted and plain scalars, comments),
   because the queue may not add a dependency. `js-yaml` exists in the pnpm store only as a transitive dependency.
   Anything outside the subset is an error with a line number, never a guess. Unknown keys are errors (they catch typos).
   Validation is all-or-nothing like the CSV importer: every problem is collected and reported in one message.
3. **Stop kinds and scales** (all overridable per trip in `scales:` and per place in `places[].scales`):
   - city: two centred pages, `L#a` at 1:100,000 (the city and its surroundings) and `L#b` at 1:50,000 (the whole city);
   - town: one page at 1:50,000;
   - address: one page at 1:24,000 (`usgs-7-5-min`), the most zoomed-in page in the book;
   - corridor pages along legs: 1:100,000; address approach legs: 1:50,000.
   No new scale preset is added. A 1:12,000 preset would need the database seed, `ScalePresetParityTests`, the
   generated print-resolution tables, and the USGS topo source stops at z16, so at 41°N a 1:12,000 page would print at about 170 dpi (estimated from z16 tile size, not rendered).
   1:24,000 is the largest existing preset and prints at about 338 dpi at 41°N. City pages are centred (not a 2x2 grid)
   so the Explorer Challenge, which measures from the middle of a stop's first page, measures from the city centre.
4. **Corridor pages come from a coverage walk, not `buildRouteAtlas`.** `buildRouteAtlas` tiles corridor pages and then drops
   any page within half a page of a stop, which assumes stop pages are at the corridor scale. With 1:50,000 town pages and
   1:100,000 corridors that leaves holes. Measured 2026-12-07: Grand Island to Aurora (29.2 km) gives **0** corridor pages, and
   21 km of the leg is on no page. The trip walks each leg's path every 250 m and adds a page wherever the path is on no page yet.
   That covers every leg, and a road driven twice (a loop) gets its pages once. The `orderedCenters` seam is not used.
5. **Book order follows the trip.** Stops are numbered `L1, L2, ...` by first visit; each address is numbered right after its
   `near` town. The contract lists, in route order: a stop's pages (first visit only), then for each of its addresses the
   approach leg's new corridor pages and the address page, then the next leg's new corridor pages. A repeated stop gets no
   second set of pages. The Explorer Challenge therefore asks about consecutive stops in visiting order (town, then the
   address near it, then the next town).
6. **Leg table is one front-matter page** after the overview and before the contents, header `LEGS`, at most 24 rows (route
   legs plus address approaches; the validator enforces it). Corridor pages are not titled, so the contents page lists only
   stops. The contents page is a single `Page` and spills at 31 entries (measured 2026-12-07), which would shift every page
   number after it, so a trip may have at most 30 stop pages (`MAX_TRIP_STOP_PAGES`).
7. **Distances are straight lines** between the points of a leg (stop, via points with coordinates, stop), printed
   `about 18 mi (29 km)`. A leg's `distance:` text in the file, if given, is printed as given instead. There is no road routing.
8. **The Census lookup is a separate command and only prints.** `trip-lookup --census` sends each address that has no
   coordinates to the US Census geocoder and prints every match with ready-to-paste `lat`/`lon`. It never edits the file, and
   `trip` (render) never calls it. **The Census address geocoder does not match town names** (checked 2026-12-07:
   `Grand Island, NE` returns `addressMatches: []`), so town names come from coordinates or the places list.
9. **The bundled places list is included**, from the Census Gazetteer national places file (a US government work, so
   public domain under 17 U.S.C. 105). Agents cannot download it: spec 06 writes the converter, a tiny fixture and
   `scripts/fetch-census-places.sh`, which the owner runs once to create `data/places/us-places.tsv` (about 32,000 rows,
   roughly 1.3 MB) and then commits it. A town name with exactly one match in its state is resolved from the list, and the CLI
   prints where every coordinate came from. Two or more matches is an error that lists them. With no list file, a town without
   `lat`/`lon` is an error that says how to get the list.
10. **One challenge level per book, equal to the tier** (that is how `--challenge` works). `kids.levels` may list levels; it
    must include the tier. With no `tier`, the tier is the highest listed level, else 2. Tier 4 with challenges is an error.
11. **A via point without coordinates is allowed** (the owner's file names interstate exits with no coordinates). It is printed
    in the leg table but does not bend the map line, and a warning says so. Via points with coordinates are on the map line,
    and each is labelled on every page it falls on (as a landmark marker).
12. **The page budget is a warning, not a refusal.** The estimate comes from the planned contract before any render or
    tile fetch. The default budget is 40. The 200-page `MAX_ATLAS_PAGES` limit stays a hard error.
13. **Trip renders draw the route line on stop pages too** (`routeOnAllPages`), so an address approach is visible on the
    town and address pages. Route-mode renders are unchanged (line on `R` pages only).
14. **Kid furniture:** the grid-locator inset is on by default for trips (`locatorInset: true`); the "scale ruler" is the
    existing scale bar (tier 2 and up) and the footer print check. No new ruler is drawn.

## Binding names

Every name below is final; the README wins over a spec if they differ (see the preamble).

### atlas-core `trip-yaml.ts` (spec 02)

```ts
export function readTripYaml(text: string): unknown;   // throws Error("Trip YAML line N: <problem>")
```

The subset (everything else is an error):
- A leading BOM, comment lines, blank lines, and one optional `---` first line are ignored. `#` starts a comment when it is the first
  character of the line or follows a space, outside quotes.
- Indentation is spaces. A tab in the indentation: `tabs are not allowed for indentation`.
- Block mapping `key: value` and `key:` with a nested block on the following, deeper-indented lines. Keys are plain words
  (letters, digits, `_`, `-`). A repeated key in one mapping: `duplicate key "<key>"`.
- Block sequence `- item`, where the item is a scalar, a one-line flow collection, or a block mapping that starts on the dash line
  (`- label: x` with further keys indented to line up under `label`).
- One-line flow sequences `[a, b]` and flow mappings `{ a: 1, b: [x, y] }`, nested freely, closed on the same line; else
  `a [ ] or { } list must end on the same line`. Empty `[]` and `{}` are allowed.
- Scalars: `"double"` (escapes `\"`, `\\`, `\n`, `\t`) and `'single'` (`''` is a quote) quoted strings; `true`/`false`; `null`/`~`;
  numbers matching `^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?$`; anything else is a plain string, trimmed. A plain scalar in
  block context may contain `, ` and quotes after its first character (`label: 12 Elm St, Springfield` and
  `note: matched it as "57 N 1ST RD"` are strings). Inside a flow collection a plain scalar ends at `,`, `]` or `}`.
  `1-100000` and `NE-22` are strings. An empty value (`key:` with nothing nested) is `null`.
- Not supported: `&anchor`, `*alias`, `!tag` (`anchors, aliases and tags are not supported`); `|` and `>` block text
  (`block text (| or >) is not supported`); a second document; the keys `__proto__`, `constructor`, `prototype` (`key "<key>" is not allowed`). Unclosed quote: `unclosed quote`. Indentation that matches no
  open block: `unexpected indentation`. A line that is not `key: value`, `- item` or a continuation: `expected "key: value" or "- item"`.

Worked example (input on the left, `JSON.stringify` of the result on the right):

```
kids: { challenges: true, levels: [1, 2, 3] }   {"kids":{"challenges":true,"levels":[1,2,3]}}
route: [Fullerton NE, Palmer NE]                {"route":["Fullerton NE","Palmer NE"]}
addresses:                                      {"addresses":[{"label":"100 Example Rd, Testville",
  - label: 100 Example Rd, Testville                          "near":"Palmer NE","lat":41.2}]}
    near: Palmer NE
    lat: 41.2
```

### atlas-core `trip-schema.ts` (spec 03)

```ts
import type { LngLat, MapTier } from "./model.js";
export type TripStopKind = "city" | "town" | "address";
export type TripPlaceKind = "city" | "town";
export interface TripVia { label: string; at?: LngLat }
export interface TripPlace { name: string; kind: TripPlaceKind; at?: LngLat; scales?: string[] }
export interface TripLegSpec { from: string; to: string; roads: string[]; via: TripVia[]; distance?: string }
export interface TripAddress { label: string; near: string; at?: LngLat; note: string; roads: string[]; via: TripVia[] }
export interface TripScales { city: string[]; town: string[]; address: string[]; corridor: string; approach: string }
export interface TripFile {
  title: string;            // default DEFAULT_TRIP_TITLE; max 80 chars
  tier: MapTier;            // see decision 10
  route: string[];          // stop names as written, 2..MAX_TRIP_ROUTE entries
  places: TripPlace[];      // exactly one per distinct route stop, in first-visit order (defaults: kind town, no coordinates)
  legs: TripLegSpec[];      // exactly route.length - 1, in route order (defaults: roads [], via [])
  addresses: TripAddress[]; // file order
  challenge: boolean;       // kids.challenges, default false
  pageBudget: number;       // default DEFAULT_TRIP_PAGE_BUDGET
  scales: TripScales;       // DEFAULT_TRIP_SCALES merged with the file's `scales:`
  locatorInset: boolean;    // default true
  explorer: string;         // default ""; printed on a title page when set
  date: string;             // default ""
  warnings: string[];       // non-fatal notes, e.g. via points without coordinates
}
export interface ResolvedPlace extends TripPlace { at: LngLat; source: "file" | "places list"; matched: string }
export interface ResolvedAddress extends TripAddress { at: LngLat }
export interface ResolvedTrip extends Omit<TripFile, "places" | "addresses"> { places: ResolvedPlace[]; addresses: ResolvedAddress[] }
export interface TripPlaceMatch { display: string; lat: number; lng: number }
export type TripPlaceLookup = (name: string) => TripPlaceMatch[];

export const DEFAULT_TRIP_TITLE = "Trip Atlas";
export const DEFAULT_TRIP_TIER: MapTier = 2;
export const DEFAULT_TRIP_PAGE_BUDGET = 40;
export const MAX_TRIP_ROUTE = 25;      // route entries, repeats included
export const MAX_TRIP_STOPS = 16;      // distinct route stops + addresses
export const MAX_TRIP_LEGS = 24;       // route legs + address approach legs
export const DEFAULT_TRIP_SCALES: Readonly<TripScales> = {
  city: ["1-100000", "1-50000"], town: ["1-50000"], address: ["usgs-7-5-min"], corridor: "1-100000", approach: "1-50000",
};
export function placeKey(name: string): string;            // lower case, commas to spaces, runs of space to one, trimmed
export function parseTripText(text: string, fileName: string): unknown;
export function validateTrip(value: unknown): TripFile;
export function resolveTrip(trip: TripFile, lookup?: TripPlaceLookup): ResolvedTrip;
```

`parseTripText`: a file name ending `.json` (any case) is JSON; `.yaml` or `.yml` uses `readTripYaml`; any other name is JSON when the
text (after a BOM and white space) starts with `{`, else YAML. JSON errors: `That trip file is not valid JSON: <JSON.parse message>`.

**Trip file keys** (top level; any other key is an error):

| Key | Shape | Notes |
|---|---|---|
| `title` | string | |
| `tier` | 1-4 | |
| `route` | list of strings | names; `placeKey` decides sameness (`Grand Island, NE` = `grand island ne`) |
| `places` | list of `{ name, kind?, lat?, lon?, scales? }` | `kind` city or town; `scales` a list of preset ids |
| `legs` | list of `{ from, to, roads?, via?, distance? }` | `via` items are a string (label only) or `{ label, lat, lon }` |
| `addresses` | list of `{ label, near, lat?, lon?, note?, roads?, via? }` | `near` must be a route stop |
| `kids` | `{ challenges?, levels? }` | |
| `pageBudget` | integer 5-200 | |
| `scales` | `{ city?, town?, address?, corridor?, approach? }` | lists for the first three, one id for the last two |
| `locatorInset` | boolean | |
| `explorer`, `date` | string | title page |
| `paper` | `letter` | only Letter |

Coordinates are `lat` with `lon` (or `lng`); both or neither. Name and label limits: 80 characters; roads: at most 8 per leg,
20 characters each; via: at most 8 per leg; note: 200 characters (longer display text is an error here, not truncated, because a
trip file is hand-written and a silent cut would surprise).

**Validation errors** (exact texts; `<where>` is `trip`, `places N`, `leg N`, `leg N, via M`, `address N`, `address N, via M`, `kids`,
`scales`, numbers 1-based). All problems are collected, then thrown as one
`Error("Trip file failed (<count> problem(s)): <p1>; <p2>.")`:
- `<where>: unknown key "<key>"`
- `<where>: <key> must be text` / `must be a list` / `must be true or false` (for the wrong type)
- `route: needs at least two stops` · `route: at most 25 stops` · `route: stops N and N+1 are both "<name>"`
- `<where>: needs both lat and lon` · `<where>: lat must be a number from -90 to 90` · `<where>: lon must be a number from -180 to 180`
- `places N: "<name>" is not a stop on the route` · `places N: "<name>" is listed twice` · `places N: kind must be city or town`
- `legs: the route has <n> legs but the file lists <m>`
- `leg N: goes from "<from>" to "<to>" but the route goes from "<a>" to "<b>"`
- `address N: near "<near>" is not a stop on the route`
- `scales: "<id>" is not a scale preset (<comma-separated ids>)` (also for `places N` scales, with that `<where>`)
- `kids: the Explorer Challenge is for levels 1 to 3, so it cannot be used with tier 4`
- `kids: levels must be 1, 2 or 3` · `kids: levels does not include the trip tier <tier>`
- `trip: at most 16 stops and addresses (this file has <n>)` · `trip: at most 24 legs including address approaches (this file has <n>)`
- `paper: only letter is supported` · `pageBudget: must be a whole number from 5 to 200` · `tier: must be 1, 2, 3 or 4`
- `<where>: <field> is longer than <limit> characters`

Warning (in `TripFile.warnings`, not an error): `leg N: via "<label>" has no coordinates, so it is listed but the map line does not
pass through it.` (and `address N: via "<label>" ...` likewise).

**Resolution** (`resolveTrip`): a place with `at` keeps it (`source "file"`, `matched ""`). A place without one calls `lookup(name)`:
exactly one match resolves it (`source "places list"`, `matched` the match's `display`); none, or no `lookup`, is
`place "<name>": no coordinates. Add lat and lon, or install the places list (scripts/fetch-census-places.sh).`; two or more is
`place "<name>": <n> places match (<display> <lat>, <lon>; ...). Add lat and lon to choose one.` with 4-decimal coordinates.
An address without `at` is `address "<label>": no coordinates. Add lat and lon, or run: journeybook trip-lookup <trip file> --census`.
Problems are collected and thrown with the same `Trip file failed (...)` wrapper. `resolveTrip` never calls anything but `lookup`.

### atlas-core `trip-plan.ts` (spec 04)

```ts
import type { AtlasContract, LngLat, MapTier } from "./model.js";
import type { LandmarkMarker } from "./landmarks.js";
import type { PageSpec } from "./page.js";
import type { ResolvedTrip, TripStopKind, TripVia } from "./trip-schema.js";
export const TRIP_SAMPLE_METERS = 250;
export const TRIP_COVER_REACH = 0.8;
export const TRIP_COVER_INSET = 0.05;
export const MAX_TRIP_STOP_PAGES = 30;   // measured: the one-page contents holds 30 entries; the 31st spills and shifts page numbers
export interface TripStopPlan { number: number; label: string; kind: TripStopKind; center: LngLat; pageIds: string[]; near?: string }
export interface TripLegPlan {
  id: string;                    // "1".."n" for route legs, "A1".."Am" for address approaches
  kind: "route" | "approach";
  from: string; to: string;      // stop names as written / the address label
  roads: string[]; via: TripVia[];
  path: LngLat[];                // from, via points that have coordinates, to (consecutive duplicates removed)
  pageIds: string[];             // every page the path passes through, first-seen order (stop pages included)
  newPageIds: string[];          // corridor pages this leg created
  distanceMeters: number;        // sum of geodesicDistanceMeters along path
  distance?: string;             // the file's distance text, when given
}
export interface TripAtlas {
  title: string; tier: MapTier; challenge: boolean;
  contract: AtlasContract; stops: TripStopPlan[]; legs: TripLegPlan[];
  polyline: LngLat[]; markers: LandmarkMarker[];
}
export function buildTripAtlas(trip: ResolvedTrip, page?: PageSpec): TripAtlas;   // page defaults to LETTER_PORTRAIT
```

**Algorithm** (spec 04 implements exactly this; the worked examples below were produced by a prototype of it):
1. Stops: walk `route`; on a stop's first visit append it, then each address whose `near` is that stop (file order), as stops numbered
   1, 2, 3... Kind: the place's kind, or `address`. Scales: the place's `scales`, else `trip.scales[kind]`.
2. Stop pages: `buildLocationPage(center, scale, page, id, tier, label, undefined, note-or-undefined)` (from `./grid.js`). One scale:
   id `L<n>`. Several: `L<n>a`, `L<n>b`, ... in the order given. All stop pages are made before any corridor page.
3. Legs: route leg `i` (1-based) goes from `route[i-1]` to `route[i]`; its path is the from stop's centre, the leg's via points that have
   coordinates, the to stop's centre. Approach leg `A<k>` for the k-th address goes from its `near` stop through its via points to the
   address. Scale: `trip.scales.corridor` for route legs, `trip.scales.approach` for approaches.
4. Coverage walk, legs in order 1..n then A1..Am. `placed` is every page so far in creation order (stop pages in L order, then corridor
   pages as created). For a leg at scale S: `fp = groundFootprintMeters(S, page)`, `halfW`, `halfH` its halves,
   `reach = TRIP_COVER_REACH * min(halfW, halfH)`. Sample the path: for each segment (zero-length ones skipped) make
   `createProjector(a)`, project both ends, `n = max(1, ceil(planarLength / TRIP_SAMPLE_METERS))`, take the points at `t = k/n` for
   `k = 0..n-1` (inverse-projected) with their along-path distance; finally the last point. For each sample in order: find the first page in
   `placed` whose `scale.ratio <= S.ratio` and whose bbox, shrunk by `TRIP_COVER_INSET` of its width and height on every side,
   contains the sample. If none: create a corridor page centred at the point `min(total, along + reach)` along the path (same
   per-segment projection, linear interpolation), bbox `pageBBoxAround(centre, halfW, halfH)`, `scale` S, the trip tier, the page
   orientation, no title; add it to `placed` and to the leg's `newPageIds`. Add the found or created page's id to the leg's `pageIds` if new.
5. Contract order: walk `route` positions; on a stop's first visit push its pages, then for each of its addresses the approach leg's new
   pages and the address's pages; after every position but the last push the next route leg's new pages.
6. Corridor ids are given after ordering: `R1, R2, ...` in contract order (rename in `pageIds`/`newPageIds` too). Neighbours: within one
   leg's `newPageIds`, page k has `west` the previous and `east` the next (the route-atlas convention); stop pages have none.
7. `contract = { version: 1, scale: <corridor preset>, margins: page.margins, pages }`. More than `MAX_ATLAS_PAGES` pages throws
   `Invalid request: this trip atlas produces <n> pages, exceeding the 200-page limit. Use fewer stops or a coarser scale.`
   More than `MAX_TRIP_STOP_PAGES` stop pages (checked first, before the walk) throws
   `Invalid request: this trip has <n> stop pages, but the contents page holds 30. Make a city a town, or use fewer stops.`
8. `polyline`: walk `route` positions; append the stop's centre; on its first visit, for each of its addresses append the approach's via points,
   the address, the via points reversed, and the stop again; before the next position append the next leg's via points. Remove consecutive duplicates.
9. `markers`: one per via point with coordinates (`{ name: label, category: "", score: 100, lng, lat }`) and one per address
   (`{ name: label, category: "", score: 90, ... }`), deduplicated by name and coordinates, first occurrence kept.

### atlas-core `trip-summary.ts` (spec 05)

```ts
export const TRIP_KEY_PAIRS_PER_PAGE = 10;   // measured: a level-3 key fits 10 stop pairs on its first page, the 11th spills
export const TRIP_LEG_TABLE_TITLE = "Trip legs";
export const TRIP_LEG_NOTE = "Distances are straight lines between the points of each leg. The road is a little longer.";
export interface TripLegRow { leg: string; from: string; to: string; roads: string; via: string; distance: string; pages: string }
export interface TripPageEstimate {
  stopPages: number; corridorPages: number; mapPages: number;
  frontPages: number; answerKeyPages: number; total: number; budget: number; overBudget: boolean;
}
export function tripDistanceText(meters: number): string;
export function tripLegRows(atlas: TripAtlas): TripLegRow[];
export function estimateTripPages(atlas: TripAtlas, options: { budget: number; titlePage: boolean }): TripPageEstimate;
export function tripBudgetWarning(estimate: TripPageEstimate): string | undefined;
export function formatTripPlan(atlas: TripAtlas, estimate: TripPageEstimate): string;
```

- `tripDistanceText(m)`: `about ${mi} mi (${km} km)`, `mi = max(1, round(m / 1609.344))`, `km = max(1, round(m / 1000))`. Negative or not finite throws `Distance must be zero or more.`
- Row strings: `leg` the leg id; `roads` and `via` labels joined `", "`; `distance` the file's text or `tripDistanceText`; `pages` `pageIds` joined `", "`.
- Estimate: `frontPages` = overview (1 when map pages >= 2) + leg table (1) + contents (1: stop pages are titled) + title page (1 when `titlePage`);
  `answerKeyPages` = `ceil((stops - 1) / TRIP_KEY_PAIRS_PER_PAGE)` when `atlas.challenge` and there are 2+ stops, else 0; `total` the sum.
- Budget warning when `total > budget`: `This trip atlas is about <total> pages, over the <budget>-page budget. To shorten it, make a city a town, use a coarser corridor scale (scales.corridor), or drop an address.`
- `formatTripPlan` ends with the line `About <total> PDF pages: <map> map pages (<stop> stop, <corridor> corridor), <front> front, <key> answer key. Budget <budget>.`

### pdf-client `leg-table.tsx` (spec 08)

```ts
export interface LegTable { title: string; note: string; rows: { leg: string; from: string; to: string; roads: string; via: string; distance: string; pages: string }[] }
export const MAX_LEG_TABLE_ROWS = 24;
export function LegTablePage(props: { bookTitle: string; table: LegTable }): JSX.Element;
// RenderPdfOptions and AtlasDocument gain:  legTable?: LegTable
```

Front-matter order: title page, overview, **leg table** (header word `LEGS`), contents. Columns `Leg`, `From`, `To`, `Roads`, `Via`, `About`, `Pages`.

### render-cli `render.ts` (spec 09)

```ts
export interface PrebuiltAtlas { contract: AtlasContract; locations: RenderLocation[]; polyline?: LngLat[] }
// RenderAtlasInput gains (all three listed in NON_WIRE_INPUT_FIELDS):
prebuilt?: PrebuiltAtlas;     // assembleContract returns it (after validateInput) instead of building pages
legTable?: LegTable;          // passed to the PDF as front matter
routeOnAllPages?: boolean;    // draw the route line on every page, not only R pages
// and the route-overlay loop moves into an exported pure function (same output when allPages is false):
export function buildRouteOverlays(pages: readonly AtlasPage[], polyline: readonly LngLat[], locations: readonly RenderLocation[], allPages?: boolean): Record<string, RouteOverlay>;
// RenderPlan gains:  legTable: boolean   (and pdfPages counts it)
```

### render-cli `places.ts` (spec 06)

```ts
export interface PlaceRecord { state: string; name: string; kind: string; lat: number; lng: number }
export const PLACES_TSV_HEADER = "state\tname\tkind\tlat\tlon";
export const PLACE_SUFFIXES: readonly string[];   // longest first, see spec 06
export const US_STATE_CODES: readonly string[];   // 50 states + DC + PR
export const DEFAULT_PLACES_PATH: string;         // absolute path of <repo>/data/places/us-places.tsv
export function splitPlaceName(gazetteerName: string): { name: string; kind: string };
export function convertGazetteer(text: string): string;
export function parsePlacesTsv(text: string): PlaceRecord[];
export function loadPlaces(path?: string): PlaceRecord[] | undefined;
export function findPlaces(records: readonly PlaceRecord[], query: string): PlaceRecord[];
export function runPlacesImport(args: readonly string[]): number;   // --from <gazetteer.txt> --out <file.tsv>
```

### render-cli `census.ts` (spec 07)

```ts
export const CENSUS_GEOCODER_URL = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
export interface CensusMatch { matchedAddress: string; lat: number; lng: number }
export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
export function censusLookupUrl(address: string): string;
export async function lookupCensusAddress(address: string, fetch: FetchLike, timeoutMs?: number): Promise<CensusMatch[]>;
export function formatCensusMatches(label: string, matches: readonly CensusMatch[]): string;
```

### render-cli `trip-cli.ts` (spec 10)

```ts
export const MAX_TRIP_FILE_BYTES = 1048576;
export interface PreparedTrip {
  trip: ResolvedTrip; atlas: TripAtlas; estimate: TripPageEstimate;
  input: Omit<RenderAtlasInput, "outputPath">; notes: string[]; warnings: string[];
}
export function loadTripFile(path: string): TripFile;
export function prepareTrip(args: readonly string[]): PreparedTrip;   // args after the word "trip"
export async function runTrip(args: readonly string[]): Promise<number>;
export async function runTripLookup(args: readonly string[], fetch?: FetchLike): Promise<number>;
```

Commands: `journeybook trip <file> --out <file.pdf> [--dry-run] [--places <file.tsv> | --no-places] [--explorer <name>] [--date <text>]
[--basemap and the existing tile flags]`, `journeybook trip-lookup <file> --census`, `journeybook places-import --from <txt> --out <tsv>`.

## Fixtures and worked examples

**Public town coordinates** (approximate centres from public maps; good to about 1 km, fine for an example):

| Name in files | lat | lon | | Name in files | lat | lon |
|---|---|---|---|---|---|---|
| Fullerton NE | 41.3628 | -97.9692 | | Hampton NE | 40.8806 | -97.8878 |
| Palmer NE | 41.2225 | -98.2581 | | Harvard NE | 40.6200 | -98.0967 |
| Grand Island NE | 40.9250 | -98.3420 | | Hastings NE | 40.5863 | -98.3887 |
| Aurora NE | 40.8672 | -98.0045 | | | | |

Via points: `I-80 exit 332` (40.8025, -98.0040), `I-80 exit 338` (40.8020, -97.8890), both approximate. Test addresses are invented
and say so: `100 Example Rd, Testville` at (40.8400, -97.8600), `200 Sample Ln, Testville` at (40.9500, -97.8000). Never use a real
home address anywhere.

**`data/fixtures/trips/three-stop.yaml`** (spec 03 creates it with exactly this content; `three-stop.json` is the same data as JSON):

```yaml
# Three-stop test trip: public towns, approximate coordinates, one invented address.
title: Three Stop Test
tier: 2
route: [Grand Island NE, Aurora NE, Hampton NE]
places:
  - { name: Grand Island NE, kind: city, lat: 40.9250, lon: -98.3420 }
  - { name: Aurora NE, lat: 40.8672, lon: -98.0045 }
  - { name: Hampton NE, lat: 40.8806, lon: -97.8878 }
legs:
  - { from: Grand Island NE, to: Aurora NE, roads: [US-34] }
  - from: Aurora NE
    to: Hampton NE
    roads: [NE-14, I-80]
    via:
      - { label: I-80 exit 332, lat: 40.8025, lon: -98.0040 }
      - { label: I-80 exit 338, lat: 40.8020, lon: -97.8890 }
addresses:
  - label: 100 Example Rd, Testville
    near: Hampton NE
    lat: 40.8400
    lon: -97.8600
    note: Invented test address
kids: { challenges: true }
```

**Its page plan** (prototype of the algorithm above, 2026-12-07, Letter portrait):

| Stop | Kind | Pages (scale) |
|---|---|---|
| L1 Grand Island NE | city | L1a (1:100,000), L1b (1:50,000) |
| L2 Aurora NE | town | L2 (1:50,000) |
| L3 Hampton NE | town | L3 (1:50,000) |
| L4 100 Example Rd, Testville | address near Hampton NE | L4 (1:24,000) |

| Leg | From to | New pages | pageIds | Distance (m) | Text |
|---|---|---|---|---|---|
| 1 | Grand Island NE to Aurora NE | R1, R2 | L1a, R1, R2, L2 | 29155 | about 18 mi (29 km) |
| 2 | Aurora NE to Hampton NE, via exits 332 and 338 | R3 | L2, R2, R3, L3 | 25619 | about 16 mi (26 km) |
| A1 | Hampton NE to 100 Example Rd, Testville | none | L3, L4 | 5082 | about 3 mi (5 km) |

Contract order `L1a L1b R1 R2 L2 R3 L3 L4` (8 map pages; R pages at 1:100,000). Corridor page centres (lng, lat): R1 (-98.1824, 40.8978),
R2 (-98.0238, 40.8705), R3 (-97.8887, 40.8207). Polyline: Grand Island, Aurora, exit 332, exit 338, Hampton, the address, Hampton.
Markers: `I-80 exit 332`, `I-80 exit 338`, `100 Example Rd, Testville`. Estimate: 8 map (5 stop, 3 corridor) + 3 front (overview, legs,
contents) + 1 answer key (3 pairs) = **12 PDF pages**, budget 40.

Variant: with the address at (40.9500, -97.8000) (`200 Sample Ln, Testville`), A1 creates one 1:50,000 page, and the order is
`L1a L1b R1 R2 L2 R3 L3 R4 L4` with A1 pageIds `L3, R4, L4`.
Loop: route `[Aurora NE, Hampton NE, Aurora NE]` with leg 1 via 332 then 338 and leg 2 via 338 then 332 gives `L1 R1 L2`;
leg 2 has `newPageIds []` and pageIds `L2, R1, L1` (the road driven twice gets its page once).

**The repo example** `data/trips/central-nebraska-example.yaml` (spec 11): route Fullerton, Palmer, Grand Island, Aurora, Hampton,
Harvard, Hastings, Grand Island (a loop), Grand Island and Hastings as cities, legs 4 and 5 via the I-80 exits, tier 3, challenges on,
no addresses. Prototype: 21 map pages `L1 R1 R2 L2 R3 R4 L3a L3b R5 R6 L4 R7 L5 R8 L6 R9 R10 L7a L7b R11 R12`, 3 front, 1 key: about 25
PDF pages.

**`data/fixtures/trips/owner-shape.yaml`** (spec 03): the same keys and nesting as the owner's private file, all values public or invented:

```yaml
# Same shape as a real private trip file; every value here is public or invented.
title: Owner Shape Test
route: [Fullerton NE, Palmer NE, Grand Island NE, Palmer NE]
legs:
  - { from: Fullerton NE, to: Palmer NE, roads: [NE-22] }
  - { from: Palmer NE, to: Grand Island NE, roads: [NE-11, US-281], via: [Example Corner] }
  - { from: Grand Island NE, to: Palmer NE, roads: [US-281] }
addresses:
  - label: 100 Example Rd, Testville
    near: Palmer NE
    lat: 41.2000
    lon: -98.2000
    note: Census matched it as "100 EXAMPLE RD"
kids: { challenges: true, levels: [1, 2, 3] }
paper: letter
```

It validates (tier 3, one via warning) and fails resolution without a places list (three `place "...": no coordinates` problems).

**Census geocoder answer** (live response shape checked 2026-12-07 with the Census Bureau's own public address,
4600 Silver Hill Rd; mocks must copy this shape with invented values):

```json
{"result":{"input":{"address":{"address":"..."},"benchmark":{"isDefault":true,"benchmarkDescription":"Public Address Ranges - Current Benchmark","id":"4","benchmarkName":"Public_AR_Current"}},
 "addressMatches":[{"tigerLine":{"side":"L","tigerLineId":"657091557"},"coordinates":{"x":-76.92836638093,"y":38.84505589808},
 "addressComponents":{"zip":"20233","streetName":"SILVER HILL","city":"WASHINGTON","state":"DC","...":"..."},
 "matchedAddress":"4600 SILVER HILL RD, WASHINGTON, DC, 20233"}]}}
```

`coordinates.x` is longitude, `y` latitude. No match is `"addressMatches":[]` (a town name alone gives that).

**Census Gazetteer places file**: the national file is `https://www2.census.gov/geo/docs/maps-data/data/gazetteer/<YEAR>_Gazetteer/<YEAR>_Gaz_place_national.zip`
(2026 is listed). The 2026 columns: `USPS GEOID GEOIDFQ ANSICODE NAME LSAD FUNCSTAT ALAND AWATER ALAND_SQMI AWATER_SQMI INTPTLAT INTPTLONG`.
Older years are tab-delimited without `GEOIDFQ`; the 2026 page says national files are pipe-delimited. The converter finds columns by
header name and accepts tab or `|`. NAME carries the type word: `Grand Island city`, `Palmer village`.

## Shared facts (checked 2026-12-07 in the worktree of the previous queue; confirm on master)

- `buildLocationPage(center, scale, page, id, tier, title?, pin?, notes?)` is in `atlas-core/src/grid.ts`; `pageBBoxAround`,
  `createProjector`, `geodesicDistanceMeters` in `projection.ts`; `groundFootprintMeters`, `LETTER_PORTRAIT` in `page.ts`;
  `SCALE_PRESETS`, `MAX_ATLAS_PAGES` (200) in `model.ts`; `LandmarkMarker` (`lng, lat, name, category, score`) in `landmarks.ts`.
- Letter portrait footprints (width x height, m): 1:24,000 3785 x 4648; 1:50,000 7885 x 9684; 1:100,000 15769 x 19368.
- `render.ts`: `assembleContract(input)` calls `validateInput(input)` first; `renderAtlas` builds `challenge` from the contract with
  `buildChallenges` (level = tier), the route overlay only for pages whose id starts with `R` (`routes` loop), landmarks per page with
  `selectPageLandmarks`, the overview with `overviewFor(input, atlas)` from `locationList` labels and `routePolyline`.
  `NON_WIRE_INPUT_FIELDS` is read by `services/render-worker/src/wire-contract.test.ts`.
- `AtlasDocument.tsx`: `frontMatter = titlePage + overview + toc`, `physicalPage(i) = frontMatter + i + 1`; the TOC lists titled pages on one
  `Page`; the appendix order is waypoint table, worksheet, challenge answer key.
- `challengeStops` treats ids matching `^L(\d+)([a-z]+)?$` as stop pages and uses the middle of the first page of each number.
- A level-3 answer key prints 10 stop pairs on one page; 11 spill to a second (measured with `renderAtlasPdfToBuffer`).
- A headless render without basemap of about 10 pages takes about 1 s.

## Soft spots (things the in-flight queue may still change; agents search by anchor, the owner checks before the run)

1. `NON_WIRE_INPUT_FIELDS` contents in `render.ts` (anchor: `export const NON_WIRE_INPUT_FIELDS`) and the worker's
   `ACCEPTED_RENDER_FIELDS` (`services/render-worker/src/render-route.ts`). Spec 09 appends to the list; it must not assume its current contents.
2. The challenge block in `renderAtlas` (anchor: `buildChallenges(contract`) and `validateInput`'s challenge checks (anchor: `Invalid challenge:`).
   Spec 10 relies on `challenge: true` plus `tier` 1-3 producing the boxes and key.
3. `AtlasDocument.tsx` front matter (anchor: `const frontMatter =`) and the appendix order (anchor: `ChallengeAnswerKeyPages`). Spec 08 edits there.
4. `cli.ts` dispatch (anchor: `if (cmd === "render")`) and the `HELP` text; spec 10 adds three commands. The previous queue's spec 13 and its
   integration repair may still touch `cli.ts`.
5. `ChallengeAnswerKeyPages` layout: `TRIP_KEY_PAIRS_PER_PAGE = 10` was measured on its 2026-12-07 version; spec 11 re-measures through the
   estimate-equals-render test.
6. `docs/decisions.md` and the two roadmaps gain the previous queue's entries in its spec 99; spec 99 here appends after them.
7. Nothing here depends on the `--track` code. `trip-cli.ts` must not import `cli.ts` (`cli.ts` imports it, and `cli.ts` runs
   `runCli` at load when executed directly), so it reads its own flags; `parseFlags` in `cli.ts` is the pattern to copy.

## As built

(Spec 99 or a person adds a paragraph per landed spec: extra helper names, real locations, measured numbers.)
