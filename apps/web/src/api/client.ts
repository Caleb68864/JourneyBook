/**
 * Typed fetch wrapper for the JourneyBook API.
 * All calls are relative so they work behind the Vite proxy in dev.
 *
 * This module is the single adapter between the C# API wire shapes (the tested
 * source of truth) and the web app's internal representation: the API returns an
 * extent as an object `{west,south,east,north}`, which we normalize to the
 * `BBox` tuple `[W,S,E,N]` that atlas-core and the components use.
 */

import type { BBox, MapTier } from "@journeybook/atlas-core";

// ---------------------------------------------------------------------------
// Web-facing domain types (mirror the C# API, extent normalized to a tuple)
// ---------------------------------------------------------------------------

/** Safe margins (inches) + optional binder gutter — mirrors the C# `MarginsDto`. */
export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
  gutter: number;
}

export interface Project {
  id: string;
  name: string;
  scalePresetId: string;
  orientation: string;
  overlap: number;
  /** Printed on the book's title page, which exists only when one of these is set. */
  explorerName: string | null;
  atlasDate: string | null;
  /**
   * The project's persisted margins. Carried through the adapter because the
   * API's only update verb is a full PUT: any caller that does not resend these
   * silently resets the user's page setup to the defaults.
   */
  margins: Margins;
  extent: BBox | null;
  createdAt: string;
  updatedAt: string;
  /**
   * Saved hand-picked worksheet legs, kept by place: each end "loc:<location id>" or
   * "lm:<landmark name>" (C# `WorksheetLegDto`). Empty when none.
   */
  worksheetLegs: { from: string; to: string }[];
  /** Saved editor choices: map tier (null until chosen), Azimuth Worksheet, landmark legs. */
  mapTier: MapTier | null;
  worksheet: boolean;
  worksheetLandmarks: boolean;
  /** Saved Explorer Challenge choice. */
  challenge: boolean;
}

export interface Location {
  id: string;
  projectId: string;
  /** Display name the user entered (C# `name`). */
  name: string;
  lng: number;
  lat: number;
  notes: string | null;
  /** Stable per-project L-series id, e.g. "L1" (C# `label`). */
  label: string;
  /** e.g. "see page L1" (C# `referenceLabel`). */
  referenceLabel: string;
  /**
   * Domain classification (`Other` | `Home` | `School` | `Town` | `Campground` |
   * `Trailhead` | `Park` | `Water`) and how much the coordinate is trusted
   * (`Unknown` | `Low` | `Medium` | `High`).
   *
   * Declared here so the app can SEND BACK what the server told it. `PUT
   * /locations/{id}` replaces the whole record, and this client used to supply
   * `category: "Other"` and `sourceConfidence: "Unknown"` on every update because
   * the type had no field to read the real value from — so changing a pin colour
   * reset a location's classification. Nothing in the UI sets a non-default today,
   * which is the only reason that was not already live data loss.
   */
  category: string;
  sourceConfidence: string;
  /**
   * What the user searched for, and which geocoder answered — recorded by
   * `handleGeocodePick` on create and returned on every read.
   *
   * Both were written by this app, persisted, serialized back, and had no member
   * on this type, so the one record of where a pin came from was written and never
   * read. Null for a location placed by clicking the map or imported from CSV.
   */
  geocodedFrom: string | null;
  geocodeProvider: string | null;
  /** Optional per-location scale override; null → inherit the project scale. */
  scalePresetId: string | null;
  /** Custom pin shape id (e.g. "shield"); null → default. */
  pinShape: string | null;
  /** Custom pin hex color (e.g. "#1f3d2b"); null → default. */
  pinColor: string | null;
  /**
   * Ordered zoom ladder (scale preset ids, coarse → fine). When set, this location
   * renders one page per level (L1a, L1b, …) instead of a single page, and it
   * overrides `scalePresetId`. Null/empty → one page.
   */
  zoomLevels: string[] | null;
}

export interface ImportLocationsResult {
  imported: number;
  locations: Location[];
}

export interface Landmark {
  id: string;
  projectId: string;
  /** Display name from the OSM source. */
  name: string;
  lng: number;
  lat: number;
  /** Curated `LandmarkCategory` (e.g. "Peak", "Tower"). */
  category: string;
  /** Import-time ranking score used for per-page selection. */
  score: number;
}

export interface ImportLandmarksResult {
  imported: number;
  landmarks: Landmark[];
}

