import type { AtlasContract, LngLat } from "./model.js";
import { geodesicDistanceMeters } from "./projection.js";
import { worksheetLegs } from "./worksheet.js";

/** Supported Explorer Challenge difficulty levels. */
export type ChallengeLevel = 1 | 2 | 3;
/** One question and answer in an Explorer Challenge. */
export interface ChallengeTask { kind: "grid-square" | "direction" | "distance"; prompt: string; answer: string }
/** Challenge tasks associated with one leg of a journey. */
export interface PageChallenge { from: string; to: string; pageIds: string[]; tasks: ChallengeTask[]; level: ChallengeLevel }
/** Inputs needed to construct challenge questions. */
export interface ChallengeOptions {
  /** The level every leg uses unless {@link levels} says otherwise. */
  level: ChallengeLevel;
  /**
   * Several levels in one book: the legs, in order, are split evenly among these (so `[1, 2, 3]` over
   * nine legs is three legs at each level, easiest first). Empty or absent means `level` throughout.
   */
  levels?: readonly ChallengeLevel[];
  /**
   * How far ahead each question looks: 1 asks about the next stop (L1 to L2), 2 about the one after
   * (L1 to L3), and so on. Default 1. The last `spacing` stops have no question of their own.
   */
  spacing?: number;
  usngSquare: (point: LngLat) => string;
}

/** Longest look-ahead the questions allow. */
export const MAX_CHALLENGE_SPACING = 3;

/** The level for leg `index` of `count`, easiest first when several levels share one book. */
export function levelForLeg(index: number, count: number, options: Pick<ChallengeOptions, "level" | "levels">): ChallengeLevel {
  const levels = options.levels;
  if (!levels || levels.length === 0) return options.level;
  return levels[Math.min(levels.length - 1, Math.floor(index * levels.length / Math.max(1, count)))]!;
}

/** Why a challenge setting cannot be used, or null: levels run 1 to 3, none above the map tier (a level-3 question needs the grid only tier 3 prints). */
export function challengeSettingsError(tier: number, levels?: readonly number[], spacing?: number): string | null {
  if (spacing !== undefined && (!Number.isInteger(spacing) || spacing < 1 || spacing > MAX_CHALLENGE_SPACING)) {
    return `Challenge spacing must be a whole number from 1 to ${MAX_CHALLENGE_SPACING}.`;
  }
  if (levels === undefined) return null;
  if (levels.length > 3 || levels.some((l) => !Number.isInteger(l) || l < 1 || l > 3)) return "Challenge levels must be a list of at most three values from 1 to 3.";
  if (levels.some((l, i) => i > 0 && l < levels[i - 1]!)) return "Challenge levels must run from easiest to hardest.";
  const top = Math.max(0, ...levels);
  if (top > tier) return `A level ${top} challenge needs a map of tier ${top} or higher (its questions use what that tier prints).`;
  return null;
}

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
  const spacing = options.spacing ?? 1;
  const legCount = Math.max(0, stops.length - spacing);
  for (let i = 0; i + spacing < stops.length; i++) {
    const from = stops[i]!;
    const to = stops[i + spacing]!;
    const level = levelForLeg(i, legCount, options);
    const fromNumber = Number(from.label.slice(1));
    const pages = contract.pages.filter((page) => {
      const match = /^L(\d+)([a-z]+)?$/.exec(page.id);
      return match !== null && Number(match[1]) === fromNumber;
    }).map((page) => page.id);
    const leg = worksheetLegs([{ label: from.label, center: from.center }, { label: to.label, center: to.center }], new Date("2026-01-01"))[0]!;
    const direction = compassPoint(leg.gridAzimuth, level === 1 ? 4 : 8);
    const tasks: ChallengeTask[] = [{
      kind: "grid-square",
      prompt: level === 3
        ? `Which grid square is ${to.label} in? Read right, then up, and write the four numbers.`
        : `Which page of the atlas shows ${to.label}?`,
      answer: level === 3 ? options.usngSquare(to.center) : to.pageId,
    }, {
      kind: "direction",
      prompt: level === 1
        ? `Stand at ${from.label}. Which way is ${to.label}? Pick one: north, east, south or west.`
        : `Stand at ${from.label}. Which way is ${to.label}? Pick one of the eight: north, northeast, east, southeast, south, southwest, west or northwest.`,
      answer: direction,
    }];
    if (level >= 2) tasks.push({
      kind: "distance",
      prompt: `Use the scale bar. About how far is it from ${from.label} to ${to.label}, in kilometres?`,
      answer: distanceAnswer(geodesicDistanceMeters(from.center, to.center)),
    });
    challenges.push({ from: from.label, to: to.label, pageIds: pages, tasks, level });
  }
  return challenges;
}
