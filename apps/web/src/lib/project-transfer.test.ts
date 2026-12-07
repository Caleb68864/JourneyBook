import { describe, it, expect } from "vitest";
import type { Location, Project } from "../api/client";
import { buildProjectExport, legsByPlace, legsByPosition, parseProjectImport } from "./project-transfer";

const PROJECT: Project = {
  id: "p1",
  name: "Sandhills",
  scalePresetId: "1-100000",
  orientation: "Landscape",
  overlap: 0.05,
  explorerName: "Ada",
  atlasDate: "Summer 2026",
  margins: { top: 0.75, right: 0.6, bottom: 0.75, left: 0.9, gutter: 0.25 },
  extent: [-98, 41, -97, 42],
  createdAt: "2026-09-09T00:00:00Z",
  updatedAt: "2026-09-09T00:00:00Z",
  worksheetLegs: [],
  mapTier: null,
  worksheet: false,
  worksheetLandmarks: false,
  challenge: false,
};

const LOCATION: Location = {
  id: "l1",
  projectId: "p1",
  name: "Trailhead",
  lng: -97.5,
  lat: 41.5,
  notes: "gate is locked after dark",
  label: "L1",
  referenceLabel: "see page L1",
  // Non-default on purpose. These four fields arrive from the API and had no
  // member on the web's `Location` type at all; a fixture carrying the defaults
  // would not be able to show whether export drops them.
  category: "Trailhead",
  sourceConfidence: "High",
  geocodedFrom: "Pawnee Creek trailhead",
  geocodeProvider: "nominatim",
  scalePresetId: "usgs-7-5-min",
  pinShape: "star",
  pinColor: "#b03a2e",
  zoomLevels: ["1-100000", "usgs-7-5-min"],
};

describe("project export/import", () => {
  /**
   * Export wrote name/scalePresetId/orientation/overlap/extent — no margins —
   * and import read back only name/scalePresetId/extent, so orientation and
   * overlap were written to the file and dropped on the way in. Since the
   * page-setup fix all three change the printed atlas: margins move the printed
   * map box and with it the page count and the ground each page covers. Exporting
   * an atlas and importing it gave you a different atlas.
   */
  it("[BEHAVIORAL] round-trips every field that changes the printed atlas", () => {
    const file = JSON.parse(JSON.stringify(buildProjectExport(PROJECT, [LOCATION])));
    const parsed = parseProjectImport(file);

    expect(parsed.name).toBe("Sandhills");
    expect(parsed.scalePresetId).toBe("1-100000");
    expect(parsed.extent).toEqual([-98, 41, -97, 42]);
    expect(parsed.pageSetup).toEqual({
      orientation: "Landscape",
      overlap: 0.05,
      margins: PROJECT.margins,
    });
  });

  /**
   * `toMatchObject` ignores every key it is not told about, and the first version
   * of this case named `name`, `notes`, `pinShape` and `zoomLevels` — so `lng` and
   * `lat` appeared nowhere in the file. Renaming the exported longitude field
   * (`lng:` → `lngDROPPED:`) left all 42 web tests green while **every imported
   * location landed at a junk coordinate**: `ProjectListPage.tsx` reads `l.lng`
   * and hands `undefined` straight to `api.locations.create`. The coordinates are
   * the only thing a location *is*, and they were the one field the round-trip
   * guard did not pin. `pinColor` and the per-location `scalePresetId` were
   * unpinned the same way — and "changing a location's scale wipes its custom
   * pin" is a bug this codebase has already had once.
   *
   * So: `toEqual` on the whole record, not `toMatchObject` on a chosen few. A
   * field added to `ExportedLocation` and forgotten in `buildProjectExport` fails
   * here too, which is the point.
   */
  it("[BEHAVIORAL] round-trips a location whole — coordinates included", () => {
    const parsed = parseProjectImport(
      JSON.parse(JSON.stringify(buildProjectExport(PROJECT, [LOCATION]))),
    );
    expect(parsed.locations).toHaveLength(1);

    const round = parsed.locations[0]!;
    // Named first and on their own: a location with no coordinates is not a
    // location, whatever else survived the trip.
    expect(round.lng, "longitude did not survive the round trip").toBe(-97.5);
    expect(round.lat, "latitude did not survive the round trip").toBe(41.5);

    expect(round).toEqual({
      name: "Trailhead",
      lng: -97.5,
      lat: 41.5,
      notes: "gate is locked after dark",
      scalePresetId: "usgs-7-5-min",
      pinShape: "star",
      pinColor: "#b03a2e",
      zoomLevels: ["1-100000", "usgs-7-5-min"],
    });
  });

  it("leaves the API's defaults alone for a file written before page setup was exported", () => {
    // An older export. `pageSetup: null` means "do not PUT anything" — importing a
    // missing overlap as 0 would be a silent edit, not a restore.
    const parsed = parseProjectImport({
      version: 1,
      project: { name: "Old", scalePresetId: "usgs-7-5-min", extent: [-98, 41, -97, 42] },
      locations: [],
    });

    expect(parsed.pageSetup).toBeNull();
    expect(parsed.name).toBe("Old");
  });

  it("ignores values it cannot trust rather than importing them", () => {
    const parsed = parseProjectImport({
      project: {
        name: "  ",
        orientation: "Sideways",
        overlap: 1.5,
        margins: { top: 0.5, right: "x", bottom: 0.5, left: 0.5 },
        extent: [1, 2, 3],
      },
    });

    expect(parsed.name).toBe("Imported Atlas");
    expect(parsed.scalePresetId).toBe("usgs-7-5-min");
    expect(parsed.extent).toBeNull();
    expect(parsed.pageSetup).toBeNull();
  });

  it("defaults a missing gutter to 0 rather than dropping the whole margins block", () => {
    const parsed = parseProjectImport({
      project: { margins: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 } },
    });
    expect(parsed.pageSetup?.margins).toEqual({
      top: 0.5, right: 0.5, bottom: 0.5, left: 0.5, gutter: 0,
    });
  });

  it("survives a file that is not an export at all", () => {
    expect(() => parseProjectImport(null)).not.toThrow();
    expect(parseProjectImport("nonsense").locations).toEqual([]);
  });
});

