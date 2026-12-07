# Spec 09: `render-cli --challenge`

Task: JB09
Depends: 07, 08
Verify: packages/render-cli/src/challenge-cli.test.ts
Requires: packages/render-cli/src/challenge-cli.test.ts

## Goal

`render --locations stops.csv --tier 3 --challenge --out atlas.pdf` adds the Explorer Challenge boxes and the answer key.

## Read

- `project/specs/README.md`: decisions 5 to 8, "render-cli" names (error texts are exact)
- `packages/render-cli/src/cli.ts`, `render.ts` (worksheet handling as the precedent: `validateInput` worksheet rules near line 404, the assembly near line 1096, the `renderAtlasPdfToBuffer` options near line 1246)
- `packages/atlas-core/src/challenge.ts`, `packages/map-sources/src/usng-format.ts` (`usngSquare`), `packages/pdf-client/src/index.ts` (`challenge` option)

## Allowed files

- `packages/render-cli/src/cli.ts`, `packages/render-cli/src/render.ts`
- `packages/render-cli/src/challenge-cli.test.ts` (new)
- `project/specs/reports/09.md`

Do not undo or restyle spec 07's additions.

## Rules

- `RenderInput.challenge?: boolean`. Flag `--challenge`; add it to `--help` with one line: `add the Explorer Challenge to each location page, with an answer key (levels 1 to 3)`.
- `validateInput`: `challenge` with `tier` 4 throws the README tier text; with fewer than two locations (count the locations, as the worksheet check does) throws the README locations text. Check tier first.
- When `challenge` is on, after the contract is assembled: `buildChallenges(contract, { level: input.tier, usngSquare })` using map-sources' `usngSquare`. If `usngSquare` throws for a polar location, the grid-square answer for that task is `not available` (do not fail the render). Pass `challenge: { level, pages }` to the PDF renderer.
- Default off. `challenge` in the JSON/`RenderInput` and the `--challenge` flag must produce identical PDFs.
- Order of checks: the existing worksheet checks stay as they are and run first, so `--worksheet` at tier 3 still raises its own tier error. The challenge checks run after them: tier 4 with `--challenge` raises the challenge tier error.

## Tests

1. T01: `inputFromArgs(["--locations", csv, "--tier", "3", "--challenge"])` gives `challenge` true; without the flag it is undefined or false.
2. T02: `--challenge --tier 4` throws exactly `Invalid challenge: the Explorer Challenge is for levels 1 to 3 (use --tier 1, 2 or 3).`
3. T03: `--challenge` with one location throws exactly `Invalid challenge: it needs at least two locations (L1 and L2).`
4. T04: end to end with a CSV of the three Ridge Walk points, tier 3, `--challenge`, no basemap: page L1's text contains the README level 3 prompts, the key page contains `1. 14T PL 9520`, `2. northeast`, `3. about 2 km`, `1. 14T PL 9719`, `2. southeast`.
5. T05: same at tier 1: no distance task anywhere; key has `1. L2` and `2. east`; tier 2: three tasks, page-id grid squares.
6. T06: `--challenge --track fixture` (the 3-point GPX) works the same as T04 and also prints the WAYPOINTS table before the answer key.
7. T07: the map box of every map page is identical with `--challenge` on and off (`mapBoxOf`).
8. T08: a polar location (lat 85) at tier 3 gives `not available` as the grid-square answer and the render completes.
9. T09: `--help` mentions `--challenge`.
10. T10: `--tier 3 --worksheet --challenge` raises the existing worksheet tier error (unchanged text); `--tier 4 --worksheet --challenge` with two locations raises the challenge tier error. Assert both texts.

## Acceptance

Numbered tests pass; complete suite passes. Record in the report the one-line headless command that renders the challenge atlas.
