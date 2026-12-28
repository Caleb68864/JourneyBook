#!/usr/bin/env node
/**
 * journeybook — headless atlas render CLI.
 *
 *   journeybook grid     [geometry flags] --scale usgs-7-5-min      → AtlasContract JSON
 *   journeybook validate [geometry flags] --scale usgs-7-5-min      → print-validation report
 *   journeybook render   [geometry flags] --scale ... --out atlas.pdf
 *
 * Geometry flags compose: a `--bbox` grid and/or any number of locations (from
 * `--locations <file>` and/or repeated `--location LNG,LAT`), `--cover` to tile a
 * grid over every location, `--zoom-levels` for a per-location zoom ladder, and
 * `--route` for corridor pages. All three commands assemble the same contract.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { argv, exit, stderr, stdout } from "node:process";
import { fileURLToPath } from "node:url";
import {
  SCALE_PRESETS,
  ATLAS_CORE_VERSION,
  DEFAULT_MAP_TIER,
  DEFAULT_PANEL_WIDTH_PX,
  PRINT_DPI_TARGET,
  PRINT_TARGET_PANEL_WIDTH_PX,
  validateAtlas,
  type AtlasContract,
  type BBox,
  type LandmarkMarker,
  type MapTier,
  type PrintedMapBox,
} from "@journeybook/atlas-core";
import {
  mapBoxOf,
  measurePdfPages,
  renderAtlasPdfToBuffer,
  renderCalibrationPdfToFile,
} from "@journeybook/pdf-client";
import { USGS_TOPO, pruneTileCache, type PanelFormat } from "@journeybook/map-sources";
import {
  assembleContract,
  planAtlasRender,
  renderAtlas,
  type RenderAtlasInput,
  type RenderLocation,
  type RenderPlan,
} from "./render.js";
import { loadLocationsFile } from "./locations.js";
import { loadTrack } from "./track.js";
import { DEFAULT_PACKAGE_MAX_TILES, buildRasterPackage, estimatePackageSize, planPackage } from "./package.js";
import { runTrip, runTripLookup } from "./trip-cli.js";
import { runPlacesImport } from "./places.js";

const HELP = `journeybook — headless atlas renderer

Usage:
  journeybook grid     <geometry> --scale <preset> [options]
  journeybook validate <geometry> --scale <preset> [options]
  journeybook render   <geometry> --scale <preset> --out <file.pdf> [options] [--basemap]
  journeybook render   <geometry> --scale <preset> --dry-run [options] [--basemap]
  journeybook trip <file.yaml|json> --out <file.pdf> [--dry-run] [--basemap] [--places <file.tsv> | --no-places]
                              a trip atlas: stops by kind, corridor pages along each leg, a leg table (see data/trips/)
  journeybook trip-lookup <file> --census   print US Census geocoder matches for addresses without lat/lon (network)
  journeybook places-import --from <gazetteer.txt> --out <file.tsv>   build the offline places list
  journeybook calibration --out <file.pdf>   one-page ruler target to check a printer's scale
  journeybook cache-prune --dir <dir> [--max-mb <n>] [--max-age-days <d>]
                                                    delete tiles older than d days, then the oldest down to n MB
  journeybook package --bbox W,S,E,N --min-zoom <a> --max-zoom <b> --out <file.pmtiles> [--dry-run]
                              raster PMTiles of USGS topo for offline use (accepts --tile-base-url,
                              --tile-source, --tile-cache-dir; --max-tiles <n>, default ${DEFAULT_PACKAGE_MAX_TILES})
                              --estimate [--sample <n>] fetches n tiles per zoom (default 8) and
                              prints a measured size estimate instead of writing a package

Geometry (combine freely; at least one of --bbox / --locations / --location):
  --bbox W,S,E,N              tile a page grid over this extent at --scale
  --locations <file.csv|json> special locations, one L# page each (see below)
  --location LNG,LAT          one location (repeatable); appended after --locations
  --cover [pad]               tile a grid at --scale over the padded box enclosing every
                              location (pad = fraction of span, default 0.05); no --bbox needed
  --zoom-levels a,b,c         zoom ladder: one page per scale preset for every location
                              (ids L1a, L1b, …); a location's own "zoom" column wins
  --route                     corridor pages (R1…Rn) along the polyline between ≥2 locations
  --track <file.gpx|file.kml> import track points as locations and follow its path
  --track-stops <n>           number of locations sampled from a track (default 10)
  --ignore-waypoints          with --track: sample stops from the track even when the file names waypoints
  --no-waypoint-table         suppress the track's USNG waypoint table

Options:
  --tier 1..4                 map furniture level (default ${DEFAULT_MAP_TIER})
  --overlap 0..1              fractional page overlap for grids (default 0)
  --title <text>              book title printed in every page header
  --explorer <name>           print a title page naming the explorer
  --date <text>               print a title page with this date, as given ("Summer 2026")
  --no-toc / --no-overview    suppress the locations contents page / the overview page
  --no-notes / --no-reference-grid
                              suppress the foot-of-page notes area / the A–F×1–8 grid
  --crop-marks / --locator-inset
                              add corner crop marks round each map / a whole-atlas
                              locator in each map's lower-right corner (both off by default)
  --declination-date YYYY-MM-DD
                              the day tier-4 declination diagrams are for (default: today;
                              WMM2025 covers 2025.0 to 2030.0)
  --worksheet                 append an azimuth worksheet and answer key (legs between
                              consecutive locations; needs two or more)
  --challenge                 add the Explorer Challenge to each location page, with an answer key (levels 1 to 3)
  --challenge-levels <list>   several levels in one book, easiest first, none above --tier (e.g. 1,2,3)
  --challenge-spacing <n>     ask about the stop n ahead (1 to 3; default 1, the next stop)
  --worksheet-landmarks       also add legs from each location to its nearest landmarks
  --worksheet-leg FROM:TO     a hand-picked leg (repeatable; replaces the consecutive list);
                              ends are L1, L2, ... or a landmark's name
  --basemap                   fetch a USGS (public-domain) topo panel per page (network)
  --panel-px <n>              target panel width in pixels; overrides the per-scale default
                              for EVERY page (defaults: ${DEFAULT_PANEL_WIDTH_PX}px for
                              ${SCALE_PRESETS.filter((s) => s.panelWidthPx === DEFAULT_PANEL_WIDTH_PX).length} preset(s),
                              ${PRINT_TARGET_PANEL_WIDTH_PX}px — a ${PRINT_DPI_TARGET} DPI ask — for the rest,
                              rescaled to the page's own map box). The render reports the
                              DPI each panel actually delivered.
  --panel-format png|jpeg     panel encoding (default jpeg; png is lossless and ~6x larger)
  --panel-quality 1..100      JPEG quality (default 90; ignored for png)
  --tile-base-url <url>       route basemap tiles through the C# proxy (e.g. http://localhost:5180/api/tiles)
  --tile-source <id>          proxy source key (with --tile-base-url)
  --tile-cache-dir <dir>      shared local tile cache (default: none)
  --tile-max-zoom <n>         deepest zoom the source has (default: the basemap's own;
                              USGS topo is z16, so --panel-px above ~1000 is clamped there)
  --landmarks <file.json>     JSON array of LandmarkMarker objects placed as per-page furniture
  --dry-run                   (render) print the page plan and tile count; fetch and write nothing
  --no-print-check            (validate) skip rendering the atlas to measure the printed map
                              box; the printed-scale check is then reported SKIP, not PASS

Locations file:
  CSV with a header row — the same file the web importer takes. Columns (case-insensitive):
    name, lng, lat            required
    notes                     printed in the page's notes area
    scale                     per-location scale preset id (zoom this page in/out)
    pin, color                map-pin shape id (shield/teardrop/circle/diamond/star/flag) + hex
    zoom                      "|"-separated ladder of scale ids, e.g. 1-100000|1-50000|usgs-7-5-min
  JSON: an array of { name|label, lng, lat | center:{lng,lat}, scalePresetId, pin, notes, zoomLevels }
  or a web project backup ({ project, locations: [...] }) — render a backup directly.

Scale presets:
${SCALE_PRESETS.map((p) => `  ${p.id.padEnd(16)} ${p.label}`).join("\n")}

Examples:
  journeybook render --locations stops.csv --cover --scale 1-100000 \\
    --zoom-levels 1-100000,1-50000,usgs-7-5-min --tier 2 --basemap --out trip.pdf
  journeybook grid --locations stops.csv --cover --scale 1-50000 | jq '.pages[].id'
`;

/** Parse "--flag value" pairs into a map (no value -> "true"). */
export function parseFlags(args: readonly string[]): Map<string, string> {
  const flags = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token?.startsWith("--")) {
      const key = token.slice(2);
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags.set(key, next);
        i++;
      } else {
        flags.set(key, "true");
      }
    }
  }
  return flags;
}

