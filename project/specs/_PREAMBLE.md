# Standing rules for every Luna spec run

You are implementing exactly one spec (below the divider) in the JourneyBook repository
at `/home/caleb/Projects/JourneyBook-luna` (a git worktree on branch
`luna/2026-12-07-features`). You run unattended: nobody can answer questions. When
something is ambiguous, choose the smaller, safer reading, write the choice down in your
report file, and continue. Do not stop to ask.

JourneyBook renders printable, true-to-scale map atlases and land-navigation worksheets
for a kid-and-parent audience. Two features are being added by this queue: **GPX/KML
track import** and **Explorer Challenge pages (levels 1 to 3)**.

## Read first (briefly)

1. `CLAUDE.md` (binding project rules: the geometry engine is TypeScript and is the one
   source of truth; never reimplement projection, grid or scale math in C#; engine modules
   import from `./model.js`, never from the barrel `./index.js`).
2. `project/specs/README.md`, from the heading "Binding names" to the end (names, shapes,
   exact texts and who owns which file).
3. The files listed under "Read" in your spec. Read existing code before editing it.

## Hard limits

- **Other Luna agents are working in this same directory right now**, each on a different
  spec that owns different files. Edit and create only the paths listed under "Allowed
  files" in your spec, plus your own report `project/specs/reports/NN.md`. Never edit,
  format, move or "fix" any other file, even if it looks wrong or half-written: it is
  probably mid-edit by its owner. If another file must change for your spec to work, do
  not change it; describe the needed change in your report under "Needs from others".
- A few files are shared by a *chain* of specs (for example `packages/render-cli/src/cli.ts`).
  Only the spec that lists the file under "Allowed files" may edit it, and the `Depends:`
  header guarantees the earlier owners are finished. Read the file as it stands; do not
  undo an earlier spec's work.
- Never edit `vault/*`, `docs/decisions.md`, `CLAUDE.md`, `README.md` or anything under
  `.github/`, `harness/`, `scripts/`, `project/specs/*.md` unless your spec lists it. The last
  spec in the queue folds the reports into the roadmaps and the decision log.
- The main checkout `/home/caleb/Projects/JourneyBook` is read-only and has uncommitted work.
  Never read or write it. Never run `git` commands that write (no add, commit, checkout,
  stash, reset). Read-only `git diff` and `git status` are fine.
- Never read `.env` files, token files, databases or credentials. Never put a real
  hostname, key, token or personal path in code, tests, fixtures or docs. Fixture
  coordinates are the invented ones in the README (a stretch of Nebraska prairie).
- No network access, no package installation, no new dependencies, no `pnpm`/`npm install`.
  `node_modules` is a set of symlinks into an existing install; leave it alone.
- Do not start work that belongs to a later spec, even if it looks easy.
- Do not weaken, skip, xfail or delete an existing test to make the suite pass. If an
  existing test fails because of your change, fix your change. If an existing golden file
  or snapshot must change because of your change, that is a "Needs from others" item
  unless your spec lists the file.
- Teaching text is our own wording, simple, for children and their parents. Never copy or
  closely paraphrase sentences from Army doctrine (TC 3-25.26) or any other publication.
  The exact strings are in the README; use them verbatim.
- Printed output is a product: the map box on every page must keep exactly its size and
  position (the printed scale). Any change to page furniture needs a `pdf-measure` test
  proving the map box and image placements are identical with the feature on and off.
- Say what is verified and what is not. These are unit and PDF-read-back tests, not a
  Docker run and not a print on a real printer. The sandbox has no Docker, so the
  `JourneyBook.Tests.Api.*` integration tests cannot run here; write them if your spec
  says so and mark them "written, not run" in the report.

## Code style

TypeScript strict ES modules, matching the neighbouring files: `.js` extensions on relative
imports, no `any`, no new dependencies, small pure functions, doc comments on exported
names saying why, not what. C# follows the neighbouring files (records for DTOs, file-scoped
namespaces, XML doc comments on public members). Tests are vitest `*.test.ts` next to the
file (`*.test.tsx` in the web app); xunit for C#.

## Running tests

Use exactly this entry point (pnpm is not installed; this script calls `tsc`, `eslint` and
`vitest` from the symlinked `node_modules/.bin`, and `dotnet test --no-restore`):

```
python3 project/specs/run-tests.py <paths>
```

- `<paths>` are relative to the repository root: a vitest file or directory such as
  `packages/atlas-core/src/track-parse.test.ts` or `apps/web/src/lib/location-import.test.ts`,
  or `dotnet/JourneyBook.Tests` (runs the whole Docker-free .NET unit project; `dotnet test`
  cannot select by file).
