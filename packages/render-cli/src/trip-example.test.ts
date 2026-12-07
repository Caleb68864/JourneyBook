import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createProjector, geodesicDistanceMeters, parseTripText, validateTrip } from "@journeybook/atlas-core";
import { mapBoxOf, measurePdfPages } from "@journeybook/pdf-client";
import { prepareTrip, runTrip } from "./trip-cli.js";
import { runCli } from "./cli.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const example = join(root, "data", "trips", "central-nebraska-example.yaml");
const output: string[] = [];
const errors: string[] = [];
const temp = () => mkdtempSync(join(tmpdir(), "journeybook-trip-"));
function capture(): void {
  vi.spyOn(process.stdout, "write").mockImplementation(((chunk: string | Uint8Array) => { output.push(String(chunk)); return true; }) as typeof process.stdout.write);
  vi.spyOn(process.stderr, "write").mockImplementation(((chunk: string | Uint8Array) => { errors.push(String(chunk)); return true; }) as typeof process.stderr.write);
}
afterEach(() => { vi.restoreAllMocks(); output.length = 0; errors.length = 0; });

describe("repo trip example", () => {
  it("T01: validates the seven town loop and challenge settings", () => {
    const trip = validateTrip(parseTripText(readFileSync(example, "utf8"), example));
    expect(trip.warnings).toEqual([]); expect(trip.tier).toBe(3); expect(trip.challenge).toBe(true);
    expect(trip.places).toHaveLength(7); expect(trip.places.filter((p) => p.kind === "city")).toHaveLength(2); expect(trip.legs).toHaveLength(7);
  });
  it("T02: assigns stop pages once, including the repeated city", () => {
    const { atlas } = prepareTrip([example, "--no-places", "--dry-run"]);
    expect(atlas.stops.map((s) => [s.number, s.label, s.pageIds])).toEqual([
      [1, "Fullerton NE", ["L1"]], [2, "Palmer NE", ["L2"]], [3, "Grand Island NE", ["L3a", "L3b"]],
      [4, "Aurora NE", ["L4"]], [5, "Hampton NE", ["L5"]], [6, "Harvard NE", ["L6"]], [7, "Hastings NE", ["L7a", "L7b"]],
    ]);
    expect(atlas.stops.filter((s) => s.label === "Grand Island NE")).toHaveLength(1);
    expect(atlas.contract.pages.filter((page) => page.id === "L3a" || page.id === "L3b")).toHaveLength(2);
  });
  it("T03: estimates a covering 100 metre plan within the prototype range", () => {
    const { atlas, estimate } = prepareTrip([example, "--no-places", "--dry-run"]);
    const corridors = atlas.contract.pages.filter((p) => p.id.startsWith("R"));
    const mapPages = atlas.contract.pages.length;
    expect(mapPages).toBeGreaterThanOrEqual(17); expect(mapPages).toBeLessThanOrEqual(26);
    expect(mapPages).toBe(21); expect(corridors.length).toBeGreaterThanOrEqual(8); expect(corridors.length).toBeLessThanOrEqual(16);
    expect(atlas.contract.pages.map((p) => p.id)).toEqual(["L1", "R1", "R2", "L2", "R3", "R4", "L3a", "L3b", "R5", "R6", "L4", "R7", "L5", "R8", "L6", "R9", "R10", "L7a", "L7b", "R11", "R12"]);
    for (const leg of atlas.legs) for (let i = 1; i < leg.path.length; i++) {
      const a = leg.path[i - 1]!; const b = leg.path[i]!; const projection = createProjector(a); const p = projection.forward(a); const q = projection.forward(b);
      const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 100));
      for (let k = 0; k <= n; k++) {
        const at = projection.inverse([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]);
        expect(atlas.contract.pages.some((page) => at.lng >= page.bbox[0] && at.lng <= page.bbox[2] && at.lat >= page.bbox[1] && at.lat <= page.bbox[3])).toBe(true);
      }
    }
    expect(estimate.total).toBeGreaterThanOrEqual(20); expect(estimate.total).toBeLessThanOrEqual(40); expect(estimate.overBudget).toBe(false);
  });
  it("T04: reuses the I-80 corridor pages in the reverse direction", () => {
    const { atlas } = prepareTrip([example, "--no-places", "--dry-run"]);
    const forward = atlas.legs.find((l) => l.id === "4")!; const reverse = atlas.legs.find((l) => l.id === "5")!;
    expect(forward.newPageIds.every((id) => reverse.pageIds.includes(id))).toBe(true);
    const forwardPages = atlas.contract.pages.filter((p) => forward.newPageIds.includes(p.id));
    const reverseNew = atlas.contract.pages.filter((p) => reverse.newPageIds.includes(p.id));
    for (const page of reverseNew) for (const prior of forwardPages) {
      const center = (x: typeof page) => ({ lng: (x.bbox[0] + x.bbox[2]) / 2, lat: (x.bbox[1] + x.bbox[3]) / 2 });
      expect(geodesicDistanceMeters(center(page), center(prior))).toBeGreaterThanOrEqual(2000);
    }
  });
  it("T05: keeps the estimated book inside its 40 page budget", () => {
    const { estimate } = prepareTrip([example, "--no-places", "--dry-run"]);
    expect(estimate.total).toBeGreaterThanOrEqual(20); expect(estimate.total).toBeLessThanOrEqual(40); expect(estimate.overBudget).toBe(false);
  });
  it("T06: renders the estimated PDF and prints the leg table and answer key", async () => {
    const dir = temp(); const pdf = join(dir, "trip.pdf"); capture();
    try {
      const { estimate } = prepareTrip([example, "--no-places", "--dry-run"]);
      expect(await runTrip([example, "--no-places", "--out", pdf])).toBe(0);
      const pages = measurePdfPages(readFileSync(pdf)); expect(pages).toHaveLength(estimate.total);
      const legs = pages.find((p) => p.texts.join("").includes("LEGS"))!;
      expect(legs.texts.join("")).toContain("I-80 exit 332"); expect(legs.texts.join("")).toContain("Hampton NE"); expect(legs.texts.join("")).toContain("about");
      expect(pages.at(-1)!.texts.join("")).toContain("ANSWER KEY");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("T07: keeps the map box equal to plain location renders at all example scales", async () => {
    const dir = temp();
    try {
      const { atlas } = prepareTrip([example, "--no-places", "--dry-run"]); const rendered = join(dir, "trip.pdf");
      expect(await runTrip([example, "--no-places", "--out", rendered])).toBe(0);
      const tripPages = measurePdfPages(readFileSync(rendered)); const ids = atlas.contract.pages.map((p) => p.id);
      for (const id of ["L1", "L3a", atlas.contract.pages.find((p) => p.id.startsWith("R"))!.id]) {
        const page = atlas.contract.pages.find((p) => p.id === id)!; const location = atlas.stops.find((s) => s.pageIds.includes(id))?.center ?? {
          lng: (page.bbox[0] + page.bbox[2]) / 2, lat: (page.bbox[1] + page.bbox[3]) / 2,
        };
        const plain = join(dir, `${id}.pdf`);
        expect(await runCli(["render", "--location", `${location.lng},${location.lat}`, "--scale", page.scale!.id, "--tier", "3", "--no-overview", "--no-toc", "--out", plain])).toBe(0);
        const tripIndex = ids.indexOf(id) + 3; const tripBox = mapBoxOf(tripPages[tripIndex]!, 1)!; const plainBox = mapBoxOf(measurePdfPages(readFileSync(plain))[0]!, 1)!;
        for (const key of ["x", "y", "width", "height"] as const) expect(tripBox[key]).toBeCloseTo(plainBox[key], 3);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("T08: renders without basemap in under 60 seconds and reports the dry-run plan", async () => {
    const dir = temp(); const pdf = join(dir, "trip.pdf"); capture();
    try {
      expect(await runTrip([example, "--no-places", "--dry-run"])).toBe(0);
      const started = performance.now();
      expect(await runTrip([example, "--no-places", "--out", pdf])).toBe(0);
      const elapsedSeconds = (performance.now() - started) / 1000;
      expect(elapsedSeconds).toBeLessThan(60);
      expect(output.join("")).toContain("21 map pages"); expect(output.join("")).toContain("About 25 PDF pages");
      console.info(`Central Nebraska example render: ${elapsedSeconds.toFixed(2)} seconds; dry-run output:\n${output[0]}`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
