import { MAX_ATLAS_PAGES, type LngLat } from "./model.js";
import type { ParsedTrack, TrackPoint, TrackWaypoint } from "./track-parse.js";

/** Default number of locations selected from a track. */
export const DEFAULT_TRACK_STOPS = 10;
/** Smallest supported number of selected track locations. */
export const MIN_TRACK_STOPS = 2;
/** Largest supported number of selected track locations. */
export const MAX_TRACK_STOPS = 50;

/** A selected location along an imported track. */
export interface TrackStop { name: string; lng: number; lat: number; notes: string; sourceIndex: number }

/** Selects representative source indexes from a line. */
export function simplifyToCount(line: readonly TrackPoint[], count: number): number[] {
  if (line.length < 2) return line.map((_, i) => i);
  const target = Math.max(2, Math.min(line.length, Math.trunc(count)));
  const lat0 = line[0]!.lat, lng0 = line[0]!.lng;
  const meanLat = line.reduce((sum, p) => sum + p.lat, 0) / line.length;
  const scaleX = Math.cos(meanLat * Math.PI / 180) * 111319.49, scaleY = 111319.49;
  const xs = line.map(p => {
    const delta = p.lng - lng0;
    const wrappedDelta = ((delta + 180) % 360 + 360) % 360 - 180;
    return wrappedDelta * scaleX;
  });
  const ys = line.map(p => (p.lat - lat0) * scaleY);
  const distance = (i: number, a: number, b: number): number => {
    const dx = xs[b]! - xs[a]!, dy = ys[b]! - ys[a]!;
    if (dx === 0 && dy === 0) return Math.hypot(xs[i]! - xs[a]!, ys[i]! - ys[a]!);
    return Math.abs(dx * (ys[a]! - ys[i]!) - (xs[a]! - xs[i]!) * dy) / Math.hypot(dx, dy);
  };
  interface Candidate { index: number; score: number; left: number; right: number }
  const best = (left: number, right: number): Candidate | undefined => {
    if (right - left < 2) return undefined;
    let index = left + 1, score = -1;
    for (let i = left + 1; i < right; i++) { const d = distance(i, left, right); if (d > score) { score = d; index = i; } }
    return { index, score, left, right };
  };
  const kept = new Set<number>([0, line.length - 1]);
  const spans: Candidate[] = [];
  const first = best(0, line.length - 1); if (first) spans.push(first);
  while (kept.size < target && spans.length) {
    let bi = 0;
    for (let i = 1; i < spans.length; i++) if (spans[i]!.score > spans[bi]!.score || (spans[i]!.score === spans[bi]!.score && spans[i]!.index < spans[bi]!.index)) bi = i;
    const [chosen] = spans.splice(bi, 1); if (!chosen) break;
    kept.add(chosen.index);
    const l = best(chosen.left, chosen.index), r = best(chosen.index, chosen.right);
    if (l) spans.push(l); if (r) spans.push(r);
  }
  return [...kept].sort((a, b) => a - b);
}

/**
 * Waypoints that came with a track, in the order the track passes them: each is placed at its
 * nearest stretch of track (flat-earth distance, longitude wrapped), ties keep file order.
 */
export function waypointsAlongTrack(track: ParsedTrack): TrackWaypoint[] {
  const line = track.line;
  const lat0 = line.reduce((sum, p) => sum + p.lat, 0) / line.length;
  const kx = Math.cos(lat0 * Math.PI / 180);
  // Position along the line: segment index plus the fraction along it, so two waypoints between the same
  // two track points still come out in travel order.
  const nearest = (w: TrackWaypoint): number => {
    let best = 0, bestD = Infinity;
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i]!, b = line[i + 1]!;
      const wrap = (d: number): number => ((d + 180) % 360 + 360) % 360 - 180;
      const ax = 0, ay = 0, bx = wrap(b.lng - a.lng) * kx, by = b.lat - a.lat;
      const px = wrap(w.lng - a.lng) * kx, py = w.lat - a.lat;
      const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
      const d = (px - t * bx) ** 2 + (py - t * by) ** 2;
      if (d < bestD - 1e-18) { bestD = d; best = i + t; }
    }
    return best;
  };
  return track.waypoints.map((w, order) => ({ w, order, at: nearest(w) }))
    .sort((a, b) => a.at - b.at || a.order - b.order).map(v => v.w);
}

