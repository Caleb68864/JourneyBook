# Spec 99: fold the reports into the roadmaps and the decision log

Task: JT99
Depends: none
After: all

## Goal

Confirm the queue landed together and record it. Document-only; run the complete suite once.

## Read

- every `project/specs/reports/01.md` to `11.md` (Result, Decisions, Needs from others, Not verified, Friction)
- `project/specs/README.md` (decisions 1 to 14, soft spots)
- `vault/staged-build-roadmap.md` (the newest stage entries, including the GPX/challenge ones the previous queue added, to match style and
  checkbox format; "Stage 10: Post-MVP Paths" mentions route-shaped atlases and kid challenge pages), `vault/development-roadmap.md`,
  `docs/decisions.md` (the newest entries, to match their shape: Symptom, Fix, Surfaces, Watch, Commit)

## Allowed files

- `vault/staged-build-roadmap.md`, `vault/development-roadmap.md`, `docs/decisions.md`
- `project/specs/reports/99.md`

Do not edit code, tests, other specs or the README.

## Steps

1. Run `python3 project/specs/run-tests.py` (complete suite) and record the exact summary lines per package and for .NET.
2. For each spec 01 to 11: Result word, whether its Allowed files exist, every "Needs from others" item. List unresolved items; do not fix other
   files. A spec whose report says `partial`, `failed` or `blocked` must **not** be written up as done anywhere.
3. Grep checks, recorded with their output:
   - `grep -rn "index.js\|route.js" packages/atlas-core/src/trip-*.ts` finds no import of `./index.js` (and `trip-plan.ts` none of `./route.js`);
   - `grep -rn "node:fs\|fetch(" packages/atlas-core/src/trip-*.ts` finds nothing (atlas-core stays pure);
   - `grep -rln "globalThis.fetch" packages/render-cli/src --include="*.ts"` lists only `trip-cli.ts` and test files;
   - no real-looking street address in committed files: `grep -rniE "[0-9]{3,5} (n|s|e|w)?[a-z0-9 ]*(rd|road|ave|st|ln|dr)\b" data/trips data/fixtures/trips packages/*/src/trip*`
     shows only `Example`/`Sample`/`Testville` lines; report every other hit;
   - `data/places/us-places.tsv` does not exist yet (the owner creates it) or, if it does, say so.
4. `vault/staged-build-roadmap.md`: add one stage entry "Trip atlas (CLI)" in the file's checkbox style: what is **done and verified by tests here**
   (trip file schema and validator, YAML subset, stop kinds and zooms, coverage-walk corridors, leg table, page estimate and budget warning,
   offline places list converter, Census lookup with mocked tests, the example trip) and what is **not verified** (a basemap render, a printed
   copy, the live Census geocoder, the real Gazetteer file, the owner's private trip file). Add the follow-ups: run
   `scripts/fetch-census-places.sh` and commit the list; web/API wiring (trip model, worker wire, editor); road routing for legs (owner decision on a
   routing server pending); a close-up scale preset larger than 1:24,000 if the owner wants addresses closer; several challenge levels in one book.
5. `vault/development-roadmap.md`: one short dated section (2026-12-07 or the run date) for the trip atlas, linking the stage entry; keep the structure.
6. `docs/decisions.md`: one dated entry per README decision 1 to 14, in the file's shape. Each heading ends with
   `(decided by agent; owner may revisit)`. Each says the reason in one or two sentences, with the measured fact where the README has one (the
   21 km gap for decision 4, the 0-match Census answer for decision 8, the 10-pairs answer key for the estimate). `Commit: (pending)`.
   Record report friction only if it is a lasting trade-off. Never write an address, a private path, or the owner's trip contents.
   Leave no `<FILL-IN>` sentinel anywhere.
7. Report: the queue's yield (specs done first time, repaired, partial, failed), the measured example page count and render time from report 11, and
   the suggested next steps (the owner's checklist: fetch the places list, dry-run the private trip, a basemap render, a print).

## Acceptance

The three documents are updated consistently; nothing is claimed done that a report does not support; the report lists the exact suite results.