/** Collect every value for a multi-value flag (e.g. --location may appear N times). */
export function collectMultiFlag(args: readonly string[], name: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < args.length - 1; i++) {
    if (args[i] === `--${name}`) {
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        values.push(next);
      }
    }
  }
  return values;
}

/** "1,2,3" to the challenge level list; the engine's validation judges the values. */
function challengeLevelsFlag(value: string | undefined): (1 | 2 | 3)[] {
  const parts = (value ?? "").split(",").map((part) => part.trim());
  if (parts.some((part) => !/^\d+$/.test(part))) throw new Error(`--challenge-levels expects numbers like 1,2,3 (got "${value}")`);
  return parts.map(Number) as (1 | 2 | 3)[];
}

function parseNumbers(value: string, count: number, label: string): number[] {
  const parts = value.split(",").map((s) => Number(s.trim()));
  if (parts.length !== count || parts.some((n) => Number.isNaN(n))) {
    throw new Error(`--${label} expects ${count} comma-separated numbers, got "${value}"`);
  }
  return parts;
}

function resolveTier(flags: Map<string, string>): MapTier {
  if (!flags.has("tier")) return DEFAULT_MAP_TIER;
  const tier = Number(flags.get("tier"));
  if (![1, 2, 3, 4].includes(tier)) {
    throw new Error(`--tier must be 1, 2, 3 or 4 (got "${flags.get("tier")}")`);
  }
  return tier as MapTier;
}

