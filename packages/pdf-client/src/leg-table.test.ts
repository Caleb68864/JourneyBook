import { describe, it, expect } from "vitest";
import { LETTER_PORTRAIT, SCALE_PRESETS, buildLocationPage, type AtlasContract, type AtlasOverview } from "@journeybook/atlas-core";
import { renderAtlasPdfToBuffer } from "./index.js";
import { mapBoxOf, measurePdfPages } from "./pdf-measure.js";

const scale = SCALE_PRESETS.find((p) => p.id === "1-50000")!;
const contract: AtlasContract = {
  version: 1,
  scale,
  margins: LETTER_PORTRAIT.margins,
  pages: [
    buildLocationPage({ lng: -98.0, lat: 40.6 }, scale, LETTER_PORTRAIT, "L1", 2, "Aurora NE"),
    buildLocationPage({ lng: -98.1, lat: 40.6 }, scale, LETTER_PORTRAIT, "L2", 2, "Hampton NE"),
    buildLocationPage({ lng: -98.2, lat: 40.6 }, scale, LETTER_PORTRAIT, "L3", 2, "Harvard NE"),
  ],
};
const overview: AtlasOverview = { bbox: [-99, 40, -97, 42], pages: [] };
const panel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEUlEQVR4nGM4cWkLHDEQxwEAwGEk4Xek1H0AAAAASUVORK5CYII=";
const first = {
  leg: "1", from: "Aurora NE", to: "Hampton NE", roads: "NE-14, I-80",
  via: "I-80 exit 332, I-80 exit 338", distance: "about 16 mi (26 km)", pages: "L1, R1, L2",
};
const second = { leg: "A1", from: "Hampton NE", to: "100 Example Rd, Testville", roads: "US-34", via: "Main St", distance: "about 2 mi (3 km)", pages: "L2, A1" };
const table = { title: "Trip legs", note: "Follow the roads and check the pages as you go.", rows: [first, second] };
const joined = (page: { texts: string[] }) => page.texts.join("");
const render = (extra: Partial<Parameters<typeof renderAtlasPdfToBuffer>[0]>) =>
  renderAtlasPdfToBuffer({ contract, title: "Nebraska Trip", tableOfContents: true, notes: false, ...extra });

