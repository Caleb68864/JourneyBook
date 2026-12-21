# Standing rules for every Luna spec run

You implement exactly one spec (below the divider) in the JourneyBook repository (this working
directory; a git worktree). You run unattended: nobody can answer questions. When ambiguous,
choose the smaller, safer reading, record the choice in your report, and continue.

- Read `CLAUDE.md` first. TS tests are vitest; `*.test.ts` sit next to the source. Engine modules
  in `atlas-core` import from `./model.js`, never the barrel `./index.js`.
- Other agents work in this directory on other specs. Edit only the files under "Allowed files"
  plus your own report `project/specs-1214/reports/NN.md`. Never touch other files; describe needs in
  the report under "Needs from others".
- No network, no new dependencies, no git commands that write.
- Every fix needs a named test `test_NN_...` style description (vitest `it("T01: ...")`) that FAILS on
  the old code. Confirm by reasoning or by running it before your fix when feasible.
- Never weaken, skip or delete an existing test.
- Run tests with `project/tools/vt.sh <repo-relative test file path>` (pnpm is on PATH). Package names:
  `@journeybook/atlas-core`, `@journeybook/render-cli`. Before finishing run `pnpm -r test` once; a
  failure in a file you do not own is not yours: record the ids and finish.
- atlas-core is consumed by render-cli through its built `dist`; if you change atlas-core and need
  render-cli to see it, run `pnpm --filter @journeybook/atlas-core build`.
- Report `project/specs-1214/reports/NN.md` must have a `## Result` heading whose first word is `done` or
  `partial`, then Changes, Decisions, Needs from others.
