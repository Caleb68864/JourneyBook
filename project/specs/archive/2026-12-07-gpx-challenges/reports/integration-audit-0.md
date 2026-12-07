# Integration audit 0

The parser skipped coordinate validation for a selected GPX/KML line with fewer than two points, then reported the generic empty-file error. This caused `locationImportToCsv` and the LocationList component to hide the useful coordinate error for a single malformed track point.

Updated `packages/atlas-core/src/track-parse.ts` to validate short line data when no waypoint fallback exists. When valid waypoints are available, a one-point line remains unusable and falls back to those waypoints, preserving the existing test contract.

Verification:
- Focused: `python3 project/specs/run-tests.py packages/atlas-core/src/track-parse.test.ts apps/web/src/lib/location-import.test.ts apps/web/src/components/LocationList.import.test.tsx` — passed (12 atlas-core tests; 24 web tests).
- Full: `python3 project/specs/run-tests.py` — TS builds, lint (one pre-existing `ProjectEditorPage.tsx:199` hook dependency warning), and all Vitest packages passed, including 260 web tests. The .NET unit test host could not start because sandbox socket creation failed with `System.Net.Sockets.SocketException (13): Permission denied`; the full command exited 1 at that stage.
- An earlier full-suite baseline before the fix showed the two reported web failures and the same .NET socket permission failure.

Not verified: .NET unit tests could not execute in this sandbox. No PDF output or real printer behavior was relevant to this parser fix.
