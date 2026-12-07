# Spec 03: Douglas-Peucker stops, CSV and route path

Task: JB03
Depends: 02
Verify: packages/atlas-core/src/track-stops.test.ts

## Goal

Pick N stops along a parsed track, turn them into the importer's CSV text, and give the route-atlas path seam a polyline.

## Read

- `project/specs/README.md`: "Binding names / track-stops.ts", "Fixtures", decisions 2 to 4
- `packages/atlas-core/src/track-stops.ts` (stub from spec 01: keep exports and signatures)
- `packages/atlas-core/src/track-parse.ts` (`ParsedTrack`, finished by spec 02)
- `apps/web/src/lib/location-import.ts` (`csvField`, `CSV_HEADER`: copy the quoting, do not import from the web app)
- `packages/atlas-core/src/route.ts` (the `orderedCenters` seam)

## Allowed files

- `packages/atlas-core/src/track-stops.ts`, `packages/atlas-core/src/track-stops.test.ts`
- `project/specs/reports/03.md`

## Rules

- `simplifyToCount(line, count)`: returns sorted indexes into `line`. `count` is clamped to `[2, line.length]`; a line with fewer than 2 points returns every index.
  Algorithm ("top-N Douglas-Peucker"): keep index 0 and the last. For each span between two kept indexes find the interior point with the greatest distance from the straight
  line through the span's two end points; then repeatedly keep the candidate with the greatest distance over all spans (ties: the lowest index) until `count` are kept or no interior
  points remain. Distance is planar in metres around the track's first point: `x = (lng - lng0) * cos(lat0 in radians) * 111319.49`, `y = (lat - lat0) * 111319.49`.
  When the two end points of a span are identical, use the distance to that point. Zero-distance points are still kept when `count` asks for them (lowest index first).
  Cost must be about O(points x count): a 100000-point line to 50 stops must finish in well under a second.
- `pickStops(track, count = DEFAULT_TRACK_STOPS)`: `count` outside 2..50 or not an integer throws `Stops must be a whole number from 2 to 50.`
  For kind `track` or `route`: stops are the simplified points, named `${track.name} ${n}` (n from 1), notes `""`, `sourceIndex` the index in the line.
  For kind `waypoints`: every waypoint in file order (not thinned; `count` is ignored), named by the waypoint name, notes its `desc`, `sourceIndex` its index.
  Fewer points than `count` is fine (all are kept). One waypoint alone is fine (one stop).
- `stopsToCsv(stops)`: the header and rows in the README format. Number text is `String(Number(v.toFixed(6)))`. Quote any field containing `,`, `"`, `\r` or `\n`, doubling quotes.
  Line breaks inside a name or note are replaced by a single space first. Empty list: throws `No stops to import.`
- `trackToLocationCsv(track, count?)` is `stopsToCsv(pickStops(track, count))`.
- `trackPath(track, maxPoints = 200)`: for a line, `simplifyToCount(line, min(maxPoints, line.length))` mapped to `{lng, lat}` (always at least 2 points). For waypoints, the waypoints' coordinates in order.
  `maxPoints` below 2 throws `maxPoints must be at least 2.` Import `LngLat` from `./model.js`.

## Tests (build `ParsedTrack` values by hand, or parse the fixtures with the finished spec 02 parser)

1. T01: the five-point case in the README: counts 2, 3, 10 give `[0,4]`, `[0,2,4]`, `[0,1,2,3,4]`.
2. T02: a three-point colinear line with count 3 keeps all (`[0,1,2]`); a five-point colinear line with count 3 is `[0,1,4]` (zero distance, lowest index first).
3. T03: a 1000-point sine-wave line to 12 stops: result has 12 sorted unique indexes including 0 and 999 and is the same on a second call; the 100000-point line to 50 stops finishes in under 1500 ms.
4. T04: the three-point GPX fixture (parse it) with the default count gives exactly the CSV in the README (compare the full string, including the trailing newline).
5. T05: the three-waypoint KML fixture gives exactly the second CSV in the README (`"Overlook, east"` quoted; `Trailhead` has notes `Park here`).
6. T06: five-point track named `Ridge Walk` with count 3 gives rows `Ridge Walk 1,-96.7,40.8,,,,,`, `Ridge Walk 2,-96.68,40.81,,,,,`, `Ridge Walk 3,-96.66,40.8,,,,,` (the middle one is the old index 2).
7. T07: count `1`, `51`, `2.5` and `NaN` each throw `Stops must be a whole number from 2 to 50.`; count 2 and 50 are accepted.
8. T08: a name with a quote and a newline is written `"He said ""go""  north"`-style (quotes doubled, newline turned into one space); a coordinate such as -96.123456789 prints `-96.123457`.
9. T09: `trackPath` for the five-point line with `maxPoints` 3 returns the three `{lng, lat}` of indexes 0, 2, 4; with the default on a 1000-point line returns 200 points; for the waypoint fixture returns the three waypoints; `maxPoints` 1 throws.
10. T10: `stopsToCsv([])` throws `No stops to import.`
11. T11: every row of the fixture CSVs has exactly 8 fields when split with a small RFC 4180 splitter written inside the test (`parseCsvLine` lives in another package and is not importable here).

## Acceptance

Numbered tests pass; complete suite passes; no other file changed.
