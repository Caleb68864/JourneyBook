# Spec 13: the Explorer Challenge switch in the web app

Task: JB13
Depends: 10, 11
Verify: apps/web/src/lib/render-options.test.ts, apps/web/src/lib/project-transfer.test.ts, apps/web/src/api/client.test.ts, apps/web/src/routes/ProjectEditorPage.test.tsx

## Goal

A checkbox "Explorer Challenge" (off by default) next to the worksheet switches. It is a saved render choice and travels in the render request and in the project backup.

## Read

- `project/specs/README.md`: decisions 5 to 8; "render-cli" wire name `challenge`
- `apps/web/src/lib/render-options.ts` (`worksheet`: state, defaults, `toRenderRequestBody`), `project-transfer.ts` (export and import of render choices), `api/client.ts` (`Project`, the patch call, the render request type, lines near 52, 230, 266, 353 to 369, 542), `routes/ProjectEditorPage.tsx` (`saveRenderChoice`, the worksheet checkbox near line 930 and how the tier gates it)
- the existing tests for each of those files (copy their style)

## Allowed files

- `apps/web/src/lib/render-options.ts`, `apps/web/src/lib/project-transfer.ts`, `apps/web/src/api/client.ts`, `apps/web/src/routes/ProjectEditorPage.tsx`
- their tests: `render-options.test.ts`, `project-transfer.test.ts`, `client.test.ts` (in `apps/web/src/api/`), `ProjectEditorPage.test.tsx`; and `apps/web/src/components/PageSetup.test.tsx` only if a type change forces an edit
- `project/specs/reports/13.md`

## Rules

- State `challenge: boolean` (default false) in `RenderOptionsState` and `DEFAULT_RENDER_OPTIONS`; `toRenderRequestBody` sends `challenge: true` only when on and tier is 1, 2 or 3 (so a stale saved choice at tier 4 sends nothing).
- `Project` in the client has `challenge: boolean` (from the API `challenge`, default false when absent); the patch accepts `challenge` and sends it only when defined, like the others.
- Project transfer: the export writes `challenge` with the other render choices; import reads a boolean `challenge` and ignores anything else; a file without it imports as before.
- Editor: a labelled checkbox `Explorer Challenge` with the hint `Adds three questions to each map page, and an answer key at the end. Levels 1 to 3.` It is shown when the tier is 1, 2 or 3 and **disabled with the hint `Not available at level 4.`** at tier 4 (do not hide it; a child's parent should see why). Changing it saves through `saveRenderChoice({ challenge })`; loading a project sets it from the saved value. It is disabled when the project has fewer than two locations, with the hint `Needs at least two locations.`
- Own wording only; no doctrine quotes.

## Tests

1. T01: default state has `challenge` false and the request body has no `challenge` key.
2. T02: with `challenge` true at tier 1, 2 and 3 the body has `challenge: true`; at tier 4 it does not.
3. T03: client maps API `challenge: true` to `project.challenge` true and a missing field to false.
4. T04: the project patch with `{ challenge: true }` sends `challenge: true`; with no `challenge` key sends none.
5. T05: export includes `challenge`; import of a backup with `challenge: true` yields render choice `challenge` true; with `challenge: "yes"` or missing yields no choice for it.
6. T06: the editor shows the `Explorer Challenge` checkbox unchecked by default and clicking it calls the save with `challenge: true`.
7. T07: a project saved with `challenge: true` loads with the checkbox checked.
8. T08: at tier 4 the checkbox is disabled and `Not available at level 4.` is shown; with one location it is disabled and `Needs at least two locations.` is shown.
9. T09: clicking Generate with it on sends `challenge: true` in the render request (use the same mocked fetch assertions the worksheet tests use).
10. T10: all existing worksheet tests still pass unchanged.

## Acceptance

Numbered tests pass; complete suite passes (typecheck, eslint).
Not verified: end to end through the API and worker with a real database (Docker).
