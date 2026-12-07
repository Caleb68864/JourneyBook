# Spec 06: the bundled places list (offline town names)

Task: JT06
Depends: none
Locks: render-cli
Verify: packages/render-cli/src/places.test.ts
Requires: packages/render-cli/src/places.ts, data/fixtures/places/gazetteer-sample.txt, data/fixtures/places/gazetteer-sample-pipe.txt, scripts/fetch-census-places.sh

## Goal

Let a trip file name towns (`Palmer NE`) without coordinates, offline, from a list built once from the Census Gazetteer
national places file. Agents cannot download that file: this spec writes the converter, a tiny fixture in the real format,
and the script the owner runs once. No network in any test.

## Read

- `project/specs/README.md`: decisions 8 and 9; "render-cli `places.ts`"; "Census Gazetteer places file" (URL, columns, delimiters)
- `packages/render-cli/src/locations.ts` (file-loading and error style), `packages/render-cli/src/track.ts` (`Cannot read ...` message that
  names only the file's base name)
- `scripts/` (existing scripts, for header-comment style; they are `.mjs`, this one is a shell script)

## Allowed files

- `packages/render-cli/src/places.ts`, `packages/render-cli/src/places.test.ts` (new)
- `data/fixtures/places/gazetteer-sample.txt`, `data/fixtures/places/gazetteer-sample-pipe.txt` (new)
- `scripts/fetch-census-places.sh` (new, executable bit cannot be set by you: the script must also work as `bash scripts/fetch-census-places.sh`)
- `project/specs/reports/06.md`

Do not create `data/places/us-places.tsv`; the owner's run of the script creates it. Do not edit `cli.ts` (spec 10 wires `places-import`).

## Rules

- `PLACE_SUFFIXES`, checked longest first, case-sensitive, each preceded by a space: `city and borough`, `consolidated government (balance)`,
  `metropolitan government (balance)`, `unified government (balance)`, `urban county`, `zona urbana`, `comunidad`, `municipality`,
  `borough`, `village`, `city`, `town`, `CDP`. `splitPlaceName("Grand Island city")` is `{ name: "Grand Island", kind: "city" }`;
  a name with none of them keeps the whole name and kind `""`.
- `convertGazetteer(text)`: the first non-empty line is the header. Delimiter: `|` if the header contains `|`, else tab. Columns by
  trimmed header name: `USPS`, `NAME`, `INTPTLAT`, `INTPTLONG` (missing any: `That file is not a Census Gazetteer places file (no <col> column).`).
  Every data row with a valid state code, a non-empty name and finite coordinates in range becomes `state\tname\tkind\tlat\tlon`
  (coordinates as `String(Number(v.toFixed(6)))`); other rows are skipped and counted. Output: `PLACES_TSV_HEADER`, rows sorted by state
  then name then lat, one `\n` after each line. Tabs inside a name become spaces.
- `parsePlacesTsv(text)`: requires the exact header; bad rows throw `places list line <n>: <problem>` (this file is generated, so a bad row
  means a broken file).
- `loadPlaces(path?)`: with no argument reads `DEFAULT_PLACES_PATH` and returns `undefined` when that file does not exist (the list is
  optional). With a path that does not exist: `Cannot read the places list: <base name>.` Files over 20 MB are refused
  (`The places list is larger than 20 MB.`).
- `DEFAULT_PLACES_PATH` is computed from `import.meta.url` so that both `src/places.ts` (vitest) and `dist/places.js` resolve to
  `<repo>/data/places/us-places.tsv` (three directories up from the module's folder, then `data/places/us-places.tsv`).
- `findPlaces(records, query)`: `placeKey`-style normalisation (lower case, commas to spaces, runs of spaces to one, trimmed; write a local
  copy, do not import atlas-core for this one function). If the query has two or more words and the last, upper-cased, is in
  `US_STATE_CODES`, it is the state and the rest is the name. Match records whose normalised name equals the query name (and whose
  state equals the state, when given). Return them in file order. No fuzzy matching.
- `runPlacesImport(args)`: flags `--from <file>` and `--out <file>` (both required: `places-import needs --from <gazetteer file> and --out <file.tsv>`);
  reads at most 100 MB, converts, writes, prints `Wrote <n> places to <out> (<skipped> rows skipped).` to stdout and returns 0; on error prints the
  message to stderr and returns 2.
- `scripts/fetch-census-places.sh` (bash, `set -euo pipefail`): a header comment saying what it does, that the data is a US government work
  (public domain, 17 U.S.C. 105), that it downloads from census.gov, and how to run it. `YEAR="${1:-2026}"`; downloads
  `https://www2.census.gov/geo/docs/maps-data/data/gazetteer/${YEAR}_Gazetteer/${YEAR}_Gaz_place_national.zip` with `curl -fL` into a
  `mktemp -d` directory, unzips it, finds the one `.txt` inside, runs
  `node packages/render-cli/dist/cli.js places-import --from <txt> --out data/places/us-places.tsv` from the repo root (`cd "$(dirname "$0")/.."`),
  removes the temp directory (trap), and prints a reminder to commit `data/places/us-places.tsv`. **Never run it.**
- Fixtures (invented GEOIDs, zero areas; coordinates are the README's public approximations): `gazetteer-sample.txt` tab-delimited with the
  pre-2026 header `USPS GEOID ANSICODE NAME LSAD FUNCSTAT ALAND AWATER ALAND_SQMI AWATER_SQMI INTPTLAT INTPTLONG`, rows: `NE Fullerton city`,
  `NE Palmer village`, `NE Grand Island city`, `NE Aurora city`, `NE Hampton village`, `NE Harvard city`, `NE Hastings city`,
  `AK Palmer city` (61.5997, -149.1128), two invented rows `NE Testville city` (41.1000, -98.1000) and `NE Testville village` (41.2000, -98.3000)
  for the ambiguity test, one row with `INTPTLAT` `abc` (skipped), and one row with state `ZZ` (skipped). Real Gazetteer `INTPTLONG` headers
  often carry trailing spaces; put two trailing spaces after `INTPTLONG` in the header. `gazetteer-sample-pipe.txt`: the same rows,
  `|`-delimited, with the 2026 header (adds `GEOIDFQ` after `GEOID`).

## Tests (`places.test.ts`)

1. T01: `splitPlaceName` table: `Grand Island city`, `Palmer village`, `Anchorage municipality`, `Juneau city and borough`,
   `Nashville-Davidson metropolitan government (balance)`, `Elk Creek CDP`, `Plainname` (kind `""`).
2. T02: `convertGazetteer` on the tab fixture: header line exact; 10 data rows (12 minus 2 skipped); the Grand Island line is exactly
   `NE\tGrand Island\tcity\t40.925\t-98.342`; rows sorted (AK before NE).
3. T03: the pipe fixture converts to exactly the same text as the tab fixture.
4. T04: a file without `INTPTLAT` throws the README-style column message; `parsePlacesTsv` with a wrong header or a row with 3 fields throws
   `places list line <n>: ...` with the right line number.
5. T05: `findPlaces` on the converted fixture: `Palmer NE` gives one record (NE); `Palmer` gives two (AK and NE, file order); `palmer, ne`
   gives the NE one; `Testville NE` gives two; `Nowhere NE` gives none; `Grand Island` (no state) gives one.
6. T06: `loadPlaces()` with no argument returns `undefined` when `DEFAULT_PLACES_PATH` does not exist (assert the path ends with
   `data/places/us-places.tsv` and is absolute; skip only the undefined check, with a note, if the owner has already created the file);
   `loadPlaces("<tmp>/missing.tsv")` throws `Cannot read the places list: missing.tsv.` (no directory in the message).
7. T07: `runPlacesImport(["--from", fixture, "--out", tmpFile])` returns 0, writes the converted text, and stdout says
   `Wrote 10 places to ... (2 rows skipped).`; missing `--out` returns 2 with the README-style message on stderr.
8. T08: the script: `bash -n scripts/fetch-census-places.sh` exits 0 (`execFileSync`); its text contains `Gaz_place_national.zip`,
   `places-import`, `set -euo pipefail` and `17 U.S.C. 105`. The test must not execute the script.

## Acceptance

Numbered tests pass; complete suite passes; only the Allowed files changed.
Not verified: the real Gazetteer download, its real delimiter for 2026, and its size (the owner runs the script once and records the result).
