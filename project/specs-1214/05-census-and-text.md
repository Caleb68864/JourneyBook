# Spec 05 — Census lookup bounds, distance text, CSV safety

Depends: none
Verify: packages/render-cli/src/census.test.ts, packages/atlas-core/src/trip-summary.test.ts

## Goal
a. `packages/render-cli/src/census.ts`: call `fetch` with `redirect: "error"`, and refuse a response body over 1 MiB (check `content-length` when present and cap what is read) with the module's existing user-facing error style; never put the URL or body in the message.
b. `packages/atlas-core/src/trip-summary.ts` `tripDistanceText`: 0 m must not print "about 1 mi (1 km)". Print "less than 1 mile" style text for distances under 0.1 mi (pick wording, record it) and otherwise keep today's rounding; 805 m must not print "1 mi (1 km)" inconsistently — round the two units from the same metres value.
c. If `stopsToCsv` lives in `trip-summary.ts` or `track-stops.ts`: do NOT edit track-stops.ts (spec 04 owns it); only if it is in trip-summary.ts, prefix a field starting with `=`, `+`, `-`, `@` with a single quote `'` ... but ONLY for the name column and never for numeric lng/lat columns. If it is elsewhere, write it under "Needs from others".

## Allowed files
- packages/render-cli/src/census.ts
- packages/render-cli/src/census.test.ts
- packages/atlas-core/src/trip-summary.ts
- packages/atlas-core/src/trip-summary.test.ts
- project/specs-1214/reports/05.md

## Tests (append, T60...)
T60 the fetch mock is called with redirect "error"; T61 an oversize body (content-length 2 MiB) is refused with a message that does not contain the host path; T62 0 m does not say "1 mi"; T63 805 m text is self-consistent; T64 (only if (c) applies) `=cmd` name is neutralised.
