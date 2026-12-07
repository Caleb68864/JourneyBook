/**
 * @journeybook/atlas-core
 *
 * Shared, renderer-agnostic atlas domain logic: Letter page geometry, standard
 * scale presets, per-page local projection, page-grid splitting, and the
 * page-furniture JSON contract that every renderer (headless React-PDF, browser
 * preview, optional QuestPDF, future Android) consumes.
 *
 * Barrel only — definitions live in the leaf modules below.
 */

export * from "./model.js";
export * from "./scale.js";
export * from "./page.js";
export * from "./projection.js";
export * from "./grid.js";
export * from "./declination.js";
export * from "./north.js";
export * from "./worksheet.js";
export { WMM2025_EPOCH, WMM2025_VALID_UNTIL } from "./wmm2025.js";
export * from "./validation.js";
export * from "./route.js";
export * from "./landmarks.js";
export * from "./extent.js";

export * from "./track-parse.js";
export * from "./track-stops.js";
export * from "./challenge.js";
export * from "./trip-yaml.js";
export * from "./trip-schema.js";
export * from "./trip-plan.js";
export * from "./trip-summary.js";
