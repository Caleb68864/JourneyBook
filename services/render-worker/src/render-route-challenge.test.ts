import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const renderAtlasMock = vi.hoisted(() => vi.fn());
vi.mock("@journeybook/render-cli", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@journeybook/render-cli")>();
  return { ...actual, renderAtlas: renderAtlasMock };
});

import { renderRoute } from "./render-route.js";

let app: FastifyInstance;
let generatedDir: string;

beforeAll(async () => {
  generatedDir = mkdtempSync(join(tmpdir(), "jb-challenge-worker-"));
  renderAtlasMock.mockResolvedValue({ pageCount: 1, attribution: "", deliveredDpi: null, tileCoverage: null });
  app = Fastify();
  await app.register(renderRoute, { generatedDir });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  rmSync(generatedDir, { recursive: true, force: true });
});

describe("render-worker challenge wire field", () => {
  const payload = {
    mode: "location",
    center: { lng: -96.7, lat: 40.8 },
    locations: [
      { center: { lng: -96.7, lat: 40.8 }, label: "L1" },
      { center: { lng: -96.68, lat: 40.81 }, label: "L2" },
    ],
    scalePresetId: "usgs-7-5-min",
    tier: 1,
    outputPath: "challenge.pdf",
  };

  it("T01: accepts true and forwards challenge unchanged", async () => {
    const response = await app.inject({ method: "POST", url: "/render", payload: { ...payload, challenge: true } });
    expect(response.statusCode, response.body).toBe(202);
    await vi.waitFor(() => expect(renderAtlasMock).toHaveBeenCalled());
    expect(renderAtlasMock.mock.calls.at(-1)?.[0]).toMatchObject({ challenge: true });
  });

  it("T02: rejects a non-boolean challenge with the schema 400 shape", async () => {
    const response = await app.inject({ method: "POST", url: "/render", payload: { ...payload, challenge: "yes" } });
    const badWorksheet = await app.inject({ method: "POST", url: "/render", payload: { ...payload, worksheet: "yes" } });
    expect(response.statusCode).toBe(400);
    expect(badWorksheet.statusCode).toBe(400);
    const challengeError = response.json();
    const worksheetError = badWorksheet.json();
    expect(Object.keys(challengeError).sort()).toEqual(Object.keys(worksheetError).sort());
    expect(challengeError).toHaveProperty("error");
  });

  it("T03: leaves challenge absent when the body omits it", async () => {
    const response = await app.inject({ method: "POST", url: "/render", payload });
    expect(response.statusCode).toBe(202);
    await vi.waitFor(() => expect(renderAtlasMock).toHaveBeenCalled());
    expect(renderAtlasMock.mock.calls.at(-1)?.[0]).not.toHaveProperty("challenge");
  });

  it("T04: forwards challengeLevels and challengeSpacing, and refuses out-of-range values", async () => {
    const ok = await app.inject({ method: "POST", url: "/render", payload: { ...payload, locations: [...payload.locations, { center: { lng: -96.66, lat: 40.8 }, label: "L3" }], tier: 3, challenge: true, challengeLevels: [1, 2, 3], challengeSpacing: 2 } });
    expect(ok.statusCode).toBe(202);
    await vi.waitFor(() => expect(renderAtlasMock.mock.calls.at(-1)?.[0]).toMatchObject({ challengeLevels: [1, 2, 3], challengeSpacing: 2 }));
    for (const bad of [{ challengeLevels: [4] }, { challengeLevels: [1, 1, 2, 3] }, { challengeSpacing: 0 }, { challengeSpacing: 4 }, { challengeSpacing: 1.5 }, { challengeSpacing: 2 }]) {
      const response = await app.inject({ method: "POST", url: "/render", payload: { ...payload, challenge: true, ...bad } });
      expect(response.statusCode).toBe(400);
    }
  });
});
