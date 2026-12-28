import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { parseTrackFile, trackPath, trackToLocationCsv, type LngLat, type PickStopsOptions } from "@journeybook/atlas-core";
import { formatUsng } from "@journeybook/map-sources";
import { loadLocationsFile } from "./locations.js";
import type { RenderLocation } from "./render.js";

export interface TrackWaypointRow { label: string; name: string; usng: string }
export interface LoadedTrack {
  locations: RenderLocation[];
  path: LngLat[];
  waypoints: TrackWaypointRow[];
  warnings: string[];
}

/** Loads a track through the shared locations validator so imported stops match CSV behavior. */
export function loadTrack(path: string, stopCount?: number, options?: PickStopsOptions): LoadedTrack {
  let bytes: Buffer;
  try { bytes = readFileSync(path); } catch { throw new Error(`Cannot read the track file: ${basename(path)}.`); }
  if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("That track file is larger than 5 MB.");
  const parsed = parseTrackFile(bytes.toString("utf8"));
  const csv = trackToLocationCsv(parsed, stopCount, options);
  const dir = mkdtempSync(join(tmpdir(), "journeybook-track-"));
  try {
    const csvPath = join(dir, "stops.csv");
    writeFileSync(csvPath, csv, "utf8");
    const locations = loadLocationsFile(csvPath);
    const pathPoints = trackPath(parsed);
    const waypoints = locations.map((location, i) => {
      let usng = "not available";
      try { usng = formatUsng(location.center); } catch { /* polar locations have no UTM grid reference */ }
      return { label: `L${i + 1}`, name: location.label ?? "", usng };
    });
    return { locations, path: pathPoints, waypoints, warnings: parsed.warnings };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
