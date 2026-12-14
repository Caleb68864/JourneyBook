# Standing rules for every Luna spec run

You are implementing exactly one spec (below the divider) in a git worktree of the JourneyBook repository. The
repository root is the directory you start in (it holds `project/specs/`). You run unattended: nobody can answer
questions. When something is ambiguous, choose the smaller, safer reading, write the choice down in your report file,
and continue. Do not stop to ask.

JourneyBook renders printable, true-to-scale map atlases and land-navigation worksheets for a kid-and-parent audience.
This queue adds the **trip atlas**: a small book (25 to 40 pages) for a road trip, made from a YAML or JSON trip file:
an overview, a leg table, town, city and address pages, corridor pages along each leg, and the Explorer Challenge.

## Read first (briefly)

1. `CLAUDE.md` (binding project rules: the geometry engine is TypeScript and is the one source of truth; engine modules
   import from `./model.js` or other leaf modules, never from the barrel `./index.js`).
2. `project/specs/README.md`, from the heading "Decisions" to the end (decisions, names, exact texts, worked examples,
   who owns which file, soft spots).
3. The files listed under "Read" in your spec. Read existing code before editing it.

## Hard limits

- **Other Luna agents are working in this same directory right now**, each on a different spec that owns different
  files. Edit and create only the paths listed under "Allowed files" in your spec, plus your own report
  `project/specs/reports/NN.md`. Never edit, format, move or "fix" any other file, even if it looks wrong or
  half-written: it is probably mid-edit by its owner. If another file must change for your spec to work, do not change
  it; describe the needed change in your report under "Needs from others".
- A few files are shared by a chain of specs (for example `packages/render-cli/src/render.ts`). Only the spec that lists
  the file under "Allowed files" may edit it, and the `Depends:` header guarantees the earlier owners are finished. Read
  the file as it stands; do not undo earlier work.
- Never edit `vault/*`, `docs/*`, `CLAUDE.md`, `README.md` or anything under `.github/`, `harness/`, `scripts/` or
  `project/specs/*.md` unless your spec lists it. The last spec folds the reports into the roadmaps and the decision log.
- The main checkout `/home/caleb/Projects/JourneyBook` is read-only and may have uncommitted work: never read or write
  it. Never run `git` commands that write (no add, commit, checkout, stash, reset). Read-only `git diff`/`git status` are fine.
- **Never read anything under `~/Documents/` or any trip file outside this repository.** The owner's real trip file holds
  home addresses. Never put a real street address in code, tests, fixtures or docs. Test addresses are the invented ones
  in the README (`100 Example Rd, Testville`, `200 Sample Ln, Testville`); town coordinates are the public, approximate ones
  in the README.
- **No network, ever.** Never call the US Census geocoder, census.gov, a tile server or any other service, not even
  "once to check". Tests that involve the geocoder pass a fake `fetch` function and must fail rather than reach the
  network if the fake is missing. The sandbox has no network anyway; a hanging test is a bug in your test.
- Never read `.env` files, token files, databases or credentials. Never put a hostname, key, token or personal path in code.
- No package installation, no new dependencies, no `pnpm`/`npm install`. `node_modules` is a set of symlinks into an
  existing install; leave it alone. (There is no YAML library you may use; spec 02 writes a small reader.)
- Do not start work that belongs to a later spec, even if it looks easy.
- Do not weaken, skip, xfail or delete an existing test to make the suite pass. If an existing test fails because of
  your change, fix your change. If an existing golden file or snapshot must change, that is a "Needs from others" item
  unless your spec lists the file.
- Printed output is a product: the map box on every page keeps exactly its size and position (the printed scale). A
  change to page furniture needs a `pdf-measure` test proving the map box is identical with the feature on and off.
- Text printed for children is our own wording, simple, and given verbatim in the README or your spec.
- Say what is verified and what is not. These are unit and PDF-read-back tests, not a real print, not a live geocoder,
  not a real Gazetteer download.

## Code style

TypeScript strict ES modules, matching the neighbouring files: `.js` extensions on relative imports, no `any`, no new
dependencies, small pure functions, doc comments on exported names saying why, not what. Tests are vitest `*.test.ts`
next to the file. `atlas-core` stays pure: no `node:fs`, no network, no clock.

