# Spec 06: waypoint table pages in the atlas PDF

Task: JB06
Depends: 01
Verify: packages/pdf-client/src/waypoint-table.test.ts
Requires: packages/pdf-client/src/waypoint-table.tsx

## Goal

Print a table of stops with their USNG coordinates after the map pages. The page takes ready-made strings; it computes no coordinates.

## Read

- `project/specs/README.md`: "pdf-client" binding names
- `packages/pdf-client/src/AtlasDocument.tsx`: `WorksheetPages` (about line 1394) and where `AtlasDocument` places it after the map pages; `Header`, the style constants, `RenderPdfOptions` in `packages/pdf-client/src/index.ts`
- `packages/pdf-client/src/worksheet-pages.test.ts` (the test pattern to copy)

## Allowed files

- `packages/pdf-client/src/waypoint-table.tsx` (new: the `WaypointTablePages` component, `WaypointTable` type)
- `packages/pdf-client/src/AtlasDocument.tsx` (only: import the component, add the `waypointTable` prop, render it after the map pages and before the worksheet)
- `packages/pdf-client/src/index.ts` (add `waypointTable` to `RenderPdfOptions` and pass it through; export the `WaypointTable` type)
- `packages/pdf-client/src/waypoint-table.test.ts`
- `project/specs/reports/06.md`

## Rules

- When `waypointTable` is absent, or its `rows` is empty, nothing changes: no extra page, no changed output for any existing test.
- The page: header `WAYPOINTS` (reuse the worksheet header look), the table `title` as a heading, an intro line in our own words: `Each stop's place on the map grid. Read the numbers right first, then up.`,
  then a table with columns `Stop`, `Name`, `USNG` and one row per `rows` entry. The column header row repeats on every page (`fixed`); rows do not split across pages (`wrap={false}` per row); long names are clamped to one line.
  After the table, one short line: `USNG coordinates are to the nearest metre.`
- No `→`, no characters outside the standard font's WinAnsi set (see the comment in `worksheet-pages.test.ts`).
- The map box on every map page must be unchanged (this spec does not touch map pages).

## Tests

1. T01: 3 rows (`L1`/`Ridge Walk 1`/`14T PL 94024 19100`, `L2`/`Ridge Walk 2`/`14T PL 95682 20255`, `L3`/`Ridge Walk 3`/`14T PL 97399 19190`): PDF has map page + 1 table page; the table page text (joined) contains `WAYPOINTS`, the title, the intro line, the three USNG strings and the closing line.
2. T02: control: no `waypointTable`, or `rows: []`, gives exactly the page count and per-page texts as before (compare with a render without the option).
3. T03: 70 rows spill onto a second table page; the column headers `Stop`, `Name`, `USNG` appear on both; no row's text is split across pages (every `USNG` string appears exactly once in total).
4. T04: a 200-character name is clamped (its baseline is a single line: the following row's baseline is the normal row distance below it).
5. T05: the map box (`mapBoxOf`) and image placements of the map page are identical with and without the table (`toBeCloseTo(.., 3)`).
6. T06: order: with `waypointTable` and `worksheet` both set (worksheet legs as in `worksheet-pages.test.ts`, tier 4 contract), the order is map, WAYPOINTS, WORKSHEET, ANSWER KEY.
7. T07: all strings printed survive: names with `&`, `(`, `)` and an accented letter (`Café Creek`) are present in the page text.

## Acceptance

Numbered tests pass; complete suite passes (pdf-client's other tests unchanged); only the Allowed files changed.
