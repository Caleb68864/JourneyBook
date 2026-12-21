/** A result the trip lookup can show for a person to choose from. */
export interface CensusMatch {
  matchedAddress: string;
  lat: number;
  lng: number;
}

/** Minimal injected fetch contract, kept independent of a global network client. */
export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Backwards-compatible name used by the trip CLI while its spec is in progress. */
export type CensusFetch = FetchLike;

/** The Census Bureau endpoint used for opt-in address lookups. */
export const CENSUS_GEOCODER_URL = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";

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
      response = await fetch(censusLookupUrl(trimmed), { signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error(`The Census geocoder did not answer within ${timeoutMs / 1000} seconds.`);
      }
      throw new Error(`Could not reach the Census geocoder: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!response.ok) throw new Error(`The Census geocoder answered ${response.status}; try again later.`);

    let body: unknown;
    try {
      body = await response.json();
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
      return [{ matchedAddress: match.matchedAddress, lat, lng }];
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Formats a lookup without choosing a match or changing the trip file. */
export function formatCensusMatches(label: string, matches: readonly CensusMatch[]): string {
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
