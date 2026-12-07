# Report integration-audit-0
## Result
partial — fixed the two trip schema integration failures; the full suite remains blocked by sandbox process and socket permissions.
## What changed
- `packages/atlas-core/src/trip-yaml.ts` — flow mappings now store decoded quoted keys.
- `packages/atlas-core/src/trip-schema.ts` — ambiguity coordinates round half values consistently, including negative coordinates; validation errors avoid a duplicated final period.
## Tests
- Baseline: `python3 project/specs/run-tests.py` — atlas-core 1 failed / 273 tests (T02 and T09); subsequent shown package suites passed; .NET test runner aborted with `SocketException (13): Permission denied` while opening VSTest's local socket.
- Focused: `python3 project/specs/run-tests.py packages/atlas-core/src/trip-schema.test.ts` — 1 file passed, 22 tests passed.
- Final: `python3 project/specs/run-tests.py` — atlas-core passed; map-sources 141 passed; PDF-client passed; render-cli 247 passed / 248 with only `places.test.ts` T08 blocked by `spawnSync bash EPERM`; render-worker 49 passed; web 260 passed; .NET runner again aborted with `SocketException (13): Permission denied`.
## Decisions
- Preserved the existing test expectations and scope; treated `EPERM` from the test's `bash -n` subprocess and VSTest's local socket as environment restrictions, not product defects.
## Needs from others
- Run the complete suite in an environment that permits `spawnSync bash` and VSTest's local communication socket to confirm the environment-blocked tests.
## Not verified
- The final full suite did not complete successfully due to the environment restrictions above. No live geocoder, Gazetteer download, network service, or real print was exercised.
## Friction
- Sandbox permissions prevented two existing test mechanisms from running: a local Bash syntax-check subprocess and VSTest's local socket server.
