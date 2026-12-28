import { describe, expect, it } from "vitest";
import { buildLocationPage } from "./grid.js";
import { LETTER_PORTRAIT } from "./page.js";
import { SCALE_PRESETS } from "./index.js";
import type { AtlasContract, LngLat } from "./model.js";
import { buildChallenges, challengeSettingsError, challengeStops, compassPoint, distanceAnswer, levelForLeg } from "./challenge.js";

const scale = SCALE_PRESETS.find((preset) => preset.id === "usgs-7-5-min")!;
const contractFor = (ids = ["L1", "L2", "L3"]): AtlasContract => ({
  version: 1,
  scale,
  margins: LETTER_PORTRAIT.margins,
  pages: ids.map((id, index) => buildLocationPage([
    { lng: -96.70, lat: 40.80 }, { lng: -96.68, lat: 40.81 }, { lng: -96.66, lat: 40.80 },
  ][Math.min(index, 2)]!, scale, LETTER_PORTRAIT, id, 3)),
});
const square = (point: LngLat) => point.lng < -96.67 ? "14T PL 9520" : point.lng < -96.65 ? "14T PL 9719" : "?";
const options = (level: 1 | 2 | 3) => ({ level, usngSquare: square });

describe("Explorer Challenge", () => {
  it("T01: challenge stops use ordered page bbox centres", () => {
    const stops = challengeStops(contractFor());
    expect(stops.map(({ label }) => label)).toEqual(["L1", "L2", "L3"]);
    expect(stops[0]!.center.lng).toBeCloseTo(-96.70, 4);
    expect(stops[0]!.center.lat).toBeCloseTo(40.80, 4);
    expect(stops[1]!.center.lng).toBeCloseTo(-96.68, 4);
    expect(stops[1]!.center.lat).toBeCloseTo(40.81, 4);
    expect(stops[2]!.center.lng).toBeCloseTo(-96.66, 4);
    expect(stops[2]!.center.lat).toBeCloseTo(40.80, 4);
  });

  it("T02: level 3 reproduces the worked-example tasks", () => {
    const results = buildChallenges(contractFor(), options(3));
    expect(results.every((r) => r.level === 3)).toBe(true);
    expect(results.map(({ level: _level, ...rest }) => rest)).toEqual([
      { from: "L1", to: "L2", pageIds: ["L1"], tasks: [
        { kind: "grid-square", prompt: "Which grid square is L2 in? Read right, then up, and write the four numbers.", answer: "14T PL 9520" },
        { kind: "direction", prompt: "Stand at L1. Which way is L2? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.", answer: "northeast" },
        { kind: "distance", prompt: "Use the scale bar. About how far is it from L1 to L2, in kilometres?", answer: "about 2 km" },
      ] },
      { from: "L2", to: "L3", pageIds: ["L2"], tasks: [
        { kind: "grid-square", prompt: "Which grid square is L3 in? Read right, then up, and write the four numbers.", answer: "14T PL 9719" },
        { kind: "direction", prompt: "Stand at L2. Which way is L3? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.", answer: "southeast" },
        { kind: "distance", prompt: "Use the scale bar. About how far is it from L2 to L3, in kilometres?", answer: "about 2 km" },
      ] },
    ]);
  });

  it("T03: level 1 uses page answers and four-point wording", () => {
    const results = buildChallenges(contractFor(), options(1));
    expect(results.map((item) => item.tasks)).toEqual([
      [
        { kind: "grid-square", prompt: "Which page of the atlas shows L2?", answer: "L2" },
        { kind: "direction", prompt: "Stand at L1. Which way is L2? Pick one: north, east, south or west.", answer: "east" },
      ],
      [
        { kind: "grid-square", prompt: "Which page of the atlas shows L3?", answer: "L3" },
        { kind: "direction", prompt: "Stand at L2. Which way is L3? Pick one: north, east, south or west.", answer: "east" },
      ],
    ]);
  });

  it("T04: level 2 includes page-id squares, eight-point directions and distance", () => {
    const tasks = buildChallenges(contractFor(), options(2))[0]!.tasks;
    expect(tasks).toHaveLength(3);
    expect(tasks[0]).toEqual({ kind: "grid-square", prompt: "Which page of the atlas shows L2?", answer: "L2" });
    expect(tasks[1]).toEqual({ kind: "direction", prompt: "Stand at L1. Which way is L2? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.", answer: "northeast" });
    expect(tasks[2]).toEqual({ kind: "distance", prompt: "Use the scale bar. About how far is it from L1 to L2, in kilometres?", answer: "about 2 km" });
  });

  it("T05: zoom ladders group pages by stop number", () => {
    const ladder = contractFor(["L1a", "L1b", "L2a", "L2b"]);
    const result = buildChallenges(ladder, options(1));
    expect(result).toHaveLength(1);
    expect(result[0]!.pageIds).toEqual(["L1a", "L1b"]);
    expect(result[0]!.to).toBe("L2");
    expect(result[0]!.tasks[0]!.answer).toBe("L2a");
  });

  it("T06: ignores grids and corridor pages and needs two stops", () => {
    expect(buildChallenges(contractFor(["L1"]), options(1))).toEqual([]);
    expect(buildChallenges(contractFor(["A1"]), options(1))).toEqual([]);
    const mixed = { ...contractFor(["L1", "A1", "R1", "L2"]), pages: [
      ...contractFor(["L1", "L2"]).pages.slice(0, 1),
      ...contractFor(["A1"]).pages,
      { ...contractFor(["L2"]).pages[0]!, id: "R1" },
      ...contractFor(["L1", "L2"]).pages.slice(1),
    ] };
    expect(challengeStops(mixed).map((stop) => stop.label)).toEqual(["L1", "L2"]);
    expect(buildChallenges(mixed, options(1))).toHaveLength(1);
    expect(buildChallenges(mixed, options(1))[0]!.pageIds).toEqual(["L1"]);
  });

  it.each([
    [0, "north"], [44.9, "north"], [45, "east"], [134.9, "east"], [180, "south"], [270, "west"], [315, "north"], [360, "north"], [-90, "west"],
  ] as const)("T07: four-point compass %s", (az, expected) => expect(compassPoint(az, 4)).toBe(expected));
  it.each([
    [0, "north"], [22.5, "northeast"], [67.5, "east"], [112.5, "southeast"], [157.5, "south"], [202.5, "southwest"], [247.5, "west"], [292.5, "northwest"], [337.5, "north"],
  ] as const)("T07: eight-point compass %s", (az, expected) => expect(compassPoint(az, 8)).toBe(expected));
  it("T07: compass rejects non-finite azimuth", () => expect(() => compassPoint(Number.NaN, 4)).toThrow("Azimuth must be a number."));

  it.each([
    [0, "about 0.5 km"], [200, "about 0.5 km"], [749, "about 0.5 km"], [750, "about 1 km"], [2020.2, "about 2 km"], [2300, "about 2.5 km"], [12345, "about 12.5 km"],
  ] as const)("T08: distance rounds %s metres", (meters, expected) => expect(distanceAnswer(meters)).toBe(expected));
  it("T08: distance rejects negative and non-finite values", () => {
    expect(() => distanceAnswer(-1)).toThrow("Distance must be zero or more.");
    expect(() => distanceAnswer(Number.NaN)).toThrow("Distance must be zero or more.");
  });

  it("T09: results are deterministic and the contract is unchanged", () => {
    const contract = contractFor();
    const before = structuredClone(contract);
    expect(buildChallenges(contract, options(3))).toEqual(buildChallenges(contract, options(3)));
    expect(contract).toEqual(before);
  });

  it("T10: source avoids mgrs and the barrel import", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("./challenge.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/from\s+["']mgrs["']/);
    expect(source).not.toMatch(/from\s+["']\.\/index\.js["']/);
  });
});

