# Spec 11: the repo example trip and the end-to-end check

Task: JT11
Depends: 10
Locks: render-cli
Verify: packages/render-cli/src/trip-example.test.ts
Requires: data/trips/central-nebraska-example.yaml

## Goal

Ship one example trip that anyone can render: seven public central-Nebraska towns on a loop, two cities, two legs through
I-80 interchanges, tier 3 with the Explorer Challenge. Prove end to end that the page estimate matches the rendered PDF
and that the book stays inside the 40-page budget.

## Read

- `project/specs/README.md`: "Fixtures and worked examples" (public coordinates, via points, "The repo example"), decisions 3 to 5, 12, 14
- `data/fixtures/trips/three-stop.yaml` (the style to follow), `packages/render-cli/src/trip-cli.ts` (spec 10)

## Allowed files

- `data/trips/central-nebraska-example.yaml` (new)
- `packages/render-cli/src/trip-example.test.ts` (new)
- `project/specs/reports/11.md`

## The example file

A header comment (our own words) saying: this is an example trip with public towns only; coordinates are approximate town centres;
how to run it (`node packages/render-cli/dist/cli.js trip data/trips/central-nebraska-example.yaml --dry-run`, then `--out trip.pdf --basemap`);
that a real trip with home addresses belongs outside the repository; and a one-line reminder of each key used. Then:

- `title: Central Nebraska Loop`, `tier: 3`, `kids: { challenges: true }`
- `route: [Fullerton NE, Palmer NE, Grand Island NE, Aurora NE, Hampton NE, Harvard NE, Hastings NE, Grand Island NE]`
- `places`: all seven with the README coordinates; `Grand Island NE` and `Hastings NE` `kind: city`, the rest town (omit `kind`)
- `legs` (seven, in order): Fullerton to Palmer `[NE-22]`; Palmer to Grand Island `[NE-11, US-281]`; Grand Island to Aurora `[US-34]`;
  Aurora to Hampton `[NE-14, I-80]` via exit 332 then 338 (with the README coordinates); Hampton to Harvard `[I-80, NE-14]` via exit 338 then 332;
  Harvard to Hastings `[US-6, US-34]`; Hastings to Grand Island `[US-281]`
- No addresses. No real street address anywhere in the file.

## Tests (`trip-example.test.ts`; no basemap, no network, temp dir for the PDF)

1. T01: the file validates with no warnings; tier 3; `challenge` true; 7 places with 2 cities; 7 legs.
2. T02: stop pages: `L1` Fullerton, `L2` Palmer, `L3a`/`L3b` Grand Island, `L4` Aurora, `L5` Hampton, `L6` Harvard, `L7a`/`L7b` Hastings; Grand Island
   (visited twice) has exactly two pages in the contract.
3. T03: page plan against the prototype (README: 21 map pages): the map page count is between 17 and 26, corridor pages between 8 and 16, and every
   leg's path is covered (sample every 100 m, as in spec 04's T05). Record the measured ids in the report.
4. T04: the I-80 stretch is paged once: every corridor page leg 4 (Aurora to Hampton) created is in leg 5's (Hampton to Harvard) `pageIds`,
   and no page leg 5 created lies within 2 km (centre to centre) of a page leg 4 created.
5. T05: the estimate is within budget: `estimate.total` is at most 40 and at least 20 (prototype: about 25), and `estimate.overBudget` is false.
6. T06: end to end: `runTrip([example, "--out", pdf])` returns 0; the PDF page count equals `estimate.total` (allow exactly +-1 only if the answer key
   spills, and say so in the report); the LEGS page contains `I-80 exit 332`, `Hampton NE` and `about`; the last page contains `ANSWER KEY`.
7. T07: printed scale holds: for one page of each scale (`L1` 1:50,000, `L3a` 1:100,000, one `R` page), `mapBoxOf` gives the same box as a plain
   `render --location` page at that scale (`toBeCloseTo(.., 3)`): the trip changes which pages exist, never the map box.
8. T08: the example renders in under 60 s without a basemap (measure and record the time; the threshold has a wide margin over the ~3 s expected).

## Acceptance

Numbered tests pass; complete suite passes. Report: the exact page ids, page count, render time, and the dry-run output.
Not verified: a basemap render and a printed copy (the owner does those with `--basemap`).
