# Spec 07: Census geocoder lookup (opt-in, mocked in every test)

Task: JT07
Depends: none
Locks: render-cli
Verify: packages/render-cli/src/census.test.ts
Requires: packages/render-cli/src/census.ts

## Goal

A small client for the US Census address geocoder that returns **every** match for an address so the person can choose.
It never writes anything; spec 10 prints its results. The `fetch` function is always passed in, so tests use a fake and
nothing in this queue ever reaches the network.

## Read

- `project/specs/README.md`: decision 8; "render-cli `census.ts`"; "Census geocoder answer" (the response shape to mock, verified live by the
  spec writer on 2026-12-07; you must not call the service)
- `packages/map-sources/src/panel.ts` or `tilecache.ts` (how existing code handles fetch errors and timeouts, for style only)

## Allowed files

- `packages/render-cli/src/census.ts`, `packages/render-cli/src/census.test.ts` (new)
- `project/specs/reports/07.md`

## Rules

- `censusLookupUrl(address)`: `CENSUS_GEOCODER_URL + "?" + new URLSearchParams({ address, benchmark: "Public_AR_Current", format: "json" })`.
  Example: `100 Example Rd, Testville` gives
  `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=100+Example+Rd%2C+Testville&benchmark=Public_AR_Current&format=json`.
- `lookupCensusAddress(address, fetch, timeoutMs = 10000)`: trims the address; empty is `An address is needed for a Census lookup.`; over 200
  characters is `That address is longer than 200 characters; shorten it before a Census lookup.` (checked before any fetch). Calls `fetch(url, { signal })`
  once, with an `AbortController` aborted after `timeoutMs` (clear the timer in `finally`).
  - Not `ok`: `The Census geocoder answered <status>; try again later.`
  - Aborted by the timer: `The Census geocoder did not answer within <timeoutMs/1000> seconds.`
  - Other fetch failure: `Could not reach the Census geocoder: <message>`
  - JSON without `result.addressMatches` as an array: `The Census geocoder sent an answer this tool does not understand.`
  - Each match: `matchedAddress` (string, else skip the match), `lat = coordinates.y`, `lng = coordinates.x` (finite and in range, else skip).
    Order kept. Zero matches is `[]`, not an error.
- `formatCensusMatches(label, matches)`: lines joined `\n`, ending `\n`:
  - zero: `"<label>": no match from the Census geocoder. Check the spelling, or find the spot on a map and type its lat and lon.`
  - otherwise first `"<label>": <n> match(es) from the Census geocoder. Nothing was changed; copy the one you mean into the trip file:` then per
    match `  <i>. <matchedAddress>` and on the next line `     lat: <lat>  lon: <lng>` with six decimals (`toFixed(6)`).
- No logging inside this module; no global `fetch` reference anywhere in it (the caller passes `globalThis.fetch` in spec 10).

## Tests (`census.test.ts`; every response is built by a fake `fetch`; invented addresses and coordinates only)

1. T01: `censusLookupUrl("100 Example Rd, Testville")` equals the URL above.
2. T02: a fake returning the README shape with two invented matches (`100 EXAMPLE RD, TESTVILLE, NE, 68000` at x -98.2, y 41.2, and
   `100 EXAMPLE RD W, TESTVILLE, NE, 68000` at x -98.21, y 41.21) gives two `CensusMatch` values in order with lat from `y` and lng from `x`;
   the fake was called once with that URL and a `signal`.
3. T03: `addressMatches: []` gives `[]`.
4. T04: status 500 gives the exact `answered 500` text; a fake that throws `new Error("offline")` gives `Could not reach the Census geocoder: offline`.
5. T05: timeout: a fake that never resolves until its signal aborts (listen for `abort` and reject) with `timeoutMs` 20 gives
   `The Census geocoder did not answer within 0.02 seconds.` and the test finishes in under 2 s.
6. T06: shapes: `{}` and `{ result: {} }` give the "does not understand" text; a match with `coordinates.x` `"abc"` or `y` 95 is skipped while the
   other match is kept.
7. T07: empty and 201-character addresses throw their texts and the fake is never called.
8. T08: `formatCensusMatches` for two matches equals the exact expected text (write it out in the test); for zero matches the one-line text.
9. T09: the source of `census.ts` contains no `globalThis.fetch` and no bare `fetch(` call other than through its parameter (read the file and check
   that every `fetch(` occurrence is the parameter's call inside `lookupCensusAddress`; document the check).

## Acceptance

Numbered tests pass; complete suite passes; only the Allowed files changed.
Not verified: the live service (mocked evidence only; the response shape was checked once by the spec writer, 2026-12-07).
