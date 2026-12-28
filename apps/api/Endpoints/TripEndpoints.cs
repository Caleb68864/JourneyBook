using JourneyBook.Application.Trips;

namespace JourneyBook.Api.Endpoints;

/// <summary>
/// Trip atlases: a trip file's text in, a page plan or a PDF out. No project and no table: the worker
/// owns the job and the PDF is a file under the generated directory (see <c>TripService</c>).
/// </summary>
public static class TripEndpoints
{
    public static IEndpointRouteBuilder MapTripEndpoints(this IEndpointRouteBuilder app)
    {
        // The dry run: parse, validate and plan. Nothing is fetched or written.
        app.MapPost("/api/trips/plan", async (TripRequest request, ITripService trips, CancellationToken ct) =>
        {
            try { return Results.Ok(await trips.PlanAsync(request, ct)); }
            catch (TripRefusedException ex) { return Results.Json(new { error = ex.Message }, statusCode: ex.Status); }
        });

        // 202: the render takes minutes. Poll the job, then fetch the PDF.
        app.MapPost("/api/trips/render", async (TripRequest request, ITripService trips, CancellationToken ct) =>
        {
            try
            {
                var started = await trips.StartAsync(request, ct);
                return Results.Accepted(started.StatusUrl, started);
            }
            catch (TripRefusedException ex) { return Results.Json(new { error = ex.Message }, statusCode: ex.Status); }
        });

        app.MapGet("/api/trips/jobs/{id}", async (string id, ITripService trips, CancellationToken ct) =>
            await trips.GetJobAsync(id, ct) is { } job ? Results.Ok(job) : Results.NotFound());

        app.MapDelete("/api/trips/jobs/{id}", async (string id, ITripService trips, CancellationToken ct) =>
            await trips.CancelAsync(id, ct) ? Results.Accepted() : Results.NotFound());

        app.MapGet("/api/trips/pdf/{pdfId:guid}", (Guid pdfId, ITripService trips) =>
            trips.PdfPath(pdfId) is { } path
                ? Results.File(path, "application/pdf", fileDownloadName: Path.GetFileName(path))
                : Results.NotFound());

        return app;
    }
}
