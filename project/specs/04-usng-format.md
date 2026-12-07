# Spec 04: USNG text for a point

Task: JB04
Depends: 01
Verify: packages/map-sources/src/usng-format.test.ts

## Goal

Print a coordinate as a USNG/MGRS string for the waypoint table (1 m) and as a 1 km grid square for the Level 3 challenge.

## Read

- `project/specs/README.md`: "Binding names / usng-format.ts"
- `packages/map-sources/src/usng-format.ts` (stub from spec 01), `packages/map-sources/src/usng-grid.ts` (how `mgrs` is imported and used; `parseUsngCollar`)

## Allowed files

- `packages/map-sources/src/usng-format.ts`, `packages/map-sources/src/usng-format.test.ts`
- `project/specs/reports/04.md`

## Rules

- Use `mgrs.forward([lng, lat], digits)` (verified 2026-12-07: `forward([-96.68, 40.81], 5)` is `14TPL9568220255`, with `digits` 2 it is `14TPL9520`). The result is the grid zone (digits plus band letter), two 100 km square letters, then `digits` easting digits and `digits` northing digits.
  Split it with a pattern, not by position, so a one-digit zone (`4Q`) works: `^(\d{1,2}[C-X])([A-Z]{2})(\d*)$`; halve the digit string. Join as `14T PL 95682 20255` (zone+band, square, easting, northing) separated by single spaces.
- `formatUsng(point, digits = 5)`; `usngSquare(point)` is `formatUsng(point, 2)` joined as `14T PL 9520` (easting and northing digits together with no space).
- `digits` outside 1..5 throws `USNG digits must be 1 to 5.`
- A latitude beyond UTM's limits (above 84 or below -80) throws `USNG needs a UTM location; this point is in a polar region.` Use `isUpsLatitude` from `@journeybook/atlas-core`.
- Longitude outside -180..180 or latitude outside -90..90 or non-finite: throw `USNG needs a valid latitude and longitude.`
- Values are truncated by `mgrs`; do not add rounding.

## Tests

1. T01: `formatUsng({lng:-96.70,lat:40.80})` is `14T PL 94024 19100`; the two other Ridge Walk points are `14T PL 95682 20255` and `14T PL 97399 19190`.
2. T02: `usngSquare` of those three points is `14T PL 9419`, `14T PL 9520`, `14T PL 9719`.
3. T03: `formatUsng(p, 3)` of the second point is `14T PL 956 202`; digits 1 gives `14T PL 9 2`.
4. T04: a one-digit zone: a point in zone 4 (Hawaii, `{lng:-155.5, lat:19.6}`) keeps its zone text unpadded, e.g. starts with `4Q `. Run it first to learn the full string, and assert the full string.
5. T05: southern hemisphere point `{lng:151.2, lat:-33.9}` (zone 56 band H): starts with `56H `; assert the full string after running it.
6. T06: `digits` 0 and 6 throw `USNG digits must be 1 to 5.`
7. T07: latitude 85 and -81 throw the polar error; latitude 84 and -80 do not.
8. T08: `NaN` and longitude 200 throw `USNG needs a valid latitude and longitude.`
9. T09: truncation, not rounding: a point whose easting is 695682.67 (the second point) prints `95682`, not `95683`.

## Acceptance

Numbered tests pass; complete suite passes; no other file changed.
