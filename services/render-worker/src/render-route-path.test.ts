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
  generatedDir = mkdtempSync(join(tmpdir(), "jb-routepath-worker-"));
  renderAtlasMock.mockResolvedValue({ pageCount: 1, attribution: "", deliveredDpi: null, tileCoverage: null });
  app = Fastify();
  await app.register(renderRoute, { generatedDir });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  rmSync(generatedDir, { recursive: true, force: true });
});

describe("render-worker routePath wire field", () => {
  const payload = {
    mode: "location",
    center: { lng: -96.7, lat: 40.8 },
    locations: [
      { center: { lng: -96.7, lat: 40.8 }, label: "L1" },
      { center: { lng: -96.66, lat: 40.8 }, label: "L2" },
    ],
    scalePresetId: "usgs-7-5-min",
    tier: 1,
    route: true,
    outputPath: "path.pdf",
  };
  const path = [{ lng: -96.7, lat: 40.8 }, { lng: -96.68, lat: 40.82 }, { lng: -96.66, lat: 40.8 }];

  it("T01: accepts a path and hands it to the engine unchanged", async () => {
    const response = await app.inject({ method: "POST", url: "/render", payload: { ...payload, routePath: path } });
    expect(response.statusCode, response.body).toBe(202);
    await vi.waitFor(() => expect(renderAtlasMock).toHaveBeenCalled());
    expect(renderAtlasMock.mock.calls.at(-1)?.[0]).toMatchObject({ routePath: path });
  });

  it("T02: refuses a point out of range, a malformed point and an over-long path", async () => {
    for (const routePath of [
      [{ lng: 200, lat: 40 }, { lng: -96, lat: 40 }],
      [{ lng: -96 }, { lng: -96, lat: 40 }],
      Array.from({ length: 5001 }, (_, i) => ({ lng: -96 + i / 100000, lat: 40 })),
    ]) {
      const response = await app.inject({ method: "POST", url: "/render", payload: { ...payload, routePath } });
      expect(response.statusCode).toBe(400);
    }
  });
});
