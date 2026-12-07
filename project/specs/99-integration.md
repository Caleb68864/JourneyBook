# Spec 99: fold the reports into the roadmaps and the decision log

Task: JB99
Depends: none
After: all

## Goal

Confirm the queue landed together and record it. Document-only; run the complete suite once.

## Read

- every `project/specs/reports/01.md` to `13.md` (their Result, Decisions, Needs from others, Not verified, Friction)
- `project/specs/README.md` (decisions 1 to 8)
- `vault/staged-build-roadmap.md` (the "Stage 9B" area and the last stage list, to match its style and checkbox format), `vault/development-roadmap.md`, `docs/decisions.md` (the newest entries, to match their style)

## Allowed files

- `vault/staged-build-roadmap.md`, `vault/development-roadmap.md`, `docs/decisions.md`
- `project/specs/reports/99.md`

Do not edit code, tests, other specs or the README.

## Steps

1. Run `python3 project/specs/run-tests.py` (complete suite) and record the exact summary lines per package and for .NET.
2. For each spec 01 to 13: Result word, whether its Allowed files exist, every "Needs from others" item. List unresolved items; do not fix other files. A spec whose report says `partial`, `failed` or `blocked` must **not** be written up as done anywhere.
3. Grep checks, recorded with their output: `atlas-core` source does not import `mgrs` (`grep -rn "from \"mgrs\"\|import mgrs" packages/atlas-core/src`); `challenge.ts` and `track-*.ts` do not import `./index.js`; no `DOMParser` in `packages/atlas-core/src`; no file under `packages/*/src` quotes the string `TC 3-25` in printed text (docs and comments may name the source); `locations.ts` and `location-import.ts` still own the CSV header (no second copy of the header string `name,lng,lat,notes,scale,pin,color,zoom` outside `location-import.ts`, `locations.ts`, `track-stops.ts` and tests).
4. `vault/staged-build-roadmap.md`: add one new stage entry for GPX/KML track import and one for Explorer Challenge pages, each in the file's checkbox style, saying what is **done and verified by tests here** and what is **not verified** (Docker integration tests, migration on real PostGIS, a real printed page, a real device GPX file, a real child). Mark items done only where the report supports it. Add the follow-ups: polyline to the API route path, Level 4 challenge after the owner's spot-check of the teaching text, non-consecutive stop pairs, GPX waypoints alongside a track.
5. `vault/development-roadmap.md`: update the status of the same two items to match step 4; keep its structure.
6. `docs/decisions.md`: add dated entries (2026-12-07) in the file's style, one per decision in the README (1 to 8), each with the reason and "owner may revisit" on 5 and 6. Entry 5 must say: Levels 1 to 3 only; Level 4 waits for the owner's spot-check of the teaching text. Include the friction found in the reports only if it is a lasting trade-off. Do not leave a `<FILL-IN>` sentinel anywhere.
7. Report: the queue's yield (specs done first time, repaired, partial, failed) and the suggested next steps.

## Acceptance

The three documents are updated consistently; nothing is claimed done that a report does not support; the report lists the exact suite results.
