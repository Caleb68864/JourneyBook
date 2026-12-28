import { describe, expect, it } from "vitest";
import { parseTrackFile } from "./track-parse.js";
import { pickStops, simplifyToCount, stopsToCsv, trackPath, trackToLocationCsv } from "./track-stops.js";
import type { ParsedTrack, TrackPoint } from "./track-parse.js";

const line: TrackPoint[] = [
  { lng: -96.70, lat: 40.80 }, { lng: -96.69, lat: 40.80 }, { lng: -96.68, lat: 40.81 },
  { lng: -96.67, lat: 40.80 }, { lng: -96.66, lat: 40.80 },
];
const track = (points: TrackPoint[], name = "Ridge Walk"): ParsedTrack => ({ format: "gpx", kind: "track", name, line: points, waypoints: [], warnings: [] });
const gpx = `<gpx><trk><name>Ridge Walk</name><trkseg><trkpt lat="40.80" lon="-96.70"><ele>360</ele></trkpt><trkpt lat="40.81" lon="-96.68"/><trkpt lat="40.80" lon="-96.66"/></trkseg></trk></gpx>`;
const kml = `<kml><Document><Placemark><name>Trailhead</name><description>Park here</description><Point><coordinates>-96.70,40.80,0</coordinates></Point></Placemark><Placemark><name>Overlook, east</name><Point><coordinates>-96.68,40.81,0</coordinates></Point></Placemark><Placemark><name>Creek</name><Point><coordinates>-96.66,40.80,0</coordinates></Point></Placemark></Document></kml>`;
function parseCsvLine(row: string): string[] {
  const out: string[] = []; let field = "", quoted = false;
  for (let i = 0; i < row.length; i++) { const c = row[i]!; if (quoted) { if (c === '"' && row[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c; } else if (c === '"') quoted = true; else if (c === ",") { out.push(field); field = ""; } else field += c; }
  out.push(field); return out;
}

describe("track stops", () => {
  it("T01: five-point simplification counts", () => {
    expect(simplifyToCount(line, 2)).toEqual([0, 4]); expect(simplifyToCount(line, 3)).toEqual([0, 2, 4]); expect(simplifyToCount(line, 10)).toEqual([0, 1, 2, 3, 4]);
  });
  it("T02: colinear ties keep lowest indexes", () => {
    const three = [0, 1, 2].map(x => ({ lng: x, lat: 0 })); const five = [0, 1, 2, 3, 4].map(x => ({ lng: x, lat: 0 }));
    expect(simplifyToCount(three, 3)).toEqual([0, 1, 2]); expect(simplifyToCount(five, 3)).toEqual([0, 1, 4]);
  });
  it("T03: deterministic sine selection and bounded large-line work", () => {
    const wave = (n: number) => Array.from({ length: n }, (_, i) => ({ lng: i / 10000, lat: Math.sin(i / 20) / 10000 }));
    const small = wave(1000), selected = simplifyToCount(small, 12);
    expect(selected).toHaveLength(12); expect(selected[0]).toBe(0); expect(selected.at(-1)).toBe(999); expect(new Set(selected).size).toBe(12); expect(simplifyToCount(small, 12)).toEqual(selected);
    const start = performance.now(); expect(simplifyToCount(wave(100000), 50)).toHaveLength(50); expect(performance.now() - start).toBeLessThan(1500);
  });
  it("T04: GPX fixture produces the exact CSV", () => {
    expect(trackToLocationCsv(parseTrackFile(gpx))).toBe("name,lng,lat,notes,scale,pin,color,zoom\nRidge Walk 1,-96.7,40.8,,,,,\nRidge Walk 2,-96.68,40.81,,,,,\nRidge Walk 3,-96.66,40.8,,,,,\n");
  });
  it("T05: KML waypoints preserve names and descriptions", () => {
    expect(trackToLocationCsv(parseTrackFile(kml))).toBe('name,lng,lat,notes,scale,pin,color,zoom\nTrailhead,-96.7,40.8,Park here,,,,\n"Overlook, east",-96.68,40.81,,,,,\nCreek,-96.66,40.8,,,,,\n');
  });
  it("T06: selected stops use source indexes and sequential names", () => {
    expect(stopsToCsv(pickStops(track(line), 3))).toBe("name,lng,lat,notes,scale,pin,color,zoom\nRidge Walk 1,-96.7,40.8,,,,,\nRidge Walk 2,-96.68,40.81,,,,,\nRidge Walk 3,-96.66,40.8,,,,,\n");
    expect(pickStops(track(line), 3).map(s => s.sourceIndex)).toEqual([0, 2, 4]);
  });
  it("T07: stop counts are bounded whole numbers", () => {
    for (const n of [1, 51, 2.5, Number.NaN]) expect(() => pickStops(track(line), n)).toThrow("Stops must be a whole number from 2 to 50.");
    expect(pickStops(track(line), 2)).toHaveLength(2); expect(pickStops(track(line), 50)).toHaveLength(5);
  });
  it("T08: CSV quotes fields and rounds coordinates to six places", () => {
    expect(stopsToCsv([{ name: 'He said "go"\nnorth', lng: -96.123456789, lat: 40, notes: "", sourceIndex: 0 }])).toBe('name,lng,lat,notes,scale,pin,color,zoom\n"He said ""go"" north",-96.123457,40,,,,,\n');
  });
  it("T09: route path is simplified or preserves waypoint order", () => {
    expect(trackPath(track(line), 3)).toEqual([line[0], line[2], line[4]]);
    expect(trackPath(track(Array.from({ length: 1000 }, (_, i) => ({ lng: i, lat: Math.sin(i) }))))).toHaveLength(200);
    expect(trackPath(parseTrackFile(kml))).toEqual([{ lng: -96.7, lat: 40.8 }, { lng: -96.68, lat: 40.81 }, { lng: -96.66, lat: 40.8 }]);
    expect(() => trackPath(track(line), 1)).toThrow("maxPoints must be at least 2.");
  });
  it("T10: empty stop lists cannot be imported", () => { expect(() => stopsToCsv([])).toThrow("No stops to import."); });
  it("T11: fixture CSV rows each contain eight fields", () => {
    for (const csv of [trackToLocationCsv(parseTrackFile(gpx)), trackToLocationCsv(parseTrackFile(kml))]) {
      for (const row of csv.trimEnd().split("\n")) expect(parseCsvLine(row)).toHaveLength(8);
    }
  });
  it("T40: antimeridian simplification matches the equivalent prime-meridian line", () => {
    const across = [{ lng: 179.9, lat: 0 }, { lng: 180, lat: 0.01 }, { lng: -179.9, lat: 0 }];
    const centered = [{ lng: -0.1, lat: 0 }, { lng: 0, lat: 0.01 }, { lng: 0.1, lat: 0 }];
    expect(simplifyToCount(across, 2)).toEqual(simplifyToCount(centered, 2));
    const acrossFour = [{ lng: 179, lat: 0 }, { lng: 179.5, lat: 0.2 }, { lng: -179.5, lat: 0.2 }, { lng: -179, lat: 0 }];
    const centeredFour = [{ lng: -1, lat: 0 }, { lng: -0.5, lat: 0.2 }, { lng: 0.5, lat: 0.2 }, { lng: 1, lat: 0 }];
    expect(simplifyToCount(acrossFour, 3)).toEqual(simplifyToCount(centeredFour, 3));
    const acrossFive = [{ lng: 179, lat: 0 }, { lng: 179.5, lat: 0.3 }, { lng: -179.5, lat: 0.1 }, { lng: -179, lat: 0.2 }, { lng: -178, lat: 1 }];
    const centeredFive = [{ lng: -1, lat: 0 }, { lng: -0.5, lat: 0.3 }, { lng: 0.5, lat: 0.1 }, { lng: 1, lat: 0.2 }, { lng: 2, lat: 1 }];
    expect(simplifyToCount(acrossFive, 3)).toEqual(simplifyToCount(centeredFive, 3));
    expect(simplifyToCount(acrossFive, 3)).toEqual([0, 3, 4]);
  });
  it("T41: high-latitude simplification scales longitude using mean latitude", () => {
    const highLatitude = [
      { lng: 0, lat: 83 }, { lng: 1, lat: 53 }, { lng: 2, lat: 77 },
      { lng: 3, lat: 55 }, { lng: 4, lat: 35 },
    ];
    expect(simplifyToCount(highLatitude, 3)).toEqual([0, 2, 4]);
  });
  it("T42: explicit waypoint count below available waypoints adds a warning", () => {
    const waypoints: ParsedTrack = { format: "kml", kind: "waypoints", name: "Stops", line: [], waypoints: [
      { name: "A", lng: 0, lat: 0, desc: "" }, { name: "B", lng: 1, lat: 0, desc: "" }, { name: "C", lng: 2, lat: 0, desc: "" },
    ], warnings: [] };
    expect(pickStops(waypoints, 2)).toHaveLength(3);
    expect(waypoints.warnings).toEqual(["Requested 2 stops, but all 3 waypoints are kept."]);
  });
  it("T43: refuses a waypoint file with more waypoints than an atlas can hold", () => {
    const many = (n: number): ParsedTrack => ({ format: "kml", kind: "waypoints", name: "Stops", line: [], warnings: [],
      waypoints: Array.from({ length: n }, (_, i) => ({ name: `W${i}`, lng: i / 1000, lat: 0, desc: "" })) });
    expect(pickStops(many(200))).toHaveLength(200);
    expect(() => pickStops(many(201))).toThrow("This file has 201 waypoints, but an atlas holds at most 200 pages.");
  });
});

describe("waypoints alongside a track", () => {
  const withWaypoints = (...w: Array<[string, number, number]>): ParsedTrack => ({
    ...track(line), waypoints: w.map(([name, lng, lat]) => ({ name, lng, lat, desc: `${name} note` })),
  });
  it("T80: the waypoints are the stops, in the order the track passes them", () => {
    // Listed east to west, but the track runs west to east.
    const stops = pickStops(withWaypoints(["Creek", -96.661, 40.8], ["Trailhead", -96.699, 40.8], ["Overlook", -96.68, 40.811]));
    expect(stops.map((s) => s.name)).toEqual(["Trailhead", "Overlook", "Creek"]);
    expect(stops.map((s) => s.notes)).toEqual(["Trailhead note", "Overlook note", "Creek note"]);
    expect(stops.map((s) => s.sourceIndex)).toEqual([1, 2, 0]);
  });
  it("T81: the track stays the route line, and ignoreWaypoints samples the track instead", () => {
    const t = withWaypoints(["A", -96.7, 40.8], ["B", -96.66, 40.8]);
    expect(trackPath(t)).toHaveLength(5);
    expect(pickStops(t, 3, { ignoreWaypoints: true }).map((s) => s.name)).toEqual(["Ridge Walk 1", "Ridge Walk 2", "Ridge Walk 3"]);
  });
  it("T82: one waypoint is not a stop list: the track is sampled", () => {
    expect(pickStops(withWaypoints(["Only", -96.7, 40.8]), 2).map((s) => s.name)).toEqual(["Ridge Walk 1", "Ridge Walk 2"]);
  });
  it("T83: an explicit stop count below the waypoint count is noted, and over 200 refused", () => {
    const t = withWaypoints(["A", -96.7, 40.8], ["B", -96.69, 40.8], ["C", -96.66, 40.8]);
    expect(pickStops(t, 2)).toHaveLength(3);
    expect(t.warnings).toEqual(["Requested 2 stops, but all 3 waypoints are kept."]);
    const many = withWaypoints(...Array.from({ length: 201 }, (_, i): [string, number, number] => [`W${i}`, -96.7, 40.8]));
    expect(() => pickStops(many)).toThrow(/at most 200 pages/);
  });
  it("T84: parsing keeps good waypoints, drops bad ones with a note, and never errors on them", () => {
    const text = '<gpx><trk><trkseg><trkpt lat="40.80" lon="-96.70"/><trkpt lat="40.81" lon="-96.68"/></trkseg></trk>'
      + '<wpt lat="40.80" lon="-96.70"><name>A</name></wpt><wpt lat="x" lon="1"><name>Bad</name></wpt><wpt lat="95" lon="1"><name>High</name></wpt>'
      + '<wpt lat="0" lon="0"><name>Null Island</name></wpt></gpx>';
    const parsed = parseTrackFile(text);
    expect(parsed.waypoints.map((w) => w.name)).toEqual(["A", "Null Island"]);
    expect(parsed.warnings).toEqual(["Skipped 2 waypoint(s) without a usable latitude and longitude."]);
  });
  it("T85: two waypoints between the same two track points still come out in travel order", () => {
    const sparse: ParsedTrack = { ...track([{ lng: -96.70, lat: 40.8 }, { lng: -96.65, lat: 40.8 }, { lng: -96.60, lat: 40.8 }]),
      waypoints: [{ name: "East", lng: -96.64, lat: 40.8, desc: "" }, { name: "West", lng: -96.66, lat: 40.8, desc: "" }] };
    expect(pickStops(sparse).map((s) => s.name)).toEqual(["West", "East"]);
  });
  it("T86: unnamed waypoints (the parser's Waypoint N) do not replace the sampled track", () => {
    const unnamed = { ...track(line), waypoints: [{ name: "Waypoint 1", lng: -96.7, lat: 40.8, desc: "" }, { name: "Waypoint 2", lng: -96.66, lat: 40.8, desc: "" }] };
    expect(pickStops(unnamed, 3)).toHaveLength(3);
    const oneNamed = { ...unnamed, waypoints: [{ name: "Start", lng: -96.7, lat: 40.8, desc: "" }, unnamed.waypoints[1]!] };
    expect(pickStops(oneNamed, 3)).toHaveLength(3);
  });
});
