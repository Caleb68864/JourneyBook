# Spec 10: `journeybook trip`, `trip-lookup` and `places-import`

Task: JT10
Depends: 05, 06, 07, 09
Locks: render-cli
Verify: packages/render-cli/src/trip-cli.test.ts
Requires: packages/render-cli/src/trip-cli.ts

## Goal

The trip atlas from the command line:

```
journeybook trip data/fixtures/trips/three-stop.yaml --dry-run          # page plan + budget, nothing fetched
journeybook trip my-trip.yaml --out trip.pdf --basemap                  # render
journeybook trip-lookup my-trip.yaml --census                           # print Census matches for addresses; changes nothing
journeybook places-import --from 2026_Gaz_place_national.txt --out data/places/us-places.tsv
```

## Read

- `project/specs/README.md`: decisions 1, 8 to 14; "render-cli `trip-cli.ts`" and the commands; the three-stop worked example; soft spots 2, 4, 7
- `packages/render-cli/src/cli.ts`: `HELP`, `runCli` dispatch (anchor `if (cmd === "render")`), `parseFlags` (copy its logic, do not import
  `cli.ts` from `trip-cli.ts`), how `inputFromArgs` reads `--basemap`, `--tile-base-url`, `--tile-source`, `--tile-cache-dir`, `--tile-max-zoom`
  and their error texts
- `packages/render-cli/src/render.ts` (`renderAtlas`, `planAtlasRender`, `RenderAtlasInput.prebuilt`/`legTable`/`routeOnAllPages`, spec 09)
- `packages/render-cli/src/places.ts` (spec 06), `census.ts` (spec 07); `packages/atlas-core/src/trip-*.ts` (specs 02 to 05)
- `packages/render-cli/src/cli-track.test.ts` (the `intercept` helper; end-to-end render tests)

## Allowed files

- `packages/render-cli/src/trip-cli.ts` (new), `packages/render-cli/src/cli.ts` (only: import from `trip-cli.js` and `places.js`, three
  `if (cmd === ...)` branches, the `HELP` lines)
- `packages/render-cli/src/trip-cli.test.ts` (new)
- `project/specs/reports/10.md`

## Rules

- `loadTripFile(path)`: read (missing or unreadable: `Cannot read the trip file: <base name>.`; over `MAX_TRIP_FILE_BYTES`:
  `That trip file is larger than 1 MB.`), `parseTripText(text, basename)`, `validateTrip`.
- `prepareTrip(args)`: `args[0]` is the trip file (missing: `trip needs a trip file: journeybook trip <file.yaml> --out <file.pdf>`). Flags (own
  reader, same rules as `parseFlags`): `--out`, `--dry-run`, `--places <file>`, `--no-places`, `--explorer <name>`, `--date <text>`, `--basemap`,
  `--tile-base-url`, `--tile-source`, `--tile-cache-dir`, `--tile-max-zoom`. Any other flag: `trip: unknown flag --<name>`.
  - Places: `--no-places` means no lookup; `--places FILE` loads that file (errors propagate); otherwise `loadPlaces()` (undefined when the
    default file is absent). The lookup passed to `resolveTrip` maps `findPlaces` results to `{ display: "<name> <kind>, <state>" (kind omitted when
    empty), lat, lng }`.
  - `notes`: one line per place resolved from the list: `<name>: coordinates from the places list (<display>).`
  - `warnings`: the `TripFile.warnings`, plus the budget warning when over budget.
  - `atlas = buildTripAtlas(resolved)`; `estimate = estimateTripPages(atlas, { budget: trip.pageBudget, titlePage: explorer or date set })`.
  - `input`: `mode: "location"`, `locations` = one `RenderLocation` per stop in number order (`center`, `label`), `scalePresetId` = the contract scale
    id, `tier`, `title` = trip title, `prebuilt: { contract, locations, polyline }`, `routeOnAllPages: true`, `landmarks: atlas.markers`,
    `challenge: trip.challenge`, `locatorInset: trip.locatorInset`, `overview: true`, `tableOfContents: true`,
    `legTable: { title: TRIP_LEG_TABLE_TITLE, note: TRIP_LEG_NOTE, rows: tripLegRows(atlas) }`, `explorerName`/`atlasDate` from the file or the
    flags (flags win), and the basemap/tile values when given. The trip file's `explorer`/`date` are used when the flags are absent.
- `runTrip(args)`: on success writes `notes` and `warning: <text>` lines to stderr; `--dry-run` writes `formatTripPlan(atlas, estimate)` to stdout and
  returns 0 without rendering; otherwise `--out` is required (`trip needs --out <file.pdf> (or --dry-run)`), calls `renderAtlas`, then prints
  `Wrote <n> page(s) to <out> [<ids>]` like `render` does, plus `About <total> PDF pages planned; budget <budget>.` Errors: message to stderr, return 2.
  **`runTrip` never calls the Census geocoder.**
