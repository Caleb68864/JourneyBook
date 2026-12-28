---
title: "Staged Build Roadmap"
category: "summary"
status: researched
priority: high
related:
  - "Recommended Stack"
  - "Recommended Architecture"
  - "MVP Plan"
  - "Branding Theme"
  - "PDF Rendering Strategy"
  - "Web App With Backend Renderer"
  - "PMTiles"
  - "Self-Hosted Tile Servers"
  - "Planetiler"
  - "Offline Map Storage"
  - "Important Location Pages"
  - "Android Atlas App"
  - "TC 3-25.26 Part 1 Map Reading and Land Navigation"
source_urls:
  - "https://react.dev/learn"
  - "https://vite.dev/guide/"
  - "https://ui.shadcn.com/docs/installation/vite"
  - "https://tailwindcss.com/docs/installation/using-vite"
  - "https://ui.shadcn.com/docs/theming"
  - "https://maplibre.org/maplibre-gl-js/docs/"
  - "https://react-pdf.org/"
  - "https://www.questpdf.com/license/community.html"
  - "https://docs.protomaps.com/pmtiles/"
  - "https://docs.protomaps.com/guide/getting-started"
  - "https://postgis.net/documentation/"
  - "https://developer.android.com/guide"
  - "https://www.armywriter.com/board/references/TC3-25x26-Part1.pdf"
  - "https://www.usgs.gov/faqs/how-much-area-does-a-usgs-topographic-map-cover"
---

# Staged Build Roadmap

This roadmap turns Journey Book into a buildable sequence. The MVP target is a Docker-hosted web app on the home server with a React/Vite/shadcn/Tailwind frontend, an ASP.NET Core C# backend, Postgres/PostGIS for project metadata, preferred client-side React PDF rendering, and device-side browser tile caching.

The build order is deliberately **risk-first and headless-first**: the riskiest unknowns (true print scale, projection, PDF fidelity, attribution survival) are proven by a no-UI engine before any visual theming exists. This lets an autonomous builder (Dark Factory) produce and validate the core engine before the brand/hero work begins.

## Current Status (2026-09-09)

> **Status-date discipline.** This heading, the test tally below, `README.md`'s
> Status section and `harness/progress.json` are four places that describe the
> same repo, and until 2026-09-09 they described four different repos: this
> heading said June, the tally said TS 101 / backend 86 against an actual
> 178 / 79, the README said "Stage 0 — Foundation Skeleton … engine stubs" for a
> product that has been rendering true-scale atlases end to end for months, and
> `progress.json` named a commit 145 behind `master`. A reader had no way to
> tell which was current. Update all four together, or update none.

**Phase A (headless engine), Phase B (persistence), Stage 3 (tile proxy), Phase C (first usable web UI), and Stages 6 / 6B / 6C (landmarks, USNG grid, route atlas) are all complete.** The product runs end-to-end in a browser; **every Phase-C-and-earlier stage plus the land-nav (6B), route-atlas (6C), and landmark (6) stages are built and merged.** Built and verified:

