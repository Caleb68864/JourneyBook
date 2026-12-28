using JourneyBook.Application.Common;

namespace JourneyBook.Application.Rendering;

/// <summary>Request body for POST /api/projects/{id}/render.</summary>
public record RenderProjectRequest(
    int Tier = 1,
    bool Route = false,
    bool IncludeLandmarks = true,
    bool TableOfContents = true,
    bool Overview = true,
    bool ReferenceGrid = true,
    bool Notes = true,
    // Tile a page grid over the box enclosing every saved location ("cover all my
    // stops"), prepended before the L# pages. Only meaningful for a project with
    // no saved extent - an extent already defines the grid, and the engine ignores
    // Cover in that case.
    bool Cover = false,
    // ── Basemap knobs ────────────────────────────────────────────────────────
    //
    // The engine and `render-cli` have carried all four of these since Stage 1E
    // (`--basemap`, `--panel-px`, `--panel-format`, `--panel-quality`); the API
    // carried none, so a headless-first project's own UI could reach less than
    // its CLI. `Basemap` in particular was not merely absent — it was HARDCODED
    // `true` in the wire payload, so every API render did a full tile fetch, the
    // slowest and most failure-prone part of the pipeline, with no way to ask for
    // a fast line-art preview.
    //
    // Defaults reproduce the previous behaviour EXACTLY: basemap on, and the
    // three panel knobs null so the engine keeps its own defaults (the per-preset
    // `ScalePreset.panelWidthPx`, JPEG, quality 90). Nothing here changes what an
    // existing caller gets; it only makes the trade-off reachable.
    //
    // PanelQuality/PanelFormat are the levers that actually move atlas size:
    // panel width is quantised by the Web-Mercator zoom the engine picks, so
    // raising it usually buys nothing until it crosses a zoom boundary and then
    // costs ~4x. Quality and format are continuous.
    bool Basemap = true,
    int? PanelWidthPx = null,
    string? PanelFormat = null,
    int? PanelQuality = null,
    // Stage 1D furniture, both off by default (camelCase `cropMarks`/`locatorInset` on the
    // wire, sent only when on): crop marks at each map-box corner, and a whole-atlas locator
    // inset over each map's lower-right corner. Neither moves the map box.
    bool CropMarks = false,
    bool LocatorInset = false,
    // Stage 6B Level 4: an azimuth worksheet and answer key after the map pages (camelCase
    // `worksheet`, sent only when on). Needs two or more locations; off by default.
    bool Worksheet = false,
    // Worksheet extras (camelCase `worksheetLandmarks`/`worksheetLegs`, sent only when set):
    // legs from each location to its nearest landmarks, and hand-picked legs whose ends are
    // "L1", "L2", ... or a landmark's name. The worker refuses an end that names nothing.
    bool WorksheetLandmarks = false,
    IReadOnlyList<RenderWorksheetLegDto>? WorksheetLegs = null,
    // Explorer Challenge pages (camelCase `challenge`, sent only when on); levels 1 to 3 only.
    bool Challenge = false,
    // An imported track's line for the route pages to follow (needs Route). Per request, not saved.
    IReadOnlyList<RenderPointDto>? RoutePath = null,
    // Several challenge levels in one book (easiest first, at most three, none above the tier) and
    // how many stops ahead each question looks (1 to 3). Both need Challenge; see RenderService.ChallengeError.
    IReadOnlyList<int>? ChallengeLevels = null,
    int? ChallengeSpacing = null);

/// <summary>
/// Render-accepted response (202): the record id, its status at the moment of
/// acceptance (<c>Pending</c>), where the PDF will be once it exists, and where to
/// poll until it does.
/// </summary>
public record RenderProjectResponse(Guid GeneratedPdfId, string Status, string DownloadUrl, string StatusUrl);

/// <summary>Discriminated outcome from <see cref="IRenderService.RenderProjectAsync"/>.</summary>
/// <remarks>
/// There is no worker-failure outcome any more. The POST returns before the worker is
/// called, so a worker failure is not an outcome of the request that started it — it
/// lands on the record as <c>Failed</c> with an <c>ErrorMessage</c>, and the polling
/// client reads it there.
/// </remarks>
public enum RenderOutcome { Accepted, ProjectNotFound, InvalidParameters }

/// <summary>Outcome of <see cref="IRenderService.CancelRenderAsync"/>.</summary>
/// <remarks>
/// Four answers, not two, because "we could not cancel it" has three genuinely
/// different causes and telling them apart is the whole point of the feature. A
/// single false would produce the failure this codebase keeps finding: one
/// condition reported as another's.
/// </remarks>
public enum CancelRenderOutcome
{
    /// <summary>The cancellation reached the job; the record will settle at <c>Cancelled</c>.</summary>
    Requested,
    /// <summary>No such <c>GeneratedPdf</c> record (→ 404).</summary>
    NotFound,
    /// <summary>The record is already <c>Completed</c>, <c>Failed</c> or <c>Cancelled</c> (→ 409).</summary>
    AlreadyFinished,
    /// <summary>
    /// The record says it is in flight, but no job for it is registered in this
    /// process (→ 409).
    /// </summary>
    /// <remarks>
    /// The queue is in-process (ADR 0006), so a row that claims to be running with
    /// no job behind it is wreckage from a previous process that startup
    /// reconciliation should already have failed. Saying so is honest; silently
    /// marking the row cancelled would invent an outcome for a render this host
    /// never saw.
    /// </remarks>
    NotRunningHere,
}

