import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mapBoxOf, measurePdfPages } from "@journeybook/pdf-client";
import { inputFromArgs, runCli } from "./cli.js";
import { assembleContract, renderAtlas, type RenderAtlasInput } from "./render.js";

const fixture = new URL("../../../data/fixtures/tracks/three-point.gpx", import.meta.url).pathname;
const csvBody = "name,lng,lat\nRidge 1,-96.70,40.80\nRidge 2,-96.68,40.81\nRidge 3,-96.66,40.80\n";
const tierError = "Invalid challenge: the Explorer Challenge is for levels 1 to 3 (use --tier 1, 2 or 3).";
const countError = "Invalid challenge: it needs at least two locations (L1 and L2).";

async function render(extra: string[], csv = csvBody) {
  const dir = mkdtempSync(join(tmpdir(), "jb-challenge-"));
  const locations = join(dir, "stops.csv");
  const output = join(dir, "atlas.pdf");
  writeFileSync(locations, csv);
  const geometry = extra.includes("--track") ? [] : ["--locations", locations];
  const code = await runCli(["render", ...geometry, "--scale", "usgs-7-5-min", "--no-overview", "--no-toc", "--out", output, ...extra]);
  expect(code).toBe(0);
  return { dir, buffer: readFileSync(output) };
}

