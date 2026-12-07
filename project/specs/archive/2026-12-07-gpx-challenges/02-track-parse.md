# Spec 02: GPX and KML parser

Task: JB02
Depends: 01
Verify: packages/atlas-core/src/track-parse.test.ts
Requires: data/fixtures/tracks/three-point.gpx, data/fixtures/tracks/three-waypoints.kml

## Goal

`parseTrackFile(text)` reads a GPX or KML file into the `ParsedTrack` in the README. It runs in Node and in the browser, so
it must not use `DOMParser`, `fs` or any package: write a small tolerant XML tokenizer.

## Read

- `project/specs/README.md`: "Binding names / track-parse.ts" and "Fixtures"
- `packages/atlas-core/src/track-parse.ts` (the stub from spec 01: keep the exports, replace the bodies)
- `apps/web/src/lib/location-import.ts` (the style of its error messages and text limits)

## Allowed files

- `packages/atlas-core/src/track-parse.ts`, `packages/atlas-core/src/track-parse.test.ts`
- `data/fixtures/tracks/three-point.gpx`, `data/fixtures/tracks/three-waypoints.kml` (new; contents in the README)
- `project/specs/reports/02.md`

Do not edit `index.ts` or any other module.

## Rules

- Tokenizer: skip the XML declaration, comments, processing instructions and `<!DOCTYPE ...>`; read CDATA as text; decode
  `&amp; &lt; &gt; &quot; &apos;` and numeric references; ignore namespace prefixes on element and attribute names, except
  that KML's `gx:coord` and `gx:Track` are matched by local name `coord` and `Track`. Mismatched or unclosed tags, or no root element: the "not valid" error.
  A DOCTYPE with an internal subset (`[`) is rejected as "not valid" (no entity expansion, ever).
- GPX: root `gpx`. The line is the first `trk` (all its `trkseg` joined in order), else the first `rte` (its `rtept`s). `kind` is `"track"` or `"route"`.
  Each `trkpt`/`rtept` has `lat` and `lon` attributes. `wpt` elements (attributes `lat`, `lon`; children `name`, `desc`) are the waypoints.
- KML: root `kml`. The line is the first `LineString` (its `coordinates`: tuples separated by white space, each `lng,lat[,alt]`), else the first `gx:Track` (each `gx:coord` is `lng lat [alt]`, white space separated).
  Waypoints are the `Placemark`s that contain a `Point` (`coordinates` `lng,lat[,alt]`), with the Placemark's `name` and `description`. Placemark order is file order.
- `kind` is `"waypoints"` (and `line` is `[]`) only when there is no line. If there is a line and also waypoints, keep the waypoints and add the warning
  `Ignored N waypoint(s): the track is used for the stops.` (N is the count).
- Names: trim, remove control characters, collapse inner white space to single spaces, cut to 80 characters. A track name is `trk`/`rte`/`Placemark` `name`, else the KML `Document` `name`, else `Track`.
  A waypoint with no name gets `Waypoint N` (N is its 1-based position). `desc` is trimmed text, control characters removed, cut to 200 characters; HTML tags in a KML description are stripped to text.
- Coordinates are parsed with the strict grammar `^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$` (an empty value must not become 0). Any bad coordinate in the data
  that is used (the line, or the waypoints when there is no line) throws the "needs a numeric latitude and longitude in range" error with its `<where>`. Waypoints that are ignored are not validated.
- Over `MAX_TRACK_POINTS` points in the chosen line, or in the waypoints: the "more than 100000 points" error. Check the count before building the arrays.
- A GPX/KML with a line of fewer than 2 points and no waypoints: "no track, route or waypoints". A line of 1 point is not a track.
- `format` is `"gpx"` or `"kml"` by the root element.

## Tests (`track-parse.test.ts`, read the fixtures with `readFileSync` relative to the repo root via `new URL("../../../data/fixtures/tracks/...", import.meta.url)`)

1. T01: `three-point.gpx` gives format `gpx`, kind `track`, name `Ridge Walk`, three line points `(-96.70, 40.80)`, `(-96.68, 40.81)`, `(-96.66, 40.80)` as `{lng, lat}`, no waypoints, no warnings.
2. T02: `three-waypoints.kml` gives format `kml`, kind `waypoints`, empty line, three waypoints named `Trailhead` (desc `Park here`), `Overlook, east`, `Creek`, with lng/lat in that order.
3. T03: a GPX with `rte`/`rtept` only gives kind `route`; a GPX with `trk` and `rte` uses the `trk`.
4. T04: a GPX with two `trkseg` joins them in order (4 points).
5. T05: a GPX with a `trk` and two `wpt` has kind `track`, two waypoints kept, and the warning `Ignored 2 waypoint(s): the track is used for the stops.`
6. T06: KML `LineString` with coordinates split over several lines and extra spaces parses; a KML `gx:Track` with `gx:coord` parses; KML in a namespace-prefixed form (`<kml:Placemark>`) parses.
7. T07: names: a `wpt` with no name is `Waypoint 1`; a name with an embedded newline and tabs collapses to single spaces; a 120-character name is cut to 80; `&amp;` decodes; a CDATA description with `<b>x</b>` gives desc `x`.
8. T08: errors, exact messages: `"hello"` and `"<gpx><trk>"` give the "not valid GPX or KML" error; `<html/>` gives "not GPX or KML"; a GPX with an empty `trkseg` gives "no track, route or waypoints".
9. T09: bad coordinates: `lat="abc"`, `lat=""` (must not be 0), `lat="91"`, `lon="-181"`, `lon="0x10"` each throw the "needs a numeric latitude and longitude in range" error naming `trkpt N`; the point number is 1-based. A KML tuple `-96.7` (one value) throws naming `Placemark N` or the coordinate index.
10. T10: a file with `<!DOCTYPE x [<!ENTITY a "b">]>` is rejected as not valid.
11. T11: more than 100000 points throws the "more than 100000 points" error (build the text with `Array.from`, keep it small and fast; the check must run before building arrays).
12. T12: a UTF-8 BOM in front of the text is accepted.

## Acceptance

Numbered tests pass; the two fixtures exist exactly as the README says; no other file changed.