export interface GeocodeResult {
  displayName: string;
  lat: number;
  lng: number;
  type: string | null;
  category: string | null;
}

/**
 * The 202 answer to `POST /projects/{id}/render`: the render has been accepted
 * and persisted, not performed. `status` is `"Pending"`; the PDF at `downloadUrl`
 * does not exist yet. Poll `statusUrl` until the record reaches a terminal state.
 */
export interface RenderResult {
  generatedPdfId: string;
  status: string;
  downloadUrl: string;
  statusUrl: string;
}

export interface GeneratedPdf {
  id: string;
  projectId: string;
  /**
   * `Pending` | `Rendering` | `Completed` | `Failed` | `Cancelled`.
   *
   * The set is `RenderStatus` in `render-polling.ts`, and
   * `dotnet/JourneyBook.Tests/PdfStatusParityTests.cs` compares that union against
   * the C# `PdfStatus` enum by reading both files.
   */
  status: string;
  filePath: string | null;
  createdAt: string;
  expiresAt: string | null;
  /**
   * Why a `Failed` render failed, or how far a `Cancelled` one got. The POST
   * answered 202 long before either happened, so this record is the only place the
   * renderer's diagnostic can reach the user.
   */
  errorMessage?: string | null;
  /**
   * Pages the worker has finished, and the total it is rendering. Null until the
   * worker says (ADR 0007). Meaningless apart: `progress` is a numerator.
   */
  progress?: number | null;
  pageCount?: number | null;
  /**
   * What the engine says it is doing — `contract` | `panel` | `overview` | `pdf`
   * | `done` — or null before the worker says, and null again once the record is
   * terminal.
   *
   * The engine has reported this since the progress protocol landed and it
   * reached the API's own `RenderProgressUpdate` and stopped there, because the
   * record had no column for it. It is what distinguishes "the bar is at 100%
   * because the PDF is being written" from "the bar is at 100% and nothing is
   * happening".
   */
  phase?: string | null;
  /**
   * Provenance the API wrote when the render finished, as a JSON **string** (the
   * column is `jsonb`; `GeneratedPdfResponse.SourceMetadataSnapshot` is `string?`).
   * Written by `RenderJobRunner.ProvenanceOf`: `attribution`, `deliveredDpi`
   * (`{min, max, panels}`, or an explicit null when no basemap was drawn),
   * `pageCount`, `scalePresetId`, `tier`, `tileSourceId`, `basemap`, `renderedAt`,
   * and `tileCache` (Stage 7: source key/kind/url/date/version, attribution, the
   * `[W,S,E,N]` bbox, min/max zoom, tile and panel counts and the source's
   * `sourceCacheMaxAgeSeconds`, or null when no basemap was drawn). Nothing in the web
   * app reads `tileCache` yet.
   *
   * Parse it with `readDeliveredResolution` in `lib/pdf-history.ts`, never inline:
   * `POST /api/generated-pdfs` accepts an arbitrary client-supplied snapshot, so
   * nothing guarantees this is the renderer's.
   */
  sourceMetadataSnapshot?: string | null;
}

// ---------------------------------------------------------------------------
// Raw API shapes (server serializes PascalCase records as camelCase)
// ---------------------------------------------------------------------------

interface ApiBBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

interface ApiProject {
  id: string;
  name: string;
  scalePresetId: string;
  orientation: string;
  overlap: number;
  explorerName?: string | null;
  atlasDate?: string | null;
  margins?: Partial<Margins> | null;
  extent: ApiBBox | null;
  createdAt: string;
  updatedAt: string;
  worksheetLegs?: { from: string; to: string }[] | null;
  mapTier?: number | null;
  worksheet?: boolean | null;
  worksheetLandmarks?: boolean | null;
  challenge?: boolean | null;
}

/** Page setup the API falls back to when a project has no stored grid yet. */
const DEFAULT_MARGINS: Margins = { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5, gutter: 0 };

function toMargins(m: ApiProject["margins"]): Margins {
  return {
    top: m?.top ?? DEFAULT_MARGINS.top,
    right: m?.right ?? DEFAULT_MARGINS.right,
    bottom: m?.bottom ?? DEFAULT_MARGINS.bottom,
    left: m?.left ?? DEFAULT_MARGINS.left,
    gutter: m?.gutter ?? DEFAULT_MARGINS.gutter,
  };
}