/** A flag's value, or undefined when absent or given bare (value "true"). */
function valueOf(flags: Map<string, string>, key: string): string | undefined {
  const v = flags.get(key);
  return v === undefined || v === "true" ? undefined : v;
}

/**
 * Render the contract and measure the map box each page is actually printed
 * into, keyed by page id.
 *
 * This is what turns `validate` from a self-consistency check into a print
 * check. Everything else `validateAtlas` compares comes out of the contract on
 * both sides; the printed box does not, so it is the only thing that can catch a
 * page whose bbox is honest and whose paper is the wrong size.
 *
 * Rendered without front matter and without a basemap: no table of contents and
 * no overview means measured page N is contract page N, and no basemap means no
 * network — the check is about geometry, not tiles.
 */
async function measurePrintedMapBoxes(
  contract: AtlasContract,
): Promise<Record<string, PrintedMapBox>> {
  const pdf = await renderAtlasPdfToBuffer({
    contract,
    tableOfContents: false,
    notes: true,
    referenceGrid: true,
  });
  const measured = measurePdfPages(pdf);
  const boxes: Record<string, PrintedMapBox> = {};
  contract.pages.forEach((page, i) => {
    const measuredPage = measured[i];
    if (!measuredPage) return;
    const box = mapBoxOf(measuredPage);
    if (!box) return;
    boxes[page.id] = { widthPt: box.width, heightPt: box.height };
  });
  return boxes;
}

