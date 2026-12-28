import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { censusLookupUrl, formatCensusMatches, lookupCensusAddress, type FetchLike } from "./census.js";

const expectedUrl = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=100+Example+Rd%2C+Testville&benchmark=Public_AR_Current&format=json";
const reply = (addressMatches: unknown) => ({ result: { addressMatches } });
const response = (body: unknown, status = 200, contentLength: string | null = null) => {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300, status,
    headers: { get: (name: string) => name.toLowerCase() === "content-length" ? contentLength : null },
    body: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } }),
  };
};

describe("Census lookup", () => {
  it("T01: builds the exact lookup URL", () => {
    expect(censusLookupUrl("100 Example Rd, Testville")).toBe(expectedUrl);
  });

  it("T02: returns every match in order and passes a signal", async () => {
    const fake = vi.fn<FetchLike>().mockResolvedValue(response(reply([
      { matchedAddress: "100 EXAMPLE RD, TESTVILLE, NE, 68000", coordinates: { x: -98.2, y: 41.2 } },
      { matchedAddress: "100 EXAMPLE RD W, TESTVILLE, NE, 68000", coordinates: { x: -98.21, y: 41.21 } },
    ])));
    await expect(lookupCensusAddress(" 100 Example Rd, Testville ", fake)).resolves.toEqual([
      { matchedAddress: "100 EXAMPLE RD, TESTVILLE, NE, 68000", lat: 41.2, lng: -98.2 },
      { matchedAddress: "100 EXAMPLE RD W, TESTVILLE, NE, 68000", lat: 41.21, lng: -98.21 },
    ]);
    expect(fake).toHaveBeenCalledTimes(1);
    expect(fake.mock.calls[0]?.[0]).toBe(expectedUrl);
    expect(fake.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("T03: returns an empty list when there are no matches", async () => {
    await expect(lookupCensusAddress("100 Example Rd, Testville", async () => response(reply([])))).resolves.toEqual([]);
  });

  it("T04: reports HTTP status and ordinary fetch failures", async () => {
    await expect(lookupCensusAddress("100 Example Rd, Testville", async () => response({}, 500)))
      .rejects.toThrow("The Census geocoder answered 500; try again later.");
    await expect(lookupCensusAddress("100 Example Rd, Testville", async () => { throw new Error("offline"); }))
      .rejects.toThrow("Could not reach the Census geocoder. Try again later.");
  });

  it("T05: aborts a pending fetch at the timeout", async () => {
    const fake: FetchLike = (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    });
    const started = Date.now();
    await expect(lookupCensusAddress("100 Example Rd, Testville", fake, 20))
      .rejects.toThrow("The Census geocoder did not answer within 0.02 seconds.");
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("T06: rejects unsupported shapes and skips invalid coordinates", async () => {
    for (const body of [{}, { result: {} }]) {
      await expect(lookupCensusAddress("100 Example Rd, Testville", async () => response(body)))
        .rejects.toThrow("The Census geocoder sent an answer this tool does not understand.");
    }
    await expect(lookupCensusAddress("100 Example Rd, Testville", async () => response(reply([
      { matchedAddress: "bad longitude", coordinates: { x: "abc", y: 41 } },
      { matchedAddress: "bad latitude", coordinates: { x: -98, y: 95 } },
      { matchedAddress: "100 EXAMPLE RD, TESTVILLE, NE, 68000", coordinates: { x: -98.2, y: 41.2 } },
    ])))).resolves.toEqual([{ matchedAddress: "100 EXAMPLE RD, TESTVILLE, NE, 68000", lat: 41.2, lng: -98.2 }]);
  });

  it("T07: refuses empty and overlong addresses before fetching", async () => {
    const fake = vi.fn<FetchLike>();
    await expect(lookupCensusAddress("  \n", fake)).rejects.toThrow("An address is needed for a Census lookup.");
    await expect(lookupCensusAddress("a".repeat(201), fake))
      .rejects.toThrow("That address is longer than 200 characters; shorten it before a Census lookup.");
    expect(fake).not.toHaveBeenCalled();
  });

  it("T08: formats multiple and zero matches exactly", () => {
    expect(formatCensusMatches("100 Example Rd, Testville", [
      { matchedAddress: "100 EXAMPLE RD, TESTVILLE, NE, 68000", lat: 41.2, lng: -98.2 },
      { matchedAddress: "100 EXAMPLE RD W, TESTVILLE, NE, 68000", lat: 41.21, lng: -98.21 },
    ])).toBe('"100 Example Rd, Testville": 2 match(es) from the Census geocoder. Nothing was changed; copy the one you mean into the trip file:\n  1. 100 EXAMPLE RD, TESTVILLE, NE, 68000\n     lat: 41.200000  lon: -98.200000\n  2. 100 EXAMPLE RD W, TESTVILLE, NE, 68000\n     lat: 41.210000  lon: -98.210000\n');
    expect(formatCensusMatches("200 Sample Ln, Testville", [])).toBe('"200 Sample Ln, Testville": no match from the Census geocoder. Check the spelling, or find the spot on a map and type its lat and lon.\n');
  });

  it("T09: only calls the injected fetch parameter", async () => {
    const source = await readFile(fileURLToPath(new URL("./census.ts", import.meta.url)), "utf8");
    expect(source).not.toContain("globalThis.fetch");
    const occurrences = source.match(/\bfetch\s*\(/g) ?? [];
    expect(occurrences).toHaveLength(1);
    expect(source).toMatch(/export async function lookupCensusAddress\([\s\S]*?\bfetch\(censusLookupUrl\(trimmed\)/);
  });

  it("T68: terminal control characters in a matched address are replaced, and its length is capped", async () => {
    const fake = vi.fn<FetchLike>().mockResolvedValue(response(reply([
      { matchedAddress: "100 EXAMPLE RD\u001b[2J\u202e\u009b\u2066, TESTVILLE", coordinates: { x: -98.2, y: 41.2 } },
      { matchedAddress: "\u0007\u0000", coordinates: { x: -98.2, y: 41.2 } },
      { matchedAddress: "X".repeat(5000), coordinates: { x: -98.3, y: 41.3 } },
    ])));
    const matches = await lookupCensusAddress("100 Example Rd", fake);
    expect(matches).toHaveLength(2);
    expect(matches[0]!.matchedAddress).toBe("100 EXAMPLE RD [2J , TESTVILLE");
    expect(matches[1]!.matchedAddress).toHaveLength(200);
    expect(formatCensusMatches("ho\rme\u001b[0m", matches)).toContain('"ho me [0m": 2 match(es)');
    // eslint-disable-next-line no-control-regex -- the point of this pattern is to match control characters
    expect(formatCensusMatches("home", matches)).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/);
  });

  it("T60: refuses redirects at the fetch boundary", async () => {
    const fake = vi.fn<FetchLike>().mockResolvedValue(response(reply([])));
    await lookupCensusAddress("100 Example Rd, Testville", fake);
    expect(fake.mock.calls[0]?.[1]?.redirect).toBe("error");
  });

  it("T61: refuses an advertised oversized body without exposing its URL", async () => {
    const fake = vi.fn<FetchLike>().mockResolvedValue(response(reply([]), 200, String(2 * 1024 * 1024)));
    await expect(lookupCensusAddress("100 Example Rd, Testville", fake))
      .rejects.toThrow("The Census geocoder sent an answer that is too large to read.");
    try { await lookupCensusAddress("100 Example Rd, Testville", fake); } catch (error) {
      expect(String(error)).not.toContain("geocoding.geo.census.gov");
      expect(String(error)).not.toContain("/geocoder/locations");
    }
  });

  it("T66: caps streamed bodies without a content-length header", async () => {
    const fake: FetchLike = async () => ({
      ok: true, status: 200,
      body: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)); controller.close(); } }),
    });
    await expect(lookupCensusAddress("100 Example Rd, Testville", fake))
      .rejects.toThrow("The Census geocoder sent an answer that is too large to read.");
  });

  it("T65: sanitizes fetch errors that contain request details", async () => {
    await expect(lookupCensusAddress("100 Example Rd, Testville", async () => {
      throw new Error("https://geocoding.geo.census.gov/private response body");
    })).rejects.toThrow("Could not reach the Census geocoder. Try again later.");
  });

  it("T67: a body that stalls past the timeout is reported as a timeout", async () => {
    const stalled: FetchLike = async (_url, init) => ({
      ok: true, status: 200,
      body: new ReadableStream<Uint8Array>({
        start(controller) { init?.signal?.addEventListener("abort", () => controller.error(new Error("aborted"))); },
      }),
    });
    await expect(lookupCensusAddress("100 Example Rd, Testville", stalled, 20))
      .rejects.toThrow("The Census geocoder did not answer within 0.02 seconds.");
  });
});
