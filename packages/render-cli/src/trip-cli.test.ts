import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { measurePdfPages } from "@journeybook/pdf-client";
import { convertGazetteer } from "./places.js";
import { prepareTrip, runTrip, runTripLookup } from "./trip-cli.js";
import { runCli } from "./cli.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const trips = join(root, "data", "fixtures", "trips");
const placesFixture = join(root, "data", "fixtures", "places", "gazetteer-sample.txt");
const threeStop = join(trips, "three-stop.yaml");
const ownerShape = join(trips, "owner-shape.yaml");
const capturedOut: string[] = []; const capturedErr: string[] = [];
function capture(): void {
  vi.spyOn(process.stdout, "write").mockImplementation(((chunk: string | Uint8Array) => { capturedOut.push(String(chunk)); return true; }) as typeof process.stdout.write);
  vi.spyOn(process.stderr, "write").mockImplementation(((chunk: string | Uint8Array) => { capturedErr.push(String(chunk)); return true; }) as typeof process.stderr.write);
}
function temp(): string { return mkdtempSync(join(tmpdir(), "journeybook-trip-")); }
afterEach(() => { vi.restoreAllMocks(); capturedOut.length = 0; capturedErr.length = 0; });

describe("trip CLI", () => {
  it("T01: prepares the three-stop plan", () => {
    const result = prepareTrip([threeStop, "--no-places"]);
    expect(result.atlas.contract.pages.map((p) => p.id)).toEqual(["L1a", "L1b", "R1", "R2", "L2", "R3", "L3", "L4"]);
    expect(result.estimate.total).toBe(12); expect(result.input.prebuilt).toBeDefined(); expect(result.input.routeOnAllPages).toBe(true);
    expect(result.input.challenge).toBe(true); expect(result.input.legTable?.rows).toHaveLength(3); expect(result.input.landmarks).toHaveLength(3); expect(result.warnings).toEqual([]);
  });
  it("T02: dry-runs without writing", async () => {
    const dir = temp(); const pdf = join(dir, "trip.pdf"); capture(); const result = await runTrip([threeStop, "--dry-run"]);
    expect(result).toBe(0); expect(capturedOut.join("").trimEnd()).toMatch(/About 12 PDF pages:.*Budget 40\.$/); expect(existsSync(pdf)).toBe(false); expect(readdirSync(dir)).toEqual([]); rmSync(dir, { recursive: true, force: true });
  });
  it("T03: renders the three-stop PDF with trip furniture", async () => {
    const dir = temp(); const pdf = join(dir, "trip.pdf"); capture();
    expect(await runTrip([threeStop, "--out", pdf])).toBe(0);
    const pages = measurePdfPages(readFileSync(pdf)); expect(pages).toHaveLength(12);
    expect(pages[1]!.texts.join("")).toContain("LEGS"); expect(pages[1]!.texts.join("")).toContain("I-80 exit 332");
    const l4Index = ["L1a", "L1b", "R1", "R2", "L2", "R3", "L3", "L4"].indexOf("L4") + 3;
    expect(pages[l4Index]!.texts.join("")).toContain("100 Example Rd, Testville");
    expect(pages.at(-1)!.texts.join("")).toContain("ANSWER KEY"); expect(capturedOut.join("")).toContain("Wrote 8 page(s)");
    rmSync(dir, { recursive: true, force: true });
  });
  it("T04: resolves owner-shape towns and reports provenance", () => {
    const dir = temp(); const tsv = join(dir, "places.tsv"); writeFileSync(tsv, convertGazetteer(readFileSync(placesFixture, "utf8")).text);
    const result = prepareTrip([ownerShape, "--places", tsv]); expect(result.atlas.stops.filter((s) => s.kind === "town")).toHaveLength(3);
    expect(result.notes).toHaveLength(3); expect(result.notes.join("\n")).toContain("Palmer NE: coordinates from the places list (Palmer village, NE).");
    expect(result.warnings.join("\n")).toContain("Example Corner"); rmSync(dir, { recursive: true, force: true });
  });
  it("T05: rejects unresolved owner-shape stops without a places list", async () => {
    capture(); expect(await runTrip([ownerShape, "--no-places", "--dry-run"])).toBe(2);
    expect(capturedErr.join("")).toContain("Trip file failed (3 problem(s))"); expect(capturedErr.join("")).toContain("scripts/fetch-census-places.sh");
  });
  it("T06: warns when the planned pages exceed budget", async () => {
    const dir = temp(); const file = join(dir, "budget.yaml"); writeFileSync(file, `${readFileSync(threeStop, "utf8")}\npageBudget: 10\n`); capture();
    expect(await runTrip([file, "--dry-run"])).toBe(0); expect(capturedErr.join("")).toContain("warning: This trip atlas is about 12 pages, over the 10-page budget."); rmSync(dir, { recursive: true, force: true });
  });
  it("T07: reports missing file, unknown flag and missing output", async () => {
    capture(); expect(await runTrip([join(tmpdir(), "nope.yaml"), "--dry-run"])).toBe(2); expect(capturedErr.join("")).toContain("Cannot read the trip file: nope.yaml.");
    capturedErr.length = 0; expect(await runTrip([threeStop, "--bogus"])).toBe(2); expect(capturedErr.join("")).toContain("trip: unknown flag --bogus");
    capturedErr.length = 0; expect(await runTrip([threeStop])).toBe(2); expect(capturedErr.join("")).toContain("trip needs --out <file.pdf> (or --dry-run)");
  });
  it("T08: looks up only addresses and preserves the source bytes", async () => {
    const dir = temp(); const file = join(dir, "without-coords.yaml"); const source = readFileSync(ownerShape, "utf8").replace("    lat: 41.2000\n    lon: -98.2000\n", ""); writeFileSync(file, source); const before = readFileSync(file);
    const fetch = vi.fn(async (_url: string, _init?: { signal?: AbortSignal }) => ({ ok: true, status: 200, headers: { get: () => null }, body: new Response(JSON.stringify({ result: { addressMatches: [{ matchedAddress: "100 Example Rd, Testville", coordinates: { x: -98.2, y: 41.2 } }] } })).body }));
    capture(); expect(await runTripLookup([file, "--census"], fetch)).toBe(0); const output = capturedOut.join("");
    expect(output).toContain("Asking the US Census geocoder about 1 address(es). Nothing in the trip file will change."); expect(output).toContain("1 match(es)"); expect(output).toContain("lat: 41.200000  lon: -98.200000"); expect(output.match(/town names are not matched/g)).toHaveLength(3);
    expect(fetch).toHaveBeenCalledTimes(1);
    const censusUrl = new URL(String(fetch.mock.calls[0]![0]));
    expect(censusUrl.origin + censusUrl.pathname).toBe("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
    expect(censusUrl.searchParams.get("address")).toBe("100 Example Rd, Testville");
    expect(readFileSync(file)).toEqual(before); rmSync(dir, { recursive: true, force: true });
  });
  it("T09: requires Census consent in direct and dispatched lookup", async () => {
    capture(); const fetch = vi.fn(async () => { throw new Error("unexpected fetch"); });
    expect(await runTripLookup([ownerShape], fetch)).toBe(2); expect(capturedErr.join("")).toContain("trip-lookup sends address text to the US Census geocoder (census.gov). Add --census to agree, or type lat and lon into the file yourself."); expect(fetch).not.toHaveBeenCalled();
    capturedErr.length = 0; const original = globalThis.fetch; globalThis.fetch = (() => { throw new Error("unexpected fetch"); }) as unknown as typeof fetch;
    try { expect(await runCli(["trip-lookup", ownerShape])).toBe(2); } finally { globalThis.fetch = original; }
  });
  it("T10: renders and plans without fetching", async () => {
    const original = globalThis.fetch; globalThis.fetch = (() => { throw new Error("unexpected fetch"); }) as unknown as typeof fetch;
    const dir = temp(); capture();
    try { expect(await runTrip([threeStop, "--dry-run"])).toBe(0); expect(await runTrip([threeStop, "--out", join(dir, "trip.pdf")])).toBe(0); }
    finally { globalThis.fetch = original; rmSync(dir, { recursive: true, force: true }); }
  });
  it("T11: advertises trip commands and imports a local places fixture", async () => {
    const dir = temp(); const out = join(dir, "places.tsv"); capture(); expect(await runCli(["--help"])).toBe(0);
    expect(capturedOut.join("")).toContain("journeybook trip"); expect(capturedOut.join("")).toContain("trip-lookup"); expect(capturedOut.join("")).toContain("places-import");
    expect(await runCli(["places-import", "--from", placesFixture, "--out", out])).toBe(0); expect(readFileSync(out, "utf8")).toContain("state\tname\tkind\tlat\tlon"); rmSync(dir, { recursive: true, force: true });
  });
  it("T12: leaves grid command contract output intact", async () => {
    capture(); expect(await runCli(["grid", "--location", "-98.0045,40.8672", "--scale", "1-50000"])).toBe(0);
    expect(JSON.parse(capturedOut.join("")).pages[0].id).toBe("L1");
  });
});
