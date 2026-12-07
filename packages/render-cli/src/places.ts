import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PLACES_TSV_HEADER = "state\tname\tkind\tlat\tlon";
const MAX_PLACES_BYTES = 20 * 1024 * 1024;
const MAX_GAZETTEER_BYTES = 100 * 1024 * 1024;
/** Accepted postal abbreviations for places in the bundled US Gazetteer. */
export const US_STATE_CODES: readonly string[] = ("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR").split(" ");
const stateCodeSet = new Set(US_STATE_CODES);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
/** The optional generated list is shared by source and built CLI modules. */
export const DEFAULT_PLACES_PATH = join(ROOT, "data", "places", "us-places.tsv");

export interface PlaceRecord { state: string; name: string; kind: string; lat: number; lng: number; lon: number }

/** Gazetteer type suffixes, ordered so compound kinds are removed first. */
export const PLACE_SUFFIXES: readonly string[] = ["city and borough", "consolidated government (balance)", "metropolitan government (balance)", "unified government (balance)", "urban county", "zona urbana", "comunidad", "municipality", "borough", "village", "city", "town", "CDP"];
function numericCell(value: string | undefined): number | undefined {
  const raw = value?.trim() ?? "";
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) return undefined;
  const number = Number(raw);
  return Number.isFinite(number) ? number : undefined;
}

/** Separates the Gazetteer type suffix from a display name. */
export function splitPlaceName(value: string): { name: string; kind: string } {
  for (const suffix of PLACE_SUFFIXES) {
    const ending = ` ${suffix}`;
    if (value.endsWith(ending)) return { name: value.slice(0, -ending.length), kind: suffix };
  }
  return { name: value, kind: "" };
}

/** Converts a Gazetteer text file into deterministic, compact TSV and counts skipped rows. */
export function convertGazetteer(text: string): { text: string; skipped: number } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const headerLine = lines.find((line) => line.trim() !== "");
  if (headerLine === undefined) throw new Error("That file is not a Census Gazetteer places file (no USPS column).");
  const delimiter = headerLine.includes("|") ? "|" : "\t";
  const header = headerLine.split(delimiter).map((x) => x.trim());
  const indexes = {} as Record<"USPS" | "NAME" | "INTPTLAT" | "INTPTLONG", number>;
  for (const col of ["USPS", "NAME", "INTPTLAT", "INTPTLONG"] as const) {
    const idx = header.indexOf(col);
    if (idx < 0) throw new Error(`That file is not a Census Gazetteer places file (no ${col} column).`);
    indexes[col] = idx;
  }
  const records: PlaceRecord[] = [];
  let skipped = 0;
  const headerIndex = lines.indexOf(headerLine);
  for (const line of lines.slice(headerIndex + 1)) {
    if (!line.trim()) continue;
    const fields = line.split(delimiter);
    const state = fields[indexes.USPS]?.trim() ?? "";
    const rawName = (fields[indexes.NAME] ?? "").replace(/\t/g, " ").trim();
    const lat = numericCell(fields[indexes.INTPTLAT]);
    const lon = numericCell(fields[indexes.INTPTLONG]);
    if (!stateCodeSet.has(state) || !rawName || lat === undefined || lat < -90 || lat > 90 || lon === undefined || lon < -180 || lon > 180) {
      skipped++;
      continue;
    }
    const { name, kind } = splitPlaceName(rawName.replace(/\t/g, " "));
    const longitude = Number(lon.toFixed(6));
    records.push({ state, name, kind, lat: Number(lat.toFixed(6)), lng: longitude, lon: longitude });
  }
  records.sort((a, b) => (a.state < b.state ? -1 : a.state > b.state ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : a.lat - b.lat));
  return { text: `${PLACES_TSV_HEADER}\n${records.map((r) => `${r.state}\t${r.name}\t${r.kind}\t${String(Number(r.lat.toFixed(6)))}\t${String(Number(r.lon.toFixed(6)))}`).join("\n")}${records.length ? "\n" : ""}`, skipped };
}

/** Reads and validates the generated tab-separated place list. */
export function parsePlacesTsv(text: string): PlaceRecord[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0] !== PLACES_TSV_HEADER) throw new Error("places list line 1: expected the places list header");
  const records: PlaceRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line && i === lines.length - 1) continue;
    const fields = line.split("\t");
    const fail = (problem: string): never => { throw new Error(`places list line ${i + 1}: ${problem}`); };
    if (fields.length !== 5) fail("expected 5 tab-separated fields");
    const [state, name, kind, latText, lonText] = fields as [string, string, string, string, string];
    const lat = numericCell(latText); const lon = numericCell(lonText);
    if (!stateCodeSet.has(state)) fail("invalid state code");
    if (!name.trim()) fail("name is required");
    if (lat === undefined || lat < -90 || lat > 90) fail("latitude is out of range");
    if (lon === undefined || lon < -180 || lon > 180) fail("longitude is out of range");
    records.push({ state, name, kind, lat: lat!, lng: lon!, lon: lon! });
  }
  return records;
}

/** Loads the optional list, keeping missing default data distinct from a requested missing file. */
export function loadPlaces(path?: string): PlaceRecord[] | undefined {
  const target = path ?? DEFAULT_PLACES_PATH;
  if (!existsSync(target)) {
    if (path === undefined) return undefined;
    throw new Error(`Cannot read the places list: ${basename(target)}.`);
  }
  if (statSync(target).size > MAX_PLACES_BYTES) throw new Error("The places list is larger than 20 MB.");
  let text: string;
  try { text = readFileSync(target, "utf8"); } catch { throw new Error(`Cannot read the places list: ${basename(target)}.`); }
  return parsePlacesTsv(text);
}

function placeKey(value: string): string { return value.toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim(); }

/** Finds exact normalized names, optionally constrained by a trailing state code. */
export function findPlaces(records: readonly PlaceRecord[], query: string): PlaceRecord[] {
  const words = placeKey(query).split(" ");
  let state: string | undefined;
  if (words.length >= 2 && stateCodeSet.has(words[words.length - 1]!.toUpperCase())) state = words.pop()!.toUpperCase();
  const name = words.join(" ");
  return records.filter((record) => placeKey(record.name) === name && (!state || record.state === state));
}

/** Imports a local Gazetteer file without network access. */
export function runPlacesImport(args: readonly string[]): number {
  let from: string | undefined; let out: string | undefined;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--from") from = args[++i];
    else if (args[i] === "--out") out = args[++i];
  }
  if (!from || !out) { process.stderr.write("places-import needs --from <gazetteer file> and --out <file.tsv>\n"); return 2; }
  try {
    const size = statSync(from).size;
    if (size > MAX_GAZETTEER_BYTES) throw new Error("The Gazetteer file is larger than 100 MB.");
    const converted = convertGazetteer(readFileSync(from, "utf8"));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, converted.text, "utf8");
    const places = Math.max(0, converted.text.split("\n").filter(Boolean).length - 1);
    process.stdout.write(`Wrote ${places} places to ${out} (${converted.skipped} rows skipped).\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
}
