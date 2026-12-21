# Spec 04 — Track stop selection

Depends: none
Verify: packages/atlas-core/src/track-stops.test.ts

## Goal
In `packages/atlas-core/src/track-stops.ts`:
a. `simplifyToCount` computes `xs=(lng-lng0)*scaleX` without wrapping, so a track crossing 180 degrees (179.9 then -179.9) is treated as 360 degrees wide. Wrap each longitude difference to [-180,180] (relative to the previous or first point; choose the simplest correct approach) and use the cos of the mean latitude, not only the first point, for scaleX.
b. `pickStops` returns every waypoint for `kind==="waypoints"` ignoring the requested count with no explanation. When the requested stop count was given and is smaller than the number of waypoints, return the existing result unchanged but add a warning string to whatever warnings channel the module/`ParsedTrack` already has; if there is no such channel, instead export a small helper `stopCountIgnored(kind, requested, available): string | undefined` returning a message and test that. Record the choice in your report.

## Allowed files
- packages/atlas-core/src/track-stops.ts
- packages/atlas-core/src/track-stops.test.ts
- project/specs-1214/reports/04.md

## Tests (append, T40...)
T40 a 3-point line across the antimeridian selects the same stops as the same line shifted to the prime meridian; T41 high-latitude track selection uses mean latitude (a case that fails with first-point scaling: pick one by reasoning); T42 the waypoint-ignored message case from (b).
