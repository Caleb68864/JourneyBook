import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { convertGazetteer, DEFAULT_PLACES_PATH, findPlaces, loadPlaces, parsePlacesTsv, PLACES_TSV_HEADER, runPlacesImport, splitPlaceName } from "./places.js";

const dir = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => readFileSync(join(dir, "..", "..", "..", "data", "fixtures", "places", name), "utf8");
const tempDirs: string[] = [];
function tempDir(): string { const path = mkdtempSync(join(tmpdir(), "journeybook-trip-")); tempDirs.push(path); return path; }
afterEach(() => { vi.restoreAllMocks(); for (const path of tempDirs.splice(0)) rmSync(path, { recursive: true, force: true }); });

describe("bundled Gazetteer places", () => {
  it("T01: splits known place type suffixes", () => {
    expect(["Grand Island city", "Palmer village", "Anchorage municipality", "Juneau city and borough", "Nashville-Davidson metropolitan government (balance)", "Elk Creek CDP", "Plainname"].map(splitPlaceName)).toEqual([
      { name: "Grand Island", kind: "city" }, { name: "Palmer", kind: "village" }, { name: "Anchorage", kind: "municipality" },
      { name: "Juneau", kind: "city and borough" }, { name: "Nashville-Davidson", kind: "metropolitan government (balance)" }, { name: "Elk Creek", kind: "CDP" }, { name: "Plainname", kind: "" },
    ]);
  });

  it("T02: converts tab Gazetteer rows with stable coordinates and sorting", () => {
    const result = convertGazetteer(fixture("gazetteer-sample.txt"));
    const rows = result.text.trimEnd().split("\n");
    expect(rows[0]).toBe(PLACES_TSV_HEADER);
    expect(rows).toHaveLength(11);
    expect(rows).toContain("NE\tGrand Island\tcity\t40.925\t-98.342");
    expect(result.skipped).toBe(2);
    expect(rows[1]!.startsWith("AK\t")).toBe(true);
  });

  it("T03: converts pipe Gazetteer rows identically", () => {
    expect(convertGazetteer(fixture("gazetteer-sample-pipe.txt")).text).toBe(convertGazetteer(fixture("gazetteer-sample.txt")).text);
  });

  it("T04: reports missing Gazetteer columns and malformed TSV line numbers", () => {
    expect(() => convertGazetteer("USPS\tNAME\tINTPTLONG\nNE\tX\t-98")).toThrow("That file is not a Census Gazetteer places file (no INTPTLAT column).");
    expect(() => parsePlacesTsv("wrong\n")).toThrow("places list line 1:");
    expect(() => parsePlacesTsv(`${PLACES_TSV_HEADER}\nAK\tPalmer`)).toThrow("places list line 2:");
  });

  it("T05: finds exact normalized names with optional state", () => {
    const records = parsePlacesTsv(convertGazetteer(fixture("gazetteer-sample.txt")).text);
    expect(findPlaces(records, "Palmer NE").map((r) => r.state)).toEqual(["NE"]);
    expect(findPlaces(records, "Palmer").map((r) => r.state)).toEqual(["AK", "NE"]);
    expect(findPlaces(records, "palmer, ne").map((r) => r.state)).toEqual(["NE"]);
    expect(findPlaces(records, "Testville NE")).toHaveLength(2);
    expect(findPlaces(records, "Nowhere NE")).toEqual([]);
    expect(findPlaces(records, "Grand Island")).toHaveLength(1);
  });

  it("T06: resolves the optional default path and hides requested paths in errors", () => {
    expect(DEFAULT_PLACES_PATH).toMatch(/data[\\/]places[\\/]us-places\.tsv$/);
    expect(DEFAULT_PLACES_PATH.startsWith("/")).toBe(true);
    if (existsSync(DEFAULT_PLACES_PATH)) {
      // The owner has already generated the optional list, so only the absent-list contract is skipped.
      expect(loadPlaces()).toBeDefined();
    } else {
      expect(loadPlaces()).toBeUndefined();
    }
    expect(() => loadPlaces(join(tempDir(), "missing.tsv"))).toThrow("Cannot read the places list: missing.tsv.");
  });

  it("T07: imports a fixture and reports a missing output flag", () => {
    const path = join(tempDir(), "places.tsv");
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    expect(runPlacesImport(["--from", join(dir, "..", "..", "..", "data", "fixtures", "places", "gazetteer-sample.txt"), "--out", path])).toBe(0);
    expect(readFileSync(path, "utf8")).toBe(convertGazetteer(fixture("gazetteer-sample.txt")).text);
    expect(stdout.mock.calls.map((call) => String(call[0])).join("")).toContain(`Wrote 10 places to ${path} (2 rows skipped).`);
    expect(runPlacesImport(["--from", "gazetteer.txt"])).toBe(2);
    expect(stderr.mock.calls.map((call) => String(call[0])).join("")).toContain("places-import needs --from <gazetteer file> and --out <file.tsv>");
  });

  it("T08: validates the fetch script without running it", () => {
    const script = join(dir, "..", "..", "..", "scripts", "fetch-census-places.sh");
    const text = readFileSync(script, "utf8");
    expect(() => execFileSync("bash", ["-n", script])).not.toThrow();
    expect(text).toContain("Gaz_place_national.zip");
    expect(text).toContain("places-import");
    expect(text).toContain("set -euo pipefail");
    expect(text).toContain("17 U.S.C. 105");
  });
});
