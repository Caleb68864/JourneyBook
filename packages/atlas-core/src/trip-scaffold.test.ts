import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as atlas from "./index.js";
import { SCALE_PRESETS } from "./model.js";

describe("trip module scaffold", () => {
  it("T01: exports trip parsing and resolution functions", () => {
    expect(typeof atlas.readTripYaml).toBe("function");
    expect(typeof atlas.parseTripText).toBe("function");
    expect(typeof atlas.validateTrip).toBe("function");
    expect(typeof atlas.resolveTrip).toBe("function");
    expect(typeof atlas.placeKey).toBe("function");
  });

  it("T02: exports trip planning and summary functions", () => {
    expect(typeof atlas.buildTripAtlas).toBe("function");
    expect(typeof atlas.tripDistanceText).toBe("function");
    expect(typeof atlas.tripLegRows).toBe("function");
    expect(typeof atlas.estimateTripPages).toBe("function");
    expect(typeof atlas.tripBudgetWarning).toBe("function");
    expect(typeof atlas.formatTripPlan).toBe("function");
  });

  it("T03: exports trip constants with the specified values", () => {
    expect(atlas.DEFAULT_TRIP_TITLE).toBe("Trip Atlas");
    expect(atlas.DEFAULT_TRIP_TIER).toBe(2);
    expect(atlas.DEFAULT_TRIP_PAGE_BUDGET).toBe(40);
    expect(atlas.MAX_TRIP_ROUTE).toBe(25);
    expect(atlas.MAX_TRIP_STOPS).toBe(16);
    expect(atlas.MAX_TRIP_LEGS).toBe(24);
    expect(atlas.TRIP_SAMPLE_METERS).toBe(250);
    expect(atlas.TRIP_COVER_REACH).toBe(0.8);
    expect(atlas.TRIP_COVER_INSET).toBe(0.05);
    expect(atlas.MAX_TRIP_STOP_PAGES).toBe(30);
    expect(atlas.TRIP_KEY_PAIRS_PER_PAGE).toBe(10);
    expect(atlas.TRIP_LEG_TABLE_TITLE).toBe("Trip legs");
    expect(atlas.TRIP_LEG_NOTE).toBe("Distances are straight lines between the points of each leg. The road is a little longer.");
  });

  it("T04: exports the default trip scales using known presets", () => {
    expect(atlas.DEFAULT_TRIP_SCALES).toEqual({
      city: ["1-100000", "1-50000"],
      town: ["1-50000"],
      address: ["usgs-7-5-min"],
      corridor: "1-100000",
      approach: "1-50000",
    });
    const ids = new Set(SCALE_PRESETS.map((preset) => preset.id));
    for (const id of [
      ...atlas.DEFAULT_TRIP_SCALES.city,
      ...atlas.DEFAULT_TRIP_SCALES.town,
      ...atlas.DEFAULT_TRIP_SCALES.address,
      atlas.DEFAULT_TRIP_SCALES.corridor,
      atlas.DEFAULT_TRIP_SCALES.approach,
    ]) expect(ids.has(id as (typeof SCALE_PRESETS)[number]["id"])).toBe(true);
  });

  it.each([
    ["Grand Island NE", "grand island ne"],
    ["grand island, ne", "grand island ne"],
    ["  Grand   Island,NE ", "grand island ne"],
    ["Hastings", "hastings"],
  ])("T05: normalizes place key %s", (name, expected) => {
    expect(atlas.placeKey(name)).toBe(expected);
  });

  it("T06: trip source modules do not import the barrel", () => {
    const sourceDir = new URL(".", import.meta.url);
    for (const file of ["trip-yaml.ts", "trip-schema.ts", "trip-plan.ts", "trip-summary.ts"]) {
      const source = readFileSync(fileURLToPath(new URL(file, sourceDir)), "utf8");
      expect(source).not.toMatch(/from\s+["']\.\/index\.js["']/);
    }
  });
});