- `runTripLookup(args, fetch = globalThis.fetch)`: needs `--census` (else stderr
  `trip-lookup sends address text to the US Census geocoder (census.gov). Add --census to agree, or type lat and lon into the file yourself.` and return 2,
  with no fetch). Loads and validates the file (no resolution). Prints `Asking the US Census geocoder about <n> address(es). Nothing in the trip file will change.`
  then, for each address without coordinates, `formatCensusMatches(label, await lookupCensusAddress(label, fetch))` (sequentially, one request at a time); a
  lookup error prints `"<label>": <message>` and continues. For each place without coordinates it prints
  `"<name>": town names are not matched by the Census address geocoder; use the places list (scripts/fetch-census-places.sh) or type lat and lon.`
  Nothing is written to disk. Returns 0 when every lookup answered (even with zero matches), else 1.
- `cli.ts`: `trip` calls `runTrip(rest)`, `trip-lookup` calls `runTripLookup(rest)`, `places-import` calls `runPlacesImport(rest)`. HELP gains:
  ```
    journeybook trip <file.yaml|json> --out <file.pdf> [--dry-run] [--basemap] [--places <file.tsv> | --no-places]
                                a trip atlas: stops by kind, corridor pages along each leg, a leg table (see data/trips/)
    journeybook trip-lookup <file> --census   print US Census geocoder matches for addresses without lat/lon (network)
    journeybook places-import --from <gazetteer.txt> --out <file.tsv>   build the offline places list
  ```

## Tests (`trip-cli.test.ts`; fixtures from `data/fixtures/trips/` and `data/fixtures/places/`; temp dirs; no basemap; fake fetch only)

1. T01: `prepareTrip([threeStop, "--no-places"])`: `atlas.contract.pages` ids `L1a L1b R1 R2 L2 R3 L3 L4`, `estimate.total` 12, `input.prebuilt`
   set, `input.routeOnAllPages` true, `input.challenge` true, `input.legTable.rows` has 3 rows, `input.landmarks` has 3 markers, `warnings` empty.
2. T02: `runTrip([threeStop, "--dry-run"])` returns 0, stdout ends with the README summary line for 12 pages, and no file is written in the temp dir.
3. T03: `runTrip([threeStop, "--out", pdf])` renders: `measurePdfPages` gives exactly `estimate.total` (12) pages; page 2 has `LEGS` and `I-80 exit 332`;
   a map page `L4` shows `100 Example Rd, Testville`; the last page has `ANSWER KEY`; stdout has `Wrote 8 page(s)`.
4. T04: owner shape with the places fixture: `prepareTrip([ownerShape, "--places", <converted fixture tsv written to a temp file>])` resolves the three towns;
   `notes` has three `coordinates from the places list` lines (Palmer's display `Palmer village, NE`); `warnings` has the `Example Corner` via warning.
5. T05: owner shape with `--no-places` returns 2 from `runTrip` and stderr contains `Trip file failed (3 problem(s))` and `scripts/fetch-census-places.sh`.
6. T06: budget: a trip file with `pageBudget: 10` (three-stop copy in a temp dir) prints `warning: This trip atlas is about 12 pages, over the 10-page budget.`
   on stderr and still renders (`--dry-run` is enough to check the warning; exit 0).
7. T07: errors: missing file (`Cannot read the trip file: nope.yaml.`), `--bogus` (`trip: unknown flag --bogus`), no `--out` and no `--dry-run`; each returns 2.
8. T08: `runTripLookup([ownerShapeWithoutAddressCoords, "--census"], fakeFetch)`: a copy of `owner-shape.yaml` with the address's `lat`/`lon` removed;
   the fake returns one invented match; stdout contains the header line, `1 match(es)`, `lat: 41.200000  lon: -98.200000` and the three town-name lines;
   the fake was called once with the README URL for `100 Example Rd, Testville`; the trip file's bytes are unchanged afterwards.
9. T09: `runTripLookup([file])` without `--census` returns 2 with the exact text and the fake is not called; `runCli(["trip-lookup", file])` likewise
   returns 2 (set `globalThis.fetch` to a function that fails the test for the duration, restore it after).
10. T10: `runTrip` never fetches: with `globalThis.fetch` replaced by a failing function, T02 and T03's commands still succeed.
11. T11: `runCli(["--help"])` output contains `journeybook trip`, `trip-lookup` and `places-import`; `runCli(["places-import", "--from", fixture, "--out", tmp])` returns 0.
12. T12: the existing commands are unchanged: `runCli(["grid", "--location", "-98.0045,40.8672", "--scale", "1-50000"])` still prints a contract with page `L1`.

## Acceptance

Numbered tests pass; complete suite passes. Record in the report the exact dry-run and render commands for the three-stop fixture and their output.
Not verified: a basemap render (network), a real Census answer, a real places list.
