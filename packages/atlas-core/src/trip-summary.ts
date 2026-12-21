import type { TripAtlas } from "./trip-plan.js";
import { SCALE_PRESETS } from "./model.js";

export const TRIP_KEY_PAIRS_PER_PAGE = 10;
export const TRIP_LEG_TABLE_TITLE = "Trip legs";
export const TRIP_LEG_NOTE = "Distances are straight lines between the points of each leg. The road is a little longer.";
export interface TripLegRow { leg: string; from: string; to: string; roads: string; via: string; distance: string; pages: string }
export interface TripPageEstimate {
  stopPages: number; corridorPages: number; mapPages: number;
  frontPages: number; answerKeyPages: number; total: number; budget: number; overBudget: boolean;
}

/** Formats a straight-line trip distance for the leg table. */
export function tripDistanceText(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) throw new Error("Distance must be zero or more.");
  // Under 0.1 mile the figure would round to nothing; under a mile whole numbers are too coarse,
  // so one decimal is printed. Both units are computed from the same metres value.
  if (meters < 160.9344) return "less than 1 mile";
  if (Math.round(meters / 160.9344) < 10) return `about ${(meters / 1609.344).toFixed(1)} mi (${(meters / 1000).toFixed(1)} km)`;
  const miles = Math.round(meters / 1609.344);
  const kilometers = Math.round(meters / 1000);
  return `about ${miles} mi (${kilometers} km)`;
}

/** Converts planned trip legs to printable table rows. */
export function tripLegRows(atlas: TripAtlas): TripLegRow[] {
  return atlas.legs.map((leg) => ({
    leg: leg.id,
    from: leg.from,
    to: leg.to,
    roads: leg.roads.join(", "),
    via: leg.via.map((point) => point.label).join(", "),
    distance: leg.distance ?? tripDistanceText(leg.distanceMeters),
    pages: leg.pageIds.join(", "),
  }));
}

/** Estimates the rendered trip page count before rendering. */
export function estimateTripPages(atlas: TripAtlas, options: { budget: number; titlePage: boolean }): TripPageEstimate {
  const stopPages = atlas.contract.pages.filter((page) => /^L\d+[a-z]*$/.test(page.id)).length;
  const corridorPages = atlas.contract.pages.filter((page) => /^R\d+$/.test(page.id)).length;
  const mapPages = stopPages + corridorPages;
  const frontPages = (mapPages >= 2 ? 1 : 0) + 1 + 1 + (options.titlePage ? 1 : 0);
  const answerKeyPages = atlas.challenge && atlas.stops.length >= 2
    ? Math.ceil((atlas.stops.length - 1) / TRIP_KEY_PAIRS_PER_PAGE)
    : 0;
  const total = mapPages + frontPages + answerKeyPages;
  return { stopPages, corridorPages, mapPages, frontPages, answerKeyPages, total, budget: options.budget, overBudget: total > options.budget };
}

/** Returns a warning when an estimate exceeds its requested budget. */
export function tripBudgetWarning(estimate: TripPageEstimate): string | undefined {
  if (!estimate.overBudget) return undefined;
  return `This trip atlas is about ${estimate.total} pages, over the ${estimate.budget}-page budget. To shorten it, make a city a town, use a coarser corridor scale (scales.corridor), or drop an address.`;
}

/** Formats a readable summary of a planned trip atlas. */
export function formatTripPlan(atlas: TripAtlas, estimate: TripPageEstimate): string {
  const scaleLabel = (id: string): string => {
    const scale = SCALE_PRESETS.find((candidate) => candidate.id === id);
    if (!scale) throw new Error(`Unknown scale preset "${id}".`);
    return scale.label;
  };
  const lines = [`Trip plan: ${atlas.title} (tier ${atlas.tier}). Nothing fetched, nothing written.`, "Stops:"];
  for (const stop of atlas.stops) {
    const pages = stop.pageIds.map((id) => `${id} ${scaleLabel(atlas.contract.pages.find((page) => page.id === id)!.scale!.id)}`).join(", ");
    lines.push(`  ${stop.pageIds[0]!.replace(/[a-z]+$/, "")}  ${stop.label}  ${stop.kind}  ${pages}`);
  }
  lines.push("Legs:");
  for (const row of tripLegRows(atlas)) {
    lines.push(`  ${row.leg}  ${row.from} to ${row.to}  ${row.roads || "-"}  ${row.distance}  pages ${row.pages}`);
  }
  lines.push(`About ${estimate.total} PDF pages: ${estimate.mapPages} map pages (${estimate.stopPages} stop, ${estimate.corridorPages} corridor), ${estimate.frontPages} front, ${estimate.answerKeyPages} answer key. Budget ${estimate.budget}.`);
  const warning = tripBudgetWarning(estimate);
  if (warning) lines.push(warning);
  return `${lines.join("\n")}\n`;
}
