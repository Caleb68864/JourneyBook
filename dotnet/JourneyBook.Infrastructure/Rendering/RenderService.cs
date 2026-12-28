using JourneyBook.Application.GeneratedPdfs;
using JourneyBook.Application.Rendering;
using JourneyBook.Domain;
using JourneyBook.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using JourneyBook.Application.Common;

namespace JourneyBook.Infrastructure.Rendering;

/// <summary>
/// Accepts a render: resolves the project graph, creates a Pending
/// <c>GeneratedPdf</c> record, and hands the built worker request to
/// <see cref="IRenderJobQueue"/>. It does not wait for the render.
/// </summary>
/// <remarks>
/// This used to block the HTTP request for the whole render. A 60-page atlas is 60
/// sequential basemap fetches, so the browser sat on one open connection behind an
/// indefinite spinner for minutes, and any proxy or client timeout in between turned a
/// perfectly good render into a failed request. Now the POST answers 202 with the
/// record id and the client polls <c>GET /api/generated-pdfs/{id}</c> — which already
/// existed, and already reported a status nothing was moving.
/// </remarks>
public class RenderService(
    JourneyBookDbContext db,
    IGeneratedPdfService pdfService,
    IRenderJobQueue jobQueue,
    IRenderCancellationRegistry cancellations,
    IConfiguration configuration,
    ILogger<RenderService> logger) : IRenderService
{
    public async Task<RenderServiceResult> RenderProjectAsync(
        Guid projectId,
        RenderProjectRequest request,
        CancellationToken ct = default)
    {
        // 1. Validate tier early (avoids creating a DB record for a bad request).
        if (request.Tier < 1 || request.Tier > 4)
            return new RenderServiceResult(RenderOutcome.InvalidParameters,
                Error: $"Tier must be 1–4, got {request.Tier}.");

        // 1b. Validate the basemap panel knobs against the SAME bounds the engine
        //     and the worker's JSON schema use (render.ts validateInput /
        //     renderBodySchema). Deliberately not stricter: three components with
        //     three definitions of a valid request is how a legitimate input gets
        //     refused by whichever one is tightest. Checked here, before the
        //     Pending lifecycle record exists, so a typo is a 400 on the POST
        //     rather than a queued job that fails minutes later and leaves a
        //     Failed row the user has to go and read.
        if (RenderPanelKnobs.Validate(request) is { } knobError)
            return new RenderServiceResult(RenderOutcome.InvalidParameters, Error: knobError);

        // 2. Resolve project with PageGrid + Extent + Locations + Landmarks.
        var project = await db.Projects
            .Include(p => p.PageGrid)
            .Include(p => p.Extent)
            .Include(p => p.Locations)
            .Include(p => p.Landmarks)
            .FirstOrDefaultAsync(p => p.Id == projectId, ct);

        if (project is null)
            return new RenderServiceResult(RenderOutcome.ProjectNotFound);

        // Nothing to render: no extent (bbox grid) and no saved locations (location
        // page). This is a user error (400), not a worker failure (502) — reject it
        // before creating a Pending lifecycle record we'd only have to fail.
        if (project.Extent?.Bounds is null && project.Locations.Count == 0)
            return new RenderServiceResult(RenderOutcome.InvalidParameters,
                Error: "Project has no extent and no locations — nothing to render. Set a bounding box or add a location first.");

        // The worksheet's rules, checked here so a bad request is a 400 on the POST rather than
        // a job the worker refuses after the 202 (the same rules as render.ts validateInput).
        if (WorksheetError(request, project) is { } worksheetError)
            return new RenderServiceResult(RenderOutcome.InvalidParameters, Error: worksheetError);

        if (ChallengeError(request, project) is { } challengeError)
            return new RenderServiceResult(RenderOutcome.InvalidParameters, Error: challengeError);

        if (RoutePathError(request) is { } routePathError)
            return new RenderServiceResult(RenderOutcome.InvalidParameters, Error: routePathError);

        var grid = project.PageGrid;
        var scalePresetId = grid?.ScalePresetId ?? "usgs-7-5-min";
        var orientation = grid?.Orientation.ToString() ?? "Portrait";
        var overlap = grid?.Overlap ?? 0;
        var margins = grid?.Margins is { } m
            ? new RenderMarginsDto(m.Top, m.Right, m.Bottom, m.Left, m.Gutter)
            : new RenderMarginsDto(0.5, 0.5, 0.5, 0.5);

        // 3. Create the Pending lifecycle record.
        var created = await pdfService.CreateAsync(projectId, new CreateGeneratedPdfRequest(), ct);
        if (created is null)
            return new RenderServiceResult(RenderOutcome.ProjectNotFound);

        var outputFileName = $"atlas-{created.Id:N}.pdf";

        // 4. Build the worker request.
        BBoxDto? extent = null;
        if (project.Extent?.Bounds is { } bounds)
        {
            var env = bounds.EnvelopeInternal;
            extent = new BBoxDto(env.MinX, env.MinY, env.MaxX, env.MaxY);
        }

        // In the user's order (LocationNumber), as the location list shows them: the worker
        // numbers pages, route stops and worksheet legs by position. This used to take the
        // Include's order, which follows the rows' keys and only matched by coincidence.
        var locations = project.Locations
            .OrderBy(l => l.LocationNumber)
            .Select(l => new RenderLocationDto(
                l.Location.X, l.Location.Y, l.Name, l.ScalePresetId, l.PinShape, l.PinColor, l.Notes, l.ZoomLevels))
            .ToList();

        // Persisted landmarks forwarded as additive vector furniture, carried like
        // the Route flag. The caller's IncludeLandmarks toggle gates the forward, so
        // a user can generate a clean map without their imported landmarks; a project
        // with none renders exactly as before regardless of the flag.
        var landmarks = request.IncludeLandmarks
            ? project.Landmarks
                .Select(lm => new RenderLandmarkDto(
                    lm.Location.X, lm.Location.Y, lm.Name, lm.Category.ToString(), lm.Score))
                .ToList()
            : new List<RenderLandmarkDto>();

        // Route the worker's basemap tile fetches through THIS api's Stage 3 tile
        // proxy (one tile path: shared disk cache, attribution, and PMTiles support)
        // when configured. When unset (e.g. a bare `dotnet run` with no worker), the
        // worker falls back to fetching USGS directly.
        var tileProxyBaseUrl = configuration["Tiles:ProxyBaseUrl"] is { Length: > 0 } u ? u : null;
        var tileSourceId = configuration["Tiles:DefaultSource"] is { Length: > 0 } s ? s : "usgs-topo";

        // How deep the source being proxied actually goes. The engine cannot see the
        // registry — that is the whole reason `tileMaxZoom` is on its input — so when
        // we route the worker through this API's proxy we owe it the ceiling, or it
        // applies the one hardcoded for USGS Topo (16) to whatever source is
        // configured. A shallower source then has every tile above its own top zoom
        // refused by this API's own proxy with ZoomOutOfRange, and the render fails a
        // tile at a time for a reason the engine has no way to name.
        //
        // Deliberately NOT a fallback constant: if the proxy is configured and the
        // source is not in the registry, send nothing and let the engine keep its own
        // default rather than invent a ceiling on the user's behalf.
        //
        // The same row, snapshotted, is what the finished record's provenance names
        // as the source of its tiles (Stage 7 cache metadata). Read here, with the
        // rest of the request, so the record states what the atlas was drawn from
        // even if the row is re-pointed before the job runs.
        int? tileMaxZoom = null;
        RenderTileSourceSnapshot? tileSource = null;
        if (tileProxyBaseUrl is not null)
        {
            var row = await db.TileSources
                .Where(t => t.Key == tileSourceId)
                .Select(t => new
                {
                    t.MaxZoom,
                    Snapshot = new RenderTileSourceSnapshot(
                        t.Key, t.Kind, t.SourceUrl, t.SourceDate, t.Version, t.Attribution, t.Cache.MaxAgeSeconds),
                })
                .FirstOrDefaultAsync(ct);
            tileMaxZoom = row?.MaxZoom;
            tileSource = row?.Snapshot;
        }

        // The atlas title: the project's own name. Whitespace-only names are left
        // null so the engine's "Journey Book" fallback still applies — an atlas
        // titled with a blank line is worse than one titled with the default.
        var title = string.IsNullOrWhiteSpace(project.Name) ? null : project.Name.Trim();

        var workerReq = new RenderWorkerRequest(
            ScalePresetId: scalePresetId,
            Tier: request.Tier,
            Orientation: orientation,
            Overlap: overlap,
            Margins: margins,
            Extent: extent,
            Locations: locations,
            OutputFileName: outputFileName,
            TileBaseUrl: tileProxyBaseUrl,
            TileSourceId: tileProxyBaseUrl is null ? null : tileSourceId,
            TileMaxZoom: tileMaxZoom,
            Title: title,
            ExplorerName: project.ExplorerName,
            AtlasDate: project.AtlasDate,
            Route: request.Route,
            Landmarks: landmarks,
            IncludeLandmarks: landmarks.Count > 0,
            TableOfContents: request.TableOfContents,
            Overview: request.Overview,
            ReferenceGrid: request.ReferenceGrid,
            Notes: request.Notes,
            Cover: request.Cover,
            // Basemap knobs straight through. `Basemap` was a hardcoded `true`
            // one layer down, so an API caller could not ask for the fast
            // no-tiles preview the CLI has had since Stage 1E; the three panel
            // fields had no member anywhere on this path at all.
            Basemap: request.Basemap,
            PanelWidthPx: request.PanelWidthPx,
            PanelFormat: request.PanelFormat,
            PanelQuality: request.PanelQuality,
            CropMarks: request.CropMarks,
            LocatorInset: request.LocatorInset,
            Worksheet: request.Worksheet,
            WorksheetLandmarks: request.WorksheetLandmarks,
            WorksheetLegs: request.WorksheetLegs,
            Challenge: request.Challenge,
            RoutePath: request.RoutePath,
            ChallengeLevels: request.ChallengeLevels,
            ChallengeSpacing: request.ChallengeSpacing);

        // 5. Register the cancel channel BEFORE queueing, so there is no window in
        //    which an accepted render cannot be cancelled. A job can wait behind
        //    another for minutes; registering when the runner picks it up would
        //    answer "not running here" for exactly the period a user is most likely
        //    to change their mind.
        cancellations.Register(created.Id);

        // 6. Queue it and answer. Deliberately CancellationToken.None: `ct` is the
        //    HTTP request's, and the request is about to end — cancelling the enqueue
        //    on it would drop the job the client has just been told is accepted.
        //    (The unbounded channel never blocks, so this cannot hang.)
        await jobQueue.EnqueueAsync(new RenderJob(created.Id, projectId, workerReq, tileSource), CancellationToken.None);

        logger.LogInformation(
            "Queued render for project {ProjectId} as {GeneratedPdfId}", projectId, created.Id);

        return new RenderServiceResult(
            RenderOutcome.Accepted,
            created.Id,
            "Pending",
            DownloadUrl: $"/api/generated-pdfs/{created.Id}/content",
            StatusUrl: $"/api/generated-pdfs/{created.Id}");
    }

    /// <inheritdoc />
    public async Task<CancelRenderResult> CancelRenderAsync(Guid generatedPdfId, CancellationToken ct = default)
    {
        var record = await pdfService.GetAsync(generatedPdfId, ct);
        if (record is null) return new CancelRenderResult(CancelRenderOutcome.NotFound);

        // Already over. Answering "cancelled" here would be the same class of lie as
        // reporting a timeout as a cancellation: nothing was stopped, and a client
        // that is told otherwise will wait for a transition that never comes.
        //
        // `IsTerminal` rather than a string list. This line read
        // `is "Completed" or "Failed" or "Cancelled"` — a fifth hand-written copy of
        // the terminal set, in a change that had just been bitten by the fourth.
        if (Enum.TryParse<PdfStatus>(record.Status, out var status) && status.IsTerminal())
            return new CancelRenderResult(CancelRenderOutcome.AlreadyFinished, record.Status);

        // The queue is in-process (ADR 0006), so a row claiming to be in flight with
        // no registered job is wreckage from a previous process — which startup
        // reconciliation should already have failed. Say that, rather than marking
        // the row Cancelled and inventing an outcome for a render this host never saw.
        if (!cancellations.Cancel(generatedPdfId))
            return new CancelRenderResult(CancelRenderOutcome.NotRunningHere, record.Status);

        logger.LogInformation("Cancel requested for render {GeneratedPdfId}", generatedPdfId);

        // Requested, not done. The runner writes the terminal status when the render
        // actually stops — for a running job that is one worker DELETE away, and the
        // client sees it on its next poll. Reporting it as finished here would put a
        // status on the wire that the record does not yet carry.
        return new CancelRenderResult(CancelRenderOutcome.Requested, record.Status);
    }

    /// <summary>Largest hand-picked leg list, as the worker's schema allows.</summary>
    private const int MaxWorksheetLegs = 50;

    /// <summary>
    /// Why a render's worksheet options cannot be honoured, or null. The worksheet is measured on
    /// the UTM grid with the G-M angle, which only tier-4 pages print. A hand-picked leg's ends
    /// must name a location by position ("L2") or one of the project's landmarks, and a landmark
    /// end needs the landmarks sent, which needs IncludeLandmarks.
    /// </summary>
    private static string? WorksheetError(RenderProjectRequest request, Domain.Entities.Project project)
    {
        if (request.Worksheet && request.Tier < 4)
            return "The azimuth worksheet needs tier 4: it is measured on the UTM grid with the G-M angle, which only tier-4 pages print.";
        if (request.WorksheetLegs is not { Count: > 0 } legs) return null;
        if (legs.Count > MaxWorksheetLegs)
            return $"At most {MaxWorksheetLegs} hand-picked worksheet legs (got {legs.Count}).";
        var landmarkNames = request.IncludeLandmarks
            ? project.Landmarks.Select(l => l.Name.Trim().ToLowerInvariant()).ToHashSet()
            : [];
        foreach (var leg in legs)
        {
            foreach (var end in new[] { leg.From, leg.To })
            {
                var e = (end ?? "").Trim();
                if (e.Length == 0) return "A worksheet leg has an empty end.";
                var m = System.Text.RegularExpressions.Regex.Match(e, "^[Ll](\\d+)$");
                if (m.Success)
                {
                    var n = int.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
                    if (n < 1 || n > project.Locations.Count)
                        return $"Worksheet leg end \"{e}\" is not a location (L1–L{project.Locations.Count}).";
                }
                else if (!landmarkNames.Contains(e.ToLowerInvariant()))
                {
                    return request.IncludeLandmarks
                        ? $"Worksheet leg end \"{e}\" is not a location or one of this project's landmarks."
                        : $"Worksheet leg end \"{e}\" names a landmark, but landmarks are not included in this render.";
                }
            }
        }
        return null;
    }

    /// <summary>Longest route path, as the worker's schema and the engine allow.</summary>
    public const int MaxRoutePathPoints = 5000;

    /// <summary>
    /// Why a route path cannot be honoured, or null: it follows the Route flag (a path without
    /// Route would be silently ignored), has at least two points, at most
    /// <see cref="MaxRoutePathPoints"/>, and every point is a real WGS84 coordinate.
    /// </summary>
    public static string? RoutePathError(RenderProjectRequest request)
    {
        if (request.RoutePath is not { } path) return null;
        if (!request.Route) return "A route path needs Route on: it is the line the route pages follow.";
        if (path.Count < 2) return "A route path needs at least two points.";
        if (path.Count > MaxRoutePathPoints) return $"A route path has at most {MaxRoutePathPoints} points (got {path.Count}).";
        foreach (var p in path)
        {
            if (!double.IsFinite(p.Lng) || !double.IsFinite(p.Lat)
                || p.Lng < -180 || p.Lng > 180 || p.Lat < -90 || p.Lat > 90)
                return "Every route path point needs a longitude from -180 to 180 and a latitude from -90 to 90.";
        }
        return null;
    }

    /// <summary>Checks the level and stop-count limits before accepting a challenge render.</summary>
    public static string? ChallengeError(RenderProjectRequest request, Domain.Entities.Project project)
    {
        if (!request.Challenge)
            return request.ChallengeLevels is { Count: > 0 } || request.ChallengeSpacing is not null
                ? "Challenge levels and spacing need the Explorer Challenge to be on."
                : null;
        if (request.ChallengeSpacing is { } spacing && (spacing < 1 || spacing > 3))
            return "Challenge spacing must be a whole number from 1 to 3.";
        if (request.ChallengeSpacing is { } reach && project.Locations.Count <= reach)
            return $"Challenge spacing {reach} needs more than {reach} locations.";
        if (request.ChallengeLevels is { } levels)
        {
            if (levels.Count > 3 || levels.Any(l => l < 1 || l > 3))
                return "Challenge levels must be a list of at most three values from 1 to 3.";
            for (var i = 1; i < levels.Count; i++)
                if (levels[i] < levels[i - 1]) return "Challenge levels must run from easiest to hardest.";
            if (levels.Count > 0 && levels.Max() > request.Tier)
                return $"A level {levels.Max()} challenge needs a map of tier {levels.Max()} or higher.";
        }
        if (request.Tier == 4)
            return "The Explorer Challenge is for levels 1 to 3: use tier 1, 2 or 3.";
        if (project.Locations.Count < 2)
            return "The Explorer Challenge needs at least two locations.";
        return null;
    }
}
