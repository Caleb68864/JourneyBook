import type { AtlasContract, LngLat } from "./model.js";
import { geodesicDistanceMeters } from "./projection.js";
import { worksheetLegs } from "./worksheet.js";

/** Supported Explorer Challenge difficulty levels. */
export type ChallengeLevel = 1 | 2 | 3;
/** One question and answer in an Explorer Challenge. */
export interface ChallengeTask { kind: "grid-square" | "direction" | "distance"; prompt: string; answer: string }
/** Challenge tasks associated with one leg of a journey. */
export interface PageChallenge { from: string; to: string; pageIds: string[]; tasks: ChallengeTask[] }
/** Inputs needed to construct challenge questions. */
export interface ChallengeOptions { level: ChallengeLevel; usngSquare: (point: LngLat) => string }

/** Heading printed above challenge prompts. */
export const CHALLENGE_TITLE = "Explorer Challenge";
/** Heading printed above challenge answers. */
export const CHALLENGE_KEY_TITLE = "Explorer Challenge Answers";

/** Gives a compass direction for a bearing. */
export function compassPoint(azimuthDegrees: number, points: 4 | 8): string {
  if (!Number.isFinite(azimuthDegrees)) throw new Error("Azimuth must be a number.");
  const az = ((azimuthDegrees % 360) + 360) % 360;
  const names = points === 4 ? ["north", "east", "south", "west"] : ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
  return names[Math.floor((az + (points === 4 ? 45 : 22.5)) / (360 / points)) % points]!;
}

/** Formats a distance for a child-facing answer key. */
export function distanceAnswer(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) throw new Error("Distance must be zero or more.");
  return `about ${Math.max(0.5, Math.round(meters / 500) / 2)} km`;
}

/** Finds the ordered stops represented by an atlas contract. */
export function challengeStops(contract: AtlasContract): { label: string; pageId: string; center: LngLat }[] {
  const firstByNumber = new Map<number, AtlasContract["pages"][number]>();
  for (const page of contract.pages) {
    const match = /^L(\d+)([a-z]+)?$/.exec(page.id);
    if (!match) continue;
    const number = Number(match[1]);
    if (!firstByNumber.has(number)) firstByNumber.set(number, page);
  }
  return [...firstByNumber.entries()].sort(([a], [b]) => a - b).map(([number, page]) => ({
    label: `L${number}`,
    pageId: page.id,
    center: { lng: (page.bbox[0] + page.bbox[2]) / 2, lat: (page.bbox[1] + page.bbox[3]) / 2 },
  }));
}

/** Builds challenge tasks for the stops in an atlas contract. */
export function buildChallenges(contract: AtlasContract, options: ChallengeOptions): PageChallenge[] {
  const stops = challengeStops(contract);
  const challenges: PageChallenge[] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const from = stops[i]!;
    const to = stops[i + 1]!;
    const fromNumber = Number(from.label.slice(1));
    const pages = contract.pages.filter((page) => {
      const match = /^L(\d+)([a-z]+)?$/.exec(page.id);
      return match !== null && Number(match[1]) === fromNumber;
    }).map((page) => page.id);
    const leg = worksheetLegs([{ label: from.label, center: from.center }, { label: to.label, center: to.center }], new Date("2026-01-01"))[0]!;
    const direction = compassPoint(leg.gridAzimuth, options.level === 1 ? 4 : 8);
    const tasks: ChallengeTask[] = [{
      kind: "grid-square",
      prompt: options.level === 3
        ? `Which grid square is ${to.label} in? Read right, then up, and write the four numbers.`
        : `Which page of the atlas shows ${to.label}?`,
      answer: options.level === 3 ? options.usngSquare(to.center) : to.pageId,
    }, {
      kind: "direction",
      prompt: options.level === 1
        ? `Stand at ${from.label}. Which way is ${to.label}? Pick one: north, east, south or west.`
        : `Stand at ${from.label}. Which way is ${to.label}? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.`,
      answer: direction,
    }];
    if (options.level >= 2) tasks.push({
      kind: "distance",
      prompt: `Use the scale bar. About how far is it from ${from.label} to ${to.label}, in kilometres?`,
      answer: distanceAnswer(geodesicDistanceMeters(from.center, to.center)),
    });
    challenges.push({ from: from.label, to: to.label, pageIds: pages, tasks });
  }
  return challenges;
}
