# Spec 11: save the Explorer Challenge switch with the project

Task: JB11
Depends: none
Verify: dotnet/JourneyBook.Tests
Locks: dotnet

## Goal

A project remembers whether the Explorer Challenge is on, like the Azimuth Worksheet switch. Default off.

## Read

- `project/specs/README.md`: decision 8, "Shared facts" (the worksheet precedent list)
- `dotnet/JourneyBook.Domain/Entities/Project.cs` (`Worksheet`), `dotnet/JourneyBook.Application/Projects/ProjectDtos.cs`, `dotnet/JourneyBook.Infrastructure/Projects/ProjectService.cs` (update, duplicate and the DTO mapping at about lines 67 to 72, 120, 273)
- `dotnet/JourneyBook.Infrastructure/Migrations/20261122093429_AddProjectRenderChoices.cs` and `.Designer.cs`, `JourneyBookDbContextModelSnapshot.cs`
- `dotnet/JourneyBook.Tests/Api/ProjectsApiTests.cs`, `ModelTests.cs`, `harness/checks/migrations-current.sh`

## Allowed files

- `dotnet/JourneyBook.Domain/Entities/Project.cs`
- `dotnet/JourneyBook.Application/Projects/ProjectDtos.cs`, `dotnet/JourneyBook.Infrastructure/Projects/ProjectService.cs`
- `dotnet/JourneyBook.Infrastructure/Migrations/` (a new migration `<timestamp>_AddProjectChallenge.cs` and `.Designer.cs`, and `JourneyBookDbContextModelSnapshot.cs`). Use a timestamp later than `20261122093429`, for example `20261207120000`.
- `dotnet/JourneyBook.Tests/Api/ProjectsApiTests.cs` (add tests), `dotnet/JourneyBook.Tests/ProjectChallengeTests.cs` (new, Docker-free)
- `project/specs/reports/11.md`

## Rules

- `Project.Challenge` (bool, default false) with a doc comment (`The editor's Explorer Challenge switch (levels 1 to 3 only).`). `UpdateProjectRequest` gets `bool? Challenge = null` (null leaves it as is); `ProjectResponse` gets `bool Challenge = false`. Both are the last parameter, so existing callers still compile. Mapping, update and duplicate copy it, as `Worksheet` is.
- The service does not refuse `Challenge` at tier 4 on save (a saved choice is only a preference; the render refuses). Say so in the doc comment.
- Migration: add column `Challenge`, `boolean`, not null, default false; `Down` drops it. Write it by hand if `dotnet ef` cannot run offline: copy the pattern, and update the Designer and snapshot so that `Challenge` appears next to `Worksheet` in the same style. If `dotnet ef` works, use `dotnet ef migrations add AddProjectChallenge -p dotnet/JourneyBook.Infrastructure -s apps/api` and then check the files by eye.
  Try `bash harness/checks/migrations-current.sh`; if it says NO VERDICT because a tool is missing, record that in the report under "Not verified".

## Tests

1. T01 (Docker-free): `new Project()` has `Challenge` false; `UpdateProjectRequest` with `Challenge = true` and a project: the mapping helper you add or the service method that applies the request (see `ProjectService.cs`; extract one small `internal static` method such as `ApplyRenderChoices` only if needed) sets it; `null` leaves it unchanged; `false` turns it off.
2. T02 (Docker-free): `ProjectResponse` default `Challenge` is false; a response built from a project with `Challenge = true` carries true.
3. T03 (Docker-free): the new migration class has the attribute `[Migration("...AddProjectChallenge")]` id later than the previous one, and `Up` adds a column named `Challenge` (inspect `MigrationBuilder.Operations` after calling `Up` on a fresh `MigrationBuilder("Npgsql.EntityFrameworkCore.PostgreSQL")`; one `AddColumnOperation`, bool, not nullable, default false). `Down` has one `DropColumnOperation`.
4. T04 (Docker-free): the model snapshot's `Project` entity has the `Challenge` property: build the `JourneyBookDbContext` model offline if the existing tests do (see `ModelTests.cs`) and assert `Challenge` is a non-nullable bool property with default false; otherwise assert from the snapshot text and say so.
5. T05 (Docker, written not run): API test `Challenge_is_saved_with_the_project` following `Worksheet_legs_are_saved_with_the_project`: PUT with `Challenge = true`, GET returns true, a rename PUT with `Challenge = null` keeps it, duplicate copies it, PUT false clears it.
6. T06 (Docker, written not run): a new project created through the API has `Challenge` false.

## Acceptance

`python3 project/specs/run-tests.py dotnet/JourneyBook.Tests` passes; complete suite passes; the Docker tests compile.
Not verified: the migration against a real PostGIS database; the Docker API tests.