## Running tests

Use exactly this entry point (pnpm is not installed; this script calls `tsc`, `eslint` and `vitest` from the symlinked
`node_modules/.bin`, and `dotnet test --no-restore`):

```
python3 project/specs/run-tests.py <paths>
```

- `<paths>` are relative to the repository root: a vitest file or directory such as
  `packages/atlas-core/src/trip-plan.test.ts`.
- A focused TS run first builds every package with `tsc -b` (render-cli and pdf-client import their neighbours through
  `dist`). A type error in your files fails the run. A type error in a file owned by another running spec is **not**
  yours: wait two minutes, re-run once, and if it persists record the exact error in your report and finish.
- No arguments runs the complete suite (build, typecheck, eslint, vitest everywhere, .NET unit tests). Take one
  complete-suite run before you start (your baseline) and one at the end. Do not hard-code test counts.
- The complete suite takes about 70 to 90 seconds; a focused run 10 to 30 seconds.
- The script works with the network off and with `/tmp` read-only. Do not "fix" it. For temporary directories in tests
  use `mkdtempSync(join(tmpdir(), "journeybook-trip-"))`; `TMPDIR` points inside the tree.
- A test that hangs for more than two minutes is a bug in your test; stop and rethink it.

## Tests are numbered

Name each numbered test from your spec `T01: short name`, `T02: ...` in the `it(...)` title, where the number is the one in
your spec's list, so coverage can be checked by name. A numbered test must exist and assert what the spec says; never
replace two numbered tests with one grouped check. A numbered test may use `it.each`. If one truly cannot be written as
described, write the closest meaningful version and explain it in the report. Extra tests are welcome after the numbered ones.
**Assert the contract, never emptiness**: no test may assert that a stub throws, is empty, or is "not implemented", because a
later spec fills it in.

## When the spec does not say

Use these defaults and list each use under "Decisions" in your report:

- A missing or malformed value that decides a coordinate, a file path, an id, a scale or a limit is an **error** (the
  README's exact text where it gives one, else a clear one in the same style). A missing value that is only displayed gets a
  harmless default (`""`, empty list).
- When two instructions conflict, "Allowed files" and the hard limits win; do the nearest allowed thing and say so.
- When `project/specs/README.md` and your spec describe a name or signature differently, the README wins.
- File and function anchors in specs are starting points. If a name is not where the spec says, search for it
  (`grep -rn "name" packages services apps`; quote every glob, the shell is zsh) and record the real location.
- Do not prescribe or assume a library call you have not run: check it in a scratch test first.
- Numbers in the README's worked examples come from a prototype of the specified algorithm. If your implementation of
  the same rules gives a different number, re-read the rules first; if you still differ, keep the rules, make the test assert
  your measured value, and report the difference with both values.

## Recipes

- Scales: `SCALE_PRESETS.find((p) => p.id === "1-50000")!`. Page spec: `LETTER_PORTRAIT`. Both from `./model.js` / `./page.js` inside
  atlas-core, from `@journeybook/atlas-core` elsewhere.
- PDF read-back: `renderAtlasPdfToBuffer({ contract, tableOfContents: ..., ... })` then `measurePdfPages(buffer)` gives `pages[i].texts`,
  `.rects`, `.images`. Strings can be split by kerning; join `texts` with `""` before `toContain` on a long phrase. `mapBoxOf(page)`
  gives the printed map box; compare with `toBeCloseTo(x, 3)`. See `packages/pdf-client/src/waypoint-table.test.ts`.
- Headless render in tests: `renderAtlas({ ..., basemap: false, outputPath })` or `runCli([...])` with `--out` in a temporary
  directory; see `packages/render-cli/src/cli-track.test.ts` and `challenge-cli.test.ts`.
- Capture CLI output: `vi.spyOn(process.stdout, "write")` and `vi.spyOn(process.stderr, "write")` with `mockImplementation(() => true)`;
  restore in `afterEach`. See the `intercept` helper at the top of `packages/render-cli/src/cli-track.test.ts`.
- Fixtures by path from a test: `join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "data", "fixtures", ...)`.
- Shell: quote every glob; write long files one file per command.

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
