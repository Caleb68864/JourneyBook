# Spec 08: the leg table page in the PDF front matter

Task: JT08
Depends: none
Locks: pdf-client
Verify: packages/pdf-client/src/leg-table.test.ts
Requires: packages/pdf-client/src/leg-table.tsx

## Goal

Print a one-page "Trip legs" table at the front of the atlas, after the overview and before the contents: which roads
connect each pair of stops, the via points, about how far, and which pages show the leg. The component takes ready-made
strings; it computes nothing.

## Read

- `project/specs/README.md`: decision 6; "pdf-client `leg-table.tsx`"
- `packages/pdf-client/src/waypoint-table.tsx` (a sibling table page: copy its look, header and one-line clamping)
- `packages/pdf-client/src/AtlasDocument.tsx`: the front matter (anchor `const frontMatter =`), `physicalPage`, the `TableOfContents` and
  `OverviewPage` placement in the returned `<Document>`, the props list of `AtlasDocument`
- `packages/pdf-client/src/index.ts` (`RenderPdfOptions`, `documentElement`, exported types)
- `packages/pdf-client/src/waypoint-table.test.ts`, `overview-page.test.ts`, `title-page.test.ts` (front-matter and page-number test patterns)

## Allowed files

- `packages/pdf-client/src/leg-table.tsx` (new: `LegTable`, `MAX_LEG_TABLE_ROWS`, `LegTablePage`)
- `packages/pdf-client/src/AtlasDocument.tsx` (only: import, the `legTable` prop, counting it in the front matter, placing the page)
- `packages/pdf-client/src/index.ts` (add `legTable` to `RenderPdfOptions`, pass it through, export `LegTable` and `MAX_LEG_TABLE_ROWS`)
- `packages/pdf-client/src/leg-table.test.ts` (new)
- `project/specs/reports/08.md`

## Rules

- No `legTable`, or `rows` empty: output identical to today (no page, page numbers unchanged).
- With rows: exactly **one** page (`<Page wrap={false}>`), placed after the overview (or the title page, or first) and before the contents.
  `frontMatter` counts it, so every physical page number after it (footers, the contents page, the overview's labels) moves by one.
- Page: header with the book title and the word `LEGS` (the waypoint table's header look); heading `table.title`; the table with
  columns `Leg`, `From`, `To`, `Roads`, `Via`, `About`, `Pages`; one row per entry, every cell clamped to one line
  (truncate to the column's character budget with `...`, as `waypoint-table.tsx` does); then `table.note` in small type under the table.
- At most `MAX_LEG_TABLE_ROWS` (24) rows are printed; if more are given, print the first 23 and a last line `and <n> more legs`
  (the validator prevents this; this is a guard so the page can never overflow).
- Only standard-font characters (no `→`); the word between places is `to`.
- Map pages are not touched: the map box on every map page is identical with and without the table.

## Tests (`leg-table.test.ts`; contract: three `buildLocationPage` pages `L1 L2 L3` at `1-50000`, tier 2, titled `Aurora NE`,
## `Hampton NE`, `Harvard NE`; rows typed in the test)

1. T01: with two rows (`1`, `Aurora NE`, `Hampton NE`, `NE-14, I-80`, `I-80 exit 332, I-80 exit 338`, `about 16 mi (26 km)`, `L1, R1, L2`; and an
   `A1` row) the PDF's first page (no overview, contents on) contains `LEGS`, `Trip legs`, every column header, both rows' texts and the note.
2. T02: page order with an overview and the contents: overview, LEGS, CONTENTS, then the map pages (check each page's text).
3. T03: page numbers: with the table on, the contents page's number for `L2` equals the physical page index of the page whose header shows `L2`,
   and that page's footer number is one higher than with the table off.
4. T04: control: `legTable` absent and `rows: []` both give the same page count and per-page texts as a render without the option.
5. T05: 24 rows fit on one page (the PDF has exactly one LEGS page and every row's leg id is on it); 30 rows give one LEGS page with 23 rows and
   the line `and 7 more legs`.
6. T06: a 120-character `Roads` cell is clamped: its text on the page is shorter than 120 characters and ends with `...`; the next row's baseline
   is one normal row height below.
7. T07: the map box (`mapBoxOf`) and image placements of every map page are identical (`toBeCloseTo(.., 3)`) with and without the table.
8. T08: with a title page too (`explorerName` set), the order is title, overview, LEGS, CONTENTS, maps.

## Acceptance

Numbered tests pass; complete suite passes (other pdf-client tests unchanged).
Not verified: appearance on paper.