function expectExactError(action: () => unknown, message: string) {
    try {
      action();
      throw new Error("Expected action to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe(message);
    }
}

function expectLevelThree(text: string) {
  expect(text).toContain("Which grid square is L2 in? Read right, then up, and write the four numbers.");
  expect(text).toContain("Stand at L1. Which way is L2? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.");
  expect(text).toContain("Use the scale bar. About how far is it from L1 to L2, in kilometres?");
  expect(text).toContain("Which grid square is L3 in? Read right, then up, and write the four numbers.");
  expect(text).toContain("Stand at L2. Which way is L3? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.");
  expect(text).toContain("Use the scale bar. About how far is it from L2 to L3, in kilometres?");
  expect(text).toContain("1. 14T PL 9520");
  expect(text).toContain("2. northeast");
  expect(text).toContain("3. about 2 km");
  expect(text).toContain("1. 14T PL 9719");
  expect(text).toContain("2. southeast");
}

function expectLevelThreeKey(text: string) {
  expect(text).toContain("1. 14T PL 9520");
  expect(text).toContain("2. northeast");
  expect(text).toContain("3. about 2 km");
  expect(text).toContain("1. 14T PL 9719");
  expect(text).toContain("2. southeast");
}

describe("render --challenge", () => {
  it("T01: parses the flag and leaves challenge off by default", () => {
    const dir = mkdtempSync(join(tmpdir(), "jb-challenge-input-"));
    const csv = join(dir, "stops.csv");
    writeFileSync(csv, csvBody);
    try {
      const base = ["--locations", csv, "--tier", "3", "--scale", "usgs-7-5-min"];
      expect(inputFromArgs([...base, "--challenge"]).challenge).toBe(true);
      expect(inputFromArgs(base).challenge).toBeUndefined();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("T02: rejects tier 4 with the exact challenge error", () => {
    expectExactError(() => assembleContract({ ...inputFromArgs(["--location", "-96.7,40.8", "--location", "-96.68,40.81", "--tier", "4", "--challenge", "--scale", "usgs-7-5-min"]), outputPath: "" }), tierError);
  });

  it("T03: rejects fewer than two locations", () => {
    expectExactError(() => assembleContract({ ...inputFromArgs(["--location", "-96.7,40.8", "--tier", "3", "--challenge", "--scale", "usgs-7-5-min"]), outputPath: "" }), countError);
  });

  it("T04: renders level 3 prompts and the worked answer key", async () => {
    const { dir, buffer } = await render(["--tier", "3", "--challenge"]);
    try {
      const pages = measurePdfPages(buffer);
      const mapPage = pages.find((p) => p.texts.join("").includes("Which grid square is L2 in?"));
      const keyPage = pages.find((p) => p.texts.join("").includes("ANSWER KEY"));
      expect(mapPage?.texts.join("")).toContain("Which grid square is L2 in? Read right, then up, and write the four numbers.");
      expect(mapPage?.texts.join("")).toContain("Stand at L1. Which way is L2? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.");
      expect(mapPage?.texts.join("")).toContain("Use the scale bar. About how far is it from L1 to L2, in kilometres?");
      expectLevelThreeKey(keyPage?.texts.join("") ?? "");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("T05: respects levels 1 and 2 task sets", async () => {
    const one = await render(["--tier", "1", "--challenge"]);
    const two = await render(["--tier", "2", "--challenge"]);
    try {
      const levelOne = measurePdfPages(one.buffer).map((p) => p.texts.join("")).join("\n");
      expect(levelOne).toContain("1. L2");
      expect(levelOne).toContain("2. east");
      expect(levelOne).not.toContain("Use the scale bar. About how far");
      expect(levelOne).not.toContain("3. ");
      const levelTwoPages = measurePdfPages(two.buffer);
      const levelTwo = levelTwoPages.map((p) => p.texts.join("")).join("\n");
      expect(levelTwo).toContain("Which page of the atlas shows L2?");
      expect(levelTwo).toContain("Which page of the atlas shows L3?");
      expect(levelTwo).toContain("Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.");
      expect(levelTwo).toContain("Use the scale bar. About how far is it from L1 to L2, in kilometres?");
      expect(levelTwo).toContain("1. L2");
      expect(levelTwo).toContain("2. northeast");
      expect(levelTwo).toContain("3. about 2 km");
      expect(levelTwo).toContain("1. L3");
      expect(levelTwo).toContain("2. southeast");
      expect(levelTwo).toContain("3. about 2 km");
    } finally {
      rmSync(one.dir, { recursive: true, force: true });
      rmSync(two.dir, { recursive: true, force: true });
    }
  });

  it("T06: combines track import, waypoint table and challenge key", async () => {
    const { dir, buffer } = await render(["--track", fixture, "--tier", "3", "--challenge"]);
    try {
      const pages = measurePdfPages(buffer);
      const texts = pages.map((p) => p.texts.join(""));
      expectLevelThree(texts.join("\n"));
      const waypoint = texts.findIndex((t) => t.includes("WAYPOINTS"));
      const key = texts.findIndex((t) => t.includes("ANSWER KEY"));
      expect(waypoint).toBeGreaterThanOrEqual(0);
      expect(key).toBeGreaterThan(waypoint);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("T07: keeps every map box unchanged when challenge furniture is enabled", async () => {
    const off = await render(["--tier", "3"]);
    const on = await render(["--tier", "3", "--challenge"]);
    try {
      const a = measurePdfPages(off.buffer).filter((p) => mapBoxOf(p));
      const b = measurePdfPages(on.buffer).filter((p) => mapBoxOf(p));
      expect(b).toHaveLength(a.length);
      a.forEach((page, i) => {
        const x = mapBoxOf(page)!;
        const y = mapBoxOf(b[i]!)!;
        expect(y.x).toBeCloseTo(x.x, 3);
        expect(y.y).toBeCloseTo(x.y, 3);
        expect(y.width).toBeCloseTo(x.width, 3);
        expect(y.height).toBeCloseTo(x.height, 3);
      });
    } finally {
      rmSync(off.dir, { recursive: true, force: true });
      rmSync(on.dir, { recursive: true, force: true });
    }
  });

  it("T08: substitutes not available for a polar grid-square answer", async () => {
    const polar = "name,lng,lat\nNorth,20,85\nEast,21,85\n";
    const { dir, buffer } = await render(["--tier", "3", "--challenge"], polar);
    try {
      const key = measurePdfPages(buffer).find((p) => p.texts.join("").includes("ANSWER KEY"));
      expect(key?.texts.join("")).toContain("1. not available");
    }
    finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("T09: lists --challenge in help", async () => {
    const old = process.stdout.write.bind(process.stdout);
    let output = "";
    process.stdout.write = ((text: string) => { output += text; return true; }) as typeof process.stdout.write;
    try { expect(await runCli(["--help"])).toBe(0); }
    finally { process.stdout.write = old; }
    expect(output).toContain("--challenge                 add the Explorer Challenge to each location page, with an answer key (levels 1 to 3)");
  });

  it("T10: runs worksheet validation first and challenge tier validation after it", () => {
    const two = "name,lng,lat\nA,-96.7,40.8\nB,-96.68,40.81\n";
    expectExactError(() => assembleContract({ ...inputFromArgs(["--location", "-96.7,40.8", "--location", "-96.68,40.81", "--tier", "3", "--worksheet", "--challenge", "--scale", "usgs-7-5-min"]), outputPath: "" }), "Invalid worksheet: the azimuth worksheet needs tier 4 (the UTM grid and the G-M angle on each page).");
    const dir = mkdtempSync(join(tmpdir(), "jb-challenge-check-"));
    const path = join(dir, "two.csv");
    writeFileSync(path, two);
    try {
      expectExactError(() => assembleContract({ ...inputFromArgs(["--locations", path, "--tier", "4", "--worksheet", "--challenge", "--scale", "usgs-7-5-min"]), outputPath: "" }), tierError);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("T11: matches CLI flag PDF output for the same RenderInput", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jb-challenge-parity-"));
    const csv = join(dir, "stops.csv");
    const cliOutput = join(dir, "cli.pdf");
    const inputOutput = join(dir, "input.pdf");
    writeFileSync(csv, csvBody);
    const args = ["--locations", csv, "--scale", "usgs-7-5-min", "--tier", "3", "--challenge", "--no-overview", "--no-toc"];
    try {
      expect(await runCli(["render", ...args, "--out", cliOutput])).toBe(0);
      await renderAtlas({ ...inputFromArgs(args), outputPath: inputOutput });
      const cliPages = measurePdfPages(readFileSync(cliOutput));
      const inputPages = measurePdfPages(readFileSync(inputOutput));
      expect(inputPages).toEqual(cliPages);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("challenge levels and spacing flags", () => {
  it("T30: --challenge-levels and --challenge-spacing reach the engine input", () => {
    const dir = mkdtempSync(join(tmpdir(), "jb-challenge-levels-"));
    try {
      const csv = join(dir, "stops.csv");
      writeFileSync(csv, csvBody);
      const input = inputFromArgs(["--locations", csv, "--scale", "1-50000", "--tier", "3", "--challenge", "--challenge-levels", "1,2,3", "--challenge-spacing", "2"]);
      expect(input.challengeLevels).toEqual([1, 2, 3]);
      expect(input.challengeSpacing).toBe(2);
      expect(() => inputFromArgs(["--locations", csv, "--scale", "1-50000", "--challenge-levels", "one"])).toThrow(/expects numbers/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("T31: the engine refuses levels without challenge, above the tier, or a bad spacing", () => {
    const base = { ...inputFromArgs(["--location", "-96.7,40.8", "--location", "-96.68,40.81", "--tier", "2", "--scale", "usgs-7-5-min"]), outputPath: "" } satisfies RenderAtlasInput;
    expect(() => assembleContract({ ...base, challengeLevels: [1] })).toThrow("Invalid challenge: challengeLevels and challengeSpacing need challenge.");
    expect(() => assembleContract({ ...base, challenge: true, challengeLevels: [1, 3] })).toThrow(/needs a map of tier 3/);
    expect(() => assembleContract({ ...base, challenge: true, challengeSpacing: 4 })).toThrow(/spacing/);
    expect(() => assembleContract({ ...base, challenge: true, challengeSpacing: 2 })).toThrow("needs more than 2 locations (it has 2)");
    expect(() => assembleContract({ ...base, challenge: true, challengeLevels: [1, 2], challengeSpacing: 1 })).not.toThrow();
    expect(() => assembleContract({ ...base, challenge: true, challengeSpacing: 1 })).not.toThrow();
  });
});