/**
 * Build the shared render input (minus `outputPath`) from CLI args. Used by
 * `grid`, `validate` and `render`, so every command assembles the same atlas.
 */
export function inputFromArgs(args: readonly string[]): Omit<RenderAtlasInput, "outputPath"> {
  const flags = parseFlags(args);
  const scaleId = flags.get("scale");
  if (!scaleId || scaleId === "true") {
    throw new Error(`need --scale <preset>. Try one of: ${SCALE_PRESETS.map((p) => p.id).join(", ")}`);
  }
  if (!SCALE_PRESETS.some((p) => p.id === scaleId)) {
    throw new Error(`Unknown --scale "${scaleId}". Try one of: ${SCALE_PRESETS.map((p) => p.id).join(", ")}`);
  }
  const tier = resolveTier(flags);

  // A track is loaded through the same CSV validator as ordinary locations.
  const trackPathArg = valueOf(flags, "track");
  if (flags.has("track") && !trackPathArg) throw new Error("--track needs <file>.");
  const trackStopsRaw = flags.has("track-stops") ? flags.get("track-stops") : undefined;
  if (flags.has("track-stops") && !trackPathArg) throw new Error("--track-stops needs --track.");
  if (trackPathArg && (flags.has("locations") || flags.has("location"))) {
    throw new Error("--track cannot be combined with --locations or --location.");
  }
  let trackWaypoints: { label: string; name: string; usng: string }[] | undefined;
  let importedPath: import("@journeybook/atlas-core").LngLat[] | undefined;
  const locations: RenderLocation[] = [];
  if (trackPathArg) {
    const stopCount = trackStopsRaw === undefined ? 10 : Number(trackStopsRaw);
    const explicitStopCount = trackStopsRaw === undefined ? undefined : stopCount;
    if (!Number.isInteger(stopCount) || stopCount < 2 || stopCount > 50) {
      throw new Error("Stops must be a whole number from 2 to 50.");
    }
    const track = loadTrack(trackPathArg, explicitStopCount, { ignoreWaypoints: flags.has("ignore-waypoints") });
    locations.push(...track.locations);
    trackWaypoints = track.waypoints;
    importedPath = track.path;
    for (const warning of track.warnings) stderr.write(`warning: ${warning}\n`);
  } else {
    for (const file of collectMultiFlag(args, "locations")) locations.push(...loadLocationsFile(file));
    for (const value of collectMultiFlag(args, "location")) {
      const [lng, lat] = parseNumbers(value, 2, "location") as [number, number];
      locations.push({ center: { lng, lat } });
    }
  }

  let bbox: BBox | undefined;
  if (flags.has("bbox")) {
    bbox = parseNumbers(flags.get("bbox")!, 4, "bbox") as BBox;
  }
  if (!bbox && locations.length === 0) {
    throw new Error("need geometry: --bbox W,S,E,N, --locations <file>, and/or --location LNG,LAT");
  }

  const zoomRaw = valueOf(flags, "zoom-levels");
  const zoomLevels = zoomRaw ? zoomRaw.split(/[,|;]/).map((s) => s.trim()).filter(Boolean) : undefined;

  let cover = false;
  let coverPadFraction: number | undefined;
  if (flags.has("cover")) {
    cover = true;
    const pad = valueOf(flags, "cover");
    if (pad !== undefined) {
      coverPadFraction = Number(pad);
      if (!Number.isFinite(coverPadFraction) || coverPadFraction < 0) {
        throw new Error(`--cover expects an optional pad fraction ≥ 0 (got "${pad}")`);
      }
    }
  }

  // --landmarks <file.json>: read the JSON array of LandmarkMarker so the engine
  // is testable without an Overpass round-trip; threaded into renderAtlas below.
  let landmarks: LandmarkMarker[] | undefined;
  const landmarksPath = valueOf(flags, "landmarks");
  if (landmarksPath) {
    const parsed = JSON.parse(readFileSync(landmarksPath, "utf8")) as unknown;
    if (!Array.isArray(parsed)) {
      throw new Error(`--landmarks "${landmarksPath}" must contain a JSON array of LandmarkMarker objects.`);
    }
    landmarks = parsed as LandmarkMarker[];
  }

  const overlap = flags.has("overlap") ? Number(flags.get("overlap")) : undefined;
  const title = valueOf(flags, "title");

  let panelWidthPx: number | undefined;
  const panelPxRaw = valueOf(flags, "panel-px");
  if (panelPxRaw !== undefined) {
    panelWidthPx = Number(panelPxRaw);
    if (!Number.isInteger(panelWidthPx) || panelWidthPx < 256 || panelWidthPx > 8000) {
      throw new Error(`--panel-px expects an integer 256–8000 (got "${panelPxRaw}")`);
    }
  }

  const panelFormatRaw = valueOf(flags, "panel-format");
  if (panelFormatRaw !== undefined && panelFormatRaw !== "png" && panelFormatRaw !== "jpeg") {
    throw new Error(`--panel-format must be "png" or "jpeg" (got "${panelFormatRaw}")`);
  }
  const panelFormat = panelFormatRaw as PanelFormat | undefined;

  let panelQuality: number | undefined;
  const panelQualityRaw = valueOf(flags, "panel-quality");
  if (panelQualityRaw !== undefined) {
    panelQuality = Number(panelQualityRaw);
    if (!Number.isInteger(panelQuality) || panelQuality < 1 || panelQuality > 100) {
      throw new Error(`--panel-quality expects an integer 1–100 (got "${panelQualityRaw}")`);
    }
  }

  let tileMaxZoom: number | undefined;
  const tileMaxZoomRaw = valueOf(flags, "tile-max-zoom");
  if (tileMaxZoomRaw !== undefined) {
    tileMaxZoom = Number(tileMaxZoomRaw);
    if (!Number.isInteger(tileMaxZoom) || tileMaxZoom < 0 || tileMaxZoom > 24) {
      throw new Error(`--tile-max-zoom expects an integer 0–24 (got "${tileMaxZoomRaw}")`);
    }
  }

  return {
    mode: bbox ? "bbox" : "location",
    ...(bbox ? { bbox } : {}),
    // In location mode the first location doubles as the legacy `center`.
    ...(!bbox && locations.length > 0 ? { center: locations[0]!.center } : {}),
    ...(locations.length > 0 ? { locations } : {}),
    scalePresetId: scaleId,
    tier,
    ...(overlap !== undefined ? { overlap } : {}),
    ...(title ? { title } : {}),
    ...(valueOf(flags, "explorer") ? { explorerName: valueOf(flags, "explorer") } : {}),
    ...(valueOf(flags, "date") ? { atlasDate: valueOf(flags, "date") } : {}),
    basemap: flags.has("basemap"),
    route: flags.has("route"),
    ...(importedPath ? { routePath: importedPath } : {}),
    ...(trackWaypoints ? { trackWaypoints, waypointTable: !flags.has("no-waypoint-table") } : {}),
    ...(panelWidthPx !== undefined ? { panelWidthPx } : {}),
    ...(panelFormat ? { panelFormat } : {}),
    ...(panelQuality !== undefined ? { panelQuality } : {}),
    ...(cover ? { cover } : {}),
    ...(coverPadFraction !== undefined ? { coverPadFraction } : {}),
    ...(zoomLevels && zoomLevels.length > 0 ? { zoomLevels } : {}),
    ...(valueOf(flags, "tile-base-url") ? { tileBaseUrl: valueOf(flags, "tile-base-url") } : {}),
    ...(valueOf(flags, "tile-source") ? { tileSourceId: valueOf(flags, "tile-source") } : {}),
    ...(valueOf(flags, "tile-cache-dir") ? { cacheDir: valueOf(flags, "tile-cache-dir") } : {}),
    ...(tileMaxZoom !== undefined ? { tileMaxZoom } : {}),
    ...(landmarks ? { landmarks } : {}),
    tableOfContents: !flags.has("no-toc"),
    overview: !flags.has("no-overview"),
    referenceGrid: !flags.has("no-reference-grid"),
    notes: !flags.has("no-notes"),
    ...(flags.has("crop-marks") ? { cropMarks: true } : {}),
    ...(flags.has("locator-inset") ? { locatorInset: true } : {}),
    ...(valueOf(flags, "declination-date") ? { declinationDate: valueOf(flags, "declination-date") } : {}),
    ...(flags.has("worksheet") ? { worksheet: true } : {}),
    ...(flags.has("challenge") ? { challenge: true } : {}),
    ...(flags.has("challenge-levels") ? { challengeLevels: challengeLevelsFlag(flags.get("challenge-levels")) } : {}),
    ...(flags.has("challenge-spacing") ? { challengeSpacing: Number(flags.get("challenge-spacing")) } : {}),
    ...(flags.has("worksheet-landmarks") ? { worksheetLandmarks: true } : {}),
    ...(collectMultiFlag(args, "worksheet-leg").length > 0
      ? {
          worksheetLegs: collectMultiFlag(args, "worksheet-leg").map((spec) => {
            const [from, to] = spec.split(":");
            if (!from || !to) throw new Error(`--worksheet-leg needs FROM:TO (got "${spec}")`);
            return { from, to };
          }),
        }
      : {}),
  };
}