describe("title page in a project export", () => {
  it("round-trips the explorer name and date", () => {
    const parsed = parseProjectImport(JSON.parse(JSON.stringify(buildProjectExport(PROJECT, []))));
    expect(parsed.titlePage).toEqual({ explorerName: "Ada", atlasDate: "Summer 2026" });
  });

  it("[CONTROL] treats a file without them as saying nothing", () => {
    expect(parseProjectImport({ project: { name: "Old" } }).titlePage).toBeNull();
  });
});

describe("worksheet legs in an export", () => {
  it("[BEHAVIORAL] travel by position and come back onto the imported locations", () => {
    const legs = [{ from: "loc:b", to: "loc:a" }, { from: "loc:a", to: "lm:Water Tower" }, { from: "loc:gone", to: "loc:a" }];
    const byPosition = legsByPosition(legs, [{ id: "a" }, { id: "b" }]);
    expect(byPosition).toEqual([{ from: "L2", to: "L1" }, { from: "L1", to: "lm:Water Tower" }]);
    expect(legsByPlace(byPosition, ["new-a", "new-b"])).toEqual([
      { from: "loc:new-b", to: "loc:new-a" },
      { from: "loc:new-a", to: "lm:Water Tower" },
    ]);
    // A position past the imported locations is dropped, not sent.
    expect(legsByPlace([{ from: "L3", to: "L1" }], ["new-a"])).toEqual([]);
  });

  it("are written by the export and read by the import", () => {
    const exported = buildProjectExport({ ...PROJECT, worksheetLegs: [{ from: "loc:l1", to: "lm:Tower" }] } as never, [{ id: "l1" }] as never);
    expect(exported.project.worksheetLegs).toEqual([{ from: "L1", to: "lm:Tower" }]);
    expect(parseProjectImport(JSON.parse(JSON.stringify(exported))).worksheetLegs).toEqual([{ from: "L1", to: "lm:Tower" }]);
    expect(parseProjectImport({ project: {} }).worksheetLegs).toEqual([]);
  });
});

describe("saved render choices in an export", () => {
  it("T05: exports challenge, imports only booleans, and accepts older backups", () => {
    const exported = buildProjectExport({ ...PROJECT, challenge: true }, []);
    expect(exported.project.challenge).toBe(true);
    expect(parseProjectImport(exported).renderChoices?.challenge).toBe(true);
    expect(parseProjectImport({ project: { challenge: "yes" } }).renderChoices).toBeNull();
    expect(parseProjectImport({ project: {} }).renderChoices).toBeNull();
    const olderChoices = parseProjectImport({ project: { mapTier: 2, worksheet: true } }).renderChoices;
    expect(olderChoices).toEqual({ mapTier: 2, worksheet: true });
    expect(olderChoices).not.toHaveProperty("challenge");
  });

  it("[BEHAVIORAL] are written and read back; an older file carries none", () => {
    const exported = buildProjectExport({ ...PROJECT, mapTier: 4, worksheet: true, worksheetLandmarks: false } as never, []);
    expect(parseProjectImport(JSON.parse(JSON.stringify(exported))).renderChoices).toEqual({ mapTier: 4, worksheet: true, worksheetLandmarks: false, challenge: false });
    expect(parseProjectImport({ project: { mapTier: 9, worksheet: "yes" } }).renderChoices).toBeNull();
  });
});
