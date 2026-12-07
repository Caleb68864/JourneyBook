# Spec 10: carry `challenge` through the render worker and the API's render request

Task: JB10
Depends: 09
Verify: services/render-worker, dotnet/JourneyBook.Tests
Locks: dotnet

## Goal

A render request with `challenge: true` reaches `renderAtlas` in the worker, and the C# render DTO sends it. Only on the wire; no persistence (spec 11) and no UI (spec 13).

## Read

- `project/specs/README.md`: "render-cli" names, decision 8
- `services/render-worker/src/render-route.ts` (the `worksheet` schema entries near line 157 and how the body reaches `renderAtlas`), its tests in `services/render-worker/src/`
- `dotnet/JourneyBook.Application/Rendering/RenderDtos.cs` (`Worksheet`), `dotnet/JourneyBook.Infrastructure/Rendering/HttpRenderWorkerClient.cs` and `RenderService.cs` (how `Worksheet` is validated and forwarded; the tier-4 check is near line 269)
- `dotnet/JourneyBook.Tests/WorkerWirePayloadParityTests.cs`, `Rendering/HttpRenderWorkerClientTests.cs`

## Allowed files

- `services/render-worker/src/render-route.ts` and one new or existing worker test file under `services/render-worker/src/` (name it `render-route-challenge.test.ts`)
- `dotnet/JourneyBook.Application/Rendering/RenderDtos.cs`, `dotnet/JourneyBook.Infrastructure/Rendering/HttpRenderWorkerClient.cs`, `dotnet/JourneyBook.Infrastructure/Rendering/RenderService.cs`
- `dotnet/JourneyBook.Tests/WorkerWirePayloadParityTests.cs`, `dotnet/JourneyBook.Tests/Rendering/HttpRenderWorkerClientTests.cs`, and a new `dotnet/JourneyBook.Tests/Rendering/ChallengeWireTests.cs`
- `project/specs/reports/10.md`

## Rules

- Worker schema: `challenge: { type: "boolean" }` beside `worksheet`. It is passed through to `renderAtlas` input unchanged. Unknown-field behaviour stays as it is.
- C#: `RenderRequest` gets `bool Challenge = false` (last parameter, after the worksheet ones, with the same style of comment; camelCase `challenge` on the wire, sent only when true, like `worksheet`).
  `RenderService` rejects (400, the same exception type and mapping the worksheet tier error uses) when `Challenge` and `Tier == 4`: `The Explorer Challenge is for levels 1 to 3: use tier 1, 2 or 3.`, and when `Challenge` and the project has fewer than two locations: `The Explorer Challenge needs at least two locations.` Tier is checked first. The existing worksheet checks keep their order and text.
- The existing wire-parity test lists every field of the request; extend it with `Challenge: true` and the matching worker key.

## Tests (xunit names `T01_...`; vitest titles `T01: ...`)

1. T01 (worker): a body with `challenge: true` is accepted and `renderAtlas` (mock it the way existing worker tests do) receives `challenge: true`.
2. T02 (worker): `challenge: "yes"` (not a boolean) is rejected with the same 400 shape as a bad `worksheet`.
3. T03 (worker): a body without `challenge` reaches `renderAtlas` without the key (or false: match what `worksheet` does).
4. T04 (C#): the wire payload for `Challenge: true` contains `"challenge":true`; for the default request there is no `challenge` property.
5. T05 (C#): parity test with every field set still passes and includes `challenge`.
6. T06 (C#): `Challenge` at tier 4 is refused with the exact text above; at tier 3 with one location is refused with the locations text; at tier 3 with two locations is accepted (use the same fakes the worksheet validation tests use; if validation needs the database and only Docker tests cover it, test the pure validation method by making it `internal` and visible to tests, as the worksheet one is, and say so in the report).
7. T07 (C#): tier 2 and tier 1 with two locations are accepted.

## Acceptance

Numbered tests pass; `python3 project/specs/run-tests.py services/render-worker dotnet/JourneyBook.Tests` passes; complete suite passes.
Not verified: a real worker-to-API render over HTTP (Docker).