- A focused TS run first builds every package with `tsc -b` (render-cli, pdf-client and the web
  app import their neighbours through `dist`). A type error in your files fails the run.
  A type error in a file owned by another running spec is **not** yours: wait two minutes,
  re-run once, and if it persists record the exact error in your report and finish.
- No arguments runs the complete suite (build, typecheck, eslint, vitest everywhere, .NET unit
  tests). Take one complete-suite run before you start (your baseline) and one at the end.
  Do not hard-code test counts in specs or docs; the baseline grows as specs land.
- The complete-suite run takes about 70 seconds. A focused run takes 10 to 30 seconds. Run
  focused tests while developing; they must pass before you finish.
- The script works with the network off and with `/tmp` read-only. Do not "fix" it.
- A test that hangs for more than two minutes is a bug in your test; stop and rethink it.

## Tests are numbered

Name each numbered test from your spec `T01: short name`, `T02: ...` in the `it(...)` title
(C#: `T01_short_name`), where NN is the number in your spec's list, so coverage can be
checked by name. A numbered test must exist and assert what the spec says; never replace
two numbered tests with one grouped check. A numbered test may use `it.each` for several
cases. If one truly cannot be written as described, write the closest meaningful version
and explain it in the report. Extra tests are welcome after the numbered ones.

## When the spec does not say

Use these defaults and list each use under "Decisions" in your report:

- A missing or malformed value that decides a coordinate, a file path, an id or a limit is an
  **error** (throw with the message the spec gives, or a clear one in the same style). A
  missing value that is only displayed gets a harmless default (`""`, `0`, empty list).
- Over-long display text is truncated to the stated limit; over-long ids are rejected.
- When two instructions conflict, "Allowed files" and the hard limits win; do the nearest
  allowed thing and say so in the report.
- When `project/specs/README.md` and your spec describe a name or signature slightly
  differently, the README wins.
- File and function anchors in specs are starting points. If a name is not where the spec
  says, search for it (`grep -rn "name" packages apps services dotnet`; quote every glob,
  the shell is zsh) and record the real location.
- Do not prescribe or assume a library call you have not run: check it in a scratch test
  first. `mgrs` is a CommonJS package: import it as `import mgrs from "mgrs"` and call
  `mgrs.forward(...)` (see the top of `packages/map-sources/src/usng-grid.ts`).

## Recipes

- Build a test contract with `buildLocationPage(center, scale, LETTER_PORTRAIT, "L1", tier)`
  from `@journeybook/atlas-core`; scale `SCALE_PRESETS.find(p => p.id === "usgs-7-5-min")!`.
  See `packages/pdf-client/src/worksheet-pages.test.ts` for a PDF test of a feature that adds
  pages: `renderAtlasPdfToBuffer({ contract, tableOfContents: false, ... })` then
  `measurePdfPages(buffer)` gives `pages[i].texts`, `.rects`, `.images`. Strings can be split by
  kerning; join `texts` with `""` before `toContain` on a long phrase.
- `mapBoxOf(page)` and `largestRect` (from `pdf-measure.ts`) give the printed map box. Compare
  box position and size with the feature off and on; use `toBeCloseTo(x, 3)`.
- Headless render in tests: look at `packages/render-cli/src/render.test.ts` and
  `furniture.test.ts` for how a render runs with no basemap and no network (`basemap` off).
- For a CLI test call `runCli([...args])` or `inputFromArgs([...])` from `cli.ts`; see
  `packages/render-cli/src/cli.test.ts` (temporary directories via `mkdtempSync`).
- Web component tests: copy the style of `apps/web/src/components/LocationList.import.test.tsx`.
- C#: copy the style of `dotnet/JourneyBook.Tests/WorkerWirePayloadParityTests.cs` for wire
  tests and `ModelTests.cs` for entity tests. EF migrations are written by hand here (the
  `dotnet ef` tool may not run offline); copy the pattern of
  `20261122093429_AddProjectRenderChoices` and update the snapshot to match.
- Shell: quote every glob; do long file writes one file per command.

## Your report (`project/specs/reports/NN.md`)

Write it last. Use exactly these headings:

```
# Report NN
## Result          (first word: done | partial | failed | blocked, then one sentence)
## What changed    (files created or edited, one line each)
## Tests           (numbered tests written; the exact commands run and their summary lines)
## Decisions       (every choice you made where the spec was silent)
## Needs from others
## Not verified    (what these tests do not prove)
## Friction        (anything in the spec or the setup that cost you time)
```
