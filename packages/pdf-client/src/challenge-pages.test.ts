import { describe, it, expect } from "vitest";
import {
  LETTER_PORTRAIT, SCALE_PRESETS, buildLocationPage, buildChallenges,
  type AtlasContract, type WorksheetLeg,
} from "@journeybook/atlas-core";
import { renderAtlasPdfToBuffer } from "./index.js";
import { mapBoxOf, measurePdfPages } from "./pdf-measure.js";

const scale = SCALE_PRESETS.find((preset) => preset.id === "usgs-7-5-min")!;
const centers = [
  { lng: -96.7, lat: 40.8 },
  { lng: -96.68, lat: 40.81 },
  { lng: -96.66, lat: 40.8 },
];
const makeContract = (ids = ["L1", "L2", "L3"]): AtlasContract => ({
  version: 1,
  scale,
  margins: LETTER_PORTRAIT.margins,
  pages: ids.map((id, index) => buildLocationPage(centers[index % centers.length]!, scale, LETTER_PORTRAIT, id, 3)),
});
const contract = makeContract();
const challenge = (level: 1 | 2 | 3, c = contract) => ({
  level,
  pages: buildChallenges(c, { level, usngSquare: () => "14T PL 9520" }),
});
const textOf = (page: { texts: string[] }) => page.texts.join("");
const panel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEUlEQVR4nGM4cWkLHDEQxwEAwGEk4Xek1H0AAAAASUVORK5CYII=";
const panels = Object.fromEntries(contract.pages.map((page) => [page.id, panel]));

