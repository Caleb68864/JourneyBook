import { describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildLocationPage, LETTER_PORTRAIT, pageBBoxAround, SCALE_PRESETS, type LngLat } from "@journeybook/atlas-core";
import { mapBoxOf, measurePdfPages } from "@journeybook/pdf-client";
import { NON_WIRE_INPUT_FIELDS, assembleContract, buildRouteOverlays, planAtlasRender, renderAtlas, type PrebuiltAtlas, type RenderAtlasInput, type RenderLocation } from "./render.js";
import { inputFromArgs } from "./cli.js";

const aurora = { lng: -98.0045, lat: 40.8672 };
const hampton = { lng: -97.8878, lat: 40.8806 };
const exits: LngLat[] = [{ lng: -98.004, lat: 40.8025 }, { lng: -97.889, lat: 40.802 }];
const locations: RenderLocation[] = [
  { center: aurora, label: "Aurora NE" },
  { center: hampton, label: "Hampton NE" },
];
const polyline: LngLat[] = [aurora, ...exits, hampton];
const byScale = (id: string) => SCALE_PRESETS.find((preset) => preset.id === id)!;

function prebuilt(): PrebuiltAtlas {
  const scale = byScale("1-100000");
  const pages = [
    buildLocationPage(aurora, byScale("1-50000"), LETTER_PORTRAIT, "L1", 2, "Aurora NE"),
    buildLocationPage(hampton, byScale("1-50000"), LETTER_PORTRAIT, "L2", 2, "Hampton NE"),
    {
      id: "R1", bbox: pageBBoxAround({ lng: -97.8887, lat: 40.8207 }, 7884.5, 9684),
      orientation: LETTER_PORTRAIT.orientation, tier: 2 as const, scale, neighbors: {},
    },
  ];
  return { contract: { version: 1, scale, margins: LETTER_PORTRAIT.margins, pages }, locations, polyline };
}

const legTable = {
  title: "Trip legs", note: "Distances are straight lines between the points of each leg. The road is a little longer.",
  rows: [
    { leg: "1", from: "Aurora NE", to: "Hampton NE", roads: "I-80", via: "Exit 332, Exit 338", distance: "about 8 mi", pages: "R1" },
    { leg: "2", from: "Hampton NE", to: "Aurora NE", roads: "I-80", via: "", distance: "about 8 mi", pages: "R1" },
  ],
};

function input(extra: Partial<RenderAtlasInput> = {}): RenderAtlasInput {
  const atlas = prebuilt();
  return { mode: "location", locations, scalePresetId: "1-100000", tier: 2, outputPath: "", prebuilt: atlas, ...extra };
}