/** The `render --dry-run` report: one line per page, then the totals. */
export function formatRenderPlan(plan: RenderPlan): string {
  const frontMatter = [
    ...(plan.titlePage ? ["title page"] : []),
    ...(plan.overview ? ["overview"] : []),
    ...(plan.tableOfContents ? ["contents"] : []),
  ];
  const lines = [
    "Dry run: nothing fetched, nothing written.",
    `${plan.pages.length} map page(s), ${plan.pdfPages} PDF page(s)` +
      (frontMatter.length > 0 ? ` (with ${frontMatter.join(" and ")})` : ""),
  ];
  const idWidth = Math.max(...plan.pages.map((p) => p.id.length));
  for (const page of plan.pages) {
    const panel = page.panel
      ? `  z${page.panel.zoom}${page.panel.zoomClamped ? " (source ceiling)" : ""}` +
        `  ${page.panel.tiles} tiles  ~${Math.round(page.panel.dpi)} dpi`
      : "";
    lines.push(`  ${page.id.padEnd(idWidth)}  ${page.scale}${panel}`);
  }
  lines.push(
    plan.pages.some((p) => p.panel)
      ? `Estimated tiles: ${plan.tiles} requests, ${plan.uniqueTiles} distinct` +
          (plan.overview ? " (includes the overview panel)" : "")
      : "Estimated tiles: 0 (no --basemap)",
  );
  return `${lines.join("\n")}\n`;
}