/** How many of the track's waypoints carry a name from the file (not the parser's "Waypoint N" stand-in). */
function namedWaypoints(track: ParsedTrack): number {
  return track.waypoints.filter((w) => !/^Waypoint \d+$/.test(w.name)).length;
}

/** Options for {@link pickStops}. */
export interface PickStopsOptions {
  /** Use the track's own simplified points as stops even when the file also names waypoints. */
  ignoreWaypoints?: boolean;
}

/** Chooses named stops from a parsed track. */
export function pickStops(track: ParsedTrack, requestedCount?: number, options: PickStopsOptions = {}): TrackStop[] {
  const count = requestedCount ?? DEFAULT_TRACK_STOPS;
  if (!Number.isInteger(count) || count < MIN_TRACK_STOPS || count > MAX_TRACK_STOPS) throw new Error("Stops must be a whole number from 2 to 50.");
  if (track.kind === "waypoints") {
    if (track.waypoints.length > MAX_ATLAS_PAGES) {
      throw new Error(`This file has ${track.waypoints.length} waypoints, but an atlas holds at most ${MAX_ATLAS_PAGES} pages. Remove waypoints and import again.`);
    }
    if (requestedCount !== undefined && count < track.waypoints.length) {
      track.warnings.push(`Requested ${count} stops, but all ${track.waypoints.length} waypoints are kept.`);
    }
    return track.waypoints.map((p, sourceIndex) => ({ name: p.name, lng: p.lng, lat: p.lat, notes: p.desc, sourceIndex }));
  }
  if (namedWaypoints(track) >= 2 && !options.ignoreWaypoints) {
    // A track with named waypoints: the waypoints are the stops (the person marked them), in the
    // order the track passes them. The track itself is the route line (see trackPath).
    if (track.waypoints.length > MAX_ATLAS_PAGES) {
      throw new Error(`This file has ${track.waypoints.length} waypoints, but an atlas holds at most ${MAX_ATLAS_PAGES} pages. Remove waypoints and import again.`);
    }
    if (requestedCount !== undefined && count < track.waypoints.length) {
      track.warnings.push(`Requested ${count} stops, but all ${track.waypoints.length} waypoints are kept.`);
    }
    return waypointsAlongTrack(track).map((p) => ({ name: p.name, lng: p.lng, lat: p.lat, notes: p.desc, sourceIndex: track.waypoints.indexOf(p) }));
  }
  return simplifyToCount(track.line, count).map((sourceIndex, n) => {
    const p = track.line[sourceIndex]!;
    return { name: `${track.name} ${n + 1}`, lng: p.lng, lat: p.lat, notes: "", sourceIndex };
  });
}

/** Serializes selected stops as location-import CSV. */
export function stopsToCsv(stops: readonly TrackStop[]): string {
  if (!stops.length) throw new Error("No stops to import.");
  const field = (v: string): string => /[,"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const number = (v: number): string => String(Number(v.toFixed(6)));
  const rows = stops.map(s => [s.name.replace(/[\r\n]+/g, " "), number(s.lng), number(s.lat), s.notes.replace(/[\r\n]+/g, " "), "", "", "", ""].map(field).join(","));
  return `name,lng,lat,notes,scale,pin,color,zoom\n${rows.join("\n")}\n`;
}

/** Serializes the selected points of a track as location-import CSV. */
export function trackToLocationCsv(track: ParsedTrack, count?: number, options?: PickStopsOptions): string {
  return stopsToCsv(pickStops(track, count, options));
}

/** Returns a bounded track path for route rendering. */
export function trackPath(track: ParsedTrack, maxPoints = 200): LngLat[] {
  if (maxPoints < 2) throw new Error("maxPoints must be at least 2.");
  if (track.kind === "waypoints") return track.waypoints.map(({ lng, lat }) => ({ lng, lat }));
  return simplifyToCount(track.line, Math.min(maxPoints, track.line.length)).map(i => ({ ...track.line[i]! }));
}
