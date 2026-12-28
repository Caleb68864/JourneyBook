/**
 * @journeybook/render-cli
 *
 * Programmatic entry points for the headless render pipeline. The executable
 * lives in cli.ts. Stage 0 skeleton: wiring only; the render/validate commands
 * are implemented across Stages 1C–1E.
 */

export { runCli } from "./cli.js";
export {
  renderAtlas,
  assembleContract,
  planAtlasRender,
  RenderCancelledError,
  NON_WIRE_INPUT_FIELDS,
  buildRouteOverlays,
  type RenderAtlasInput,
  type RenderAtlasResult,
  type DeliveredDpi,
  type TileCoverage,
  type RenderLocation,
  type RenderProgress,
  type AssembledAtlas,
  type RenderPlan,
  type RenderPlanPage,
  type PrebuiltAtlas,
} from "./render.js";
export { parseTripDocument, prepareTripFile, tripPlanText, MAX_TRIP_FILE_BYTES, type PreparedTrip, type TripPrepareOptions } from "./trip-cli.js";
export { loadPlaces, type PlaceRecord } from "./places.js";
export { loadLocationsFile, parseLocationsCsv, parseLocationsJson } from "./locations.js";
export {
  tileBaseUrlError,
  parseTileBaseUrlAllowlist,
  type TileBaseUrlPolicy,
} from "./tile-url.js";
export const RENDER_CLI_VERSION = "0.0.0";
export {
  buildRasterPackage,
  estimatePackageSize,
  planPackage,
  DEFAULT_PACKAGE_MAX_TILES,
  type PackageOptions,
  type PackagePlan,
  type PackageResult,
  type PackageEstimate,
} from "./package.js";