- ✅ **Stage 0** — monorepo skeleton, layered .NET 10 backend, Docker Compose, branded web shell.
- ✅ **Stage 1B** — scale + per-page true-scale projection + page-grid/location engine (`atlas-core`, TDD).
- ✅ **Stage 1C** — headless USGS topo map-panel renderer (`map-sources`; ADR 0003).
- ✅ **Stage 1D** — headless tier-aware PDF composition (`pdf-client`, `@react-pdf/renderer`).
- ✅ **Stage 1E** — print-validation harness (`validateAtlas`, golden fixture, 1-inch calibration tick).
- ✅ **Stage 2A** — Postgres/PostGIS schema + EF Core `InitialSchema` migration + seeded scale presets.
- ✅ **Stage 2B** — Project + extent CRUD API (Testcontainers PostGIS integration tests).
- ✅ **Stage 2C** — important-locations API + stable L-series labels (Point 4326).
- ✅ **Stage 2D** — tile-source registry (unique key → 409, by-key lookup, seeded `usgs-topo`).
- ✅ **Stage 2E** — generated-PDF records + retention + path-confined prune.
- ✅ **Stage 3** — tile proxy + per-device cache + **PMTiles reader** (`/api/tiles/{source}/{z}/{x}/{y}`, raster/PMTiles dispatch on the Stage 2D `Kind`, ETag/Cache-Control/attribution, `--tile-base-url` CLI). Hand-built after a factory `partial_success` (see `docs/decisions.md`).
- ✅ **Stage 4** — brand/visual system hardened: shadcn/ui primitives, shared `@journeybook/ui` tokens (forest/parchment/campfire + Saira Stencil / Source Sans 3 / Spline Mono), `pdf-client` furniture aligned to the same tokens.
- ✅ **Stage 5** — React web app: project list, MapLibre preview (wired to the tile proxy), scale + tier pickers (bound to `SCALE_PRESETS`/`MapTier`), bbox draw/enter, important-location drop/edit, **Generate + download**. Rendering goes through a dedicated **Node `render-worker`** (Fastify wrapping `renderAtlas`) that the C# API proxies to — geometry/render stays in TS (ADR 0004/0005).
- ✅ **Stage 6B — Level 3 (USNG grid)** — self-generated 1000 m USNG/MGRS grid overlay on tier-3 pages: `createUtmProjector` (atlas-core) + the shared `lngLatToPanelFraction` (map-sources), `buildUsngGrid` → `UsngGridOverlay`, an SVG overlay + USNG collar in `pdf-client`, wired through `renderAtlas`. Built by the **dark factory**, then driven to **CONVERGED** by `/forge-converge` (6 passes — caught a *linear* panel-mapping false positive that would mis-register the grid, and made `buildUsngGrid` self-degrade on bad coords), and verified live (tier-3 CLI + Docker). Georeferenced-correct against `mgrs`. **Level 4 (full MGRS + declination) is still deferred.**
- ✅ **Combined render (page per location)** — `renderAtlas` now composes the bbox grid **plus** a fixed-scale `L#` page per saved location (was single-mode: an extent dropped all locations). Verified live under Docker (extent-only → 2 pages; extent + 2 locations → 4). See [Planned Enhancements](#planned-enhancements--locations-extent--route-atlases-user-requested-post-phase-c).
- ✅ **All six map-generation enhancements** — per-location zoom, page-per-location combined render, CSV import, box→location, locations→bbox, and the **route atlas** (`buildRouteAtlas` → `R#` corridor pages along an ordered-stops polyline). See [Planned Enhancements](#planned-enhancements--locations-extent--route-atlases-user-requested-post-phase-c).
- ✅ **Stage 6C — Route Atlas** — a `route` render mode: ordered stops → `L#` location pages + `R#` corridor pages tiled along the straight-line polyline, de-duplicated, route polyline + stop markers drawn, under the page cap. Built via the full forge chain; reachable via `render-cli --route` and a web **Generate Route Atlas** toggle.
- ✅ **Stage 6 — Landmarks** — OSM Overpass import → PostGIS `Landmark` table → per-page distributed selection + greedy label collision avoidance (atlas-core) → markers + legend distinct from L# locations, with an **Include Landmarks** toggle. Built via the full forge chain. (The "simple routes" half of Stage 6 is Stage 6C.)
- ✅ **Road-trip atlas polish (2026-06-25/26)** — address/geocode search (Nominatim → drop a location); a locations **table of contents** + a web toggle; **page numbers** on every page; **road-trip services** as landmarks (fuel/food/lodging/rest areas) + an Overpass `User-Agent` fix (live import was silently 406→0); a whole-atlas **overview/index** front-matter page (page footprints + route + stops over a small-scale basemap); **custom per-location map pins** (shape + color editor, shared web-map ↔ PDF shape set); and an **alphanumeric reference-grid border** + foot-of-page **notes area** (saved notes + ruled lines) on each map page. See `docs/decisions.md`.
- ✅ **Headless "many special locations" workflow (2026-09-04)** — `render-cli` gained `--locations <file.csv|json>` (the web importer's CSV + `pin`/`color`/`zoom` columns, or a web project-backup JSON), `--cover [pad]` (grid over the box enclosing every stop via the shared `enclosingBBox`, also used by the web "Enclose N Locations"), `--zoom-levels a,b,c` (per-location zoom ladder → `L1a`/`L1b`/…), a shared `assembleContract` so `grid`/`validate`/`render` agree, plus `--title`/`--no-*` toggles; location pages print their name + scale and the TOC shows ladder scales. Follow-ups are tracked in [Stage 9B](#stage-9b-improvements-backlog--as-time-allows).

**Phase C** was built by the **dark factory** (SS-01–06), then driven to **CONVERGED** by `/forge-converge` (3 passes — caught missing tests, a C#→worker wire-contract mismatch, and web↔API contract drift), **hardened** (10 adversarial passes — input validation, error mapping, cancellation safety, SSRF/page-count caps, map-crash guards, observability), had its **Docker images repaired** (all three were broken — the factory only ran `compose config`, never `docker build`), and was **verified end-to-end**: full `create → extent → render → download` round-trip under `docker compose up` (4 healthy containers) + a passing Playwright UI smoke test. See `docs/decisions.md` (Phase C entries + ADR 0004/0005).

The headless pipeline still runs with **zero UI** (`journeybook render … --out atlas.pdf`); the same `renderAtlas` now also backs the web app via the render-worker.

**Test tally (2026-09-09):** atlas-core **75** · map-sources **53** · pdf-client **38** · render-cli **44** · render-worker 6 · web 7 — **223 TS** — plus **79 .NET** unit/policy tests. All green. The .NET `Api` integration suites (Testcontainers + PostGIS) are **not** in that 79: they need a live Docker daemon and run only in CI's `dotnet-integration` job.

> The previous tally read "TS **101** · backend **86**" and was three months and
> several stages old. Counts drift the moment they are written down; the number
> that matters is that CI runs `pnpm -r test` and both `dotnet test` jobs on
> every push, which no hand-maintained tally can substitute for.

**Next (decided): Stages 6, 6B, 6C and all six map-generation options are built and live** (tier work stays parked; Level 4 deferred). Remaining toward MVP: **Stage 7** (PMTiles offline packages + optional self-hosted tile server) → **Stage 9** (MVP polish: geocode search, project rename/duplicate, error UX). Stage 8 (QuestPDF) stays conditional; Stages 10–11 are post-MVP.

## Planned Enhancements — Locations, Extent & Route Atlases (user-requested, post-Phase-C)

Concrete features requested after the first usable UI shipped. They build on the existing seams (Stage 2C locations API, the extent-driven page grid, the location-page render mode) and mostly slot into Stages 5/6/9 — captured here so they aren't lost.

- ✅ **Box → location.** *(DONE 2026-06-25.)* The pending-box confirm bar has a **"Save Centre as Location"** button that creates an important location at the drawn/previewed box's centre (auto-named `Area N`) instead of setting the project extent — reusing the existing preview/confirm flow + Stage 2C locations API. Verified live (Playwright): a previewed box → L3 "Area 3" at the exact centre.
- ✅ **Locations → bounding box (trip-covering atlas).** *(DONE 2026-06-25.)* An **"Enclose N Locations"** button computes the bbox enclosing *all* saved locations (padded 5% / min 0.02° so points aren't on the edge and a single point still yields a usable box) and stages it as a **pending box for review** (so the page-count guard + confirm flow apply) before it becomes the project extent via `PUT /extent`. Verified live: enclosing 2 locations → a padded box → confirm → persisted extent.
- ✅ **Locations → route atlas (page per stop along the route).** *(DONE 2026-06-25, via the full forge chain — brainstorm → spec → red-team → dark-factory build.)* With locations in L-series order, a **route** render mode produces one atlas = a fixed-scale **location page per stop** (`L#`) **plus corridor pages** (`R#`) tiled along the straight-line polyline between consecutive stops, near-coincident pages de-duplicated, the route polyline + stop markers drawn on corridor pages — all under `MAX_ATLAS_PAGES` (a long route fails fast with a clear over-limit error). Geometry is a new pure `buildRouteAtlas` in `atlas-core` (ADR 0004); the path source is behind a seam so real road routing can drop in later (OSRM/Valhalla deferred). Reachable headlessly via `render-cli` (`--route`, repeatable `--location`) and a **"Generate Route Atlas"** toggle in the web app. Verified: atlas-core route tests (corridor tiling + dedup), render-cli route test (L#+R# + page cap), .NET route-flag forwarding, headless CLI (2 stops → L1,L2,R1–R7), and a live Docker round-trip (3 stops: route off → 3 pages, route on → 9). The dark-factory run finished `partial_success` (rate-limit-throttled gap-sweep + an uncommitted SS-02 residue); recovered + the corridor-page cap perf-fixed by hand. See `docs/decisions.md`.
- ✅ **CSV import for locations (+ a sample CSV).** *(DONE 2026-06-25, full vertical slice.)* `POST /api/projects/{id}/locations/import` takes CSV text, parses it server-side (`LocationCsv` — header-by-name; columns `name,lng,lat[,notes][,scale]`, case-insensitive, quoted-comma-safe), validates every row + per-location scale **all-or-nothing**, bulk-creates continuing the L-series, and returns the created locations. The web location panel has an **Import CSV** upload; a committed sample at `data/fixtures/sample-locations.csv` (5 stops, mixed per-location zoom). Verified live: importing the sample → 5 locations → a **5-page tier-2 atlas** with mixed per-location scale. Pairs with per-location zoom (the `scale` column sets each location's zoom). See `docs/decisions.md`.
- ✅ **Render a location page per saved location (combined atlas).** *(Bug → feature — DONE 2026-06-25.)* `renderAtlas` now composes the bbox grid **plus** a fixed-scale `L#` page for *each* saved location into one `AtlasContract` (grid `A1/B2…` + location `L1/L2…` ids, never colliding); `HttpRenderWorkerClient.ToWirePayload` forwards *all* locations (was bbox-or-first-only); `MAX_ATLAS_PAGES` enforced over the combined count; basemap panels + tier-3 USNG grids cover the location pages too. Verified live under Docker (extent-only → 2 pages; extent + 2 locations → 4). See `docs/decisions.md`.
- ✅ **Per-location zoom/scale level (zoom in for small areas).** *(User-prioritized — DONE 2026-06-25, full vertical slice.)* Each saved location can carry its **own** scale preset overriding the project scale, so a small town / country house renders much more zoomed-in (1:24,000 or finer) while a regional stop stays coarse. `AtlasPage` gained an optional per-page `scale` (falls back to `contract.scale`; `AtlasContract` stays single-scale); `buildLocationPage` stamps it; the `pdf-client` scale bar and `validateAtlas` read `page.scale ?? contract.scale` (truthful scale bar in a mixed atlas). Wired end-to-end: `RenderLocation.scalePresetId` → `ImportantLocation.ScalePresetId` (nullable, migration `AddLocationScalePreset`, validated vs seeded presets → 400) → render wire → a per-location scale picker in the web location editor. Verified live under Docker: a 1:100,000 project with one inheriting location + one at 1:24,000 → a 2-page atlas whose footprints differ ~17×. See `docs/decisions.md`.

## Locked Decisions

These were resolved during roadmap refinement and are now treated as fixed constraints. Revisit only with explicit cause.

- **Build order: risk-first, headless-first.** Stage 1 is a no-UI engine that renders a real, measured Letter PDF. Visual theming/hero page comes *after* the engine is proven (Stage 4).
- **Users: single-user, no auth for MVP.** One shared workspace on the home server; projects are global. Lightweight profiles and remote-access auth are deferred to post-MVP (Stage 9).
- **Projection: per-page local projection.** Each page reprojects to a local CRS (UTM zone or a page-centered transverse-Mercator) so the printed scale bar is *true*, avoiding Web Mercator latitude distortion. Web Mercator is preview-only.
- **Input: bounding box + saved important locations first.** Address/geocode search (Nominatim or equivalent) is *planned for* — its data model and API surface are stubbed in early — but not wired to a UI until later.
- **Standard scale presets (first-class feature).** The user picks a named map scale (e.g. 7.5-minute / 1:24,000). Every saved-location page renders at that fixed scale, so all location pages cover the *same ground area*. See [Standard Scale Presets](#standard-scale-presets-feature).
- **Map tiers: road-atlas-first learning curve.** Pages carry a tier (Level 1 road-atlas → Level 4 full MGRS); the MVP default is Level 1 (Level 2 a fast-follow), higher tiers are opt-in templates. See [Map Tiers (Learning Curve)](#map-tiers-learning-curve-feature) and [[Land Nav Learning Curve Recommendation]].
- **PDF engine: React PDF, headless-capable.** `@react-pdf/renderer` runs in Node, so the same atlas page components render headlessly in Stage 1 and client-side in the browser later — no layout drift. QuestPDF remains the documented fallback if headless map-panel rendering proves unreliable.

## Standard Scale Presets (feature)

A core navigation-credibility feature. Instead of "fit this bbox onto N pages," the user can choose a **fixed map scale**, and the engine derives a consistent ground footprint for every page.

- Named presets map a scale ratio to a fixed ground footprint on a Letter page:
  - **7.5-minute / 1:24,000** (USGS quad standard) — ~3.0 mi × ~4.0 mi per Letter page at 0.5" margins.
  - **1:25,000**, **15-minute / 1:62,500**, **1:50,000**, **1:100,000**, plus a **custom ratio**.
- Because a Letter printable area is fixed, choosing the scale *determines* the ground area covered. Two different saved locations at 1:24,000 therefore pull in the same amount of surrounding terrain — directly comparable, teachable, and bindable in one book.
- Two extent modes share the same scale engine:
  - **Scale-driven (location pages):** center on a saved location → fixed-scale page → fixed ground footprint.
  - **Extent-driven (atlas grid):** a bbox is split into a grid of pages, all at one chosen scale (no per-page zoom variance).
- The scale also drives the scale bar, the grid-locator inset ratio, and disk/size estimates for tile fetches.

## Map Tiers (Learning Curve) (feature)

A core product-shaping concept that sits alongside Standard Scale Presets. A page (or whole book) has a **tier/level** that selects which navigation page furniture is drawn, so the same engine produces a friendly road-atlas page or a full military-grade land-nav page from one contract. The design rule is **one new concept per level** so a child is never handed "a different language" all at once. See [[Progressive Map Skills Curriculum]] and [[Orienteering Course Levels As Scaffold]].

- **Level 1 — Road-Atlas Grid (ages ~5–8).** Friendly page-relative alphanumeric grid (A1/B2), place-name index, landmarks, route line, continuation arrows. Answers "find our spot" and "how much longer." See [[Road Atlas Conventions]].
- **Level 2 — Scale Bar + Compass (ages ~7–10).** Adds the measured scale bar and a compass rose / cardinal directions ("which way, how far"). Nearly free — the engine already produces a true measured scale bar (Stage 1D/1E).
- **Level 3 — UTM/USNG Grid (ages ~9–12).** Adds a real georeferenced 1000 m metric grid (labeled **USNG** — the civilian, kid-friendly name for MGRS) plus contours for hiking pages.
- **Level 4 — Full MGRS + Azimuth/Declination (teen).** Full MGRS labeling, grid/magnetic azimuths, declination diagram and conversion, distance-azimuth worksheets — per [[TC 3-25.26 Part 1 Map Reading and Land Navigation]].

The decision is **road-atlas-first**: it is not road-atlas *vs* land-nav — the road atlas *is* the first rung of the land-nav ladder. **The MVP default is Level 1 (with the nearly-free Level 2 as a fast-follow); Levels 3–4 ship as opt-in advanced templates** gated behind a toggle, targeted at older kids and the hiking use case. Each level is **additive page furniture on the same engine** (a Level 4 page is a Level 1 page with more furniture turned on), so the tier rides the existing page-furniture contract (Stage 1D) and round-trips in project metadata (Stage 2A) exactly like the scale preset. One family book can hold mixed-level pages so siblings of different ages share the same atlas. Full rationale in [[Land Nav Learning Curve Recommendation]].

## Tile Sources & Self-Hosting (feature)

A capability that sits alongside Standard Scale Presets and Map Tiers: **where a page's basemap comes from is itself a first-class, swappable choice.** The architecture is already set up for this — the **Stage 2D `TileSource` registry is the seam**. Each registry row already carries provider, source URL, max zoom, attribution, and cache policy, so pointing the renderer at a tile server *you own* — or a **[[PMTiles]]** archive — instead of USGS is *just another registry row*. No architecture change is required, which makes self-hosting cheap to add and a natural fit for the Stage 3 tile-proxy + disk-cache (which is effectively a mini self-host already).

Why it matters for JourneyBook specifically:

- **Removes the tile-policy / rate-limit risk (a documented top risk).** Stage 1C currently fetches USGS public-domain tiles directly, per page — a 36-page atlas is hundreds of requests, and *any* third-party basemap carries rate limits and ToS constraints on bulk PDF generation. A tile server (or a PMTiles archive) you own has **no rate limit and no ToS worry for bulk rendering**, directly mitigating the vault's OSM-tile-policy / rate-limit risk. See [[Self-Hosted Tile Servers]].
- **Offline / hiking (Stage 7 + Android, Stage 11).** There is no signal on the trail. A bundled **PMTiles** archive (or a self-hosted server on a home network) is how a region's tiles go offline. **PMTiles ≈ "self-hosting in a single file"** — one archive served by HTTP range requests, with *no running server* — and it is MapLibre-native. See [[PMTiles]].
- **International coverage.** USGS is US-only; a self-hosted OSM-derived server or a Protomaps PMTiles archive covers the whole planet.

**The mixed model is the design.** This is not USGS *vs* self-host — it is both, chosen per tier:

- **USGS topo for the land-nav tiers (Level 3–4).** USGS is genuinely *topographic* (contours, terrain, relief) — that is the thing that makes a page useful for land navigation, and most self-hosted/OSM basemaps are road/street style, not topo.
- **PMTiles / self-host for the road-atlas tiers (Level 1–2), offline, and international.** A planet-wide road/street basemap with no rate limit is exactly what the friendly low tiers, offline packages, and non-US trips want.

Kinds of self-hosting, in rough order of ops cost:

- **PMTiles / Protomaps** — best fit, lowest ops, no running server. The natural home is `packages/map-sources`. **The cheapest high-value first step** (offline + planet-wide + no service to run). Either a prebuilt **Protomaps** basemap or a **self-generated [[Planetiler]] PMTiles** archive.
- **Full tile servers** — TileServer-GL / Martin / pg_tileserv, run in the existing Docker Compose. More power (live styling, vector tiles, custom data), more ops (one more service to run and maintain).
- **[[Planetiler]]** to *generate your own* PMTiles from OSM data — feeds the offline/international packages without depending on a hosted provider.

Trade-offs to keep honest: licensing still applies — OSM-derived tiles require "© OpenStreetMap contributors" (ODbL), which the registry's attribution field already models. A *running* server is one more service to operate; **PMTiles avoids that**, which is why it is the recommended first step. A running server is the better fit for power users.

**Recommendation:** make **PMTiles support part of the MVP roadmap** (the cheapest path to offline + planet-wide + no running server), and keep **full self-hosted tile-server hosting as a later "Power User / Home Server" advanced feature** built on the *same* `TileSource` registry. (Audience note: many eventual users are homelabbers — Proxmox/Docker/NAS/Starlink — who would value a bring-your-own-server option.) See [[Self-Hosted Tile Servers]], [[PMTiles]], [[Planetiler]].

## Guiding Architecture

Use Postgres/PostGIS for projects, atlas geometry, routes, landmarks, generated PDF records, tile source metadata, and cache manifests. Do not store tile bytes in Postgres.

Use the server filesystem for short-lived render artifacts, generated PDFs, and optional temporary PMTiles extracts. Use the browser/device cache for preview tiles so users can move between devices without the server permanently storing large tile archives.

For MVP, the browser preview and PDF renderer should request tiles through the same server endpoint. That keeps rendering consistent while still allowing each device to cache its own tile responses. If client-side PDF output is not good enough, use QuestPDF as a server-side fallback behind the same atlas metadata model.

## Proposed Folder Structure

Use a monorepo-style layout so the web app, API, shared atlas logic, render experiments, and future mobile app can evolve without splitting the product model.

```text
JourneyBook/
  apps/
    web/                         React + Vite + shadcn/ui + Tailwind app
    api/                         ASP.NET Core C# API service
    mobile-android/              Future Android app
  packages/
    atlas-core/                  Shared TypeScript atlas/page-grid/scale/projection logic
    map-sources/                 TypeScript PMTiles, tile source, attribution helpers
    pdf-client/                  React PDF/page components (Node-headless + browser)
    render-cli/                  Headless CLI that drives atlas-core + pdf-client (no UI)
    ui/                          Shared UI/theme components if needed
  dotnet/
    JourneyBook.Domain/          Optional C# domain project if API grows
    JourneyBook.Infrastructure/  Optional C# persistence/integration project
    JourneyBook.Tests/           Optional C# backend test project
  services/
    questpdf-renderer/           Optional server-side PDF fallback
    geo-worker/                  Optional GDAL/Rasterio/Shapely worker
  infra/
    docker/                      Dockerfiles and service images
    compose/                     Docker Compose files
    db/
      migrations/                Postgres/PostGIS migrations
      seeds/                     Seed data and local fixtures
  data/
    generated/                   Generated PDFs and render artifacts
    cache/                       Short-lived server cache
    map-packages/                Optional bounded PMTiles/MBTiles packages
    fixtures/                    Tiny committed test fixtures (sample bbox, golden PDFs)
  docs/
    decisions/                   Architecture and product decisions
    specs/                       Build specs and implementation plans
  vault/                         Research and planning notes
```

Do not commit heavy generated data, tile packages, or PDFs unless they are tiny fixtures. Keep `data/` mounted as Docker volumes in deployed environments. For MVP, keep the backend in `apps/api/` as one ASP.NET Core project unless real boundaries emerge; split into `dotnet/` projects only when useful.

## Build Ordering Principles

1. **Prove the riskiest thing first.** Print scale truth, projection, PDF fidelity, and attribution survival are the documented top risks. Stage 1 renders a measured PDF before anything else.
2. **Headless before UI.** The engine (library + CLI + API) is buildable and testable with no front-end. Theming and the hero page come only after the engine is validated. This is the boundary an autonomous builder can complete unattended.
3. **One contract, many renderers.** A single page-grid + page-furniture JSON contract feeds the headless renderer now, the browser preview later, QuestPDF if needed, and Android eventually.
4. **Each sub-stage has a measurable "Done when."** No sub-stage is complete without an automated check or a physical print measurement.
5. **Plan for the deferred.** Address search, routes, offline packages, and accounts are stubbed at the data/contract layer early even when their UI is deferred, so adding them later is wiring, not redesign.

## As-Built Stack (Stage 0)

Concrete technology choices locked while scaffolding the skeleton. Recorded in `docs/decisions/0001-foundation-stack.md`.

| Concern            | Choice                                                                 |
| ------------------ | ---------------------------------------------------------------------- |
| Monorepo           | pnpm workspaces + TypeScript project references (`tsc -b`)             |
| Backend            | ASP.NET Core **.NET 10**, **Clean Architecture** (Domain ← Application ← Infrastructure ← Api) |
| Data access        | **EF Core 10 + Npgsql + NetTopologySuite** (PostGIS) in Infrastructure |
| Database           | Postgres + PostGIS (`postgis/postgis:16-3.4`)                          |
| Frontend           | React 19 + Vite + **Tailwind v4** (CSS-first `@theme`), shadcn at St.4 |
| Headless PDF       | `@react-pdf/renderer` in Node (planned 1D); QuestPDF fallback (St.8)   |
| Orchestration      | Docker Compose (`db`, `api`, `web`); nginx proxies `/api` + `/health`  |
| Ports (dev)        | web 5173 / api 5180 / db 5433 (host); web container 8080→80            |

## Stage 0: Foundation Skeleton (built)

Goal: a runnable, buildable monorepo skeleton that every later stage extends — no product features yet. Completed during roadmap refinement; this is the floor Stage 1 builds on.

Delivered:
- Monorepo workspace: `packages/atlas-core`, `map-sources`, `pdf-client`, `render-cli`, `ui` — all building via `tsc -b` with project references; shared `tsconfig.base.json` (strict).
- `atlas-core` seeded with the real foundation types: Letter page constants, **standard scale presets** (1:24,000 … 1:100,000), `BBox`/`LngLat`/`AtlasPage`/`AtlasContract` (the one render contract).
- `render-cli`: a working **no-UI** executable (`journeybook --help`/`--version`) that lists scale presets and stubs `render`/`validate` for Stages 1B–1E. Proves the headless toolchain wires together.
- **Layered backend (Clean Architecture)** under `dotnet/` + `apps/api`:
  - `JourneyBook.Domain` — entities/value objects; `Common/EntityBase` (Guid id). No dependencies.
  - `JourneyBook.Application` — use-case/service seam; `AddApplication()` composition root. → Domain.
  - `JourneyBook.Infrastructure` — `Persistence/JourneyBookDbContext` (PostGIS extension enabled, `ApplyConfigurationsFromAssembly`, no entities yet) + `AddInfrastructure(config)` registering EF Core/Npgsql/NetTopologySuite. → Application, Domain.
  - `JourneyBook.Api` — host; `GET /health` + `GET /health/db`, CORS; wires `AddApplication().AddInfrastructure(...)`. Keeps `EntityFrameworkCore.Design` for `dotnet ef` tooling. → Application, Infrastructure.
  - `JourneyBook.Tests` — xUnit; DI composition smoke test (green).
  - Whole solution (`JourneyBook.slnx`) builds clean; test passes.
- `apps/web`: React/Vite/Tailwind v4 shell that probes the API health endpoints; the branded hero/landing arrives in Stage 4.
- `infra/`: Dockerfiles for api + web, `docker-compose.yml` (db/api/web), nginx reverse proxy, `.env.example`. Compose config validates.
- `.gitignore`, `.dockerignore`, root README, ADR 0001.

Satisfies several Stage 1A items early (skeleton, Compose, health checks). Stage 1A now reduces to confirming a first EF Core migration applies and the api↔db readiness path is green end-to-end.

## Implementation Patterns (established)

Conventions later stages should follow so new code stays consistent with what's built:

- **TS engine is the one source of truth for geometry** (ADR 0004) — projection, page-grid/location derivation, scale, and validation live in `packages/atlas-core`. Never reimplement this math in C#.
- **Shared contract**: `AtlasContract` (`scale`, `margins`, `pages[]` with `id`/`bbox`/`orientation`/`tier`/`neighbors`) flows engine → renderer/validator. Extend this type; don't fork it.
- **Backend feature pattern** (from Stage 2B): DTOs + `I<X>Service` in Application → `<X>Service` (uses `JourneyBookDbContext`) in Infrastructure, registered in `AddInfrastructure` → minimal-API endpoints in `apps/api/Endpoints/<X>Endpoints.cs` → integration test via `PostgisApiFactory` (Testcontainers + `WebApplicationFactory`, real PostGIS). Build geometry with `NtsGeometryServices.Instance.CreateGeometryFactory(4326)`.
- **TS package TDD**: vitest; `*.test.ts` excluded from `tsc` build; engine modules import from the leaf `./model.js`, not the barrel `./index.js` (avoids the init cycle).
- **Tiers**: `MapTier` (1–4) on every page; furniture is additive per level; default Level 1.
- **Headless entry is `render-cli`** (`grid`/`render`/`validate`) — keep new no-UI capabilities reachable there before any UI exists.

---

# Phase A — Headless Engine (no UI, Dark-Factory buildable)

## Stage 1: Atlas Engine and Print-Fidelity Spike

Goal: from a hardcoded/config bbox **or** a saved location + chosen scale, produce a validated multi-page Letter PDF with a *true* scale bar — entirely headless, driven by a CLI and/or API, with no front-end UI. This is both the core domain engine and the print-validation harness the vault calls for.

This stage de-risks projection, scale truth, PDF fidelity, DPI, and attribution survival before any visual design exists.

### Stage 1A: Skeleton and infrastructure (no front-end)
Folders touched: `infra/docker/`, `infra/compose/`, `infra/db/migrations/`, `apps/api/`, `packages/atlas-core/`, `packages/render-cli/`, `data/generated/`, `data/cache/`, `data/fixtures/`.

Build:
- Monorepo workspace + TypeScript build for `atlas-core`, `map-sources`, `pdf-client`, `render-cli`.
- Docker Compose with **api** and **postgres+postgis** services only (no web service yet). Health checks for api and db.
- ASP.NET Core API skeleton with a health endpoint and a single `POST /api/render` stub.
- First migration applies cleanly; PostGIS extension enabled.

Done when:
- `docker compose up` brings api + db healthy with one command.
- The API can connect to Postgres/PostGIS and apply a migration.
- `render-cli --help` runs.

### Stage 1B: Page geometry, scale, and projection (pure functions) — ✅ built (2026-06-24)

Delivered in `packages/atlas-core` (TDD, 17 vitest tests): `scale.ts` (metersPerInch, scaleBarGroundMeters), `page.ts` (printableAreaInches with orientation + gutter, groundFootprintMeters, `LETTER_PORTRAIT`), `projection.ts` (page-centred transverse Mercator via proj4 — **true scale at the page**; verified latitude-independent: 1000 plane m ≈ 1000 ground m at 25° and 60°; ECEF geodesic distance; `utmZoneForLongitude` kept for future MGRS/USNG), `grid.ts` (`buildPageGrid` extent-driven + `buildLocationPage` scale-driven, page IDs A1/B2…, N/S/E/W neighbors, overlap). Barrel via leaf `model.ts` (no init cycle). Demonstrated headless: `journeybook grid --bbox W,S,E,N --scale <preset> [--overlap]` and `grid --location LNG,LAT --scale <preset>` emit the AtlasContract JSON with zero UI.

Spec:

Folders touched: `packages/atlas-core/`.

Build:
- Letter page model: 8.5 × 11, portrait default, configurable safe margins and optional binder gutter; printable viewport in inches and PDF points (612 × 792).
- **Standard scale presets**: 1:24,000 (7.5-min), 1:25,000, 1:62,500 (15-min), 1:50,000, 1:100,000, custom ratio; scale → ground-footprint math.
- **Per-page local projection**: choose UTM zone or page-centered transverse Mercator per page; reproject extent; compute true ground-distance-per-inch at page center and edges.
- Extent → page-grid splitting at a fixed scale (extent-driven mode) and center+scale → single page (scale-driven/location mode).
- Page IDs (A1, B2…), neighbor references (N/S/E/W), optional 5–10% overlap with a defined overlap marker convention.
- Shared page-grid + page-furniture JSON contract (the one contract all renderers consume).
- Unit tests for scale truth: a known ground segment maps to the expected inches at each preset, across multiple latitudes.

Done when:
- Given a bbox + scale, the grid is stable and adjacent pages align.
- Scale-bar length in inches is correct to a defined tolerance at low and high latitude (unit-verified).
- A location + scale yields a deterministic, repeatable ground footprint.

### Stage 1C: Headless map-panel rendering — ✅ built (2026-06-24)

Decision (ADR 0003): render panels from **public-domain USGS National Map raster tiles** (Web Mercator), composited + cropped to the page bbox with `sharp`, embedded in the PDF as a PNG — chosen over fragile maplibre-gl-native and a heavyweight headless-browser MapLibre. Within one small page Web Mercator is locally true-to-scale, so the (locally-projected) scale bar stays valid. Delivered in `packages/map-sources`: `tilemath.ts` (Web Mercator pixel/tile math, TDD, 6 tests) + `panel.ts` (`renderMapPanel(bbox, targetWidthPx, basemap=USGS_TOPO)`). Wired through the CLI (`render … --basemap`) and `pdf-client` (`<Image>` panel). **Verified end-to-end and visually**: a Lincoln, NE location page renders a real USGS topo panel inside a true-scale Letter PDF with page ID, scale bar, compass, and attribution — zero UI. Failure modes (network at render time, US-only coverage, raster vs. vector, caching for big atlases) documented in ADR 0003. The self-generated USNG/MGRS grid (Stage 6B) layers on top of this panel.

Spec:

Folders touched: `packages/map-sources/`, `packages/render-cli/`.

Build:
- Server/Node-side reader for a remote or local PMTiles/vector-tile source.
- Render one page's map panel, in the page's local projection, to a 300 DPI-target raster and/or vector layer.
- **Spike the highest-risk unknown:** headless map-panel rendering path. Evaluate maplibre-gl-native / headless raster vs. a static vector-to-raster path. Record findings in `docs/decisions/`.
- Attribution string resolved from the tile source metadata and carried into the render contract.

Done when:
- A single page's map panel renders headlessly at the target DPI in the correct projection.
- The chosen headless render path is documented with its failure modes; QuestPDF fallback trigger is defined.

### Stage 1D: Headless PDF composition with page furniture — ✅ built (2026-11-22; crop marks and locator inset are opt-in)

> **2026-11-22: the last two items are built, both off by default. Decided by agent (owner may
> revisit):** each was held back as "a layout decision, because it takes paper from the map
> box". Neither does now. **Crop marks** are two 8 pt ticks per map-box corner, on the box's
> edge lines and 2 pt outside it, in the space the CONTINUE furniture already reserves, so the
> box and its printed scale are identical with them on. **The grid-locator inset** is the
> whole atlas in miniature (one rectangle per page, this one filled, at most 72 pt, north up,
> longitude shrunk by cos lat) drawn *over* the map's lower-right corner rather than beside
> it, so the map box is unchanged and the cost is about a square inch of covered map, which
> is why it is opt-in. A one-page atlas gets no inset. Reachable everywhere: `render
> --crop-marks --locator-inset`, the worker's `cropMarks`/`locatorInset`, `RenderProjectRequest`
> (`CropMarks`, `LocatorInset`, sent on the wire only when on), and two editor checkboxes
> ("Crop Marks", "Page Locator"). Measured off the PDF (`crop-marks-locator.test.ts`): all
> eight ticks where they belong and none inside the map, a rectangle per page in the inset,
> and the map box equal with each on and off. The ticks are thin filled bars, not an SVG: an
> SVG's viewport rectangle was larger than the map box and became the page's largest
> rectangle, which is how `mapBoxOf` (and with it every print-fidelity check) finds the map.

> **Audited 2026-11-16.** The first Done-when line is met and the second mostly: `render --bbox` and `render
> --location` emit multi-page Letter PDFs (`render.test.ts`, `dry-run.test.ts` count
> the pages off the file), and the credit line is printed on map pages
> (`pdf-client/src/attribution.test.ts`, which reads the PDF's text). That it sits
> inside the margin follows from the fixed furniture layout; ~~no test measures where
> it lands, so that half is unverified~~ *(2026-11-22: measured,
> `pdf-client/src/attribution-placement.test.ts`: every credit string's position read off
> the PDF lies inside the margins at default, landscape, wide-margin-plus-gutter and tier-1
> setups, short and wrapping credits alike; moving the credit 40 pt down fails all 8)*. Build items: title, page ID, measured
> scale bar, compass rose (tier ≥ 2), continuation labels, attribution footer, an
> overview page and the 1-inch calibration tick plus print check page are **done**.
> The landmark legend is drawn only when a page has landmarks, so a general "legend
> stub" is **partly done**. Crop marks and a grid-locator inset are **not started**
> (`AtlasDocument.tsx` draws neither); per the note below they are a layout decision
> because each takes paper from the map box. Stays 🟡 only for those two.

Delivered: `packages/pdf-client` renders an `AtlasContract` to a multi-page Letter PDF via `@react-pdf/renderer` in Node (`renderAtlasPdfToFile` / `renderAtlasPdfToBuffer`; reusable client-side later). Page furniture: title, page ID, neatline, **tier-aware** content — Level 1 shows the road-atlas locator + N/S/E/W continuation labels ("CONTINUE NORTH · A1"); Level 2+ adds a **true measured scale bar** (round-number `niceScaleBar`, unit-tested length) and a north-up compass rose; attribution footer inside the safe margin. The `tier` field (1–4) is now on the contract (`atlas-core` model, default Level 1). Wired into the CLI: `journeybook render --bbox … --scale … --out a.pdf [--tier N] [--basemap]` and `render --location …` — verified producing valid multi-page PDFs headlessly (36-page grid + 1-page location). With `--basemap` the panel now shows a **real USGS topo map** (Stage 1C). **Remaining for 1D-complete:** the ruler half is closed by the print check page (see Stage 1E, 2026-11-02). Crop marks and a grid-locator inset are still not drawn, and either one takes paper from the printed map box, so they are a layout decision rather than a task. The A-F × 1-8 reference grid is the locator every page has today.

Spec:

Folders touched: `packages/pdf-client/`, `packages/render-cli/`, `data/generated/`.

Build:
- React atlas page components rendered headlessly via `@react-pdf/renderer` in Node (reused client-side later).
- Page furniture: title, page ID, **measured scale bar**, compass rose (true north), grid-locator inset, continuation/neighbor labels, legend stub, attribution footer inside the safe margin.
- Overview page + detail pages composited into one multi-page Letter PDF.
- Fiducial/ruler marks and page-boundary ticks for physical measurement.

Done when:
- `render-cli --bbox … --scale 1:24000` and `render-cli --location … --scale 1:24000` each emit a multi-page Letter PDF.
- Every map page shows visible attribution inside the printable area.

### Stage 1E: Print-validation harness — ✅ built (2026-06-24)

Delivered: `validateAtlas(contract)` in `atlas-core` (TDD) emits a structured report — **scale-consistency** (each page's measured ground footprint vs. the scale-implied footprint, via ECEF geodesic, 0.5% tolerance), **neighbor-reciprocity** (every N/S/E/W reference resolves and points back), and has-pages; plus `effectiveDpi(panelPx, printableInches)`. CLI `journeybook validate --bbox|--location --scale` prints PASS/FAIL per check and exits 0/1 — verified flagging a tampered footprint and a dangling neighbor, and passing a real 36-page grid (worst error 0.21%). Committed golden fixture `data/fixtures/sample-atlas.json` (2×2) with a regression test. The PDF now draws a **1-inch calibration tick** ("print check") so a printed page reveals printer scaling. **This completes Phase A — the headless engine — entirely with zero UI.** (Remaining nicety: page-boundary crop fiducials beyond the 1-inch tick.)

> **Correction (2026-09-09).** This entry used to say `scale-consistency`
> "catches a false scale bar". It could not. That check puts
> `groundFootprintMeters(scale, spec)` on one side and the page bbox on the
> other — and the page bbox was built by `groundFootprintMeters(scale, spec)`,
> so it agreed with itself no matter how small the map was printed. Change
> `PAGE_FURNITURE_PT.edgeLabelColumn` from 54 to 154 and the atlas prints at a
> different scale while the report still says VALID. It caught the *tampered
> bbox* it was tested against, which is a different defect from a false scale
> bar, and the claim was repeated here, in the README and in the decision log.
>
> `validateAtlas` now also has **printed-scale-fidelity**, which takes the map
> box measured off the rendered PDF — the one input that does not come out of
> the contract — and asserts ground metres over printed inches equals the
> advertised scale. `journeybook validate` renders and measures before
> reporting; with `--no-print-check` the check is printed `[SKIP]`, never as a
> pass. **That** is what catches a false scale bar.

Spec:

Folders touched: `packages/render-cli/`, `data/fixtures/`.

Build:
- Automated checks emitted as a report: scale-bar measured length vs. known ground distance, effective DPI / pixel-density check, attribution-present check, page-boundary fiducial check, neighbor-reference correctness.
- A small committed golden fixture (sample bbox + expected report) under `data/fixtures/`.
- ✅ A one-page physical calibration target for ruler verification. *(2026-11-02: `journeybook calibration --out file.pdf`, rulers measured off the PDF in `calibration.test.ts`. Holding a real ruler to a printed copy is still the owner's to do, per "Done when" below.)*

Done when:
- The harness flags a deliberately wrong scale bar and passes a correct one.
- A printed page measured by ruler matches the stated scale within tolerance.
- The engine produces a validated atlas from CLI/API with **zero UI**.

---

# Phase B — Persistence and Services (still mostly headless)

## Stage 2: Project, Location, and Tile-Source Metadata

Goal: save and reload atlas projects, locations, and scale choices from any device — exercised through the API and integration tests, no UI required.

Folders touched: `apps/api/`, `packages/atlas-core/`, `infra/db/migrations/`, `infra/db/seeds/`, `docs/decisions/`.

### Stage 2A: Schema and migrations — ✅ built (2026-06-24)

Delivered: Domain entities (`Project`, `AtlasExtent`, `AtlasPageGrid`, `AtlasPage`, `ImportantLocation`, `TileSource`, `GeneratedPdf`, `ScalePreset`) with enums (`PageOrientation`, `LocationCategory`, `SourceConfidence`, `PdfStatus`) and owned value objects (`PageMargins`, `TileCachePolicy`); `IEntityTypeConfiguration<T>` maps in Infrastructure; `InitialSchema` migration. Verified against PostGIS: 8 app tables created, geometry columns `geometry(Polygon|Point, 4326)`, owned-type columns (`Margins_*`, `Cache_*`), `jsonb` snapshot column, 5 scale presets seeded. `Database:MigrateOnStartup` flag (on in Compose, off for local `dotnet run`) auto-applies on boot — verified creating the schema on a fresh DB. 10 backend tests green (entity mapping, geometry SRID, DI composition).

Schema spec:
- Use **EF Core code-first migrations** with Infrastructure as the migrations project and Api as the startup project: `dotnet ef migrations add <Name> -p dotnet/JourneyBook.Infrastructure -s apps/api`. The Stage 0 `JourneyBookDbContext` (in `Infrastructure/Persistence`) already enables the `postgis` extension and calls `ApplyConfigurationsFromAssembly`, so the first migration can introduce geometry columns immediately. Define entities in Domain, map them with `IEntityTypeConfiguration<T>` in Infrastructure. Geometry maps via NetTopologySuite (`Point`, `Polygon`) in SRID 4326.
- Project table (single-user, no owner column yet — but leave room).
- Atlas extent table using PostGIS geometry.
- Page-grid metadata: rows, columns, page IDs, orientation, margins, **scale preset**, overlap.
- Scale-preset reference data (seeded).
- Important-locations table: name, geometry, category, notes, source confidence.
- Tile-source metadata table: provider, source URL, version/date, attribution, max zoom, cache policy.
- Generated-PDF table: status, file path, created date, source-metadata snapshot.
- **Geocode-search planning:** add a nullable `geocoded_from`/provider field and reserve an address-search adapter interface, even though no geocoder is wired yet.

### Stage 2B: Project + extent API — ✅ built (2026-06-24)

Delivered: `IProjectService` (Application) + `ProjectService` (Infrastructure) + minimal-API endpoints `/api/projects` — create, list, get, update, delete, and `PUT /{id}/extent` (WGS84 bbox → PostGIS `Polygon`, SRID 4326, via NetTopologySuite). Creating a project also creates its `AtlasPageGrid` config (scale preset, orientation, margins, overlap); unknown scale preset → 400. Integration-tested with **Testcontainers PostGIS + WebApplicationFactory** (4 tests, full CRUD + extent geometry round-trip through real PostGIS, no mocks). Backend now 14 tests.

**Architectural seam (ADR 0004): the C# API owns persistence/metadata; it does NOT duplicate the TS `atlas-core` projection/grid engine.** So "derive and persist a page grid" is split — the API persists grid *config*; the actual page derivation (projection, page IDs, neighbors) stays in `atlas-core` and runs in the render pipeline. A later integration can persist derived pages back via the API.

### Stage 2C: Important-locations API + fixed-scale location pages — ✅ built (2026-06-24)

Delivered: `ILocationService`/`LocationService` + `/api/projects/{id}/locations` (nested) + `/api/locations/{id}`, with stable per-project **L-series** labels (`L1`, `L2`… via a `LocationNumber` column + unique `(ProjectId, LocationNumber)` index, never renumbered on delete) and `referenceLabel` ("see page L1"), `Point(4326)` geometry, enum validation → 400, unknown project → 404. 8 `PostgisApiFactory` integration tests. The `Label` feeds the engine's `buildLocationPage` id (cross-language contract). Spec below.

- CRUD for important locations — follow the **Stage 2B feature pattern** (`ILocationService` + `LocationService` + `/api/projects/{id}/locations` endpoints + `PostgisApiFactory` tests). The `ImportantLocation` entity already exists (Stage 2A) with `Point` geometry (4326), `LocationCategory`/`SourceConfidence` enums, notes, and the reserved `GeocodedFrom`/`GeocodeProvider` fields. Build the point via `NtsGeometryServices…CreateGeometryFactory(4326).CreatePoint(new Coordinate(lng, lat))`.
- Location-page generation **reuses the TS engine** `buildLocationPage(center, scale, page, id, tier)` (already built, `atlas-core`) — the API persists the location; the render pipeline derives the fixed-scale `L1` page. Add the `L1/L2…` reference-label scheme (the locator label "see page L1") to the page-furniture contract.

### Stage 2D: Tile-source registry — ✅ built (2026-06-24)

Delivered: `ITileSourceService`/`TileSourceService` + `/api/tile-sources` (global) + `/api/tile-sources/{id}` + `/api/tile-sources/by-key/{key}`; unique `key` (duplicate → **409**), owned `TileCachePolicy` round-trip, and a seeded `usgs-topo` row. 7 integration tests. **Wiring `renderMapPanel` to read this registry (instead of the hardcoded `USGS_TOPO`) is Stage 3** — see below. Spec:

- Register/select tile sources with attribution + cache policy. The `TileSource` entity already exists (Stage 2A) with the owned `TileCachePolicy`. Wire `renderMapPanel`'s `RasterBasemap` (currently the hardcoded `USGS_TOPO` in `map-sources/panel.ts`) to read provider/url/attribution from this registry; surface attribution via `composeAttribution`.
- **This registry is the self-hosting seam** (see [Tile Sources & Self-Hosting](#tile-sources--self-hosting-feature)). A self-hosted tile server or a [[PMTiles]] archive is **just another registry row** — provider/sourceUrl (e.g. `http://your-server:8080/{z}/{x}/{y}` or a `pmtiles://…` archive) / maxZoom / attribution / cache policy — so no schema or architecture change is needed to point the renderer at a server you own. Keep the row's `kind`/source-type open enough to distinguish `usgs-raster` / `xyz-server` / `pmtiles` so Stage 3 can dispatch the right reader. The ODbL "© OpenStreetMap contributors" string for OSM-derived sources rides the existing attribution field.

### Stage 2E: Generated-PDF records + retention — ✅ built (2026-06-24)

Delivered: `IGeneratedPdfService`/`GeneratedPdfService` + `/api/projects/{id}/generated-pdfs` + `/api/generated-pdfs/{id}` (+ `/status`) + `POST /api/generated-pdfs/prune`; lifecycle `Pending`→`Rendering`→`Completed`/`Failed`, `jsonb` `SourceMetadataSnapshot` (semantic round-trip), `ExpiresAt` from config (`GeneratedPdf:RetentionDays` default 30), and a **path-confined** best-effort prune (a `../`/escape `FilePath` is skipped, proven by a negative test added during convergence). 8 integration tests. Spec:

- Persist render outputs with a source-metadata snapshot and a retention/expiry policy field. The `GeneratedPdf` entity already exists (Stage 2A) with `PdfStatus`, `FilePath`, and a `jsonb` `SourceMetadataSnapshot`. A render endpoint (or the render worker) writes a `Pending`→`Completed`/`Failed` record around each `renderAtlasPdfToFile` call; artifacts land under `data/generated/`.

Done when:
- A project with a bbox and a chosen scale can be created, persisted, and reopened from another device via API.
- A saved location persists and generates a fixed-scale location page + reference label.
- The server derives and persists a page grid; all metadata round-trips through integration tests.

## Stage 3: Tile Proxy and Per-Device Cache (headless) — ✅ built (2026-06-25)

Goal: serve map tiles without permanently storing large archives, and let the headless renderer and (future) browser share one endpoint.

Folders touched: `apps/api/`, `packages/map-sources/`, `data/cache/`.

Context now that code exists: Stage 1C's `renderMapPanel` fetches USGS raster tiles **directly** per page (fine for the spike, but a 36-page atlas is hundreds of uncached fetches). Stage 3 centralizes fetching behind one endpoint + cache so the renderer and browser share it. Reuse `map-sources/tilemath.ts` (`tileRangeForBBox`, `zoomForBBox`) for the math; the registry from Stage 2D supplies source URLs/attribution.

This proxy + cache is **effectively a mini self-host** (see [Tile Sources & Self-Hosting](#tile-sources--self-hosting-feature)) and the natural place to add first-class self-hosted/PMTiles support: the `{source}` segment resolves through the Stage 2D registry, so a row pointing at a **bring-your-own tile server URL** or a **[[PMTiles]] archive** is served the same way as USGS.

Build:
- C# tile endpoint `/api/tiles/{source}/{z}/{x}/{y}` (raster today; `.mvt` when a vector/PMTiles source is added). `{source}` resolves to a Stage 2D registry row, dispatching by source kind: USGS raster XYZ, a **self-hosted XYZ/TMS server** (bring-your-own URL), or a PMTiles archive.
- **PMTiles reader** (range-request reader over a local or remote `.pmtiles` archive — "self-hosting in a single file," no running server). This is the cheapest path to offline + planet-wide tiles; back it by a Protomaps basemap or a self-generated [[Planetiler]] archive. See [[PMTiles]].
- Disk-backed tile cache under `data/cache/` keyed by source+z+x+y; `renderMapPanel` fetches through this endpoint instead of USGS directly. (A self-owned server/archive has no rate limit, so caching is purely a performance choice, not a ToS necessity.)
- Explicit HTTP cache headers for per-device browser caching; attribution surfaced through endpoint metadata (ODbL "© OpenStreetMap contributors" for OSM-derived sources).

Done when:
- The renderer fetches tiles through this endpoint instead of hitting USGS per page.
- Tile responses carry correct cache headers and attribution.
- A second request reuses cache where possible (verified via headers).

---

# Phase C — UI, Brand, and Product

## Stage 4: Brand and Visual System (hero/theming page) — ✅ built (2026-06-25)

Goal: define the visual language now that the engine is proven. This is the first UI work and the natural home for a themeable hero page.

> **2026-11-02:** the hero and the shadcn/ui components were unreachable from `App` and have been removed (`Hero.tsx`, `HealthChip.tsx`, `MapFurniture.tsx`, `components/ui/*`, `lib/utils.ts`, `components.json`, and the dependencies only they used). The Tailwind theme tokens remain and are what the app renders with.

Partly seeded already: the Stage 0 web shell shipped a **branded hero** (`apps/web/src/components/Hero.tsx`, `MapFurniture.tsx`) and a **Tailwind v4 `@theme`** brand token set (forest/moss/bark/parchment/cream/campfire + Saira Stencil / Source Sans 3 / Spline Mono fonts) in `apps/web/src/index.css`. Stage 4 hardens these into a reusable system and aligns the **PDF** furniture (`pdf-client`) to the same tokens. **shadcn/ui is not yet installed** — adding it is part of this stage.

Folders touched: `apps/web/`, `apps/web/src/styles/`, `packages/ui/`, `packages/pdf-client/`, `docs/decisions/`, `vault/`.

Build:
- shadcn/ui scaffold (the web service is already in Docker Compose; React/Vite/Tailwind v4 already set up).
- Color tokens: forest, moss, bark, parchment, cream, campfire/trail-marker accent, charcoal.
- Stencil display font (brand/page IDs/stamped moments); body/UI font; print/map label font.
- shadcn/ui + Tailwind theme tokens; first hero/landing screen.
- First printable atlas cover style and first map-page furniture style applied to the existing engine output.
- Design guardrails: outdoor/hiker, kid-friendly but not childish, land-nav credible but not military software.

Done when:
- A sample app screen and a sample atlas page share one visual system.
- The brand reads as rugged field-guide clarity with junior-explorer warmth.
- The printed page stays legible in grayscale and color.
- Brand direction documented in [[Branding Theme]].

## Stage 5: Web App — Preview, Projects, and Generate — ✅ built (2026-06-25)

Goal: wire the proven headless engine to an interactive UI.

Context now that code exists: the UI is largely **wiring existing pieces** — `/api/projects` CRUD + extent (Stage 2B) and locations (2C) already exist; the scale picker is driven by `SCALE_PRESETS` and the tier picker by `MapTier` (both from `atlas-core`); the PDF is produced by `pdf-client` (`renderAtlasPdf*`, reusable client-side in the browser). Mostly new is the MapLibre preview and binding forms to the API.

Folders touched: `apps/web/`, `apps/api/`, `packages/map-sources/`, `packages/atlas-core/`.

Build:
- MapLibre browser preview (Web Mercator preview, with the true-scale disclosure from the engine).
- Project list; create/open project; draw or enter a bbox — calling the existing `/api/projects` endpoints.
- **Scale-preset picker** bound to `SCALE_PRESETS`, plus a **tier picker** (`MapTier`), driving extent and location pages.
- Drop/save important locations on the map (Stage 2C endpoints).
- Generate + download/open the PDF via `pdf-client` (client-side) or a render endpoint; visual comparison of preview vs. exported PDF.
- Source attribution shown in the map UI.

Done when:
- A non-developer can create a project, pick a scale, preview, and export a validated atlas from the browser.
- Preview reuses per-device tile cache; a second device can open the same project.

## Stage 6: Landmarks and Simple Routes — ✅ built (2026-06-25)

Goal: make pages kid-friendly without drowning them in GIS detail.

**Both halves done.** The **simple-routes** half (route polyline + R# corridor pages + CONTINUE-direction continuation labels across pages) shipped with **Stage 6C (Route Atlas)**. The **landmarks** half was built via the full forge chain (brainstorm → spec → red-team → dark-factory):

- ✅ **Landmark import pipeline from OSM Overpass** — `IOverpassClient`/`OverpassClient` (typed HttpClient, configurable base URL, timeout, graceful-empty on failure); `LandmarkService.ImportAsync` queries Overpass for the project extent, maps a **curated tag set** → `LandmarkCategory`, drops unnamed clutter, scores, and persists. `POST /api/projects/{id}/landmarks/import`, `GET …/landmarks`, `DELETE /api/landmarks/{id}`.
- ✅ **Landmark ranking — durable/visible/useful/distributed** — a deterministic import score (category weight + has-name) culls clutter; per-page `selectPageLandmarks` (atlas-core, TS — ADR 0004) keeps a small **spatially-distributed** top-N (bucket-grid) so a page shows a few well-spread landmarks, with **greedy label collision avoidance**.
- ✅ **Landmark table in PostGIS** — new `Landmark` entity (Point 4326, category, score, `SourceTags` jsonb via a value converter), migration `AddLandmarks`; rendered in a per-page legend, **visually distinct** from the L# important-location markers.
- ✅ **Route overlay + continuation labels** — delivered by Stage 6C (route polyline + R# neighbor continuation).
- ✅ **Basic callout collision avoidance** — greedy non-overlapping label placement in atlas-core.

Wired end-to-end: render-forward (`RenderService` → worker → `selectPageLandmarks` → pdf-client furniture), a render-cli `--landmarks <file.json>` headless path, and a web **Import Landmarks** control + an **Include Landmarks** toggle (default on). Verified: atlas-core 50 (landmarks select/collision 10), render-cli 19, .NET 17 render/landmark tests (Overpass import via a **fake** client — no network), headless CLI landmark render, and a live Docker round-trip (insert landmarks → render-forward; toggle off → clean map). The dark-factory run finished `partial_success` (rate-limit-throttled gap-sweep + a deferred SS-01 migration commit); recovered by hand + two fixes: a **jsonb value converter** for `SourceTags` (Npgsql needs it without `EnableDynamicJson`) and making the **Include-Landmarks toggle functional** (was dead — API ignored the flag). See `docs/decisions.md`.

Done when (met):
- Each page can show a few useful landmarks, clearly distinct from saved important locations. ✅
- A route can be highlighted across multiple pages with continuation labels at boundaries. ✅ (Stage 6C)

## Stage 6B: Land-Nav Fidelity Pass (tiered templates) — 🟡 Level 3 built (2026-06-25); Level 4 deferred

Goal: implement the [Map Tiers (Learning Curve)](#map-tiers-learning-curve-feature) as concrete page-furniture templates, so the same engine yields a clean road-atlas page for a 5-year-old and a TC 3-25.26-credible land-nav page for a teen. See [[Progressive Map Skills Curriculum]] and [[Land Nav Learning Curve Recommendation]].

**Status:** Levels 1–2 (road-atlas grid + true scale bar/compass) shipped in Stage 1D; **Level 3 (self-generated USNG/MGRS grid) is built, converged, and merged** (see Current Status). **Level 4 (full MGRS + azimuth/declination diagram + G-M conversion + worksheets) is deferred** — parked behind the map-generation work, now done.

> **Level 4 audited 2026-11-16: not started.** No declination, G-M angle, azimuth or
> worksheet code exists (`git grep -i declination` finds only comments).
>
> **2026-11-22: declination built (unblocked by the owner).** `atlas-core/src/declination.ts`
> implements the World Magnetic Model 2025 from NOAA/NCEI's official coefficient file
> (`data/wmm/WMM2025.COF`, public domain; source URL, archive SHA-256 and dates in
> `data/wmm/SOURCE.md`). It reproduces all 100 of NOAA's published test values
> (`data/wmm/WMM2025_TestValues.txt`, from the same archive): D and I to 0.01°, X/Y/Z/H/F to
> 0.1 nT, dD/dt to 0.0001°/yr. It refuses dates outside 2025.0–2030.0 and the poles. Changing
> one coefficient by 1 nT fails the test.
>
> **2026-11-22: the tier-4 declination diagram is printed.** A tier-4 page's footer draws true,
> grid (its UTM zone) and magnetic north from one point, in their true order but not to scale
> (and says so), with "MN x° E · GN y° E (UTM z) of true N" and "G-M w° E · WMM2025 2026.5 ·
> MN moves 0.1° W/yr" beside it. Grid convergence is measured through proj4 and held to the
> transverse Mercator series within 0.00005° (`north.test.ts`). The figures are for the page
> centre on the render date (`declinationDate`, `--declination-date` for a reproducible
> render). Outside 2025.0–2030.0 the footer says "Declination not shown" instead of
> extrapolating. The tier picker offers Tier 4 again, described as exactly that.
> **2026-11-22: full MGRS labelling built.** On tier 4 the grid's first easting and northing
> lines carry full UTM values ("699000mE", "4520000mN"), every 100 km square on the page is
> named inside its own part of the map ("14T PL", "14T QL"), and the collar lists them all ·
> MGRS. The `mgrs` library it uses is held to an independent implementation of the standard
> square lettering and to the repo's proj4 UTM (to 1 m) at 16 points worldwide
> (`map-sources/src/mgrs-labels.test.ts`). *(2026-11-22: southern hemisphere too, 80°S to
> 84°N: the grid uses the southern false northing south of the equator, so a Sydney page gets
> its lines, "56H" squares and full northings like 6245000mN, and the library is held to the
> standard there as well. Beyond UTM's limits MGRS uses the polar UPS grid, still not drawn.)*
> *(2026-11-22, later: the polar UPS grid is drawn north of 84°N and south of 80°S, up to the
> 85.05° limit of Web Mercator map tiles: grid lines and numbers from EPSG:32661/32761 (held to
> Snyder's polar stereographic formulas to the millimetre), the UPS zone letter (Y/Z, A/B) in a
> "Z · UPS (polar grid)" collar, and UPS grid north in the declination diagram and worksheet.
> **The polar 100 km square letters are not drawn:** neither the `mgrs` library nor NGA's own
> `mgrs-js` converts polar points, so there is nothing to check them against.)*
> *(2026-11-22, last: a page that crosses a latitude where the rule changes (84°N/80°S, UTM to
> UPS; 56°/64°/72°N where the Norway and Svalbard exceptions begin or end, at longitudes where
> they apply) is split there into bands, each gridded by its own rule, with the line drawn and
> labelled. All grid lines are now clipped to the panel along the true grid line, not clamped
> end by end, which also fixes tilted UTM lines (zone 32 at 4°E, up to ~17 m) and lines that
> started inside the page where an edge meridian bulges between the corners. Every zone
> boundary is labelled with its two zone numbers on its own segment (2026-11-22), so one that
> lies only in the band below a rule line is no longer labelled at the top of the page.)*
> *(2026-11-22: a page that spans two UTM zones is drawn as a zone junction: each zone's grid
> only on its own side of the boundary meridian, numbered in its own zone (first eastings in
> full on both sides, northing labels on each zone's outer edge), both zones' 100 km squares
> named, and the boundary drawn heavier with "13 | 14 UTM ZONE". The declination diagram's grid
> north is still the centre's zone.)* *(2026-11-22, later: the Norway (32V) and Svalbard (31X,
> 33X, 35X, 37X) zone exceptions are applied everywhere a zone is chosen, so junctions fall at
> 3°E or 9/21/33°E there. A tier-4 junction page's caption gives each zone's grid north and G-M
> ("GN 2.0° E (13) / 2.0° W (14)"), and worksheet rows say which zone's grid to measure on
> when an atlas's legs start in different zones.)*
> **2026-11-22: azimuth worksheets built (opt-in). Decided by agent (owner may revisit):** off
> by default, since they add two pages. With `worksheet` (`--worksheet`, "Azimuth Worksheet"
> in the editor) and two or more locations, the atlas ends with a worksheet (short
> instructions in this project's own words, then one row per leg between consecutive stops
> with blanks for grid azimuth, magnetic azimuth and distance) and an answer key on its own
> page: grid azimuth from the start's UTM grid north and its back azimuth, magnetic = grid −
> G-M at the start on the declination date ("not available" outside WMM2025), and ground
> distance. Leg maths held to legs built in UTM metres (`atlas-core/src/worksheet.test.ts`).
> *(2026-11-22: each row also names the pages the leg crosses, in walking order ("pages L1,
> A2, L2"), on the worksheet and the key, so a reader knows which sheets to lay side by side.)*
> **2026-11-22: the three-norths teaching text is written (owner decision: use FM 3-25.26,
> 20 July 2001).** That edition's own cover reads "DISTRIBUTION RESTRICTION: Approved for public
> release; distribution is unlimited", confirmed on the archive.org copy
> (`archive.org/download/MManuals/Fm3-25.26MapReadingAndLandNavigation.pdf`, SHA-256
> `e86dadb5…16d9f1`). The worksheet page opens with a four-paragraph "Three norths" lesson in
> this project's own words (true, grid and magnetic north; reading the declination diagram and
> the G-M angle; grid, magnetic and back azimuths; the 100 km square code), each citing its
> paragraph: 6-2, 6-6, 6-3 to 6-5, 4-4. The longest run of words it shares with the manual is
> six ("between grid north and magnetic north"). The PDF is not committed.
> *(2026-11-22, later: legs to landmarks and hand-picked legs. `worksheetLandmarks` adds, for
> each location, legs to up to three of the nearest landmarks on its own page;
> `worksheetLegs: [{from, to}]` replaces the consecutive list with chosen legs whose ends are
> "L2" or a landmark's name, refused before rendering if they name nothing. CLI
> `--worksheet-landmarks`, `--worksheet-leg FROM:TO`; worker schema; `RenderProjectRequest`.
> In the editor, ticking Azimuth Worksheet shows "Legs To Nearby Landmarks" and a hand-picked
> legs list: pick a start and finish from your locations and the project's landmarks. The
> worksheet needs Tier 4, where the grid and the G-M angle it is measured with are printed. Hand-picked legs are now saved with the project (2026-11-22, migration
> `AddProjectWorksheetLegs`, a `jsonb` column defaulting to `[]`): kept by place
> (`loc:<id>`/`lm:<name>`), dropped when their location is deleted, remapped on duplicate, and
> carried by L-number in exports. The tier, the Azimuth Worksheet switch and landmark legs are
> saved too (migration `AddProjectRenderChoices`), and saved legs the worksheet leaves out are
> listed under the legs with the reason and a Delete button.)* **Teaching-text source blocker resolved 2026-11-22:** the owner chose
> FM 3-25.26 (2001), and the lesson is written in this project's own words with paragraph
> citations (see the update above and `docs/decisions.md`, "Three-norths teaching text").
> The restricted current TC edition was not used. Owner accuracy spot-check remains pending.
> `AtlasDocument.tsx` gates its extra furniture on `page.tier >= 3`, so tier 4 prints
> as tier 3. `atlas-core/src/model.ts` says so on `MapTier`. `TierPicker.tsx` offers
> only tiers 1–3, and the engine still accepts `--tier 4` (`render.ts` validates
> 1–4). The first decision-free piece would be a declination value per page. It needs
> a magnetic model (WMM coefficients and their 5-year epoch), and picking that
> dependency is the first call to make.

Folders touched: `packages/atlas-core/`, `packages/map-sources/`, `packages/pdf-client/`, `apps/web/`, `vault/source-docs/`, `docs/decisions/`.

Build:
- **Tier as a first-class field.** Add a `tier`/level (1–4) to the page-furniture contract (Stage 1D) and project metadata (Stage 2A) so it round-trips like the scale preset; default Level 1.
- **Level 1 (road-atlas) furniture:** friendly page-relative A1/B2 locator grid, place-name index, landmarks, route line, continuation arrows. See [[Road Atlas Conventions]].
- **Level 2 (scale + compass):** measured scale bar (already built, Stage 1D/1E) + compass rose / cardinal directions surfaced as their own teachable layer.
- **Level 3 (UTM/USNG grid):** **render our own grid overlay** — walk the page's local-projection eastings/northings and draw a 1000 m grid with edge labels; label it **USNG** (the kid-friendly civilian name; "the Army calls this MGRS"). This is the resolved outcome of the old "UTM/MGRS overlay spike": **generate the grid, don't source pre-made MGRS maps** (see USNG/MGRS grid rendering below and [[MGRS USNG Map Acquisition]]). Add contour/relief readability review for hiking pages.
- **Level 4 (full MGRS + azimuth/declination):** full MGRS labeling, three-norths explanation, declination diagram + G-M conversion, distance/azimuth worksheet concepts. The advanced template where TC 3-25.26 vocabulary (including the MGRS name) is the point.
- **Progressive marginal information:** the marginal-info review scales across tiers — key → legend → full TC 3-25.26 margins (page name, page ID, scale, source date, legend, attribution, adjoining pages) at Levels 1 → 4.

USNG/MGRS grid rendering: the grid lines are **self-generated**, not sourced. USNG/MGRS is pure math on WGS84, so for a page's extent we project the metric gridlines through the **per-page local projection already built in Stage 1B** (`utmZoneForLongitude` was retained there for exactly this) and draw lines + edge labels + the USNG collar box. This lives in `packages/map-sources/` and feeds the page-furniture contract in `packages/pdf-client/`; JS tooling (`mgrs`, `usng2`, `@ngageoint/mgrs-js`) fits the TS monorepo. See [[MGRS USNG Map Acquisition]].

Done when:
- A page renders correctly at each of Levels 1–4 from one contract, driven by the tier field.
- The Level 1 map stays clean for a young child; the Level 3/4 templates visibly respect TC 3-25.26 concepts.
- The self-generated USNG grid is georeferenced-correct against a known point (verified by converting a page coordinate with the `mgrs`/`usng2` library), with no pre-made MGRS map sourced.
- An experienced user can orient, measure, and teach from the advanced-tier pages.

## Stage 7: Tile Package Strategy and Render Reliability

Goal: avoid giant server storage while supporting reliable renders.

### Audit against the code — 2026-11-16

The Current Status block above is dated 2026-09-09 and is left as it is: its
status-date rule says to move it together with `README.md` and
`harness/progress.json` or not at all. This audit is the current word on Stage 7.
Branch `work/stage-7` (not pushed, so CI is unread).

| Stage 7 item | State | Proof |
|---|---|---|
| Cache-manifest model in Postgres | **Partly done (2026-11-16)**; *2026-11-21: package manifest is `GET /api/map-packages`, from the archives' headers, no table (decision 4)* | No table of its own. A finished render's `GeneratedPdf.SourceMetadataSnapshot` (jsonb) now carries `tileCache`: the registry row's key, kind, URL, source date and version, the attribution, the `[W,S,E,N]` bbox and zoom range the engine pulled, tile and panel counts, and the row's declared max-age. Written by `RenderJobRunner.TileCacheOf`; bbox and zooms come from the engine (`TileCoverage` in `render-cli/src/render.ts`). A table is only worth having once there are extracts to list; see below. |
| Server-side short-lived tile cache for render jobs | **Partly done** *(2026-11-21: an age limit exists, `TileCache:MaxAgeDays`, off by default; see decision 2)* | `TileCache` (`dotnet/.../Tiles/TileCache.cs`) is a disk cache under `data/cache` that the proxy reads and writes; compose routes the worker through it (`Tiles__ProxyBaseUrl`). It is not short-lived: nothing expires a tile by age, and the size prune is off (`TileCache:MaxSizeMb` = 0). |
| Optional `pmtiles extract` for a selected bbox | **Built as raster packaging (2026-11-16)** | Not `pmtiles extract` (that cuts a vector planet, ruled out by decision b). `journeybook package --bbox W,S,E,N --min-zoom a --max-zoom b --out f.pmtiles` fetches every tile through `loadTile` (the render's own path: `--tile-base-url` for the C# proxy's `TileCache`/fetchers, `--tile-cache-dir` for the shared disk cache) and writes raster PMTiles v3 (`writePmTiles`, `packages/map-sources/src/pmtiles.ts`). Strict: any failed tile or a mix of png/jpeg fails the package. CLI only; no endpoint, no UI. |
| PMTiles packaging, registered as a `TileSource` row | **Partly done** | *(2026-11-16: making a package is built, row above. Round-trip proven without network: `package.test.ts` packages from a fake source and renders a one-page atlas whose every tile is served from the archive; the C# `PmTilesReader` reads the shared fixture `data/fixtures/raster-package/` (`RasterPackageFixtureTests`), and the proxy serves it as a `pmtiles` row (`RasterPackageTilesApiTests`). Registering the row is still by hand: copy the file under `TileCache:PmTilesDir`, `POST /api/tile-sources` with `kind: "pmtiles"`.)* Reading is done: `PmTilesReader`/`PmTilesFetcher` serve a `pmtiles` row from a local archive under `TileCache:PmTilesDir` (default `data/map-packages`) or over HTTP ranges, with tests (`PmTilesReaderTests`, `PmTilesTilesApiTests`). Making a package (Protomaps extract or Planetiler) is not started. The print path draws raster only: `renderMapPanel` composites tile bytes with sharp, so a vector (`pbf`) archive serves to MapLibre but cannot be drawn into a PDF panel. Compose mounts `data/map-packages` into the api read-only at `/app/data/map-packages`, where the default `PmTilesDir` resolves *(2026-11-16, branch `feat/stage-7-compose-offline`; `compose-hardening.sh` item 6 holds it)*. |
| Pruning for extracts and old render artifacts; size estimate before an extract | **Partly done** *(2026-11-16: `package --dry-run` gives tiles per zoom and the total, no bytes)* | Render artifacts: `GeneratedPdfRetentionService`. Tile cache: `TileCache.Prune` / `journeybook cache-prune`, off by default. Extracts: none to prune. Estimate: `render --dry-run` gives a tile count (`planAtlasRender`, held to real fetches by `dry-run.test.ts`) but no byte estimate, and no extract exists to estimate. |
| Power User self-hosted tile server | **Partly done** | The registry accepts an `xyz-server` row and `RasterXyzFetcher` serves it. No TileServer-GL/Martin/pg_tileserv service in compose. Stays "later" by this section's own wording. |
| Done when: renders without permanent map bloat; temp files prune safely | **Partly done** | Temp files: the prune removes abandoned `.tmp-` files older than an hour. Bloat: the tile cache grows without bound until a size is chosen. |
| Done when: cache metadata records source URL, source date, bbox, zoom range, attribution, expiration | **Partly done (2026-11-16)** | All but expiration are recorded per render (row 1). Gaps: the seeded `usgs-topo` row has no `SourceDate`, so that field is null for it; and there is no expiry to record, because nothing expires tiles. The snapshot records the row's declared `sourceCacheMaxAgeSeconds` under that name and invents no date. |

**Owner decisions, 2026-11-16** (also in `docs/decisions.md`). Built on branch
`feat/stage-7-raster-pmtiles`, not pushed, so CI is unread. Suites there: TS 660 (atlas-core
102, pdf-client 71, map-sources 98, web 214, render-cli 137, render-worker 38); .NET 348/348
with Docker; harness checks all pass.

- **(a) A source's own `MaxAgeSeconds` wins** over the global `TileCache:BrowserMaxAgeSeconds`,
  which becomes the fallback. **Done** on `feat/stage-7-raster-pmtiles`: `TileService` puts the
  row's value on `TileResult.MaxAgeSeconds` and `TileEndpoints` sends it, on a miss and a hit;
  a row with 0 gets the global value (`TilesApiTests.Cache_control_*`). USGS tiles now go to
  browsers with 1 day, the seed row's value, not 7.
- **(b) Tile packages are raster PMTiles of USGS topo only.** No MBTiles, no vector formats.
  That picks option C below and rules out A, B and D.
- **(c) USGS allows offline use.** It is public domain and the only package source, so the
  seeded `usgs-topo` row's `OfflineAllowed` is `true`, and packaging and pmtiles serving refuse
  a source with it `false`. **Done** on `feat/stage-7-compose-offline` (see below).

Found while auditing, not fixed:

- ~~**`OfflineAllowed` gates nothing yet: open.**~~ **Done 2026-11-16** on branch
  `feat/stage-7-compose-offline` (owner decision: USGS is public domain and the only package
  source). Migration `AllowUsgsTopoOffline` flips the seed to `true`. `journeybook package`
  refuses a basemap without `offlineAllowed: true`, and through the proxy reads the registry
  row (`/api/tile-sources/by-key/{key}`) and refuses unless `cache.offlineAllowed` is true;
  the proxy answers 403 for a `pmtiles` row with it false. Not pushed, so CI is unread. Suites
  there: TS 665, .NET 350/350 with Docker, harness checks all pass. As found: It should gate building a package, but the
  seeded `usgs-topo` row says `false` while USGS is public domain and is now the one source
  packages are made from (decision b). Gating on it today would forbid the only allowed
  package. Settle it together: flip the seed (a migration) to `true`, then refuse to package a
  row with `false`. The package command added on this branch fetches tiles by URL and does not
  read the registry row, so the gate has nowhere to sit until packaging goes through the API.
- **Package follow-ups, not built:** ~~no byte estimate~~ *(2026-11-22: built by measuring a
  sample, as proposed here: `journeybook package --estimate [--sample n]` /
  `estimatePackageSize` fetches n tiles per zoom (default 8), spread evenly over each zoom's
  range, through the package's own `loadTile` path, and reports tiles × mean bytes per zoom,
  with the samples' low/high spread and how many failed; branch
  `work/2026-11-22-stage7-packaging`)*; ~~no API
  endpoint~~ *(2026-11-22: `POST /api/map-packages` {bbox, minZoom, maxZoom, key?, file?,
  maxTiles?}, admin-gated, 202: the worker's new `POST /package` job builds it through the
  api's tile proxy into `data/map-packages` (compose mounts it read-write into the worker,
  `PACKAGES_DIR`), and the api registers it when it lands; `GET /api/map-packages/jobs/{id}`
  reports packaging, registering, registered, or failed with the reason)*, ~~no UI~~
  *(2026-11-22: "Offline map packages" on the project list reads the manifest, read-only:
  coverage, zooms, tile count, size, and whether a tile source serves each; making and
  registering stay admin-only, so the app, which holds no admin key, does not offer them)*; ~~no automatic row registration~~ *(2026-11-22:
  `POST /api/map-packages/register` {file, key?}, admin-gated, creates the `pmtiles` row from
  the archive: max zoom from its header, credit and origin from its metadata, refused unless
  the origin row exists and allows offline use)*; ~~compose still does not mount
  `data/map-packages`~~ (mounted 2026-11-16, `feat/stage-7-compose-offline`); not tried against live USGS, which may mix png and jpeg (the package
  refuses a mix rather than re-encode). No manifest table yet (option 4).

What is left needs an owner decision. The options:

1. ~~**Which offline package format and source**~~ Decided 2026-11-16: **C**, raster
   PMTiles of USGS topo only (decision b above). The options as they were weighed:
   - *A. Protomaps prebuilt planet, `pmtiles extract` per bbox.* No build pipeline, ODbL
     attribution. The tiles are **vector**, so printing them needs a vector-to-raster step
     the panel renderer does not have (maplibre-native, the Stage 1C path not taken). Good
     for MapLibre preview and Android, not for the PDF yet.
   - *B. Planetiler region builds.* The same vector problem, plus a JVM build step and
     disk for the OSM extract.
   - *C. Raster PMTiles built from tiles the proxy already fetches* (USGS is public domain,
     so packaging it raises no licence question). Prints today with no new renderer, covers
     the US only, and the archives are large.
   - *D. MBTiles instead of PMTiles.* Only if a consumer needs SQLite. None does: the reader
     built in Stage 3 is PMTiles.
2. ~~**How long tiles are kept.**~~ **Decided by agent 2026-11-21 (owner may revisit):** both
   an age limit and the size cap, **both off unless configured**, so no existing cache loses
   a tile on upgrade. `TileCache:MaxAgeDays` (new, default 0) deletes tiles written that long
   ago or more; `TileCache:MaxSizeMb` (default 0) then trims the oldest to the cap. Either one
   on starts the sweep (`TileCache:PruneIntervalHours`, 24). The same rule is in TypeScript
   (`pruneTileCache(…, { maxAgeMs })`, `journeybook cache-prune --max-age-days`), and
   `data/fixtures/tile-cache-prune.json` holds both languages to it (3 new cases). The
   provenance's "expiration" is the server's retention at render time,
   `tileCache.serverCacheMaxAgeDays` and `serverCacheMaxSizeMb` (null when off), not an
   invented date: a render mixes fresh tiles with older cache hits. On the old code: TS fails 2
   fixture cases, C# fails the age case and the age-only service test, and the CLI test fails.
   Branch `work/2026-11-21-stage7-retention`.
3. ~~**Whether a source's own `MaxAgeSeconds` should replace the global browser max-age.**~~
   Decided 2026-11-16: it does (decision a above), and it is built.
4. ~~**Whether to build a cache-manifest table now.**~~ **Decided by agent 2026-11-21 (owner
   may revisit): a manifest derived from the archives, not a table.** `GET /api/map-packages`
   lists every `*.pmtiles` under `TileCache:PmTilesDir` with what its own PMTiles header says
   (tile type, zoom range, `[W,S,E,N]` bounds, addressed tile count), its size and modified
   time, and the keys of the `pmtiles` registry rows that serve it; an unreadable file is
   listed with the reason. Why not a table: packages are made on the host and copied in by
   hand, so a table would have no writer, and a copy of the header could drift from the file.
   No migration, so this is reversible: a table can later be filled from this listing.
   `MapPackagesApiTests` reads the shared raster fixture (header written by the TS writer);
   without the route it is a 404. Per-render facts stay in the provenance snapshot.

Folders touched: `packages/map-sources/`, `apps/api/`, `infra/db/migrations/`, `data/cache/`, `data/map-packages/`, `infra/compose/`.

Build:
- Cache-manifest model in Postgres; server-side short-lived tile cache for render jobs.
- Optional `pmtiles extract` workflow for a selected bbox when a reusable package is requested.
- **[[PMTiles]] packaging for offline / international (built on the Stage 2D registry + Stage 3 reader).** Either extract a bbox from a hosted Protomaps basemap or **generate a region archive with [[Planetiler]]** from OSM data — the resulting `.pmtiles` is "self-hosting in a single file," registered as just another `TileSource` row, and is how Stage 11 (Android) and the hiking use case go offline planet-wide. Licensing note: OSM-derived archives carry the ODbL "© OpenStreetMap contributors" attribution through the existing attribution field.
- Expiration/pruning job for temporary extracts and old render artifacts; size estimate before creating an extract (driven by the chosen scale). *(2026-11-02: render artifacts already prune through `GeneratedPdfRetentionService`. The tile cache can now prune to a size limit, through `TileCache:MaxSizeMb` or `journeybook cache-prune`, off by default because the retention period below is undecided. Extracts do not exist yet; they wait on the PMTiles basemap decision below.)*

**Power User / Home Server (advanced, later):** a **full self-hosted tile server** — TileServer-GL / Martin / pg_tileserv in the existing Docker Compose — for users who want live styling, vector tiles, or to serve their own data. It is built on the *same* `TileSource` registry (just a row with the server's URL), so it is purely additive over the PMTiles path. The trade-off is ops cost: a running server is one more service to operate, which is why **PMTiles is the recommended first step and the server is the opt-in upgrade** for homelabbers. See [[Self-Hosted Tile Servers]].

Default behavior:
- Preview uses per-device browser cache; PDF render uses the server tile proxy + per-device cache; permanent extracts only on explicit request or when a render needs reliability.

Done when:
- The server renders without permanent map bloat; temporary files prune safely.
- Cache metadata records source URL, source date, bbox, zoom range, attribution, and expiration.

## Stage 8: Server PDF Fallback Spike (conditional)

Goal: only if Stage 1's headless React-PDF path showed fidelity/reliability gaps, decide whether QuestPDF is justified.

Folders touched: `services/questpdf-renderer/`, `packages/atlas-core/`, `apps/api/`, `infra/docker/`, `infra/compose/`, `data/generated/`.

Build only if needed:
- QuestPDF service consuming the *same* page-grid contract; one overview + one detail page; output comparison against the React-PDF output; license eligibility checkpoint.

Done when:
- The team keeps client/headless React PDF, or QuestPDF is justified by visibly better fidelity/reliability, with license eligibility documented before any production/commercial use.

## Stage 9: MVP Polish — ✅ core built (2026-06-26)

Goal: make the app pleasant enough for real family use.

**Status: the "Done when" is met.** Built: project **rename / delete / duplicate** (deep-copy of grid+extent+locations with pins), **render history** (per-project generated-PDF list with Open links), project **JSON export/import** (backup that round-trips locations + pins), **address/geocode search** (earlier), and understandable render errors (surfaced from the 400/502 mapping). Remaining nice-to-have (not blocking MVP): optional lightweight profiles, which depend on whether family use demands them. Margins landed with `PageSetup`; explorer name and date landed 2026-11-02 as a title page.

Folders touched: `apps/web/`, `apps/api/`, `packages/ui/`, `packages/pdf-client/`, `docs/specs/`.

Build:
- Project list; rename/delete/duplicate project.
- ✅ Basic style settings: title, explorer name, date, orientation, margin, overlap, scale preset. *(Explorer name and date 2026-11-02: `Project.ExplorerName`/`AtlasDate`, `--explorer`/`--date`, and a title page following the cover structure in `vault/branding-theme.md`, printed only when one is set.)*
- PDF history; understandable error messages for tile/source/render failures.
- ✅ Print calibration page; simple backup/export of project JSON. *(Calibration page 2026-11-02: a "Print the ruler page" link in the editor to `apps/web/public/print-check.pdf`, generated from the renderer and checked by `pnpm check:print-check`.)*
- ✅ **Address/geocode search** wired to the UI (landed early, 2026-06-25) — `IGeocodeClient`/`NominatimClient` (configurable base URL + required User-Agent, viewbox-biased to the project extent, graceful-empty); `GET /api/geocode?q=…`; a web search box → pick → creates a location recording `GeocodedFrom`/`GeocodeProvider` (the adapter + fields reserved in Stage 2A). Verified via a fake client (4 tests) + live Nominatim + Playwright.
- Optional lightweight profiles if family use demands separation.

Done when:
- A non-developer can create, preview, generate, and reprint an atlas; failed renders are understandable; project data can be backed up.

---

## Stage 9B: Improvements Backlog — as time allows

Follow-ups surfaced by the 2026-09-04 "many special locations" workflow pass (see `docs/decisions.md`, same date). None block the MVP; pick them up when convenient, roughly in this order.

- [ ] **GPX/KML track import — partial.** Core parser, CLI route and waypoint table, and web import path are implemented. Malformed GPX coordinates now surface the coordinate error through `locationImportToCsv` and the import UI (parser T09, web import tests; checked 2026-12-28, the earlier failing tests no longer fail). Imports over 5 MB are refused before reading (2026-12-21). **Not verified:** Docker/API integration, a real device GPX/KML export, and a real printed page. Follow-ups: ~~fix malformed-coordinate handling~~ (done); ~~carry the polyline through the API route path~~ (done 2026-12-28: `routePath` on the API, worker and web, held per visit and not saved; see `docs/decisions.md`); ~~support GPX waypoints alongside a track~~ (done 2026-12-28: a track with two or more named waypoints uses them as the stops, in track order, and keeps the track as the route line; `--ignore-waypoints` samples the track instead; see `docs/decisions.md`).
- [x] **Explorer Challenge pages, Levels 1–3.** ✅ 2026-12-07. Challenge prompts, reserved map-page boxes, answer keys, CLI/worker/API option, and saved web project preference are covered by unit, PDF read-back, and web tests. The map-box and panel placements remain unchanged in PDF measurements. **Not verified:** Docker integration, migration on real PostGIS, a real printed page, or a real child's reading/teaching-text spot-check. Level 4 waits for the owner's spot-check of the teaching text. ~~Non-consecutive stop pairs~~ and ~~several levels in one book~~ done 2026-12-28 (`challengeSpacing` 1 to 3 and `challengeLevels`, on the CLI, worker, API and a per-visit web control; not saved with the project; see `docs/decisions.md`).

- [x] ~~**Zoom ladders + pins in the backend and web app.**~~ ✅ 2026-09-06. `ImportantLocation.ZoomLevels` (`text[]`, migration `AddLocationZoomLevels`) → DTOs → CSV (`pin`/`color`/`zoom`, the same columns render-cli reads) → `RenderLocationDto` → wire `zoomLevels`, plus a `Cover` flag. Web: a coarse→fine chip picker per location and a "Cover All Locations" toggle. Fixed two pre-existing full-replace bugs found on the way (changing a location's scale wiped its pin; the backup importer wiped notes). Also added `.config/dotnet-tools.json` pinning `dotnet-ef` — the documented migration command did not work on a fresh clone. ⚠️ The 6 new PostGIS integration tests are written but **not yet run** (Docker still down pending reboot); 31 backend tests that do not need Docker pass.
- [x] ~~**`Microsoft.OpenApi` 2.0.0 advisory (NU1903).**~~ ✅ 2026-11-02. It was transitive, through `Microsoft.AspNetCore.OpenApi`, so the fix is that package: 10.0.8 → **10.0.14**, which requires `Microsoft.OpenApi` `[2.12.2, 3.0.0)` and resolves 2.12.2 (GHSA-v5pm-xwqc-g5wc is patched from 2.7.5). No pin needed. `OpenApiDocumentTests` now requests `/openapi/v1.json`, the only runtime use of the package, which nothing did before.
- [x] ~~**Run the deferred PostGIS integration tests.**~~ ✅ 2026-11-02, Docker 29.9.2. `dotnet test JourneyBook.slnx` on unmodified `master`: **319 passed, 0 failed**, so they exposed nothing to fix. That includes the round-trip, set/clear, unknown-level 400, CSV pin/color/zoom and CSV bad-ladder cases, by name in `LocationsApiTests`. The duplicate-copies-ladder case is the `ZoomLevels` assertion in `ProjectsApiTests.Duplicate_deep_copies_grid_extent_and_locations`. The rest of this item's old text, the steps to bring ladders to the web, had already landed in the row above.
- [x] ~~**`SSH.NET` 2025.1.0 advisories (NU1903, GHSA-mggc-4xg6-vcxf, GHSA-q939-rpr3-3284).**~~ ✅ 2026-11-02. Found while closing the item above. Test-only, through Testcontainers. `Testcontainers.PostgreSql` 4.12.0 → 4.16.0 resolves `SSH.NET` 2026.0.0, the first patched version; `dotnet list package --vulnerable --include-transitive` is clean for all five projects and the integration suites pass.
- [x] ~~**Wide-extent scale accuracy in `buildPageGrid`.**~~ ✅ 2026-09-05. The cause was measured rather than assumed: not tmerc distortion (~0.002%) but **meridian convergence** rotating each page relative to the lat/lng axes, so the axis-aligned bbox inflated — linearly with distance from the shared central meridian (0.72% at 40 km, 1.08% at 60 km). Fixed with `pageBBoxAround`, which re-centres the projector per page; grid, route and location pages all use it. Flat 0.175% everywhere now, and a wide atlas validates. Accepted trade: adjacent bboxes overlap/gap by ~0.17% instead of coinciding exactly.
- [x] ~~**Basemap PDF size.**~~ ✅ 2026-09-05. Panels now default to JPEG q90 (mozjpeg): the road-trip atlas went **110 MB → 18 MB** (6.1x) with output visually identical at 150 DPI. Six encodings were measured first; WebP lost on capability (PDF cannot embed it), palette-PNG on size. Tier does not gate it — overlays are vector, never baked into the panel. Added `--panel-px`, `--panel-format`, `--panel-quality`; `MapPanel.png` became `bytes`/`format`/`mimeType`.
- [x] ~~**Dev environment bootstrap.**~~ ✅ 2026-09-05. `harness/lib/env.sh` resolves pnpm (PATH → user-local → corepack → `npm install --prefix ~/.npm-global`) and exports PATH, so init and every check bootstrap themselves. New preflight `harness/checks/00-env.sh` also detects a missing ASP.NET Core runtime (the real cause of NETSDK1226) and separates "Docker not installed" from "not running" from "kernel upgraded since boot, reboot needed", printing the distro-correct fix for each. Checks now print real failure output instead of `/dev/null`. Also restored the executable bit on `scripts/hooks/*` — git had been silently ignoring the decision-log hook.
- [x] ~~**Commit the workflow pass.**~~ ✅ 2026-09-05, commit `ff07c75`.

Nice-to-haves from the same pass:
- [x] ~~Overview page: label ladder footprints once per location.~~ ✅ 2026-11-02. `overviewPageLabels` gives a ladder one label with its page range ("4-6") inside the top edge of its largest footprint, clear of the pin at the centre. Every other page keeps its own label.
- [x] ~~A `--dry-run` on `render` that prints the page plan and estimated tile count.~~ ✅ 2026-11-02. `planAtlasRender` reuses `assembleContract` and `planMapPanel`; `dry-run.test.ts` holds its figures to the fetch count and PDF page count of real renders.
- [x] ~~Web "Import CSV" could accept the JSON backup shape too.~~ ✅ 2026-11-02. `locationImportToCsv` turns a backup or a location array into import CSV, so it keeps the one importer's all-or-nothing validation. That needed both CSV parsers to accept a line break in a quoted field, which is now in the shared conformance fixture.

---

# Phase D — Post-MVP

## Stage 10: Post-MVP Paths

- [ ] **Trip atlas (CLI) — integrated and merged.** The trip file schema and validator, YAML subset, stop kinds and zooms, coverage-walk corridors, leg table, page estimate and budget warning, offline places-list converter, Census lookup with mocked tests, and public example trip have test coverage; the complete TypeScript suites passed. Specs 06 and 07 retain `partial` results. Example: 25 PDF pages (21 map, 3 front, 1 answer key); no-basemap render 1.88 seconds. The 2026 Census places list is committed (`data/places/us-places.tsv`); the owner's private trip (kept outside the repo) renders to 29 pages with basemap. **Not verified:** a printed copy. Follow-ups: ~~web/API wiring (trip model, worker wire, editor)~~ (done 2026-12-28 as the worker wire, `/api/trips/*` and a paste-a-file Trip Atlas page, see `docs/decisions.md`; a structured trip editor is not built); road routing for legs (routing-server decision pending); a closer scale than 1:24,000 if wanted; ~~several challenge levels in one book~~ (done 2026-12-28, `kids: ramp: true` ramps easiest first and `kids: spacing` sets the look-ahead).

Consider after the PDF workflow is proven:
- Reusable offline region packages; route-shaped atlases; kid challenge pages; compass lessons; UTM/MGRS overlays.
- User accounts or remote access (the deferred auth path).
- Tauri desktop wrapper; app-store distribution.

## Stage 11: Android Atlas App

Goal: turn the printed atlas model into an optional mobile experience after the printing version is excellent.

Folders touched: `apps/mobile-android/`, `packages/atlas-core/`, `packages/map-sources/`, `apps/api/`, `data/map-packages/`.

Build:
- Mobile project sync/download from the home-server app.
- Atlas-page viewer reusing the rendered page grid; swipe/scroll where up/down/left/right jumps to the N/S/W/E page; tap-to-jump continuation labels; overview grid.
- Conventional continuous map mode with pan/zoom, current location, route overview, and page-grid overlay.
- Project-scoped offline download using bounded tile packages + atlas metadata.

Done when:
- A user can open the same Journey Book project on Android.
- Atlas-page mode matches the printed PDF closely enough to teach the same navigation model; the conventional map mode aids orientation without replacing the page grid; offline data is project-scoped.

---

## Resolved vs. Remaining Decisions

Resolved (now locked, see [Locked Decisions](#locked-decisions)):
- Build order is risk-first / headless-first; Stage 1 has no UI.
- MVP is single-user, no auth.
- Printed pages use per-page local projection for true scale.
- First input is bbox + saved locations; address search is planned and stubbed early.
- Standard scale presets are a first-class feature.
- PDF engine is headless-capable React PDF, QuestPDF as documented fallback.
- **Road-atlas-vs-land-nav is resolved: tiered, road-atlas-first.** The road atlas is Level 1 of a Level 1–4 land-nav learning curve, not an alternative to it; tiers are additive page furniture on one engine. See [Map Tiers (Learning Curve)](#map-tiers-learning-curve-feature) and [[Land Nav Learning Curve Recommendation]].
- **MGRS map acquisition is resolved: generate our own USNG grid** over any basemap rather than sourcing pre-made military maps. See [[MGRS USNG Map Acquisition]].
- **MVP default template = Level 1 + Level 2** (road-atlas grid plus the nearly-free true scale bar and compass). Levels 3–4 are opt-in advanced templates. See [[Progressive Map Skills Curriculum]].
- **Default grid label = USNG** (civilian, kid-friendly) everywhere; the "MGRS" name is surfaced only in the Level 4 advanced template.
- **Tiers are chosen per page** (a book may mix tiers so siblings of different ages share one atlas); an orienteering-style age-band picker for parents is a later convenience, not MVP.
- **Basemap is mixed, chosen per tier: USGS topo for the land-nav tiers (Level 3–4) + [[PMTiles]] for the road-atlas tiers (Level 1–2), offline, and international.** USGS is US-only and topographic; PMTiles/self-host is planet-wide, rate-limit-free, and offline-capable. **PMTiles support is in the MVP roadmap**; a **full self-hosted tile server** is a later "Power User / Home Server" advanced feature on the same `TileSource` registry. See [Tile Sources & Self-Hosting](#tile-sources--self-hosting-feature) and [[Self-Hosted Tile Servers]].

Remaining for review before/within the relevant stage:
- Which headless map-panel render path wins in Stage 1C (maplibre-gl-native vs. static vector-to-raster)?
- What exact scale-bar tolerance counts as "true" in the Stage 1E harness?
- What max zoom should MVP allow for print?
- How long should generated PDFs and temporary tile caches be retained?
- **Which PMTiles basemap for the MVP offline/road-atlas path: a prebuilt Protomaps archive or a self-generated [[Planetiler]] archive (or both)?** (The mixed USGS-topo-for-land-nav decision is resolved above; this is now specifically about the road/offline/international PMTiles source.)
- Should location pages use a separate numbering scheme (L1/L2) or join the normal page sequence?
- Exact page-overlap percentage and overlap-marker style.
- For Android later, native-rendered from metadata or image/PDF-page based?

See also: [[Recommended Stack]], [[Recommended Architecture]], [[MVP Plan]], [[Branding Theme]], [[PDF Rendering Strategy]], [[Web App With Backend Renderer]], [[PMTiles]], [[Self-Hosted Tile Servers]], [[Planetiler]], [[Offline Map Storage]], [[Important Location Pages]], [[Android Atlas App]], [[TC 3-25.26 Part 1 Map Reading and Land Navigation]], [[Land Nav Learning Curve Recommendation]], [[Progressive Map Skills Curriculum]], [[Orienteering Course Levels As Scaffold]], [[Road Atlas Conventions]], [[MGRS USNG Map Acquisition]], [[Captain Input — Road Atlas vs Land Nav]]
