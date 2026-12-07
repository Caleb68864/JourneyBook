# Spec 08: Explorer Challenge box and answer-key page in the PDF

Task: JB08
Depends: 05, 06
Verify: packages/pdf-client/src/challenge-pages.test.ts
Requires: packages/pdf-client/src/challenge-pages.tsx

## Goal

Print each page's Explorer Challenge in the reserved notes block of its map page, and an answer-key page at the end. The map box must not move.

## Read

- `project/specs/README.md`: decisions 5 to 7, "pdf-client" names, "challenge.ts" (the `PageChallenge` shape)
- `packages/pdf-client/src/AtlasDocument.tsx`: `NotesArea`, the notes slot (`FURNITURE.notesBlock`, reserved when notes are off), `WorksheetPages` (answer-key look), `MapPage` props, `AtlasDocument` page order
- `packages/pdf-client/src/waypoint-table.tsx` (spec 06 just added a sibling component: match its style)
- `packages/pdf-client/src/worksheet-pages.test.ts`, `pdf-measure.ts` (`mapBoxOf`)

## Allowed files

- `packages/pdf-client/src/challenge-pages.tsx` (new: `ChallengeBox`, `ChallengeAnswerKeyPages`)
- `packages/pdf-client/src/AtlasDocument.tsx` (only: the `challenge` prop, passing the right `PageChallenge` to each `MapPage`, the notes slot choice, appending the key page)
- `packages/pdf-client/src/index.ts` (add `challenge` to `RenderPdfOptions` and pass it through)
- `packages/pdf-client/src/challenge-pages.test.ts`
- `project/specs/reports/08.md`

## Rules

- `challenge` absent or `pages` empty: output identical to today (no box, no key page, notes unchanged).
- A map page whose `page.id` is in a `PageChallenge.pageIds` gets the box **in place of the notes block** (same fixed height `FURNITURE.notesBlock`, same border-top styling as the notes area, `flexShrink: 0`). Pages not listed keep the notes area exactly as now. Notes text on a challenge page is not printed (decision 7).
- Box content: heading `EXPLORER CHALLENGE` (the notes header's look), then one line per task: the number, a period and the prompt (`1. Which page of the atlas shows L2?`), each followed by a short blank answer line (a rule of 90 pt after the text, or the text then a line at the right: your choice, measured so it fits). Prompts are the README strings and are long: set the size so that each task fits on **one printed line** at the page's inner width (about 7.5 in; if a prompt cannot fit at 7 pt, let that prompt wrap to two lines and make the font smaller for all tasks on that level until every box fits inside the 66 pt block).
  Clamp with the same one-line clamp helper where used elsewhere; nothing may be painted below the block. A `pdf-measure` test must prove that (baselines inside the block).
- The answer key: one or more pages after the worksheet pages (or after the waypoint table, or the map pages when neither exists), header `ANSWER KEY` (the worksheet's header look), heading `CHALLENGE_KEY_TITLE` text `Explorer Challenge Answers` (import the constant from `@journeybook/atlas-core`), a short intro in our own words:
  `Check your answers here. Directions and distances only need to be close.`, then one block per `PageChallenge`: a line `From ${from} to ${to}` and one line per task: `1. ${answer}`, `2. ${answer}`, `3. ${answer}`. Rows do not split across pages. Level 1 explains nothing extra; level 3 adds one line after the intro:
  `A grid square is named by the numbers where the lines cross: right first, then up.`
- `level` only decides that last line; the tasks themselves come in `pages`.
- No `→`; only standard-font characters.

## Tests (contract: three location pages tier 3 as in the README; challenges built by calling `buildChallenges` from atlas-core with a stub `usngSquare`, so this spec does not depend on map-sources)

1. T01: with level 3 challenges, page L1 contains `EXPLORER CHALLENGE`, `1. Which grid square is L2 in? Read right, then up, and write the four numbers.`, the direction prompt and the distance prompt; page L2 has the L3 versions; page L3 shows the normal `NOTES` header and no challenge.
2. T02: the map box and image placements of every map page are identical (`toBeCloseTo(.., 3)`) with and without `challenge`.
3. T03: every text baseline belonging to the box (the heading and the three prompts) lies between the block's top and bottom (the page's neatline bottom minus the footer; compute the block from the map box bottom plus the SOUTH label row; or simpler and acceptable: all box baselines are below the map box bottom and above the footer scale-bar text baseline). Document the chosen measurement in the test.
4. T04: the key page: last page; contains `ANSWER KEY`, `Explorer Challenge Answers`, `From L1 to L2`, `1. 14T PL 9520`, `2. northeast`, `3. about 2 km`, `From L2 to L3`, `2. southeast`.
5. T05: level 1 challenges (two tasks): the box has two numbered lines; the key lists `1. L2` and `2. east`; the level 3 extra line is absent for level 1 and present for level 3.
6. T06: control: no `challenge` (and `challenge: {level:3, pages: []}`) gives the same page count and texts as a render without the option.
7. T07: order with the spec 06 waypoint table and the worksheet also on: map pages, WAYPOINTS, WORKSHEET, ANSWER KEY (challenge key last).
8. T08: a zoom-ladder contract (`L1a`, `L1b`, `L2a`): both `L1a` and `L1b` carry the box; `L2a` does not.
9. T09: a page that has saved notes and a challenge prints the challenge and not the notes; a page with notes and no challenge still prints its notes.
10. T10: a long location label (`L12`, two digits) fits on one line (baseline check as T03).

## Acceptance

Numbered tests pass; complete suite passes; the pdf-client furniture/scale tests unchanged and passing.
Not verified: appearance on paper; the wording's reading level with a real child.
