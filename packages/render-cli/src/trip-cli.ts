import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { buildTripAtlas, estimateTripPages, formatTripPlan, parseTripText, resolveTrip, tripBudgetWarning, tripLegRows, validateTrip, type ResolvedTrip, type TripPageEstimate, type TripFile, type TripAtlas } from "@journeybook/atlas-core";
import { formatCensusMatches, lookupCensusAddress, type CensusFetch } from "./census.js";
import { findPlaces, loadPlaces as readPlaces, type PlaceRecord } from "./places.js";
import { renderAtlas, type RenderAtlasInput } from "./render.js";

export const MAX_TRIP_FILE_BYTES = 1048576;
const TRIP_LEG_TABLE_TITLE = "Trip legs";
const TRIP_LEG_NOTE = "Distances are straight lines between the points of each leg. The road is a little longer.";
export interface PreparedTrip {
  trip: ResolvedTrip;
  atlas: TripAtlas;
  estimate: TripPageEstimate;
  input: Omit<RenderAtlasInput, "outputPath">;
  notes: string[];
  warnings: string[];
}

/** Reads trip text (YAML or JSON) with the shared parser and validator; `name` picks the format and names errors. */
export function parseTripDocument(text: string, name: string): TripFile {
  if (Buffer.byteLength(text, "utf8") > MAX_TRIP_FILE_BYTES) throw new Error("That trip is larger than 1 MB.");
  return validateTrip(parseTripText(text, name));
}

/** Loads a bounded trip file and applies the shared parser and validator. */
export function loadTripFile(path: string): TripFile {
  let size: number;
  try { size = statSync(path).size; } catch { throw new Error(`Cannot read the trip file: ${basename(path)}.`); }
  if (size > MAX_TRIP_FILE_BYTES) throw new Error("That trip file is larger than 1 MB.");
  let text: string;
  try { text = readFileSync(path, "utf8"); } catch { throw new Error(`Cannot read the trip file: ${basename(path)}.`); }
  return validateTrip(parseTripText(text, basename(path)));
}

/** What `prepareTripFile` takes besides the trip: every command-line flag that changes the plan. */
export interface TripPrepareOptions {
  /** Places list to resolve town names from; undefined resolves nothing (names need lat and lon in the file). */
  places?: readonly PlaceRecord[] | undefined;
  explorer?: string; date?: string;
  basemap?: boolean; tileBaseUrl?: string; tileSourceId?: string; cacheDir?: string; tileMaxZoom?: number;
}

function argsFlags(args: readonly string[]): { file?: string; values: Map<string, string> } {
  const allowed = new Set(["out", "dry-run", "places", "no-places", "explorer", "date", "basemap", "tile-base-url", "tile-source", "tile-cache-dir", "tile-max-zoom"]);
  const values = new Map<string, string>(); let file: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const token = args[i]!;
    if (!token.startsWith("--")) { if (file === undefined) file = token; else throw new Error(`trip: unexpected argument ${token}`); continue; }
    const key = token.slice(2); if (!allowed.has(key)) throw new Error(`trip: unknown flag --${key}`);
    const takesValue = ["out", "places", "explorer", "date", "tile-base-url", "tile-source", "tile-cache-dir", "tile-max-zoom"].includes(key);
    const value = takesValue ? args[++i] : "true";
    if (takesValue && (!value || value.startsWith("--"))) throw new Error(`trip: --${key} needs a value`);
    values.set(key, value!);
  }
  return { file, values };
}

/** Resolves one trip, creates its page plan, and builds the renderer input without network access. */
export function prepareTrip(args: readonly string[]): PreparedTrip {
  const { file, values } = argsFlags(args);
  if (!file) throw new Error("trip needs a trip file: journeybook trip <file.yaml> --out <file.pdf>");
  if (values.has("places") && values.has("no-places")) throw new Error("trip: use either --places or --no-places");
  const trip = loadTripFile(file);
  const records = values.has("no-places") ? undefined : values.has("places") ? readPlaces(values.get("places")) : readPlaces();
  const tileMaxZoomRaw = values.get("tile-max-zoom");
  const tileMaxZoom = tileMaxZoomRaw === undefined ? undefined : Number(tileMaxZoomRaw);
  if (tileMaxZoom !== undefined && (!Number.isInteger(tileMaxZoom) || tileMaxZoom < 0 || tileMaxZoom > 24)) {
    throw new Error(`--tile-max-zoom expects an integer 0–24 (got "${tileMaxZoomRaw}")`);
  }
  return prepareTripFile(trip, {
    places: records,
    ...(values.has("explorer") ? { explorer: values.get("explorer")! } : {}),
    ...(values.has("date") ? { date: values.get("date")! } : {}),
    ...(values.has("basemap") ? { basemap: true } : {}),
    ...(values.has("tile-base-url") ? { tileBaseUrl: values.get("tile-base-url")! } : {}),
    ...(values.has("tile-source") ? { tileSourceId: values.get("tile-source")! } : {}),
    ...(values.has("tile-cache-dir") ? { cacheDir: values.get("tile-cache-dir")! } : {}),
    ...(tileMaxZoom !== undefined ? { tileMaxZoom } : {}),
  });
}

