import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const renderAtlasMock = vi.hoisted(() => vi.fn());
vi.mock("@journeybook/render-cli", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@journeybook/render-cli")>();
  return { ...actual, renderAtlas: renderAtlasMock };
});

import { tripRoute } from "./trip-route.js";
import { JobStore } from "./jobs.js";

const fixture = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "data", "fixtures", "trips", "three-stop.yaml"), "utf8");

let app: FastifyInstance;
let generatedDir: string;
const jobs = new JobStore();

beforeAll(async () => {
  generatedDir = mkdtempSync(join(tmpdir(), "jb-trip-worker-"));
  // Like the engine: the PDF exists at the path it was given.
  renderAtlasMock.mockImplementation(async (input: { outputPath: string }) => {
    writeFileSync(input.outputPath, "%PDF");
    return { pageCount: 7, attribution: "", deliveredDpi: null, tileCoverage: null };
  });
  app = Fastify({ bodyLimit: 64 * 1024 });
  await app.register(tripRoute, { generatedDir, jobs });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  rmSync(generatedDir, { recursive: true, force: true });
});

describe("render-worker trip routes", () => {
  it("T01: /trip-plan answers with the plan and the page estimate, and renders nothing", async () => {
    const res = await app.inject({ method: "POST", url: "/trip-plan", payload: { trip: fixture } });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.title).toBeTruthy();
    expect(body.pages).toBeGreaterThan(0);
    expect(body.plan).toContain("Trip plan:");
    expect(body.plan).toContain("Nothing fetched, nothing written.");
    expect(renderAtlasMock).not.toHaveBeenCalled();
  });

  it("T02: a trip the validator refuses is a 400 with its own message", async () => {
    const res = await app.inject({ method: "POST", url: "/trip-plan", payload: { trip: "title: x\nroute: [A]\n" } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/Trip file failed/);
    const garbage = await app.inject({ method: "POST", url: "/trip-plan", payload: { trip: "{ not json", format: "json" } });
    expect(garbage.statusCode).toBe(400);
    expect(garbage.json().error).toMatch(/not valid JSON/);
  });

  it("T03: a trip past 1 MB (in bytes, not characters) or with an unknown field is refused", async () => {
    // 600,000 two-byte characters: under the schema's 1,048,576-character cap, over 1 MB in UTF-8.
    const wide = await app.inject({ method: "POST", url: "/trip-plan", payload: { trip: `title: ${"é".repeat(600_000)}\n` } });
    expect(wide.statusCode).toBe(400);
    expect(wide.json().error).toMatch(/larger than 1 MB/);
    const big = await app.inject({ method: "POST", url: "/trip-plan", payload: { trip: "x".repeat(1_048_577) } });
    expect(big.statusCode).toBe(400);
    const extra = await app.inject({ method: "POST", url: "/trip-plan", payload: { trip: fixture, outputPath: "x.pdf" } });
    expect(extra.statusCode).toBe(400);
  });

  it("T04: /render-trip starts a job that hands the engine the prebuilt trip atlas", async () => {
    const res = await app.inject({ method: "POST", url: "/render-trip", payload: { trip: fixture, outputPath: "trips/trip-1.pdf", explorer: "Ada" } });
    expect(res.statusCode, res.body).toBe(202);
    const { jobId } = res.json();
    await vi.waitFor(() => expect(jobs.get(jobId)?.state).toBe("completed"));
    expect(jobs.get(jobId)).toMatchObject({ pageCount: 7, outputPath: "trips/trip-1.pdf" });
    const input = renderAtlasMock.mock.calls.at(-1)![0];
    expect(input.prebuilt.contract.pages.length).toBeGreaterThan(0);
    expect(input).toMatchObject({ explorerName: "Ada", routeOnAllPages: true });
    expect(input.outputPath).toBe(join(generatedDir, "trips", "trip-1.pdf.part"));
  });

  it("T05: /render-trip confines the output path and refuses a bad tile URL", async () => {
    for (const outputPath of ["../escape.pdf", "/etc/x.pdf"]) {
      const res = await app.inject({ method: "POST", url: "/render-trip", payload: { trip: fixture, outputPath } });
      expect(res.statusCode).toBe(400);
    }
    const tiles = await app.inject({ method: "POST", url: "/render-trip", payload: { trip: fixture, outputPath: "a.pdf", tileBaseUrl: "http://127.0.0.1:9/t" } });
    expect(tiles.statusCode).toBe(400);
  });

  it("T06: a trip that fails to render is recorded on the job, not thrown", async () => {
    renderAtlasMock.mockRejectedValueOnce(new Error("Invalid something"));
    const res = await app.inject({ method: "POST", url: "/render-trip", payload: { trip: fixture, outputPath: "trips/trip-2.pdf" } });
    expect(res.statusCode).toBe(202);
    await vi.waitFor(() => expect(jobs.get(res.json().jobId)?.state).toBe("failed"));
    expect(jobs.get(res.json().jobId)).toMatchObject({ errorKind: "input" });
  });

  it("T07: a leg too long for any 200-page atlas is refused quickly, not sampled for minutes", async () => {
    const trip = [
      "title: Pole to pole", "tier: 2", "route: [North, South]",
      "places:", "  - { name: North, lat: 80, lon: 0 }", "  - { name: South, lat: -80, lon: 0 }",
      "scales: { corridor: usgs-7-5-min }",
    ].join("\n");
    const start = Date.now();
    const res = await app.inject({ method: "POST", url: "/trip-plan", payload: { trip } });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json().error).toMatch(/too long|200-page/);
    expect(Date.now() - start).toBeLessThan(10_000);
  });

  it("T08: a long list of problems is cut short in the reply", async () => {
    const places = Array.from({ length: 5000 }, (_, i) => `  - { name: "P${i}", lat: 1, lon: 1 }`).join("\n");
    const res = await app.inject({ method: "POST", url: "/trip-plan", payload: { trip: `title: x\nroute: [A, B]\nplaces:\n${places}\n` } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.length).toBeLessThan(5000);
    expect(res.json().error).toMatch(/and \d+ more/);
  });

  it("T09: the PDF appears under its final name only when whole, and a failed render leaves no file", async () => {
    const ok = await app.inject({ method: "POST", url: "/render-trip", payload: { trip: fixture, outputPath: "trips/whole.pdf" } });
    await vi.waitFor(() => expect(jobs.get(ok.json().jobId)?.state).toBe("completed"));
    expect(existsSync(join(generatedDir, "trips", "whole.pdf"))).toBe(true);
    expect(existsSync(join(generatedDir, "trips", "whole.pdf.part"))).toBe(false);

    renderAtlasMock.mockImplementationOnce(async (input: { outputPath: string }) => {
      writeFileSync(input.outputPath, "%PD");
      throw new Error("Invalid halfway");
    });
    const bad = await app.inject({ method: "POST", url: "/render-trip", payload: { trip: fixture, outputPath: "trips/broken.pdf" } });
    await vi.waitFor(() => expect(jobs.get(bad.json().jobId)?.state).toBe("failed"));
    expect(existsSync(join(generatedDir, "trips", "broken.pdf"))).toBe(false);
    expect(existsSync(join(generatedDir, "trips", "broken.pdf.part"))).toBe(false);
  });

  it("T10: trips leave one worker slot for project renders", async () => {
    const busy = new JobStore();
    const small = Fastify();
    await small.register(tripRoute, { generatedDir, jobs: busy, maxActiveJobs: 2 });
    busy.create(); // one render running: a trip may not take the last slot
    const res = await small.inject({ method: "POST", url: "/render-trip", payload: { trip: fixture, outputPath: "trips/slot.pdf" } });
    expect(res.statusCode).toBe(429);
    await small.close();
  });
});
