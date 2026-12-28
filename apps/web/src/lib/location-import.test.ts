import { describe, it, expect } from "vitest";
import type { Location, Project } from "../api/client";
import { buildProjectExport } from "./project-transfer";
import { locationImportNotes, locationImportRoutePath, locationImportToCsv } from "./location-import";

const threePointGpx = `<gpx><trk><name>Ridge Walk</name><trkseg><trkpt lat="40.80" lon="-96.70"><ele>360</ele></trkpt><trkpt lat="40.81" lon="-96.68"/><trkpt lat="40.80" lon="-96.66"/></trkseg></trk></gpx>`;
const threePointKml = `<kml><Document><Placemark><name>Trailhead</name><description>Park here</description><Point><coordinates>-96.70,40.80,0</coordinates></Point></Placemark><Placemark><name>Overlook, east</name><Point><coordinates>-96.68,40.81,0</coordinates></Point></Placemark><Placemark><name>Creek</name><Point><coordinates>-96.66,40.80,0</coordinates></Point></Placemark></Document></kml>`;

describe("locationImportToCsv", () => {
  it("leaves a CSV file exactly as it was", () => {
    const csv = "name,lng,lat\nTrailhead,-96.7,40.8\n";
    expect(locationImportToCsv(csv)).toBe(csv);
  });

  it("T01: converts the three point GPX fixture to the README CSV", () => {
    expect(locationImportToCsv(threePointGpx)).toBe("name,lng,lat,notes,scale,pin,color,zoom\nRidge Walk 1,-96.7,40.8,,,,,\nRidge Walk 2,-96.68,40.81,,,,,\nRidge Walk 3,-96.66,40.8,,,,,\n");
  });

  it("T02: converts the KML fixture and quotes its comma name", () => {
    expect(locationImportToCsv(threePointKml)).toBe("name,lng,lat,notes,scale,pin,color,zoom\nTrailhead,-96.7,40.8,Park here,,,,\n\"Overlook, east\",-96.68,40.81,,,,,\nCreek,-96.66,40.8,,,,,\n");
  });

  it("T03: selects Douglas-Peucker points and names them in order", () => {
    const points = [[-96.70,40.80],[-96.69,40.80],[-96.68,40.81],[-96.67,40.80],[-96.66,40.80]];
    const gpx = `<gpx><trk><name>Prairie Loop</name><trkseg>${points.map(([lon, lat]) => `<trkpt lat="${lat}" lon="${lon}"/>`).join("")}</trkseg></trk></gpx>`;
    expect(locationImportToCsv(gpx, { trackStops: 3 })).toBe("name,lng,lat,notes,scale,pin,color,zoom\nPrairie Loop 1,-96.7,40.8,,,,,\nPrairie Loop 2,-96.68,40.81,,,,,\nPrairie Loop 3,-96.66,40.8,,,,,\n");
  });

  it("T04: keeps JSON arrays, project backups, and plain CSV behavior", () => {
    const csv = "name,lng,lat,notes,scale,pin,color,zoom\nCamp,1,2,,,,,\n";
    expect(locationImportToCsv(csv)).toBe(csv);
    expect(locationImportToCsv('[{"name":"Array place","lng":1,"lat":2}]')).toContain("Array place,1,2");
    expect(locationImportToCsv('{"project":{},"locations":[{"name":"Backup place","lng":3,"lat":4}]}')).toContain("Backup place,3,4");
  });

  it("T05: reports invalid XML roots and names a bad track point", () => {
    expect(() => locationImportToCsv("<html/>")).toThrow("That XML file is not GPX or KML.");
    expect(() => locationImportToCsv('<gpx><trk><trkseg><trkpt lat="x" lon="1"/></trkseg></trk></gpx>')).toThrow("trkpt 1: needs a numeric latitude and longitude in range.");
  });

  it("T06: returns track warnings and no notes for clean tracks or ordinary imports", () => {
    const warned = '<gpx><trk><trkseg><trkpt lat="40" lon="-96"/><trkpt lat="41" lon="-95"/></trkseg></trk><wpt lat="40" lon="-96"><name>A</name></wpt><wpt lat="41" lon="-95"><name>B</name></wpt></gpx>';
    expect(locationImportNotes(warned)).toEqual([]);
    expect(locationImportNotes(warned, { trackStops: 2 })).toEqual([]);
    const three = warned.replace("</gpx>", '<wpt lat="40.5" lon="-95.5"><name>C</name></wpt></gpx>');
    expect(locationImportNotes(three, { trackStops: 2 })).toEqual(["Requested 2 stops, but all 3 waypoints are kept."]);
    expect(locationImportNotes(threePointGpx)).toEqual([]);
    expect(locationImportNotes("[]")).toEqual([]);
    const wpts = '<kml><Placemark><name>A</name><Point><coordinates>1,2</coordinates></Point></Placemark><Placemark><name>B</name><Point><coordinates>3,4</coordinates></Point></Placemark><Placemark><name>C</name><Point><coordinates>5,6</coordinates></Point></Placemark></kml>';
    expect(locationImportNotes(wpts, { trackStops: 2 })).toEqual(["Requested 2 stops, but all 3 waypoints are kept."]);
    expect(locationImportNotes(wpts)).toEqual([]);
    expect(locationImportNotes("name,lng,lat\nA,1,2\n")).toEqual([]);
  });

  it("carries every location field of a project backup, quoting what needs it", () => {
    const project = { name: "P", scalePresetId: "1-100000", orientation: "Portrait", overlap: 0, extent: null } as unknown as Project;
    const locations = [
      {
        name: 'Pawnee "Creek", east',
        lng: -97.5,
        lat: 41.5,
        notes: "gate locked\nafter dark",
        scalePresetId: "usgs-7-5-min",
        pinShape: "star",
        pinColor: "#b03a2e",
        zoomLevels: ["1-100000", "usgs-7-5-min"],
      },
      { name: "Plain", lng: -97, lat: 41, notes: null, scalePresetId: null, pinShape: null, pinColor: null, zoomLevels: null },
    ] as Location[];
    const backup = JSON.stringify(buildProjectExport(project, locations));

    expect(locationImportToCsv(backup)).toBe(
      "name,lng,lat,notes,scale,pin,color,zoom\n" +
        '"Pawnee ""Creek"", east",-97.5,41.5,"gate locked\nafter dark",usgs-7-5-min,star,#b03a2e,1-100000|usgs-7-5-min\n' +
        "Plain,-97,41,,,,,\n",
    );
  });

  it("accepts the engine's own shape, as the CLI loader does", () => {
    const json = JSON.stringify([
      { label: "Home", center: { lng: -96.7, lat: 40.8 }, pin: { shape: "flag", color: "#000000" }, zoom: "1-50000|usgs-7-5-min" },
    ]);
    expect(locationImportToCsv(json)).toBe(
      "name,lng,lat,notes,scale,pin,color,zoom\nHome,-96.7,40.8,,,flag,#000000,1-50000|usgs-7-5-min\n",
    );
  });

  it("does not let a formula-looking CSV cell change its meaning", () => {
    // The server reads this file, not a spreadsheet, so the value must arrive untouched.
    const json = JSON.stringify([{ name: "=SUM(A1)", lng: 1, lat: 2 }]);
    expect(locationImportToCsv(json)).toContain("=SUM(A1),1,2");
  });

  it("tolerates a BOM and leading whitespace before the JSON", () => {
    expect(locationImportToCsv('\uFEFF  [{"name":"A","lng":1,"lat":2}]')).toContain("A,1,2");
  });

  it.each([
    ["broken JSON", "{ not json", /not valid JSON/],
    ["no locations member", '{"project":{}}', /array of locations/],
    ["an empty list", '{"locations":[]}', /no locations/],
    ["an entry that is not an object", "[1]", /locations\[0\]: expected an object/],
    ["a missing coordinate", '[{"name":"A","lng":1}]', /locations\[0\]: needs numeric lng\/lat/],
    ["a non-finite coordinate", '[{"name":"A","lng":"east","lat":2}]', /locations\[0\]: needs numeric lng\/lat/],
  ])("refuses %s, naming the problem", (_name, text, message) => {
    expect(() => locationImportToCsv(text)).toThrow(message);
  });

  it("leaves a missing name for the server to reject with the rest of the file's errors", () => {
    expect(locationImportToCsv('[{"lng":1,"lat":2}]')).toContain("\n,1,2,");
  });
});

describe("locationImportRoutePath", () => {
  it("T20: gives a track's line, and null for a CSV or a single point", () => {
    expect(locationImportRoutePath(threePointGpx)).toEqual([{ lng: -96.7, lat: 40.8 }, { lng: -96.68, lat: 40.81 }, { lng: -96.66, lat: 40.8 }]);
    expect(locationImportRoutePath("name,lng,lat\nTrailhead,-96.7,40.8\n")).toBeNull();
    expect(locationImportRoutePath(`<gpx><wpt lat="40.8" lon="-96.7"><name>One</name></wpt></gpx>`)).toBeNull();
  });
  it("T21: thins a long line to at most 200 points, keeping both ends", () => {
    const pts = Array.from({ length: 5000 }, (_, i) => `<trkpt lat="${40 + Math.sin(i / 50) / 100}" lon="${-96 + i / 10000}"/>`).join("");
    const path = locationImportRoutePath(`<gpx><trk><trkseg>${pts}</trkseg></trk></gpx>`)!;
    expect(path.length).toBeLessThanOrEqual(200);
    expect(path[0]!.lng).toBe(-96);
    expect(path.at(-1)!.lng).toBeCloseTo(-96 + 4999 / 10000, 6);
  });
});
