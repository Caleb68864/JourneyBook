# Report integration-gate2-0
## Result
done — added the missing `challenge` boolean to the render-worker request schema so Explorer Challenge requests reach the engine.
## What changed
- `services/render-worker/src/render-route.ts` — accepted the engine's `challenge` wire field.
## Tests
- `python3 project/specs/run-tests.py services/render-worker/src/wire-contract.test.ts` — 1 file passed, 4 tests passed.
- `python3 project/specs/run-tests.py services/render-worker/src` — 4 files passed, 46 tests passed.
- `python3 project/specs/run-tests.py apps/web/src/components/GenerateButton.progress.test.tsx` — 1 file passed, 15 tests passed.
- `python3 project/specs/run-tests.py` — TS checks and lint passed; atlas-core (185), map-sources (141), pdf-client (115), render-cli (202), and web (249) tests passed. The worker initially failed 1 of 46 tests before the fix. The .NET stage aborted because sandbox permissions denied VSTest's local socket.
- Provided run in the request: Docker-free .NET unit tests passed, 276/276; the web suite had 249/249 assertions pass but reported one unhandled React scheduler exception.
## Decisions
- Accepted `challenge` as a boolean, matching the shared wire contract and the engine's `RenderInput` shape.
- Did not change the web test or component: the focused progress test and full web suite both passed on rerun, so the reported scheduler exception did not reproduce.
## Needs from others
- None.
## Not verified
- A complete post-fix suite run did not reach a .NET result because VSTest could not open its local communication socket in this sandbox. The provided pre-fix .NET unit run was green. No Docker-backed integration tests or real-printer output were run.
## Friction
- The full suite's VSTest process could not bind a local socket under sandbox permissions; TS and Vitest stages ran normally.
