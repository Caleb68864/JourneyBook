import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseTripText, resolveTrip, validateTrip } from "./trip-schema.js";
import { buildTripAtlas, type TripAtlas } from "./trip-plan.js";
import { estimateTripPages, formatTripPlan, tripBudgetWarning, tripDistanceText, tripLegRows } from "./trip-summary.js";

const fixture = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "data", "fixtures", "trips", "three-stop.yaml");
const source = readFileSync(fixture, "utf8");
const three = (): TripAtlas => buildTripAtlas(resolveTrip(validateTrip(parseTripText(source, "three-stop.yaml"))));

describe("trip atlas summary", () => {
  it("T01: formats distances with rounded miles and kilometres", () => {
    expect([29155, 25619, 5082, 0, 1609.344].map(tripDistanceText)).toEqual([
      "about 18 mi (29 km)", "about 16 mi (26 km)", "about 3 mi (5 km)", "less than 1 mile", "about 1 mi (2 km)",
    ]);
    expect(() => tripDistanceText(-1)).toThrow("Distance must be zero or more.");
    expect(() => tripDistanceText(Number.NaN)).toThrow("Distance must be zero or more.");
  });

  it("T02: builds the three route and address approach rows", () => {
    const rows = tripLegRows(three());
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({ leg: "1", from: "Grand Island NE", to: "Aurora NE", roads: "US-34", via: "", distance: "about 18 mi (29 km)", pages: "L1a, R1, R2, L2" });
    expect(rows[1]).toMatchObject({ roads: "NE-14, I-80", via: "I-80 exit 332, I-80 exit 338" });
    expect(rows[2]).toMatchObject({ leg: "A1", from: "Hampton NE", to: "100 Example Rd, Testville", pages: "L3, L4" });
  });

  it("T03: preserves a supplied leg distance string", () => {
    const atlas = three();
    atlas.legs[0]!.distance = "about 20 miles by road";
    expect(tripLegRows(atlas)[0]!.distance).toBe("about 20 miles by road");
  });

  it("T04: estimates map, front matter, and optional title pages", () => {
    expect(estimateTripPages(three(), { budget: 40, titlePage: false })).toEqual({ stopPages: 5, corridorPages: 3, mapPages: 8, frontPages: 3, answerKeyPages: 1, total: 12, budget: 40, overBudget: false });
    expect(estimateTripPages(three(), { budget: 40, titlePage: true }).total).toBe(13);
  });

  it("T05: sizes challenge keys by stop pairs and omits them when challenges are off", () => {
    const base = three();
    const withStops = (count: number, challenge: boolean): TripAtlas => ({
      ...base,
      challenge,
      stops: Array.from({ length: count }, (_, i) => ({ number: i + 1, label: `Stop ${i + 1}`, kind: "town" as const, center: { lng: i * 0.01, lat: 40 }, pageIds: [`L${i + 1}`] })),
      contract: { ...base.contract, pages: Array.from({ length: count }, (_, i) => ({ ...base.contract.pages[0]!, id: `L${i + 1}` })) },
    });
    expect(estimateTripPages(withStops(12, false), { budget: 200, titlePage: false }).answerKeyPages).toBe(0);
    expect(estimateTripPages(withStops(11, true), { budget: 200, titlePage: false }).answerKeyPages).toBe(1);
    expect(estimateTripPages(withStops(12, true), { budget: 200, titlePage: false }).answerKeyPages).toBe(2);
  });

  it("T06: warns only when the total exceeds the budget", () => {
    const estimate = estimateTripPages(three(), { budget: 40, titlePage: false });
    expect(tripBudgetWarning(estimate)).toBeUndefined();
    expect(tripBudgetWarning(estimateTripPages(three(), { budget: 10, titlePage: false }))).toBe("This trip atlas is about 12 pages, over the 10-page budget. To shorten it, make a city a town, use a coarser corridor scale (scales.corridor), or drop an address.");
  });

  it("T07: formats stops, legs, and the page summary in dry-run style", () => {
    const text = formatTripPlan(three(), estimateTripPages(three(), { budget: 40, titlePage: false }));
    expect(text).toContain("Trip plan: Three Stop Test (tier 2). Nothing fetched, nothing written.");
    expect(text).toContain("  L1  Grand Island NE  city  L1a 1:100,000, L1b 1:50,000");
    expect(text).toContain("  L4  100 Example Rd, Testville  address  L4 7.5-minute (1:24,000)");
    expect(text).toContain("  1  Grand Island NE to Aurora NE  US-34  about 18 mi (29 km)  pages L1a, R1, R2, L2");
    expect(text).toContain("About 12 PDF pages: 8 map pages (5 stop, 3 corridor), 3 front, 1 answer key. Budget 40.\n");
    expect(text.endsWith("About 12 PDF pages: 8 map pages (5 stop, 3 corridor), 3 front, 1 answer key. Budget 40.\n")).toBe(true);
  });

  it("T08: ends an over-budget plan with its warning", () => {
    const atlas = three();
    const estimate = estimateTripPages(atlas, { budget: 10, titlePage: false });
    expect(formatTripPlan(atlas, estimate).endsWith(`${tripBudgetWarning(estimate)}\n`)).toBe(true);
  });

  it("T09: omits the overview when two town stops have one map page", () => {
    const atlas = three();
    const onePage: TripAtlas = {
      ...atlas,
      challenge: false,
      stops: atlas.stops.slice(0, 2).map((stop, i) => ({ ...stop, kind: "town" as const, pageIds: [`L${i + 1}`] })),
      contract: { ...atlas.contract, pages: [{ ...atlas.contract.pages[0]!, id: "L1" }] },
    };
    expect(estimateTripPages(onePage, { budget: 40, titlePage: false }).frontPages).toBe(2);
  });

  it("T62: describes zero and tiny distances as less than one mile", () => {
    expect(tripDistanceText(0)).toBe("less than 1 mile");
    expect(tripDistanceText(160)).toBe("less than 1 mile");
  });

  it("T63: sub-mile distances show both units from the same metres", () => {
    expect(tripDistanceText(805)).toBe("about 0.5 mi (0.8 km)");
    expect(tripDistanceText(500)).toBe("about 0.3 mi (0.5 km)");
    expect(tripDistanceText(2414)).toBe("about 1 mi (2 km)");
    expect(tripDistanceText(1609.3)).toBe("about 1 mi (2 km)");
  });
});
