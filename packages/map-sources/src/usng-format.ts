import { isUpsLatitude, type LngLat } from "@journeybook/atlas-core";
import mgrs from "mgrs";

/** Formats a WGS84 point as a truncated USNG reference for printed coordinates. */
export function formatUsng(point: LngLat, digits: 1 | 2 | 3 | 4 | 5 = 5): string {
  if (!Number.isInteger(digits) || digits < 1 || digits > 5) {
    throw new Error("USNG digits must be 1 to 5.");
  }
  if (!Number.isFinite(point.lng) || !Number.isFinite(point.lat) || point.lng < -180 || point.lng > 180 || point.lat < -90 || point.lat > 90) {
    throw new Error("USNG needs a valid latitude and longitude.");
  }
  // The shared helper treats 84°N as UPS, while this formatter accepts the stated UTM edge.
  if (isUpsLatitude(point.lat) && point.lat !== 84) {
    throw new Error("USNG needs a UTM location; this point is in a polar region.");
  }
  const compact = mgrs.forward([point.lng, point.lat], digits);
  const match = compact.match(/^(\d{1,2}[C-X])([A-Z]{2})(\d*)$/);
  if (!match) throw new Error("USNG could not format this UTM location.");
  const numeric = match[3] ?? "";
  const half = numeric.length / 2;
  const easting = numeric.slice(0, half);
  const northing = numeric.slice(half);
  return `${match[1]} ${match[2]} ${easting} ${northing}`;
}

/** Formats the 1 km USNG square containing a point for the Level 3 challenge. */
export function usngSquare(point: LngLat): string {
  const formatted = formatUsng(point, 2);
  const match = formatted.match(/^(\d{1,2}[C-X]) ([A-Z]{2}) (\d{2}) (\d{2})$/);
  if (!match) throw new Error("USNG could not format this UTM location.");
  return `${match[1]} ${match[2]} ${match[3]}${match[4]}`;
}