function toBBox(e: ApiBBox | null): BBox | null {
  return e ? [e.west, e.south, e.east, e.north] : null;
}

function normalizeProject(p: ApiProject): Project {
  return {
    id: p.id,
    name: p.name,
    scalePresetId: p.scalePresetId,
    orientation: p.orientation,
    overlap: p.overlap,
    explorerName: p.explorerName ?? null,
    atlasDate: p.atlasDate ?? null,
    margins: toMargins(p.margins),
    extent: toBBox(p.extent),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    worksheetLegs: p.worksheetLegs ?? [],
    mapTier: p.mapTier === 1 || p.mapTier === 2 || p.mapTier === 3 || p.mapTier === 4 ? p.mapTier : null,
    worksheet: p.worksheet ?? false,
    worksheetLandmarks: p.worksheetLandmarks ?? false,
    challenge: p.challenge ?? false,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const BASE = "/api";

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    // fetch rejects only on network-level failure (server down, DNS, CORS) — turn
    // the raw TypeError into a readable message for the UI.
    throw new Error(
      `Network error calling ${method} ${BASE}${path}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${method} ${BASE}${path} → ${res.status}: ${text}`);
  }
  if (res.status === 204) return undefined as T;
  try {
    return (await res.json()) as T;
  } catch {
    throw new Error(`${method} ${BASE}${path}: response was not valid JSON.`);
  }
}

/**
 * One offline package on the server, as its own PMTiles header describes it
 * (`GET /api/map-packages`, C# `MapPackageEntry`). The header fields are null when
 * the file could not be read, and `error` says why.
 */