describe("trip leg table front matter", () => {
  it("T01: prints the table heading, columns, both route rows and note", async () => {
    const pages = measurePdfPages(await render({ tableOfContents: false, legTable: table }));
    expect(joined(pages[0]!)).toContain("LEGS");
    for (const value of ["Trip legs", "Leg", "From", "To", "Roads", "Via", "About", "Pages", ...Object.values(first), "A1", "Hampton NE", "100 Example...", "US-34", "Main St", "about 2 mi (3 km)", "L2, A1", table.note]) {
      expect(joined(pages[0]!)).toContain(value);
    }
  });

  it("T02: orders overview, legs, contents and maps", async () => {
    const withOverview = { ...overview, pages: [{ id: "L1", x: 0, y: 0, w: 0.5, h: 0.5 }] } as AtlasOverview;
    const pages = measurePdfPages(await render({ overview: withOverview, legTable: table }));
    expect(joined(pages[0]!)).toContain("OVERVIEW");
    expect(joined(pages[1]!)).toContain("LEGS");
    expect(joined(pages[2]!)).toContain("CONTENTS");
    expect(joined(pages[3]!)).toContain("L1");
  });

  it("T03: shifts contents, map labels and footer numbers by one", async () => {
    const without = measurePdfPages(await render({}));
    const withLegs = measurePdfPages(await render({ legTable: table }));
    const contents = joined(withLegs.find((page) => joined(page).includes("CONTENTS"))!);
    expect(contents).toContain("L2Hampton NE4");
    expect(joined(withLegs[3]!)).toContain("Hampton NE");
    expect(joined(withLegs[3]!)).toContain("4");
    expect(joined(without[2]!)).toContain("Hampton NE");
    const footerNumber = (page: (typeof withLegs)[number]) => page.textItems
      .filter((item) => item.y > 740 && /^[0-9]+$/.test(item.text))
      .map((item) => Number(item.text))
      .find((number) => number === 3 || number === 4);
    expect(footerNumber(withLegs[3]!)).toBe(4);
    expect(footerNumber(without[2]!)).toBe(3);
    expect(footerNumber(withLegs[3]!)! - footerNumber(without[2]!)!).toBe(1);
  });

  it("T04: absent and empty tables preserve page count and page texts", async () => {
    const baseline = measurePdfPages(await render({}));
    for (const legTable of [undefined, { title: "Empty", note: "", rows: [] }]) {
      const actual = measurePdfPages(await render({ legTable }));
      expect(actual.map((page) => page.texts)).toEqual(baseline.map((page) => page.texts));
    }
  });

  it("T05: fits 24 rows and summarizes excess rows on one page", async () => {
    const rows = Array.from({ length: 24 }, (_, i) => ({ ...first, leg: `T${i + 1}` }));
    const all = measurePdfPages(await render({ tableOfContents: false, legTable: { ...table, rows } }));
    const legPages = all.filter((page) => joined(page).includes("LEGS"));
    expect(legPages).toHaveLength(1);
    for (const row of rows) expect(joined(legPages[0]!)).toContain(row.leg);
    const thirty = measurePdfPages(await render({ tableOfContents: false, legTable: { ...table, rows: Array.from({ length: 30 }, (_, i) => ({ ...first, leg: `T${i + 1}` })) } }));
    const overflowPage = thirty.find((page) => joined(page).includes("LEGS"))!;
    expect(joined(overflowPage)).toContain("and 7 more legs");
    for (let i = 1; i <= 23; i++) expect(joined(overflowPage)).toContain(`T${i}`);
    expect(joined(overflowPage)).not.toContain("T24");
  });

  it("T06: clamps a long Roads cell and keeps the next row baseline", async () => {
    const long = "R".repeat(120);
    const page = measurePdfPages(await render({ tableOfContents: false, legTable: { ...table, rows: [{ ...first, roads: long }, { ...second, leg: "2" }] } }))[0]!;
    const longText = page.textItems.find((item) => item.text.includes("RRR"))!;
    expect(longText.text.length).toBeLessThan(120);
    expect(longText.text.endsWith("...")).toBe(true);
    const nextRow = page.textItems.find((item) => item.text === "2")!;
    const firstLeg = page.textItems.find((item) => item.text === "1")!;
    expect(nextRow.y - firstLeg.y).toBeCloseTo(18.2, 1);
  });

  it("T07: keeps map boxes and image placements unchanged", async () => {
    const panels = Object.fromEntries(contract.pages.map((page) => [page.id, panel]));
    const [base, withLegs] = await Promise.all([render({ panels }), render({ panels, legTable: table })]);
    const a = measurePdfPages(base).slice(1, 4);
    const b = measurePdfPages(withLegs).slice(2, 5);
    expect(b).toHaveLength(a.length);
    for (let i = 0; i < a.length; i++) {
      const left = mapBoxOf(a[i]!);
      const right = mapBoxOf(b[i]!);
      expect(left).toBeDefined();
      expect(right).toBeDefined();
      if (left && right) {
        for (const key of ["x", "y", "width", "height"] as const) expect(right[key]).toBeCloseTo(left[key], 3);
      }
      expect(b[i]!.images).toEqual(a[i]!.images);
    }
  });

  it("T08: orders title, overview, legs, contents and maps", async () => {
    const withOverview = { ...overview, pages: [{ id: "L1", x: 0, y: 0, w: 0.5, h: 0.5 }] } as AtlasOverview;
    const pages = measurePdfPages(await render({ explorerName: "Ada", overview: withOverview, legTable: table }));
    expect(joined(pages[0]!)).toContain("JOURNEY BOOK");
    expect(joined(pages[1]!)).toContain("OVERVIEW");
    expect(joined(pages[2]!)).toContain("LEGS");
    expect(joined(pages[3]!)).toContain("CONTENTS");
    expect(joined(pages[4]!)).toContain("L1");
  });
});
