# Spec 03: trip file schema, validation and place resolution

Task: JT03
Depends: 02
Locks: atlas-core
Verify: packages/atlas-core/src/trip-schema.test.ts
Requires: data/fixtures/trips/three-stop.yaml, data/fixtures/trips/three-stop.json, data/fixtures/trips/owner-shape.yaml

## Goal

Turn a parsed trip file into a checked `TripFile`, all-or-nothing: every problem in the file is found and reported in one
error, like the CSV location importer. Then `resolveTrip` gives every stop coordinates, from the file or from an injected
place lookup, and never guesses.

## Read

- `project/specs/README.md`: decisions 2, 3, 8 to 11; "atlas-core `trip-schema.ts`" (types, keys table, every error text,
  resolution rules); "Fixtures and worked examples" (the two YAML fixtures, verbatim)
- `packages/atlas-core/src/trip-schema.ts` (stub from spec 01: keep the exports and `placeKey`), `trip-yaml.ts` (`readTripYaml`, spec 02)
- `packages/render-cli/src/locations.ts` `parseLocationsCsv` (the all-or-nothing error style to match: collect, then one message)
- `packages/atlas-core/src/model.ts` (`SCALE_PRESETS`, `MapTier`)

## Allowed files

- `packages/atlas-core/src/trip-schema.ts`, `packages/atlas-core/src/trip-schema.test.ts`
- `data/fixtures/trips/three-stop.yaml`, `data/fixtures/trips/three-stop.json`, `data/fixtures/trips/owner-shape.yaml` (new)
- `project/specs/reports/03.md`

## Rules

- `parseTripText(text, fileName)`: as the README says. It does not validate.
- `validateTrip(value)`: the top level must be an object, else the single problem `trip: must be a mapping of keys`.
  Collect problems in this order: unknown top-level keys (file order), then each key of the keys table in the table's order
  (list items in order, fields in the order the table lists them);
  throw one `Error` with the README wrapper text if any. Then build the `TripFile` with every default filled in.
- Types: a string field given a number is a problem (`<where>: <key> must be text`), except that `distance` and `title` may be
  numbers and become their `String(...)`. Coordinates must be finite numbers (a string `"40.8"` is a problem: hand-written
  files are checked strictly, and YAML already turns `40.8` into a number).
- Names: `route` entries and `name`/`from`/`to`/`near` are matched with `placeKey`; the `TripFile` keeps the spelling of the
  first occurrence in `route` for `places[].name`, `legs[].from` and `legs[].to`, and the address's own spelling for `near`
  converted to the route's spelling.
- `places`: entries for route stops not listed get `{ name, kind: "town" }`. The output `places` list follows first-visit order.
- `legs`: absent means default legs. Present means exactly `route.length - 1` entries; a count mismatch is one problem and the
  per-leg from/to check is skipped. `via` string items become `{ label }`; object items need `label` and both coordinates.
- `kids`: `challenges` boolean; `levels` a list of 1, 2 or 3. Tier: the file's `tier`, else the highest of `levels`, else
  `DEFAULT_TRIP_TIER`. With `challenges` true, tier 4 is a problem; with `levels` given, a tier missing from it is a problem.
- `scales`: merged over a copy of `DEFAULT_TRIP_SCALES`; never mutate the default.
- Limits: count distinct route stops plus addresses (`MAX_TRIP_STOPS`), and `(route.length - 1) + addresses` (`MAX_TRIP_LEGS`).
- Warnings for via points without coordinates go to `TripFile.warnings` with the README text.
- `resolveTrip(trip, lookup?)`: as the README says; collect every problem, then throw once with the same wrapper. The result is a
  new object; the input `TripFile` is not mutated.
- Fixtures: write the README's two YAML files byte for byte (they are the contract other specs test against) and `three-stop.json`
  with the same data (`lon` keys, numbers as in the YAML).

## Tests (`trip-schema.test.ts`; read fixtures from `data/fixtures/trips/`)

1. T01: `three-stop.yaml` through `parseTripText` + `validateTrip`: title `Three Stop Test`, tier 2, route of 3, places
   `[Grand Island NE city, Aurora NE town, Hampton NE town]` with `at` from the file, legs 2 (leg 2 has two via points with `at`),
   one address with `near` `Hampton NE` and `note` `Invented test address`, `challenge` true, `pageBudget` 40, `scales` equal to
   `DEFAULT_TRIP_SCALES`, `locatorInset` true, `warnings` empty.
2. T02: `three-stop.json` gives a `TripFile` deep-equal to T01's; `parseTripText` picks JSON for `x.json`, YAML for `x.yml`, and by
   sniffing for `x.txt` (both ways).
3. T03: `owner-shape.yaml` validates: tier 3 (from `levels`), `challenge` true, 3 places all kind town without `at`, leg 2 via
   `[{ label: "Example Corner" }]`, and exactly one warning, the README via text for `leg 2`.
4. T04: a repeated stop: route `[A, B, A]` (with places for A and B) gives 2 places, 2 legs (the second from B to A);
   `[A, A, B]` is the problem `route: stops 1 and 2 are both "A"`.
5. T05: all-or-nothing: one file with five different problems (unknown top-level key `titel`, a place not on the route, a leg whose
   `to` is wrong, an address with only `lat`, `pageBudget: 3`) throws one error whose message starts `Trip file failed (5 problem(s)): `
   and contains each of the five exact README texts, in that order.
6. T06: types and ranges (`it.each`, one problem each, exact text): `route: Fullerton NE` (not a list), `lat: 95`, `lon: -200`,
   `kind: village`, a scale id `1-12000`, `paper: a4`, `tier: 5`, `roads` with nine entries.
7. T07: kids rules: challenges with tier 4 is the README tier problem; `levels: [1, 2]` with `tier: 3` is
   `kids: levels does not include the trip tier 3`; `levels: [4]` is `kids: levels must be 1, 2 or 3`; no kids key gives `challenge` false and tier 2.
8. T08: limits: 17 distinct stops is `trip: at most 16 stops and addresses (this file has 17)`; a 26-entry route is `route: at most 25 stops`;
   a route of 21 entries over 11 distinct stops plus 5 addresses (16 stops, 20 + 5 legs) is the 24-legs problem with `(this file has 25)`.
9. T09: `resolveTrip` with a fake lookup on `owner-shape.yaml`: every town resolves when the fake returns one match each
   (`source` `places list`, `matched` the display text); a fake that returns two matches for `Palmer NE` gives the README ambiguity
   problem listing both with 4-decimal coordinates; no lookup gives three `no coordinates` problems in one error.
10. T10: an address without coordinates (and lookup present) is the README address problem; `resolveTrip` never calls the lookup for an
    address (count the calls), and never for a place that has `at`.
11. T11: `validateTrip` and `resolveTrip` do not mutate their input (deep-equal to a `structuredClone` taken before) and `DEFAULT_TRIP_SCALES`
    is unchanged after validating a file with a `scales:` override.
12. T12: `parseTripText` errors: invalid JSON gives a message starting `That trip file is not valid JSON: `; a YAML syntax error passes the
    `Trip YAML line N:` message through unchanged.

## Acceptance

Numbered tests pass; complete suite passes; only the Allowed files changed.
Not verified: the owner's real trip file (agents must not read it; the shape fixture stands in for it).
