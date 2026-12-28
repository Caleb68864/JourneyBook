import { afterEach, describe, it, expect, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { measurePdfPages } from "@journeybook/pdf-client";
import { geodesicDistanceMeters } from "@journeybook/atlas-core";
import { contractFromArgs, inputFromArgs, runCli } from "./cli.js";
import { assembleContract } from "./render.js";
import { readFileSync } from "node:fs";

const fixture = new URL("../../../data/fixtures/tracks/three-point.gpx", import.meta.url).pathname;
const base = ["--scale", "usgs-7-5-min"];
const captured: string[] = [];
afterEach(() => { vi.restoreAllMocks(); captured.length = 0; });
function intercept(stream: NodeJS.WriteStream): void { vi.spyOn(stream, "write").mockImplementation(((chunk: string | Uint8Array) => { captured.push(String(chunk)); return true; }) as typeof stream.write); }

describe("track CLI", () => {
  it("T05: makes track locations, path and default or disabled table input", () => {
    const input = inputFromArgs(["--track", fixture, "--route", "--tier", "3", "--scale", "usgs-7-5-min"]);
    expect(input.mode).toBe("location"); expect(input.locations).toHaveLength(3); expect(input.route).toBe(true);
    expect(input.routePath).toHaveLength(3); expect(input.waypointTable).toBe(true);
    expect(inputFromArgs(["--track", fixture, "--no-waypoint-table", ...base]).waypointTable).toBe(false);
  });
  it("T06: rejects conflicting flags and invalid stop counts", () => {
    expect(() => inputFromArgs(["--track", fixture, "--locations", "x.csv", ...base])).toThrow("--track cannot be combined with --locations or --location.");
    expect(() => inputFromArgs(["--track", fixture, "--location", "-96.7,40.8", ...base])).toThrow("--track cannot be combined with --locations or --location.");
    expect(() => inputFromArgs(["--track-stops", "8", ...base])).toThrow("--track-stops needs --track.");
    for (const n of ["1", "51"]) expect(() => inputFromArgs(["--track", fixture, "--track-stops", n, ...base])).toThrow("Stops must be a whole number from 2 to 50.");
  });
  it("T07: assembles stops and corridor pages along a bent ordered path", () => {
    const fixtureContract = contractFromArgs(["--track", fixture, "--route", ...base]);
    expect(fixtureContract.pages.slice(0, 3).map((p) => p.id)).toEqual(["L1", "L2", "L3"]);
    const dir = mkdtempSync(join(tmpdir(), "jb-track-bend-"));
    try {
      const file = join(dir, "bend.gpx");
      const points = [[-96.75, 40.8], [-96.5740192379, 40.842], [-96.6, 40.827], [-96.605, 40.818339746], [-96.45, 40.8]];
      writeFileSync(file, `<gpx><trk><name>Bend</name><trkseg>${points.map(([lon, lat]) => `<trkpt lon="${lon}" lat="${lat}"/>`).join("")}</trkseg></trk></gpx>`);
      const bentArgs = ["--track", file, "--track-stops", "2", "--route", ...base];
      const contract = contractFromArgs(bentArgs);
      const corridor = contract.pages.filter((p) => p.id.startsWith("R"));
      expect(corridor.length).toBeGreaterThan(0);
      const bend = { lng: -96.6, lat: 40.827 };
      const centers = corridor.map((page) => ({ lng: (page.bbox[0] + page.bbox[2]) / 2, lat: (page.bbox[1] + page.bbox[3]) / 2 }));
      expect(Math.min(...centers.map((center) => geodesicDistanceMeters(center, bend)))).toBeLessThan(600);
      const pathInput = inputFromArgs(bentArgs);
      expect(pathInput.routePath).toHaveLength(5);
      expect(pathInput.routePath?.some((point) => geodesicDistanceMeters(point, bend) < 600)).toBe(true);
      const stops = pathInput.locations!;
      const straight = assembleContract({ mode: "location", locations: [stops[0]!, stops.at(-1)!], scalePresetId: "usgs-7-5-min", tier: 3, route: true, outputPath: "" }).contract.pages.filter((p) => p.id.startsWith("R"));
      const straightCenters = straight.map((page) => ({ lng: (page.bbox[0] + page.bbox[2]) / 2, lat: (page.bbox[1] + page.bbox[3]) / 2 }));
      expect(straightCenters.every((center) => geodesicDistanceMeters(center, bend) >= 600)).toBe(true);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("T08: lists track flags in help", async () => {
    intercept(process.stdout);
    expect(await runCli(["--help"])).toBe(0);
    expect(captured.join("")).toContain("--track"); expect(captured.join("")).toContain("--track-stops"); expect(captured.join("")).toContain("--no-waypoint-table");
  });
  it("T09: renders and reads back the waypoint table without network access", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jb-track-pdf-"));
    try {
      intercept(process.stdout); intercept(process.stderr);
      const out = join(dir, "track.pdf");
      expect(await runCli(["render", "--track", fixture, "--route", "--scale", "usgs-7-5-min", "--tier", "3", "--no-overview", "--no-toc", "--out", out])).toBe(0);
      const pages = measurePdfPages(readFileSync(out));
      expect(pages.at(-1)!.texts.join("")).toContain("WAYPOINTS");
      expect(pages.at(-1)!.texts.join("")).toContain("14T PL 95682 20255");
      const noTable = join(dir, "no-table.pdf");
      expect(await runCli(["render", "--track", fixture, "--scale", "usgs-7-5-min", "--no-overview", "--no-toc", "--no-waypoint-table", "--out", noTable])).toBe(0);
      expect(measurePdfPages(readFileSync(noTable)).map((p) => p.texts.join("")).join(" ")).not.toContain("WAYPOINTS");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("T10: lets polar coordinates render and marks their grid reference unavailable", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jb-track-polar-"));
    try {
      const kml = join(dir, "polar.kml");
      writeFileSync(kml, `<kml><Document><Placemark><name>Polar</name><Point><coordinates>0,85,0</coordinates></Point></Placemark></Document></kml>`);
      expect(inputFromArgs(["--track", kml, ...base]).trackWaypoints?.[0]?.usng).toBe("not available");
      intercept(process.stdout); intercept(process.stderr);
      const out = join(dir, "polar.pdf");
      expect(await runCli(["render", "--track", kml, ...base, "--no-overview", "--no-toc", "--out", out])).toBe(0);
      expect(measurePdfPages(readFileSync(out)).map((page) => page.texts.join("")).join(" ")).toContain("not available");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("T11: sends parser and picker warnings to stderr one per line", () => {
    const dir = mkdtempSync(join(tmpdir(), "jb-track-warning-"));
    try {
      const gpx = join(dir, "warning.gpx");
      writeFileSync(gpx, `<gpx><trk><trkseg><trkpt lat="40.8" lon="-96.7"/><trkpt lat="40.81" lon="-96.68"/></trkseg></trk><wpt lat="0" lon="0"><name>A</name></wpt><wpt lat="1" lon="1"><name>B</name></wpt><wpt lat="1" lon="1"><name>C</name></wpt></gpx>`);
      intercept(process.stderr);
      inputFromArgs(["--track", gpx, "--track-stops", "2", ...base]);
      expect(captured.join("")).toContain("warning: Requested 2 stops, but all 3 waypoints are kept.\n");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("T12: a track's waypoints are the stops and its line the route; --ignore-waypoints samples the track", () => {
    const dir = mkdtempSync(join(tmpdir(), "jb-track-wpt-"));
    try {
      const gpx = join(dir, "both.gpx");
      writeFileSync(gpx, `<gpx><trk><trkseg><trkpt lat="40.80" lon="-96.70"/><trkpt lat="40.81" lon="-96.68"/><trkpt lat="40.80" lon="-96.66"/><trkpt lat="40.80" lon="-96.60"/></trkseg></trk><wpt lat="40.80" lon="-96.601"><name>End</name></wpt><wpt lat="40.80" lon="-96.699"><name>Start</name></wpt></gpx>`);
      const kept = inputFromArgs(["--track", gpx, ...base]);
      expect(kept.locations?.map((l) => l.label)).toEqual(["Start", "End"]);
      expect(kept.routePath).toHaveLength(4);
      const sampled = inputFromArgs(["--track", gpx, "--ignore-waypoints", "--track-stops", "3", ...base]);
      expect(sampled.locations?.map((l) => l.label)).toEqual(["both 1", "both 2", "both 3"].map((n) => n.replace("both", "Track")));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