describe("prebuilt atlas rendering", () => {
  it("T01: assembles a caller-owned contract and its route metadata", () => {
    const supplied = prebuilt();
    const result = assembleContract({ ...input(), prebuilt: supplied });
    expect(result.contract).toEqual(supplied.contract);
    expect(result.locationList).toEqual(locations);
    expect(result.routePolyline).toEqual(polyline);
  });

  it("T02: checks the prebuilt page cap, duplicate ids, and existing challenge tier validation", () => {
    const original = prebuilt();
    const pages = Array.from({ length: 201 }, (_, i) => ({ ...original.contract.pages[0]!, id: `L${i + 1}` }));
    expect(() => assembleContract({ ...input(), prebuilt: { ...original, contract: { ...original.contract, pages } } }))
      .toThrow("Invalid request: this atlas has 201 pages, exceeding the 200-page limit.");
    const duplicate = { ...original.contract, pages: [original.contract.pages[0]!, { ...original.contract.pages[1]!, id: "L1" }] };
    expect(() => assembleContract({ ...input(), prebuilt: { ...original, contract: duplicate } }))
      .toThrow('Invalid request: page id "L1" appears twice.');
    expect(() => assembleContract({ ...input({ tier: 4, challenge: true }) }))
      .toThrow("Invalid challenge: the Explorer Challenge is for levels 1 to 3 (use --tier 1, 2 or 3).");
  });

  it("T03: renders front matter, prebuilt pages, and the challenge through the PDF pipeline", async () => {
    const dir = mkdtempSync(join(tmpdir(), "journeybook-trip-"));
    try {
      const outputPath = join(dir, "trip.pdf");
      const result = await renderAtlas({ ...input({ outputPath, basemap: false, legTable, challenge: true, locatorInset: true }) });
      const pages = measurePdfPages(readFileSync(outputPath));
      expect(pages).toHaveLength(7);
      const text = pages.map((page) => page.texts.join(""));
      expect(text[0]).toContain("OVERVIEW");
      expect(text[1]).toContain("LEGS");
      expect(text[2]).toContain("CONTENTS");
      expect(text[3]).toContain("Aurora NE");
      expect(text[4]).toContain("Hampton NE");
      expect(text[5]).toContain("R1");
      expect(text[6]).toContain("ANSWER KEY");
      expect(text[3]).toContain("EXPLORER CHALLENGE");
      expect(result.pageCount).toBe(3);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("T04: clips route overlays to corridors by default and every intersected page on request", () => {
    const contract = prebuilt().contract;
    const defaultRoutes = buildRouteOverlays(contract.pages, polyline, locations);
    expect(Object.keys(defaultRoutes)).toEqual(["R1"]);
    expect(defaultRoutes.R1?.stops).toBeDefined();
    const allRoutes = buildRouteOverlays(contract.pages, polyline, locations, true);
    expect(Object.keys(allRoutes)).toEqual(["L1", "L2", "R1"]);
    expect(allRoutes.L1?.stops).toBeUndefined();
    for (const route of Object.values(allRoutes)) for (const point of route.points) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(1);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(1);
    }
  });

  it("T05: counts the leg table in the render plan", () => {
    const withTable = planAtlasRender({ ...input({ legTable }), outputPath: "" });
    expect(withTable.pdfPages).toBe(6);
    expect(withTable.legTable).toBe(true);
    const withoutTable = planAtlasRender(input());
    expect(withoutTable.pdfPages).toBe(5);
    expect(withoutTable.legTable).toBe(false);
  });

  it("T06: preserves the existing route CLI page ids and plan", () => {
    const parsed = inputFromArgs(["--route", "--scale", "1-100000", "--tier", "2", "--location", "-98.342,40.925", "--location", "-98.0045,40.8672", "--location", "-97.8878,40.8806"]);
    const actual = { ...parsed, outputPath: "" };
    expect(assembleContract(actual).contract.pages.map((page) => page.id)).toEqual(["L1", "L2", "L3"]);
    expect(planAtlasRender(actual)).toEqual({
      pages: [{ id: "L1", scale: "1:100,000" }, { id: "L2", scale: "1:100,000" }, { id: "L3", scale: "1:100,000" }],
      pdfPages: 4, titlePage: false, overview: true, tableOfContents: false, legTable: false, tiles: 0, uniqueTiles: 0,
    });
  });

  it("T07: records all non-wire input fields, including the prebuilt additions", () => {
    for (const name of ["onProgress", "signal", "cacheDir", "trackWaypoints", "waypointTable", "prebuilt", "legTable", "routeOnAllPages"]) {
      expect(NON_WIRE_INPUT_FIELDS).toContain(name);
    }
    expect(NON_WIRE_INPUT_FIELDS).not.toContain("routePath"); // on the worker wire since 2026-12-28
  });

  it("T08: keeps the printed map box fixed with the leg table on and off", async () => {
    const dir = mkdtempSync(join(tmpdir(), "journeybook-trip-"));
    try {
      const withoutPath = join(dir, "without.pdf");
      const withPath = join(dir, "with.pdf");
      const shared = { basemap: false, overview: false, tableOfContents: false };
      await renderAtlas({ ...input({ ...shared, outputPath: withoutPath }) });
      await renderAtlas({ ...input({ ...shared, outputPath: withPath, legTable }) });
      const withoutPage = measurePdfPages(readFileSync(withoutPath))[0]!;
      const withTablePage = measurePdfPages(readFileSync(withPath))[1]!;
      expect(mapBoxOf(withoutPage)).toBeDefined();
      expect(mapBoxOf(withTablePage)).toBeDefined();
      const without = mapBoxOf(withoutPage)!;
      const withTable = mapBoxOf(withTablePage)!;
      expect(withTable.x).toBeCloseTo(without.x, 3);
      expect(withTable.y).toBeCloseTo(without.y, 3);
      expect(withTable.width).toBeCloseTo(without.width, 3);
      expect(withTable.height).toBeCloseTo(without.height, 3);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("routePath validation", () => {
  const base = () => input({ route: true });
  it("refuses an over-long path and an out-of-range point; accepts a normal one", () => {
    expect(() => assembleContract({ ...base(), routePath: Array.from({ length: 5001 }, () => ({ lng: -96, lat: 40 })) }))
      .toThrow("Invalid routePath: at most 5000 points.");
    expect(() => assembleContract({ ...base(), routePath: [{ lng: -96, lat: 40 }, { lng: 181, lat: 40 }] }))
      .toThrow("Invalid routePath: every point needs");
    expect(() => assembleContract({ ...base(), routePath: [{ lng: -96, lat: 40 }, { lng: -96, lat: Number.NaN }] }))
      .toThrow("Invalid routePath: every point needs");
  });
});
