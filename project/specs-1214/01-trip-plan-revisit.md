# Spec 01 — Revisited route stops must not duplicate pages

Depends: none
Verify: packages/atlas-core/src/trip-plan.test.ts

## Goal
`buildTripAtlas` in `packages/atlas-core/src/trip-plan.ts` ordered-pages loop (`for (let i=0;i<trip.route.length;i++)`): `addStopPages` is guarded by an `emitted` set but the address-stop pages and approach-leg pages in the same iteration are not. Route `[A,B,A]` with an address `near: A` currently yields page ids `L1,L2,R1..R4,L3,L2` (L2 twice). Page ids must be unique.

## Allowed files
- packages/atlas-core/src/trip-plan.ts
- packages/atlas-core/src/trip-plan.test.ts
- project/specs-1214/reports/01.md

## Tests (add to trip-plan.test.ts)
1. T01: route `[A,B,A]` with an address `near: A`: all `contract.pages` ids are unique, and the address pages appear exactly once.
2. T02: a route with no revisit produces the same ids as before (existing tests keep passing).
3. T03: the page-count estimate (if exposed) equals `contract.pages.length` for the revisit case.
Hint: copy an existing fixture trip in the test file for the shape; keep the first occurrence's pages and skip a later visit's address/approach emission.