/** The plan and renderer input for an already validated trip. The command line and the worker both come through here. */
export function prepareTripFile(trip: TripFile, options: TripPrepareOptions = {}): PreparedTrip {
  const records = options.places;
  const resolved = resolveTrip(trip, records ? (name) => findPlaces(records as PlaceRecord[], name).map((p) => ({ display: `${p.name}${p.kind ? ` ${p.kind}` : ""}, ${p.state}`, lat: p.lat, lng: p.lon })) : undefined);
  const atlas = buildTripAtlas(resolved);
  const explorerName = options.explorer ?? trip.explorer;
  const atlasDate = options.date ?? trip.date;
  const estimate = estimateTripPages(atlas, { budget: trip.pageBudget, titlePage: Boolean(explorerName || atlasDate) });
  const notes = resolved.places.filter((p) => p.source === "places list").map((p) => `${p.name}: coordinates from the places list (${p.matched}).`);
  const warnings = [...trip.warnings, ...(tripBudgetWarning(estimate) ? [tripBudgetWarning(estimate)!] : [])];
  const locations = atlas.stops.map((s) => ({ center: s.center, label: s.label }));
  const titledContract = { ...atlas.contract, pages: atlas.contract.pages.map((page) => {
    const stop = atlas.stops.find((candidate) => candidate.pageIds.includes(page.id));
    return stop ? { ...page, title: stop.label } : page;
  }) };
  const input: Omit<RenderAtlasInput, "outputPath"> = {
    mode: "location", locations, scalePresetId: atlas.contract.scale.id, tier: atlas.tier, title: trip.title,
    prebuilt: { contract: titledContract, locations, polyline: atlas.polyline }, routeOnAllPages: true, landmarks: atlas.markers,
    challenge: trip.challenge, locatorInset: trip.locatorInset,
    ...(trip.challenge && trip.challengeLevels ? { challengeLevels: trip.challengeLevels as (1 | 2 | 3)[] } : {}),
    ...(trip.challenge && trip.challengeSpacing !== undefined ? { challengeSpacing: trip.challengeSpacing } : {}), overview: true, tableOfContents: true,
    legTable: { title: TRIP_LEG_TABLE_TITLE, note: TRIP_LEG_NOTE, rows: tripLegRows(atlas) },
    ...(explorerName ? { explorerName } : {}), ...(atlasDate ? { atlasDate } : {}),
    ...(options.basemap ? { basemap: true } : {}),
    ...(options.tileBaseUrl ? { tileBaseUrl: options.tileBaseUrl } : {}),
    ...(options.tileSourceId ? { tileSourceId: options.tileSourceId } : {}),
    ...(options.cacheDir ? { cacheDir: options.cacheDir } : {}),
    ...(options.tileMaxZoom !== undefined ? { tileMaxZoom: options.tileMaxZoom } : {}),
  };
  return { trip: resolved, atlas, estimate, input, notes, warnings };
}

/** The plain-text page plan (stops, legs, page estimate) the `--dry-run` flag prints. */
export function tripPlanText(prepared: PreparedTrip): string {
  return formatTripPlan(prepared.atlas, prepared.estimate);
}

/** Renders a trip atlas or prints its no-fetch page plan. */
export async function runTrip(args: readonly string[]): Promise<number> {
  try {
    const { values } = argsFlags(args); const prepared = prepareTrip(args);
    prepared.notes.forEach((line) => process.stderr.write(`${line}\n`));
    prepared.warnings.forEach((line) => process.stderr.write(`warning: ${line}\n`));
    if (values.has("dry-run")) { process.stdout.write(formatTripPlan(prepared.atlas, prepared.estimate)); return 0; }
    const out = values.get("out"); if (!out) throw new Error("trip needs --out <file.pdf> (or --dry-run)");
    const result = await renderAtlas({ ...prepared.input, outputPath: out });
    process.stdout.write(`Wrote ${result.pageCount} page(s) to ${result.outputPath} [${result.contract.pages.map((p) => p.id).join(", ")}]\n`);
    process.stdout.write(`About ${prepared.estimate.total} PDF pages planned; budget ${prepared.estimate.budget}.\n`);
    return 0;
  } catch (error) { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); return 2; }
}

/** Prints address lookup matches only after explicit Census consent; never writes the trip file. */
export async function runTripLookup(args: readonly string[], fetch: CensusFetch = globalThis.fetch as unknown as CensusFetch): Promise<number> {
  if (!args.includes("--census")) { process.stderr.write("trip-lookup sends address text to the US Census geocoder (census.gov). Add --census to agree, or type lat and lon into the file yourself.\n"); return 2; }
  try {
    const file = args.find((arg) => !arg.startsWith("--")); if (!file) throw new Error("trip-lookup needs a trip file.");
    const trip = loadTripFile(file); const addresses = trip.addresses.filter((a) => !a.at); const places = trip.places.filter((p) => !p.at);
    process.stdout.write(`Asking the US Census geocoder about ${addresses.length} address(es). Nothing in the trip file will change.\n`);
    let failures = 0;
    for (const address of addresses) {
      try { process.stdout.write(formatCensusMatches(address.label, await lookupCensusAddress(address.label, fetch))); }
      catch (error) { failures++; process.stdout.write(`"${address.label}": ${error instanceof Error ? error.message : String(error)}\n`); }
    }
    for (const place of places) process.stdout.write(`"${place.name}": town names are not matched by the Census address geocoder; use the places list (scripts/fetch-census-places.sh) or type lat and lon.\n`);
    return failures ? 1 : 0;
  } catch (error) { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); return 2; }
}
