/** A result the trip lookup can show for a person to choose from. */
export interface CensusMatch {
  matchedAddress: string;
  lat: number;
  lng: number;
}

/** Minimal injected fetch contract, kept independent of a global network client. */
export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal; redirect?: "error" },
) => Promise<{
  ok: boolean;
  status: number;
  headers?: { get(name: string): string | null };
  body?: ReadableStream<Uint8Array> | null;
}>;

/** Backwards-compatible name used by the trip CLI while its spec is in progress. */
export type CensusFetch = FetchLike;

/** The Census Bureau endpoint used for opt-in address lookups. */
export const CENSUS_GEOCODER_URL = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_MATCHED_ADDRESS = 200;

/** The answer is printed to a terminal: control and text-direction characters (including ESC) become spaces, and the length is capped. */
// eslint-disable-next-line no-control-regex -- the point of this pattern is to match control characters
const UNSAFE_TEXT = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;
export function cleanMatched(text: string): string {
  return Array.from(text.replace(UNSAFE_TEXT, " ").replace(/\s+/g, " ").trim()).slice(0, MAX_MATCHED_ADDRESS).join("").trim();
}

/** Builds the Census geocoder URL for one trimmed or untrimmed address. */
export function censusLookupUrl(address: string): string {
  return `${CENSUS_GEOCODER_URL}?${new URLSearchParams({
    address,
    benchmark: "Public_AR_Current",
    format: "json",
  })}`;
}

/** Returns every valid geocoder match so the caller can present a choice. */
export async function lookupCensusAddress(
  address: string,
  fetch: FetchLike,
  timeoutMs = 10_000,
): Promise<CensusMatch[]> {
  const trimmed = address.trim();
  if (!trimmed) throw new Error("An address is needed for a Census lookup.");
  if (trimmed.length > 200) {
    throw new Error("That address is longer than 200 characters; shorten it before a Census lookup.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Awaited<ReturnType<FetchLike>>;
    try {
      response = await fetch(censusLookupUrl(trimmed), { signal: controller.signal, redirect: "error" });
    } catch {
      if (controller.signal.aborted) {
        throw new Error(`The Census geocoder did not answer within ${timeoutMs / 1000} seconds.`);
      }
      throw new Error("Could not reach the Census geocoder. Try again later.");
    }
    if (!response.ok) throw new Error(`The Census geocoder answered ${response.status}; try again later.`);

    const contentLength = response.headers?.get("content-length") ?? null;
    if (contentLength !== null && /^\d+$/.test(contentLength) && Number(contentLength) > MAX_RESPONSE_BYTES) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error("The Census geocoder sent an answer that is too large to read.");
    }

    let text: string;
    try {
      if (response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let byteCount = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            byteCount += value.byteLength;
            if (byteCount > MAX_RESPONSE_BYTES) {
              void reader.cancel().catch(() => undefined);
              throw new Error("The Census geocoder sent an answer that is too large to read.");
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        const bytes = new Uint8Array(byteCount);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        text = new TextDecoder().decode(bytes);
      } else {
        throw new Error("missing response body");
      }
    } catch (error) {
      if (error instanceof Error && error.message === "The Census geocoder sent an answer that is too large to read.") throw error;
      if (controller.signal.aborted) throw new Error(`The Census geocoder did not answer within ${timeoutMs / 1000} seconds.`);
      throw new Error("The Census geocoder sent an answer this tool does not understand.");
    }
    let body: unknown;
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      throw new Error("The Census geocoder sent an answer this tool does not understand.");
    }
    const result = typeof body === "object" && body !== null ? (body as { result?: unknown }).result : undefined;
    const matches = typeof result === "object" && result !== null
      ? (result as { addressMatches?: unknown }).addressMatches
      : undefined;
    if (!Array.isArray(matches)) {
      throw new Error("The Census geocoder sent an answer this tool does not understand.");
    }

    return matches.flatMap((entry): CensusMatch[] => {
      if (typeof entry !== "object" || entry === null) return [];
      const match = entry as { matchedAddress?: unknown; coordinates?: unknown };
      if (typeof match.matchedAddress !== "string" || typeof match.coordinates !== "object" || match.coordinates === null) return [];
      const coordinates = match.coordinates as { x?: unknown; y?: unknown };
      const lng = coordinates.x;
      const lat = coordinates.y;
      if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return [];
      const matchedAddress = cleanMatched(match.matchedAddress);
      if (!matchedAddress) return [];
      return [{ matchedAddress, lat, lng }];
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Formats a lookup without choosing a match or changing the trip file. */
export function formatCensusMatches(label: string, matches: readonly CensusMatch[]): string {
  label = cleanMatched(label);
  if (matches.length === 0) {
    return `"${label}": no match from the Census geocoder. Check the spelling, or find the spot on a map and type its lat and lon.\n`;
  }
  const lines = [`"${label}": ${matches.length} match(es) from the Census geocoder. Nothing was changed; copy the one you mean into the trip file:`];
  matches.forEach((match, index) => {
    lines.push(`  ${index + 1}. ${match.matchedAddress}`);
    lines.push(`     lat: ${match.lat.toFixed(6)}  lon: ${match.lng.toFixed(6)}`);
  });
  return `${lines.join("\n")}\n`;
}