/// <summary>Result of a cancel request, with the record's status if it was found.</summary>
public record CancelRenderResult(CancelRenderOutcome Outcome, string? Status = null);

/// <summary>Result returned by <see cref="IRenderService"/> to the endpoint handler.</summary>
public record RenderServiceResult(
    RenderOutcome Outcome,
    Guid? GeneratedPdfId = null,
    string? Status = null,
    string? DownloadUrl = null,
    string? Error = null,
    string? StatusUrl = null);

/// <summary>Payload sent to the render worker over HTTP.</summary>
public record RenderWorkerRequest(
    string ScalePresetId,
    int Tier,
    string Orientation,
    double Overlap,
    RenderMarginsDto Margins,
    BBoxDto? Extent,
    IReadOnlyList<RenderLocationDto> Locations,
    string OutputFileName,
    // Optional tile-proxy routing: when set, the worker fetches basemap tiles via
    // this api's Stage 3 proxy ({TileBaseUrl}/{TileSourceId}/{z}/{x}/{y}) instead of
    // hitting USGS directly. Null → worker fetches USGS directly.
    string? TileBaseUrl = null,
    string? TileSourceId = null,
    // Deepest zoom the tile source being proxied actually has, from the registered
    // `TileSource.MaxZoom`. The engine's docstring for this field names THIS caller
    // as the reason it exists — "needed when tiles come through the proxy from a
    // registered TileSource whose MaxZoom this process cannot see" — and the API
    // was the one caller not sending it, so the engine fell back to the ceiling
    // hardcoded for USGS Topo (16) whatever source was actually configured. Null
    // when no proxy is configured: the worker then fetches its own basemap and
    // knows its own ceiling.
    int? TileMaxZoom = null,
    // The book title printed in every page header, on the overview page, on the
    // contents page and in the PDF's own document metadata. This is the PROJECT'S
    // NAME — the one thing about an atlas the user typed themselves. There was no
    // member for it here, so `renderAtlasPdfToFile`'s `?? "Journey Book"` fallback
    // applied to every atlas the API has ever produced.
    string? Title = null,
    // Printed on the book's title page, which exists only when one of these is set.
    string? ExplorerName = null,
    string? AtlasDate = null,
    bool Route = false,
    // Persisted landmarks forwarded as additive vector furniture (camelCase
    // `landmarks` on the wire), gated by the include flag like Route.
    IReadOnlyList<RenderLandmarkDto>? Landmarks = null,
    bool IncludeLandmarks = false,
    // Prepend a locations table-of-contents page (camelCase `tableOfContents` on
    // the wire). Default true; false suppresses it.
    bool TableOfContents = true,
    // Front-matter overview page, reference-grid border, and notes area toggles
    // (camelCase `overview`/`referenceGrid`/`notes` on the wire). Default true.
    bool Overview = true,
    bool ReferenceGrid = true,
    bool Notes = true,
    // Cover extent: tile a grid over the box enclosing every location (camelCase
    // `cover` on the wire). Ignored by the engine when an extent/bbox is present.
    bool Cover = false,
    // Basemap knobs (camelCase `basemap`/`panelWidthPx`/`panelFormat`/
    // `panelQuality` on the wire). See RenderProjectRequest: `Basemap` used to be
    // a hardcoded `true` in HttpRenderWorkerClient and the three panel fields had
    // no member at all. The nullable ones are omitted from the wire entirely when
    // null (WhenWritingNull), so the engine falls back to its own defaults and a
    // payload built without them serializes byte-for-byte as it did before.
    bool Basemap = true,
    int? PanelWidthPx = null,
    string? PanelFormat = null,
    int? PanelQuality = null,
    // Stage 1D furniture, both off by default (camelCase `cropMarks`/`locatorInset` on the
    // wire, sent only when on): crop marks at each map-box corner, and a whole-atlas locator
    // inset over each map's lower-right corner. Neither moves the map box.
    bool CropMarks = false,
    bool LocatorInset = false,
    // Stage 6B Level 4: an azimuth worksheet and answer key after the map pages (camelCase
    // `worksheet`, sent only when on). Needs two or more locations; off by default.
    bool Worksheet = false,
    // Worksheet extras (camelCase `worksheetLandmarks`/`worksheetLegs`, sent only when set):
    // legs from each location to its nearest landmarks, and hand-picked legs whose ends are
    // "L1", "L2", ... or a landmark's name. The worker refuses an end that names nothing.
    bool WorksheetLandmarks = false,
    IReadOnlyList<RenderWorksheetLegDto>? WorksheetLegs = null,
    // Explorer Challenge pages (camelCase `challenge`, sent only when on); levels 1 to 3 only.
    bool Challenge = false,
    // The line route pages follow and the route overlay draws, instead of straight lines
    // between stops (camelCase `routePath` on the wire, sent only when set). Used only with
    // Route; see RenderService.RoutePathError.
    IReadOnlyList<RenderPointDto>? RoutePath = null,
    IReadOnlyList<int>? ChallengeLevels = null,
    int? ChallengeSpacing = null);