describe("Explorer Challenge pages", () => {
  it("T01: prints level 3 questions on their matching map pages", async () => {
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, challenge: challenge(3) }));
    const l1 = textOf(pages[0]!);
    const l2 = textOf(pages[1]!);
    expect(l1).toContain("EXPLORER CHALLENGE");
    expect(l1).toContain("1. Which grid square is L2 in? Read right, then up, and write the four numbers.");
    expect(l1).toContain("2. Stand at L1. Which way is L2? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.");
    expect(l1).toContain("3. Use the scale bar. About how far is it from L1 to L2, in kilometres?");
    expect(l2).toContain("Which grid square is L3 in?");
    expect(l2).toContain("Stand at L2. Which way is L3? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.");
    expect(l2).toContain("Use the scale bar. About how far is it from L2 to L3, in kilometres?");
    expect(textOf(pages[2]!)).toContain("NOTES");
    expect(textOf(pages[2]!)).not.toContain("EXPLORER CHALLENGE");
  });

  it("T02: challenge furniture leaves every map box and panel image placement unchanged", async () => {
    const [plain, withChallenge] = await Promise.all([
      renderAtlasPdfToBuffer({ contract, tableOfContents: false, panels }),
      renderAtlasPdfToBuffer({ contract, tableOfContents: false, panels, challenge: challenge(3) }),
    ]);
    const before = measurePdfPages(plain);
    const after = measurePdfPages(withChallenge);
    for (let index = 0; index < contract.pages.length; index++) {
      const a = mapBoxOf(before[index]!);
      const b = mapBoxOf(after[index]!);
      expect(a).toBeDefined();
      expect(b).toBeDefined();
      for (const key of ["x", "y", "width", "height"] as const) expect(b![key]).toBeCloseTo(a![key], 3);
      expect(after[index]!.images).toHaveLength(before[index]!.images.length);
      before[index]!.images.forEach((image, i) => {
        for (const key of ["x", "y", "width", "height"] as const) expect(after[index]!.images[i]![key]).toBeCloseTo(image[key], 3);
      });
    }
  });

  it("T03: challenge heading and question baselines stay between the map and footer", async () => {
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, challenge: challenge(3) }));
    const page = pages[0]!;
    const box = mapBoxOf(page)!;
    const footerBaseline = page.textItems.find((item) => item.text.includes("print check"))!.y;
    const boxTexts = page.textItems.filter((item) => item.text.includes("EXPLORER CHALLENGE") || item.text.includes("Which grid square") || item.text.includes("Stand at") || item.text.includes("Use the scale bar"));
    expect(boxTexts).toHaveLength(4);
    for (const item of boxTexts) {
      // PDF read-back gives baselines; the lower edge of mapBoxOf is above the south label row.
      expect(item.y).toBeGreaterThan(box.y + box.height);
      expect(item.y).toBeLessThan(footerBaseline);
    }
  });

  it("T04: appends the answer key with level 3 answers", async () => {
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, challenge: challenge(3) }));
    const key = textOf(pages.at(-1)!);
    expect(pages.at(-1)!.texts).toContain("ANSWER KEY");
    for (const value of ["Explorer Challenge Answers", "From L1 to L2", "1. 14T PL 9520", "2. northeast", "3. about 2 km", "From L2 to L3", "2. southeast"]) expect(key).toContain(value);
  });

  it("T05: level 1 prints two tasks and omits the level 3 note", async () => {
    const l1 = challenge(1);
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, challenge: l1 }));
    const box = textOf(pages[0]!);
    const key = textOf(pages.at(-1)!);
    expect(box).toContain("1. Which page of the atlas shows L2?");
    expect(box).toContain("2. Stand at L1.");
    expect(box).not.toContain("3. ");
    expect(pages[0]!.textItems.filter((item) => /^[12]\. /.test(item.text))).toHaveLength(2);
    expect(key).toContain("1. L2");
    expect(key).toContain("2. east");
    expect(key).not.toContain("A grid square is named");
    const level3 = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, challenge: challenge(3) }));
    expect(textOf(level3.at(-1)!)).toContain("A grid square is named by the numbers where the lines cross: right first, then up.");
  });

  it("T06: absent and empty challenge options preserve page count and page text", async () => {
    const [plain, absent, empty] = await Promise.all([
      renderAtlasPdfToBuffer({ contract, tableOfContents: false }),
      renderAtlasPdfToBuffer({ contract, tableOfContents: false, challenge: undefined }),
      renderAtlasPdfToBuffer({ contract, tableOfContents: false, challenge: { level: 3, pages: [] } }),
    ]);
    const pages = [plain, absent, empty].map((buffer) => measurePdfPages(buffer));
    expect(pages[1]).toHaveLength(pages[0]!.length);
    expect(pages[2]).toHaveLength(pages[0]!.length);
    for (let i = 0; i < pages[0]!.length; i++) {
      expect(pages[1]![i]!.texts).toEqual(pages[0]![i]!.texts);
      expect(pages[2]![i]!.texts).toEqual(pages[0]![i]!.texts);
    }
  });

  it("T07: appends challenge answers after waypoint and worksheet pages", async () => {
    const legs: WorksheetLeg[] = [{ from: "L1", to: "L2", gridAzimuth: 55, backAzimuth: 235, magneticAzimuth: null, gmAngle: null, distanceMeters: 2020, utmZone: 14 }];
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({
      contract, tableOfContents: false, challenge: challenge(3),
      waypointTable: { title: "Stops", rows: [{ label: "L1", name: "Start", usng: "14T PL 9402" }] },
      worksheet: { legs },
    }));
    const markers = pages.map((page) => page.texts.find((text) => ["WAYPOINTS", "WORKSHEET", "ANSWER KEY"].includes(text)));
    expect(markers.slice(0, 3)).toEqual([undefined, undefined, undefined]);
    expect(markers.indexOf("WAYPOINTS")).toBeGreaterThanOrEqual(3);
    expect(markers.indexOf("WORKSHEET")).toBeGreaterThan(markers.indexOf("WAYPOINTS"));
    expect(markers.at(-1)).toBe("ANSWER KEY");
  });

  it("T08: gives every zoom page for a stop its question", async () => {
    const ladder = makeContract(["L1a", "L1b", "L2a"]);
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract: ladder, tableOfContents: false, challenge: challenge(3, ladder) }));
    expect(textOf(pages[0]!)).toContain("EXPLORER CHALLENGE");
    expect(textOf(pages[1]!)).toContain("EXPLORER CHALLENGE");
    expect(textOf(pages[2]!)).not.toContain("EXPLORER CHALLENGE");
  });

  it("T09: challenge replaces saved notes only on matching pages", async () => {
    const withNotes: AtlasContract = { ...contract, pages: contract.pages.map((page, index) => ({ ...page, notes: index < 2 ? "Saved field note" : "Third page note" })) };
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract: withNotes, tableOfContents: false, challenge: challenge(3, withNotes) }));
    expect(textOf(pages[0]!)).toContain("EXPLORER CHALLENGE");
    expect(textOf(pages[0]!)).not.toContain("Saved field note");
    expect(textOf(pages[2]!)).toContain("Third page note");
  });

  it("T10: a two-digit location label stays on one line inside the challenge block", async () => {
    const twoDigit = makeContract(["L12", "L13"]);
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract: twoDigit, tableOfContents: false, challenge: challenge(3, twoDigit) }));
    const page = pages[0]!;
    const item = page.textItems.find((entry) => entry.text.includes("Which grid square is L13 in?"))!;
    const mapBox = mapBoxOf(page)!;
    expect(item.y).toBeGreaterThan(mapBox.y + mapBox.height);
    expect(item.y).toBeLessThan(page.textItems.find((entry) => entry.text.includes("print check"))!.y);
    expect(page.textItems.filter((entry) => entry.text.includes("Which grid square is L13 in?"))).toHaveLength(1);
    expect(textOf(page)).toContain("L12");
  });

  it("T11: each answer-key sheet repeats its introduction and keeps challenge blocks together", async () => {
    const manyPages = makeContract(Array.from({ length: 10 }, (_, index) => `L${index + 1}`));
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({
      contract: manyPages,
      tableOfContents: false,
      challenge: challenge(3, manyPages),
    }));
    const firstKey = pages.at(-2)!;
    const lastKey = pages.at(-1)!;
    expect(textOf(firstKey)).toContain("Check your answers here. Directions and distances only need to be close.");
    expect(textOf(lastKey)).toContain("Check your answers here. Directions and distances only need to be close.");
    expect(textOf(lastKey)).toContain("A grid square is named by the numbers where the lines cross: right first, then up.");
    expect(textOf(lastKey)).toContain("From L9 to L10");
    expect(textOf(lastKey)).toContain("3. about 3.5 km");
    expect(textOf(firstKey)).not.toContain("From L9 to L10");
  });

  it("T20: with several levels the key names each leg's level and explains the grid only when a leg needs it", async () => {
    const mixed = { level: 3 as const, pages: buildChallenges(contract, { level: 3, levels: [1, 3], usngSquare: () => "14T PL 9520" }) };
    const pages = measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, panels, challenge: mixed }));
    const key = textOf(pages.at(-1)!);
    expect(key).toContain("From L1 to L2 (level 1)");
    expect(key).toContain("From L2 to L3 (level 3)");
    expect(key).toContain("A grid square is named");
    const easy = { level: 3 as const, pages: buildChallenges(contract, { level: 3, levels: [1, 2], usngSquare: () => "x" }) };
    const easyKey = textOf(measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, panels, challenge: easy })).at(-1)!);
    expect(easyKey).toContain("From L1 to L2 (level 1)");
    expect(easyKey).not.toContain("A grid square is named");
    // A level-3 book with no level-3 leg does not explain the grid.
    const noGrid = { level: 3 as const, pages: buildChallenges(contract, { level: 3, levels: [1, 1], usngSquare: () => "x" }) };
    expect(textOf(measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, panels, challenge: noGrid })).at(-1)!)).not.toContain("A grid square is named");
    // One level throughout reads as before: no level labels.
    expect(textOf(measurePdfPages(await renderAtlasPdfToBuffer({ contract, tableOfContents: false, panels, challenge: challenge(2) })).at(-1)!)).not.toContain("(level");
  });
});
