/**
 * @journeybook/pdf-client
 *
 * Renders an AtlasContract to a printable Letter PDF using @react-pdf/renderer,
 * which runs headless in Node (Stage 1D) and is reusable client-side later.
 * Page furniture is tier-aware (Map Tiers learning curve): Level 1 shows the
 * road-atlas locator + continuation labels; Level 2+ adds a true scale bar and
 * compass rose. The map panel itself is a placeholder until Stage 1C.
 */

import { renderToBuffer, renderToFile } from "@react-pdf/renderer";
import { createElement } from "react";
import type { AtlasContract, AtlasOverview, PageChallenge, PlacedLandmark, UsngGridOverlay } from "@journeybook/atlas-core";
import { AtlasDocument, type RouteOverlay } from "./AtlasDocument.js";
import { CalibrationDocument } from "./CalibrationDocument.js";

export interface RenderPdfOptions {
  contract: AtlasContract;
  /** Book title shown in each page header. */
  title?: string;
  /** map pageId -> map-panel image data URI (from @journeybook/map-sources). */
  panels?: Record<string, string>;
  /** map pageId -> USNG grid overlay (from @journeybook/map-sources, tier >= 3 only). */
  grids?: Record<string, UsngGridOverlay>;
  /** map pageId -> route overlay (corridor R# pages only); additive, mirrors panels/grids. */
  routes?: Record<string, RouteOverlay>;
  /** map pageId -> selected landmarks; additive furniture, mirrors panels/grids/routes. */
  landmarks?: Record<string, PlacedLandmark[]>;
  /** Prepend a locations table-of-contents page (when location pages exist). Default true. */
  tableOfContents?: boolean;
  /** Whole-atlas index/overview (page footprints + route + stops). Prepended when present. */
  overview?: AtlasOverview;
  /** Basemap panel image (data URI) for the overview's bbox; drawn under the rectangles. */
  overviewPanel?: string;
  /** Alphanumeric reference-grid border on each map page (write cell coordinates). Default true. */
  referenceGrid?: boolean;
  /** Foot-of-page notes area (saved notes + ruled lines) on each map page. Default true. */
  notes?: boolean;
  /**
   * Credit line for the basemap tiles the panels were built from, as reported by
   * `map-sources` (`MapPanel.attribution`). Printed in every page footer. Omit
   * when no basemap was rendered: there is then no map data to credit, and the
   * footer names only the product.
   */
  attribution?: string;
  /** Printed on a title page ahead of the atlas, with `atlasDate`, when either is set. */
  explorerName?: string;
  /** Free text ("Summer 2026"): what the user wants the book to say, not a timestamp. */
  atlasDate?: string;
  /**
   * map pageId -> the print resolution (DPI) that page's panel was delivered at.
   *
   * Printed in each page's footer, so the sheet someone navigates from states
   * what it prints at without the app that made it. The figure is the renderer's
   * own per-panel measurement (`render-cli`'s `deliveredDpi`, measured against
   * `mapBoxInches(pageSpec).widthIn`), not a request: nothing resamples, so the
   * requested width is a floor and the delivered panel is 1x-2x it.
   *
   * Omit an entry, or the whole map, and a page WITH a basemap prints "not
   * recorded" — which is a different statement from the "no basemap drawn" a
   * page with no panel prints, and both are different from printing a number.
   */
  printDpi?: Record<string, number>;
  /** Crop marks at each map page's map-box corners, in the margin furniture. Default false. */
  cropMarks?: boolean;
  /** Grid-locator inset (whole atlas, this page filled) over each map's lower-right corner. Default false. */
  locatorInset?: boolean;
  /** map pageId -> three norths for tier-4 pages, drawn as the declination diagram. */
  norths?: Record<string, PageNorths>;
  /** Azimuth worksheet + answer key pages appended after the map pages (Stage 6B Level 4). */
  worksheet?: { legs: WorksheetLeg[]; model?: string };
  /** Optional table of supplied stops and USNG coordinates after the map pages. */
  waypointTable?: WaypointTable;
  /** Optional trip legs page in the front matter. */
  legTable?: LegTable;
  /** Explorer Challenge questions and their appended answer key. */
  challenge?: { level: 1 | 2 | 3; pages: PageChallenge[] };
}

function documentElement(options: RenderPdfOptions) {
  return createElement(AtlasDocument, {
    contract: options.contract,
    title: options.title ?? "Journey Book",
    panels: options.panels,
    grids: options.grids,
    routes: options.routes,
    landmarks: options.landmarks,
    toc: options.tableOfContents ?? true,
    overview: options.overview,
    overviewPanel: options.overviewPanel,
    referenceGrid: options.referenceGrid ?? true,
    notes: options.notes ?? true,
    attribution: options.attribution,
    printDpi: options.printDpi,
    explorerName: options.explorerName,
    atlasDate: options.atlasDate,
    cropMarks: options.cropMarks ?? false,
    locatorInset: options.locatorInset ?? false,
    norths: options.norths,
    worksheet: options.worksheet,
    waypointTable: options.waypointTable,
    legTable: options.legTable,
    challenge: options.challenge,
  });
}

/** Render the atlas to a PDF file at <paramref name="outputPath"/>. */
export async function renderAtlasPdfToFile(
  options: RenderPdfOptions & { outputPath: string },
): Promise<string> {
  await renderToFile(documentElement(options), options.outputPath);
  return options.outputPath;
}

/** Render the atlas to an in-memory PDF buffer. */
export async function renderAtlasPdfToBuffer(options: RenderPdfOptions): Promise<Buffer> {
  return renderToBuffer(documentElement(options));
}

/** Render the one-page physical calibration target to a PDF buffer. */
export async function renderCalibrationPdfToBuffer(): Promise<Buffer> {
  return renderToBuffer(createElement(CalibrationDocument));
}

/** Render the one-page physical calibration target to a PDF file. */
export async function renderCalibrationPdfToFile(outputPath: string): Promise<string> {
  await renderToFile(createElement(CalibrationDocument), outputPath);
  return outputPath;
}

import type { PageNorths } from "./AtlasDocument.js";
import type { WorksheetLeg } from "@journeybook/atlas-core";
import type { WaypointTable } from "./waypoint-table.js";
import type { LegTable } from "./leg-table.js";

export {
  AtlasDocument,
  printResolutionCaption,
  locatorInsetLayout,
  CROP_MARK,
  LOCATOR_INSET_MAX,
  diagramAngles,
  northsCaption,
  formatAzimuth,
  formatDistance,
  WORKSHEET_INSTRUCTIONS,
  THREE_NORTHS_LESSON,
  type PageNorths,
  type RouteOverlay,
  type LocatorCell,
} from "./AtlasDocument.js";
export {
  measurePdfPages,
  largestRect,
  mapBoxOf,
  type MeasuredBox,
  type MeasuredLine,
  type MeasuredPage,
  type MeasuredText,
} from "./pdf-measure.js";
export const PDF_CLIENT_VERSION = "0.0.0";
export type { WaypointTable } from "./waypoint-table.js";
export { MAX_LEG_TABLE_ROWS, type LegTable } from "./leg-table.js";