/// <summary>One point of a route path, WGS84. Named like the web's and the location DTOs' `lng`/`lat`.</summary>
public record RenderPointDto(double Lng, double Lat);

/// <summary>A hand-picked worksheet leg: each end a location ("L2") or a landmark's name.</summary>
public record RenderWorksheetLegDto(string From, string To);

/// <summary>A single landmark forwarded to the render worker.</summary>
public record RenderLandmarkDto(double Longitude, double Latitude, string Name, string Category, double Score);

/// <summary>Safe margins (inches) forwarded to the render worker.</summary>
public record RenderMarginsDto(double Top, double Right, double Bottom, double Left, double Gutter = 0);


/// <summary>A single WGS84 coordinate forwarded to the render worker.</summary>
public record RenderLocationDto(
    double Longitude,
    double Latitude,
    string? Label = null,
    string? ScalePresetId = null,
    string? PinShape = null,
    string? PinColor = null,
    string? Notes = null,
    // Ordered zoom ladder (scale preset ids, coarse -> fine). The engine renders one
    // page per level as L#a, L#b, …; null/empty means a single page at ScalePresetId.
    IReadOnlyList<string>? ZoomLevels = null);

/// <summary>
/// The print resolution a finished render actually delivered, as the engine
/// measured it (<c>DeliveredDpi</c> in <c>packages/render-cli/src/render.ts</c>).
/// </summary>
/// <remarks>
/// <para>
/// This product's load-bearing promise is true scale, and this is the number that
/// says whether it was kept on a given render. It is not derivable from the
/// request: <c>renderMapPanel</c> crops at native tile resolution and never
/// resamples, so the requested panel width is a FLOOR and the delivered crop is
/// 1x-2x it depending on where the page falls relative to a Web-Mercator zoom
/// boundary. Two scale presets 4% apart print 1.9x apart in DPI.
/// </para>
/// <para>
/// A range, not one figure, because an atlas can mix scales — a zoom ladder puts
/// 1:100,000 and 1:24,000 in the same book — and the honest answer for such a
/// render is the spread. <see cref="Min"/> is the one that decides whether the
/// atlas met the target, because it is the softest page in it.
/// </para>
/// </remarks>
public record RenderDeliveredDpi(double Min, double Max, int Panels);

/// <summary>
/// The tiles a finished render pulled, as the engine counted them
/// (<c>TileCoverage</c> in <c>packages/render-cli/src/render.ts</c>).
/// </summary>
/// <remarks>
/// Stage 7's cache metadata: source URL, source date, bbox, zoom range, attribution
/// and expiry. The bbox and zoom range are the engine's to state — it lays out the
/// pages and picks each panel's zoom, and the API owns no geometry (ADR 0004) — so
/// they arrive on the wire; the source half comes from the registry row the render
/// was routed through (<see cref="RenderTileSourceSnapshot"/>).
/// </remarks>
/// <param name="Bbox">WGS84 <c>[W, S, E, N]</c> enclosing every panel that was drawn.</param>
/// <param name="MinZoom">Shallowest panel zoom (the overview's, when there is one).</param>
/// <param name="MaxZoom">Deepest panel zoom.</param>
/// <param name="Tiles">Tile requests made, a tile shared by two panels counted twice.</param>
/// <param name="Panels">Panels drawn. Never 0: no panels means no coverage at all.</param>
public record RenderTileCoverage(double[] Bbox, int MinZoom, int MaxZoom, int Tiles, int Panels);

/// <summary>
/// The registry row a render's tiles were proxied through, read when the render was
/// accepted (the same moment the rest of the request is read; see <see cref="RenderJob"/>).
/// </summary>
/// <remarks>
/// A snapshot, not a key, because the provenance is a record of what the atlas was
/// drawn from: re-pointing <c>usgs-topo</c> at a newer service later must not rewrite
/// what an existing PDF says it came from.
/// </remarks>
public record RenderTileSourceSnapshot(
    string Key,
    string Kind,
    string SourceUrl,
    DateOnly? SourceDate,
    string? Version,
    string Attribution,
    int CacheMaxAgeSeconds);

/// <summary>
/// Response from the render worker: output path, page count, optional attribution,
/// the print resolution the render achieved, and the tiles it pulled.
/// </summary>
public record RenderWorkerResult(
    string OutputPath,
    int PageCount,
    string? Attribution,
    RenderDeliveredDpi? DeliveredDpi,
    RenderTileCoverage? TileCoverage = null);