export interface MapPackage {
  file: string;
  bytes: number;
  modifiedAt: string;
  tileType: string | null;
  minZoom: number | null;
  maxZoom: number | null;
  /** [W, S, E, N] in degrees. */
  bbox: BBox | null;
  addressedTiles: number | null;
  /** Keys of the tile sources that serve this file; empty when none is registered. */
  sourceKeys: string[];
  error: string | null;
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export const api = {
  mapPackages: {
    /** The offline packages on the server. Read-only: making and registering need the admin key. */
    list: () => request<MapPackage[]>("GET", "/map-packages"),
  },

  projects: {
    list: async (): Promise<Project[]> =>
      (await request<ApiProject[]>("GET", "/projects")).map(normalizeProject),
    get: async (id: string): Promise<Project> =>
      normalizeProject(await request<ApiProject>("GET", `/projects/${id}`)),
    create: async (name: string, scalePresetId: string): Promise<Project> =>
      normalizeProject(await request<ApiProject>("POST", "/projects", { name, scalePresetId })),
    // Full update (the API's PUT replaces all grid fields); used for rename.
    update: async (
      id: string,
      body: { name: string; scalePresetId: string; orientation: string; overlap: number; margins: Margins },
    ): Promise<Project> => normalizeProject(await request<ApiProject>("PUT", `/projects/${id}`, body)),
    /**
     * Change one field of a project without disturbing the rest.
     *
     * PUT /projects/{id} replaces every grid field, so a partial body is not a
     * partial update — it is a reset of whatever it omits. Every single-field
     * edit therefore goes through here, resending the project's current values
     * for the fields it is not changing.
     */
    patch: async (p: Project, changes: Partial<Pick<Project, "name" | "scalePresetId" | "orientation" | "overlap" | "margins" | "explorerName" | "atlasDate" | "worksheetLegs" | "mapTier" | "worksheet" | "worksheetLandmarks" | "challenge">>): Promise<Project> =>
      normalizeProject(
        await request<ApiProject>("PUT", `/projects/${p.id}`, {
          name: changes.name ?? p.name,
          scalePresetId: changes.scalePresetId ?? p.scalePresetId,
          orientation: changes.orientation ?? p.orientation,
          overlap: changes.overlap ?? p.overlap,
          margins: changes.margins ?? p.margins,
          // Not `??`: null here means the user cleared the field.
          explorerName: changes.explorerName !== undefined ? changes.explorerName : p.explorerName,
          atlasDate: changes.atlasDate !== undefined ? changes.atlasDate : p.atlasDate,
          // Sent only when changed: the API keeps a saved value it is not sent, so a save made
          // from a stale copy of the project (two quick edits) cannot put an old value back.
          ...(changes.worksheetLegs !== undefined ? { worksheetLegs: changes.worksheetLegs } : {}),
          ...(changes.mapTier != null ? { mapTier: changes.mapTier } : {}),
          ...(changes.worksheet !== undefined ? { worksheet: changes.worksheet } : {}),
          ...(changes.worksheetLandmarks !== undefined ? { worksheetLandmarks: changes.worksheetLandmarks } : {}),
          ...(changes.challenge !== undefined ? { challenge: changes.challenge } : {}),
        }),
      ),
    rename: (p: Project, name: string): Promise<Project> => api.projects.patch(p, { name }),
    /** Persist the map scale. The picker used to change the view only. */
    setScale: (p: Project, scalePresetId: string): Promise<Project> =>
      api.projects.patch(p, { scalePresetId }),
    duplicate: async (id: string): Promise<Project> =>
      normalizeProject(await request<ApiProject>("POST", `/projects/${id}/duplicate`)),
    // PUT /extent binds a BBoxDto {west,south,east,north} directly (not wrapped).
    setExtent: async (id: string, extent: BBox): Promise<Project> =>
      normalizeProject(
        await request<ApiProject>("PUT", `/projects/${id}/extent`, {
          west: extent[0],
          south: extent[1],
          east: extent[2],
          north: extent[3],
        }),
      ),
    delete: (id: string) => request<void>("DELETE", `/projects/${id}`),
  },

  locations: {
    list: (projectId: string) =>
      request<Location[]>("GET", `/projects/${projectId}/locations`),
    create: (
      projectId: string,
      name: string,
      lng: number,
      lat: number,
      notes?: string,
      scalePresetId?: string | null,
      geocodedFrom?: string | null,
      geocodeProvider?: string | null,
    ) =>
      request<Location>("POST", `/projects/${projectId}/locations`, {
        name,
        lng,
        lat,
        notes: notes ?? null,
        scalePresetId: scalePresetId ?? null,
        geocodedFrom: geocodedFrom ?? null,
        geocodeProvider: geocodeProvider ?? null,
      }),
    // Update/delete are on the flat /api/locations/{id} group (not project-scoped).
    /**
     * Replace a location. `category` and `sourceConfidence` are REQUIRED.
     *
     * They used to be optional here and defaulted to `"Other"`/`"Unknown"` — a
     * client inventing a value on the user's behalf for a field it had no way to
     * read, on an endpoint whose own caller carries a comment warning that "PUT
     * replaces the whole record and omitting a field here silently clears it".
     * Making them required moves that from a silent default to a compile error at
     * every call site, which is the only way a whole-record PUT can be safe.
     */
    update: (
      locationId: string,
      body: { name: string; lng: number; lat: number; notes?: string | null; category: string; sourceConfidence: string; scalePresetId?: string | null; pinShape?: string | null; pinColor?: string | null; zoomLevels?: string[] | null },
    ) =>
      request<Location>("PUT", `/locations/${locationId}`, {
        name: body.name,
        lng: body.lng,
        lat: body.lat,
        category: body.category,
        notes: body.notes ?? null,
        sourceConfidence: body.sourceConfidence,
        scalePresetId: body.scalePresetId ?? null,
        pinShape: body.pinShape ?? null,
        pinColor: body.pinColor ?? null,
        zoomLevels: body.zoomLevels ?? null,
      }),
    delete: (locationId: string) =>
      request<void>("DELETE", `/locations/${locationId}`),
    import: (projectId: string, csv: string) =>
      request<ImportLocationsResult>("POST", `/projects/${projectId}/locations/import`, { csv }),
  },

  geocode: {
    // Forward-geocode a free-text address/place. An optional viewbox biases results
    // toward the project's extent. Returns candidates only; the caller turns a chosen
    // result into a location (recording the query as provenance).
    search: (query: string, viewbox?: BBox | null) => {
      const params = new URLSearchParams({ q: query });
      if (viewbox) {
        params.set("west", String(viewbox[0]));
        params.set("south", String(viewbox[1]));
        params.set("east", String(viewbox[2]));
        params.set("north", String(viewbox[3]));
      }
      return request<GeocodeResult[]>("GET", `/geocode?${params.toString()}`);
    },
  },

  landmarks: {
    list: (projectId: string) =>
      request<Landmark[]>("GET", `/projects/${projectId}/landmarks`),
    /**
     * Fetch OSM landmarks over `bbox` via Overpass, rank + persist them, and
     * return the imported count (0 on Overpass failure/timeout).
     *
     * The bbox is REQUIRED and is the caller's to supply. This used to post with
     * no body at all, on the belief (stated in the comment it replaces) that the
     * server fetched "for the project extent" — it does not: `LandmarkService`
     * reads `request.Bbox` and never looks at the project's extent. And a body of
     * `undefined` means `request()` sends no `Content-Type`, so the endpoint's
     * non-nullable `ImportLandmarksRequest` parameter answered 415 or 400 and the
     * import could not succeed from the web app at all.
     */
    import: (projectId: string, bbox: BBox) =>
      request<ImportLandmarksResult>("POST", `/projects/${projectId}/landmarks/import`, {
        bbox: { west: bbox[0], south: bbox[1], east: bbox[2], north: bbox[3] },
      }),
  },

  generatedPdfs: {
    /** PDF render history for a project, newest first. */
    list: (projectId: string) =>
      request<GeneratedPdf[]>("GET", `/projects/${projectId}/generated-pdfs`),
    /** One record's current lifecycle state — what a render poll reads. */
    get: (pdfId: string) => request<GeneratedPdf>("GET", `/generated-pdfs/${pdfId}`),
    /**
     * Stop a queued or in-flight render (ADR 0007).
     *
     * Answers 202: the cancel has been asked for, and the record reaches
     * `Cancelled` when the render actually stops — which the caller sees on its next
     * poll of `get`. So the caller must keep polling rather than assume; treating
     * this as "it is cancelled now" would show a state the record does not carry.
     */
    cancel: (pdfId: string) =>
      request<{ generatedPdfId: string; status: string }>("POST", `/generated-pdfs/${pdfId}/cancel`),
    contentUrl: (pdfId: string) => `${BASE}/generated-pdfs/${pdfId}/content`,
  },

  render: {
    // The render endpoint reads scalePresetId from the persisted project grid;
    // tier is chosen at render time and carried in the request body. When
    // `route` is set, the worker also tiles corridor (R#) pages between stops.
    // `includeLandmarks` is forwarded like `route` to draw landmark furniture;
    // `tableOfContents` toggles the front-matter locations contents page.
    start: (
      projectId: string,
      tier: MapTier,
      opts?: {
        route?: boolean;
        includeLandmarks?: boolean;
        tableOfContents?: boolean;
        overview?: boolean;
        referenceGrid?: boolean;
        notes?: boolean;
        /** Tile a grid over the box enclosing every location (projects with no extent). */
        cover?: boolean;
        /**
         * Basemap knobs. `basemap` was hardcoded `true` one layer down until the
         * API gained a member for it, so a caller could not ask for the fast
         * line-art preview the CLI has always had.
         *
         * `panelFormat`/`panelQuality` must be OMITTED, not sent as a default,
         * when the caller has no opinion: the engine picks each page's panel
         * width from its own scale preset and its own defaults, and a body that
         * names them takes that decision away.
         */
        basemap?: boolean;
        panelFormat?: "jpeg" | "png";
        panelQuality?: number;
        /** One width for every page (`RenderProjectRequest.PanelWidthPx`); see `lib/panel-resolution.ts`. */
        panelWidthPx?: number;
        /** Crop marks at each map-box corner. Off unless sent. */
        cropMarks?: boolean;
        /** Whole-atlas locator inset over each map's lower-right corner. Off unless sent. */
        locatorInset?: boolean;
        /** Azimuth worksheet + answer key after the map pages. Off unless sent. */
        worksheet?: boolean;
        /** Worksheet legs from each stop to its nearest landmarks. */
        worksheetLandmarks?: boolean;
        /** Hand-picked worksheet legs; ends are "L2" or a landmark's name. */
        worksheetLegs?: { from: string; to: string }[];
        /** Explorer Challenge questions and answer key; available at levels 1 to 3. */
        challenge?: boolean;
        /** Several challenge levels in one book, easiest first (needs `challenge`); none above the tier. */
        challengeLevels?: (1 | 2 | 3)[];
        /** How many stops ahead each challenge question looks, 1 to 3 (needs `challenge`). */
        challengeSpacing?: number;
        /** An imported track's line for the route pages to follow (needs `route`); at most 5000 points. */
        routePath?: { lng: number; lat: number }[];
      },
    ) =>
      request<RenderResult>("POST", `/projects/${projectId}/render`, { tier, ...opts }),
    getContent: (pdfId: string) => `${BASE}/generated-pdfs/${pdfId}/content`,
  },
};