describe("Explorer Challenge: spacing and several levels", () => {
  const stopPage = (n: number, lng: number) => ({ id: `L${n}`, bbox: [lng - 0.01, 40.79, lng + 0.01, 40.81] as [number, number, number, number], orientation: "portrait" as const, tier: 3 as const, scale: SCALE_PRESETS[0]!, neighbors: {} });
  const five = { pages: [1, 2, 3, 4, 5].map((n) => stopPage(n, -96.7 + n * 0.02)), scale: SCALE_PRESETS[0]! } as unknown as AtlasContract;
  const base = { level: 1 as const, usngSquare: () => "14T PL 9520" };

  it("T20: spacing 2 asks about the stop after next and leaves the last two without a question", () => {
    const legs = buildChallenges(five, { ...base, spacing: 2 });
    expect(legs.map((l) => `${l.from}>${l.to}`)).toEqual(["L1>L3", "L2>L4", "L3>L5"]);
    expect(legs[0]!.tasks[1]!.prompt).toContain("Stand at L1. Which way is L3?");
    expect(buildChallenges(five, base).map((l) => `${l.from}>${l.to}`)).toEqual(["L1>L2", "L2>L3", "L3>L4", "L4>L5"]);
  });

  it("T21: several levels split the legs evenly, easiest first, and each leg's tasks follow its own level", () => {
    const legs = buildChallenges(five, { ...base, levels: [1, 2, 3] });
    expect(legs.map((l) => l.level)).toEqual([1, 1, 2, 3]);
    expect(legs.map((l) => l.tasks.length)).toEqual([2, 2, 3, 3]);
    expect(legs[3]!.tasks[0]!.prompt).toContain("Which grid square is L5 in?");
    expect(legs[0]!.tasks[0]!.prompt).toContain("Which page of the atlas shows L2?");
    expect(buildChallenges(five, { ...base, level: 2 }).every((l) => l.level === 2)).toBe(true);
    expect(levelForLeg(0, 0, { level: 2, levels: [] })).toBe(2);
  });

  it("T22: settings are checked: range, order, at most the map tier, spacing 1 to 3", () => {
    expect(challengeSettingsError(3, [1, 2, 3], 2)).toBeNull();
    expect(challengeSettingsError(3, undefined, undefined)).toBeNull();
    expect(challengeSettingsError(2, [1, 3])).toMatch(/level 3 challenge needs a map of tier 3/);
    expect(challengeSettingsError(3, [3, 1])).toMatch(/easiest to hardest/);
    expect(challengeSettingsError(3, [0])).toMatch(/at most three values from 1 to 3/);
    expect(challengeSettingsError(3, [1, 1, 2, 3])).toMatch(/at most three/);
    expect(challengeSettingsError(3, undefined, 4)).toMatch(/spacing/);
    expect(challengeSettingsError(3, undefined, 1.5)).toMatch(/spacing/);
  });
});