/** Build an AtlasContract from CLI args (grid/validate) — same assembly as render. */
export function contractFromArgs(args: readonly string[]): AtlasContract {
  return assembleContract({ ...inputFromArgs(args), outputPath: "" }).contract;
}

export async function runCli(args: readonly string[]): Promise<number> {
  const [cmd, ...rest] = args;

  if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
    stdout.write(HELP);
    return 0;
  }
  if (cmd === "--version" || cmd === "-v") {
    stdout.write(`atlas-core ${ATLAS_CORE_VERSION}\n`);
    return 0;
  }
  if (cmd === "grid") {
    try {
      stdout.write(`${JSON.stringify(contractFromArgs(rest), null, 2)}\n`);
      return 0;
    } catch (err) {
      stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      return 2;
    }
  }
  if (cmd === "cache-prune") {
    try {
      const flags = parseFlags(rest);
      const dir = valueOf(flags, "dir");
      const maxMbText = valueOf(flags, "max-mb");
      const maxAgeText = valueOf(flags, "max-age-days");
      if (!dir) throw new Error("cache-prune needs --dir <tile cache directory>");
      if (maxMbText === undefined && maxAgeText === undefined) {
        throw new Error("cache-prune needs --max-mb <number ≥ 0>, --max-age-days <number > 0>, or both");
      }
      const maxMb = maxMbText === undefined ? null : Number(maxMbText);
      if (maxMb !== null && (!Number.isFinite(maxMb) || maxMb < 0)) throw new Error("cache-prune needs --max-mb <number ≥ 0>");
      const maxAgeDays = maxAgeText === undefined ? null : Number(maxAgeText);
      if (maxAgeDays !== null && (!Number.isFinite(maxAgeDays) || maxAgeDays <= 0)) {
        throw new Error("cache-prune needs --max-age-days <number > 0>");
      }
      const result = await pruneTileCache(dir, maxMb === null ? null : maxMb * 1024 * 1024, Date.now(), {
        maxAgeMs: maxAgeDays === null ? null : maxAgeDays * 86_400_000,
      });
      stdout.write(
        `Removed ${result.removedTiles} tile(s) and ${result.removedTempFiles} abandoned temp file(s); ` +
          `${(result.bytesRemaining / (1024 * 1024)).toFixed(1)} MB remain.\n`,
      );
      return 0;
    } catch (err) {
      stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      return 2;
    }
  }
  if (cmd === "package") {
    try {
      const flags = parseFlags(rest);
      const bboxText = valueOf(flags, "bbox");
      if (!bboxText) throw new Error("package needs --bbox W,S,E,N");
      const bbox = parseNumbers(bboxText, 4, "bbox") as BBox;
      const minText = valueOf(flags, "min-zoom");
      const maxText = valueOf(flags, "max-zoom");
      if (minText === undefined || maxText === undefined) throw new Error("package needs --min-zoom and --max-zoom");
      const minZoom = Number(minText);
      const maxZoom = Number(maxText);
      if (flags.has("dry-run")) {
        const plan = planPackage(bbox, minZoom, maxZoom, USGS_TOPO.maxZoom);
        for (const z of plan.zooms) stdout.write(`z${z.z}: ${z.tiles} tile${z.tiles === 1 ? "" : "s"}\n`);
        stdout.write(
          `total ${plan.tiles} tiles. No byte estimate without fetching (tile size varies with terrain); ` +
            `--estimate measures a sample.\n`,
        );
        return 0;
      }
      if (flags.has("estimate")) {
        const tileBaseUrl = valueOf(flags, "tile-base-url");
        const sourceId = valueOf(flags, "tile-source");
        const cacheDir = valueOf(flags, "tile-cache-dir");
        const sampleText = valueOf(flags, "sample");
        const est = await estimatePackageSize({
          bbox,
          minZoom,
          maxZoom,
          ...(tileBaseUrl ? { tileBaseUrl } : {}),
          ...(sourceId ? { sourceId } : {}),
          ...(cacheDir ? { cacheDir } : {}),
          ...(sampleText ? { samplesPerZoom: Number(sampleText) } : {}),
        });
        const mb = (b: number) => (b / (1024 * 1024)).toFixed(1);
        for (const z of est.zooms) {
          stdout.write(
            `z${z.z}: ${z.tiles} tiles × ${z.meanBytes} B mean of ${z.sampled} sampled` +
              `${z.failed ? ` (${z.failed} failed)` : ""} ≈ ${mb(z.estimatedBytes)} MB\n`,
          );
        }
        stdout.write(
          `total ${est.plan.tiles} tiles ≈ ${mb(est.estimatedBytes)} MB ` +
            `(samples range ${mb(est.lowBytes)}–${mb(est.highBytes)} MB; directories add a little).\n`,
        );
        return 0;
      }
      const out = valueOf(flags, "out");
      if (!out) throw new Error("package needs --out <file.pmtiles>");
      const tileBaseUrl = valueOf(flags, "tile-base-url");
      const sourceId = valueOf(flags, "tile-source");
      const cacheDir = valueOf(flags, "tile-cache-dir");
      const maxTilesText = valueOf(flags, "max-tiles");
      const result = await buildRasterPackage({
        bbox,
        minZoom,
        maxZoom,
        ...(tileBaseUrl ? { tileBaseUrl } : {}),
        ...(sourceId ? { sourceId } : {}),
        ...(cacheDir ? { cacheDir } : {}),
        ...(maxTilesText ? { maxTiles: Number(maxTilesText) } : {}),
      });
      writeFileSync(out, result.archive);
      stdout.write(
        `Wrote ${result.plan.tiles} ${result.tileType} tiles (z${minZoom}-${maxZoom}, ` +
          `${(result.archive.length / (1024 * 1024)).toFixed(1)} MB) to ${out}. Credit: ${result.attribution}.\n`,
      );
      return 0;
    } catch (err) {
      stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      return 2;
    }
  }
  if (cmd === "calibration") {
    try {
      const out = valueOf(parseFlags(rest), "out");
      if (!out) throw new Error("calibration needs --out <file.pdf>");
      await renderCalibrationPdfToFile(out);
      stdout.write(`Wrote the print check to ${out}. Print it at 100% and hold a ruler to it.\n`);
      return 0;
    } catch (err) {
      stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      return 2;
    }
  }
  if (cmd === "render") {
    try {
      const flags = parseFlags(rest);
      if (flags.has("dry-run")) {
        stdout.write(formatRenderPlan(planAtlasRender({ ...inputFromArgs(rest), outputPath: "" })));
        return 0;
      }
      const out = valueOf(flags, "out");
      if (!out) throw new Error("render needs --out <file.pdf>");

      const result = await renderAtlas({ ...inputFromArgs(rest), outputPath: out });

      const pageIds = result.contract.pages.map((p) => p.id).join(", ");
      stdout.write(`Wrote ${result.pageCount} page(s) to ${result.outputPath} [${pageIds}]\n`);
      return 0;
    } catch (err) {
      stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      return 2;
    }
  }
  if (cmd === "trip") return runTrip(rest);
  if (cmd === "trip-lookup") return runTripLookup(rest);
  if (cmd === "places-import") return runPlacesImport(rest);
  if (cmd === "validate") {
    try {
      const contract = contractFromArgs(rest);
      const flags = parseFlags(rest);
      // Render the atlas and measure the printed map box, so `printed-scale-fidelity`
      // has the one input that does not come out of the contract. Without it every
      // check here compares the contract with itself and a page printed at the wrong
      // size still reports VALID. `--no-print-check` skips the render.
      const printedMapBoxes = flags.has("no-print-check")
        ? undefined
        : await measurePrintedMapBoxes(contract);
      const report = validateAtlas(contract, printedMapBoxes ? { printedMapBoxes } : {});
      for (const check of report.checks) {
        stdout.write(`  [${check.pass ? "PASS" : "FAIL"}] ${check.name} — ${check.detail}\n`);
      }
      for (const name of report.unmeasured) {
        stdout.write(`  [SKIP] ${name} — not measured (drop --no-print-check to render and measure)\n`);
      }
      stdout.write(report.pass ? "VALID\n" : "INVALID\n");
      return report.pass ? 0 : 1;
    } catch (err) {
      stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      return 2;
    }
  }
  stderr.write(`Unknown command: ${cmd}\n\n${HELP}`);
  return 1;
}

const isDirectRun = argv[1] !== undefined && argv[1] === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runCli(argv.slice(2)).then(exit);
}
