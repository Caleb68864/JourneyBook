# Spec 12: web import accepts GPX and KML

Task: JB12
Depends: 03
Verify: apps/web/src/lib/location-import.test.ts, apps/web/src/components/LocationList.import.test.tsx

## Goal

The locations panel's "Import" accepts a `.gpx` or `.kml` file. It becomes the same import CSV the JSON path produces, so the C# importer's all-or-nothing validation stays the only validator.

## Read

- `project/specs/README.md`: decisions 1 to 4, "track-stops.ts", "Fixtures"
- `apps/web/src/lib/location-import.ts` (`locationImportToCsv`) and `location-import.test.ts`
- `apps/web/src/components/LocationList.tsx` (`handleImportFile`, the file input and its labels) and `LocationList.import.test.tsx`
- `packages/atlas-core/src/track-parse.ts`, `track-stops.ts` (`@journeybook/atlas-core` is already a dependency of the web app)

## Allowed files

- `apps/web/src/lib/location-import.ts`, `apps/web/src/lib/location-import.test.ts`
- `apps/web/src/components/LocationList.tsx`, `apps/web/src/components/LocationList.import.test.tsx`
- `project/specs/reports/12.md`

## Rules

- `locationImportToCsv(text, options?: { trackStops?: number })`: if `looksLikeTrackFile(text)` (from atlas-core), return `trackToLocationCsv(parseTrackFile(text), options?.trackStops)`. Everything else unchanged (JSON, CSV). Errors from the parser propagate as `Error` with their messages.
  A track file with warnings: warnings are not lost silently; add `locationImportNotes(text): string[]` that returns the parser warnings for a track file and `[]` otherwise, and show them in the import message area after a successful import.
- `LocationList`: the file input accepts `.csv,.json,.gpx,.kml` (and the matching MIME types it already lists, plus `application/gpx+xml,application/vnd.google-earth.kml+xml,text/xml,application/xml`). Add a labelled number input `Stops from a track file` (default 10, min 2, max 50, step 1; a `<label>` tied to it) near the import control with a one-line hint: `Used for GPX and KML files: how many stops to pick along the track.`
  Pass its value to `locationImportToCsv`. An invalid value (out of range or not a whole number) shows the message `Stops must be a whole number from 2 to 50.` and imports nothing. Keep the existing import button text and behaviour; update visible text to `Import CSV, JSON, GPX or KML` only if an existing test does not pin the old text (if one does, keep the old text and say so).
- Import still goes through `onImport(csv)` unchanged: one request, all-or-nothing server side.

## Tests

1. T01: `locationImportToCsv` of the three-point GPX text (inline copy of the fixture) returns exactly the README CSV for `three-point.gpx`.
2. T02: of the KML fixture text returns exactly the README CSV (`"Overlook, east"` quoted).
3. T03: with `{ trackStops: 3 }` on a five-point GPX returns the three rows of the README Douglas-Peucker case, named `<track name> 1..3`.
4. T04: JSON array and project-backup JSON and plain CSV inputs behave exactly as before (the existing tests stay and pass; add one assertion that CSV text is returned unchanged).
5. T05: invalid files: text `<html/>` throws `That XML file is not GPX or KML.`; `<gpx><trk><trkseg><trkpt lat="x" lon="1"/></trkseg></trk></gpx>` throws the coordinate error naming `trkpt 1`.
6. T06: `locationImportNotes` returns the `Ignored 2 waypoint(s)...` warning for a track plus two waypoints, `[]` for JSON/CSV and for a clean GPX.
7. T07 (component): choosing a `.gpx` file calls `onImport` once with the three-row CSV and shows `Imported 3 locations.`
8. T08 (component): the stops input value 4 on a 20-point GPX imports 4 rows; value 1 shows `Stops must be a whole number from 2 to 50.` and `onImport` is not called.
9. T09 (component): a broken GPX shows the parser's message and `onImport` is not called (as the JSON error path already does).
10. T10 (component): the file input's `accept` contains `.gpx` and `.kml`; the stops input has an accessible label (`getByLabelText`).

## Acceptance

Numbered tests pass; complete suite passes (web typecheck and eslint included).
Not verified: a real device-exported file in a browser; the polyline is not sent to the API (the route atlas from the web app goes straight between the imported stops: a follow-up, recorded in decisions).
