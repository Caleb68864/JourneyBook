import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { geodesicDistanceMeters } from "@journeybook/atlas-core";
import { loadTrack } from "./track.js";

const gpx = new URL("../../../data/fixtures/tracks/three-point.gpx", import.meta.url).pathname;
const kml = new URL("../../../data/fixtures/tracks/three-waypoints.kml", import.meta.url).pathname;
describe("loadTrack", () => {
  it("T01: loads the three point fixture and its references", () => {
    const value = loadTrack(gpx, 10);
    expect(value.locations.map((x) => [x.label, x.center])).toEqual([
      ["Ridge Walk 1", { lng: -96.7, lat: 40.8 }], ["Ridge Walk 2", { lng: -96.68, lat: 40.81 }], ["Ridge Walk 3", { lng: -96.66, lat: 40.8 }],
    ]);
    expect(value.path).toHaveLength(3);
    expect(value.waypoints).toEqual([
      { label: "L1", name: "Ridge Walk 1", usng: "14T PL 94024 19100" },
      { label: "L2", name: "Ridge Walk 2", usng: "14T PL 95682 20255" },
      { label: "L3", name: "Ridge Walk 3", usng: "14T PL 97399 19190" },
    ]);
  });
  it("T02: preserves waypoint names and notes through CSV validation", () => {
    const value = loadTrack(kml, 10);
    expect(value.locations.map((x) => [x.label, x.notes])).toEqual([["Trailhead", "Park here"], ["Overlook, east", undefined], ["Creek", undefined]]);
  });
  it("T03: samples 120 points to eight stops while keeping the complete bounded path", () => {
    const dir = mkdtempSync(join(tmpdir(), "jb-track-test-"));
    try {
      const file = join(dir, "many.gpx");
      const points = Array.from({ length: 120 }, (_, i) => `<trkpt lat="40.8" lon="${(-96.7 + i * 0.0001).toFixed(4)}"/>`).join("");
      writeFileSync(file, `<gpx><trk><name>Prairie</name><trkseg>${points}</trkseg></trk></gpx>`);
      const value = loadTrack(file, 8);
      expect(value.locations).toHaveLength(8);
      expect(value.locations[0]!.center).toEqual({ lng: -96.7, lat: 40.8 });
      expect(value.locations[7]!.center).toEqual({ lng: -96.6881, lat: 40.8 });
      expect(value.path).toHaveLength(120);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("T04: reports malformed, missing, and over-size files without leaking directories", () => {
    const dir = mkdtempSync(join(tmpdir(), "jb-track-errors-"));
    try {
      const bad = join(dir, "bad.gpx"); writeFileSync(bad, "not xml");
      expect(() => loadTrack(bad, 10)).toThrow("That file is not valid GPX or KML, so it could not be imported.");
      let missingMessage = "";
      try { loadTrack(join(dir, "missing.gpx"), 10); } catch (error) { missingMessage = (error as Error).message; }
      expect(missingMessage).toContain("Cannot read the track file:");
      expect(missingMessage).toContain("missing.gpx");
      expect(missingMessage).not.toContain(dir);
      const large = join(dir, "large.gpx"); writeFileSync(large, Buffer.alloc(6 * 1024 * 1024));
      expect(() => loadTrack(large, 10)).toThrow("That track file is larger than 5 MB.");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("keeps path endpoints while bounding long paths", () => {
    const value = loadTrack(gpx, 2);
    expect(geodesicDistanceMeters(value.path[0]!, value.path.at(-1)!)).toBeGreaterThan(0);
  });
  it("T20: a waypoint file warns only when a stop count was asked for", () => {
    expect(loadTrack(kml).warnings).toEqual([]);
    expect(loadTrack(kml, 2).warnings).toEqual(["Requested 2 stops, but all 3 waypoints are kept."]);
  });
});
