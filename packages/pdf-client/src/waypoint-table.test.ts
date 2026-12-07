import { describe, it, expect } from "vitest";
import { LETTER_PORTRAIT, SCALE_PRESETS, buildLocationPage, type WorksheetLeg } from "@journeybook/atlas-core";
import { renderAtlasPdfToBuffer } from "./index.js";
import { mapBoxOf, measurePdfPages } from "./pdf-measure.js";

const scale = SCALE_PRESETS.find((p) => p.id === "usgs-7-5-min")!;
const contract = {
  version: 1 as const,
  scale,
  margins: LETTER_PORTRAIT.margins,
  pages: [buildLocationPage({ lng: -96.7, lat: 40.8 }, scale, LETTER_PORTRAIT, "L1", 4)],
};
const rows = [
  { label: "L1", name: "Ridge Walk 1", usng: "14T PL 94024 19100" },
  { label: "L2", name: "Ridge Walk 2", usng: "14T PL 95682 20255" },
  { label: "L3", name: "Ridge Walk 3", usng: "14T PL 97399 19190" },
];
const joined = (page: { texts: string[] }) => page.texts.join("");

describe("waypoint table pages", () => {
  it("T01: prints the three supplied stops on one page", async () => {
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, waypointTable: { title: "Ridge Walk", rows } }));
    expect(pages).toHaveLength(2);
    const text = joined(pages[1]!);
    for (const value of ["WAYPOINTS", "Ridge Walk", "Each stop's place on the map grid. Read the numbers right first, then up.", ...rows.map((r) => r.usng), "USNG coordinates are to the nearest metre."]) expect(text).toContain(value);
  });

  it("T02: absent and empty tables preserve page count and page text", async () => {
    const base = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false }));
    for (const waypointTable of [undefined, { title: "Empty", rows: [] }]) {
      const actual = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, waypointTable }));
      expect(actual.map((p) => p.texts)).toEqual(base.map((p) => p.texts));
    }
  });

  it("T03: repeats headers and keeps all 70 rows intact across pages", async () => {
    const many = Array.from({ length: 70 }, (_, i) => ({ label: `L${i + 1}`, name: `Stop ${i + 1}`, usng: `GRID ${String(i + 1).padStart(2, "0")}` }));
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, waypointTable: { title: "Many stops", rows: many } }));
    const tablePages = pages.slice(1);
    expect(tablePages.length).toBeGreaterThan(1);
    for (const page of tablePages) for (const head of ["Stop", "Name", "USNG"]) expect(joined(page)).toContain(head);
    const all = pages.map(joined).join("");
    for (const row of many) expect(all.split(row.usng)).toHaveLength(2);
  });

  it("T04: clamps a long name to one baseline", async () => {
    const long = "N".repeat(200);
    const page = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, waypointTable: { title: "Long name", rows: [{ label: "L1", name: long, usng: "GRID 01" }, { label: "L2", name: "Next", usng: "GRID 02" }, { label: "L3", name: "After", usng: "GRID 03" }] } }))[1]!;
    const first = page.textItems.find((t) => t.text.includes("N".repeat(10)))!;
    const next = page.textItems.find((t) => t.text === "Next")!;
    const after = page.textItems.find((t) => t.text === "After")!;
    expect(after.y - next.y).toBeCloseTo(next.y - first.y, 3);
  });

  it("T05: leaves the map box and image placements unchanged", async () => {
    const [base, added] = await Promise.all([
      renderAtlasPdfToBuffer({ contract, tableOfContents: false }),
      renderAtlasPdfToBuffer({ contract, tableOfContents: false, waypointTable: { title: "Ridge Walk", rows } }),
    ]);
    const a = measurePdfPages(base)[0]!;
    const b = measurePdfPages(added)[0]!;
    expect(mapBoxOf(b)).toEqual(mapBoxOf(a));
    expect(b.images).toEqual(a.images);
  });

  it("T06: appends waypoint pages before the worksheet and answer key", async () => {
    const leg: WorksheetLeg = { from: "L1 Start", to: "L2 End", gridAzimuth: 36.87, backAzimuth: 216.87, magneticAzimuth: 35.9, gmAngle: 0.97, distanceMeters: 5000, utmZone: 14 };
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, waypointTable: { title: "Ridge Walk", rows }, worksheet: { legs: [leg] } }));
    expect(pages).toHaveLength(4);
    expect(joined(pages[1]!)).toContain("WAYPOINTS");
    expect(joined(pages[2]!)).toContain("WORKSHEET");
    expect(joined(pages[3]!)).toContain("ANSWER KEY");
  });

  it("T07: preserves punctuation and accented names in extracted text", async () => {
    const names = ["Creek & Ridge", "Trail (north)", "Café Creek"];
    const page = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, waypointTable: { title: "Names", rows: names.map((name, i) => ({ label: `L${i + 1}`, name, usng: `GRID ${i + 1}` })) } }))[1]!;
    for (const name of names) expect(joined(page)).toContain(name);
  });
});
