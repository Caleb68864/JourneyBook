namespace JourneyBook.Application.Trips;

/// <summary>
/// A trip file's text (YAML or JSON, at most 1 MB) and the choices a render adds to it.
/// The worker owns the one parser and validator; the API only carries the text.
/// </summary>
/// <param name="Trip">The trip document, as text.</param>
/// <param name="Format">"yaml" (default) or "json": picks the reader the way a file extension does.</param>
/// <param name="Explorer">Overrides the file's explorer name (printed on the title page).</param>
/// <param name="Date">Overrides the file's date.</param>
/// <param name="Basemap">Draw the raster basemap under each page (default). False renders line art only, the fast preview.</param>
public record TripRequest(
    string Trip,
    string? Format = null,
    string? Explorer = null,
    string? Date = null,
    bool Basemap = true);

/// <summary>The page plan for a trip, without rendering anything.</summary>
public record TripPlanResponse(
    string Title,
    int Tier,
    int Pages,
    int Budget,
    string Plan,
    IReadOnlyList<string> Notes,
    IReadOnlyList<string> Warnings);

/// <summary>An accepted trip render: poll <c>JobId</c>, then fetch the PDF by <c>PdfId</c>.</summary>
public record TripRenderResponse(
    string JobId,
    Guid PdfId,
    int Pages,
    IReadOnlyList<string> Warnings,
    string StatusUrl,
    string DownloadUrl);

/// <summary>Where a trip render has got to, from the worker's job record.</summary>
public record TripJobStatus(
    string Id,
    string State,
    int Page,
    int PageCount,
    string? Phase,
    string? Error);

/// <summary>The worker (or this API) refused the trip: <see cref="Status"/> is the HTTP status to answer with.</summary>
public sealed class TripRefusedException(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}

public interface ITripService
{
    /// <summary>The plan for a trip. Throws <see cref="TripRefusedException"/> when the trip is not valid.</summary>
    Task<TripPlanResponse> PlanAsync(TripRequest request, CancellationToken ct = default);

    /// <summary>Starts a trip render on the worker. Throws <see cref="TripRefusedException"/>.</summary>
    Task<TripRenderResponse> StartAsync(TripRequest request, CancellationToken ct = default);

    /// <summary>The job, or null when the worker no longer knows it.</summary>
    Task<TripJobStatus?> GetJobAsync(string jobId, CancellationToken ct = default);

    /// <summary>Asks the worker to stop a job; false when it does not know the job.</summary>
    Task<bool> CancelAsync(string jobId, CancellationToken ct = default);

    /// <summary>The finished PDF's full path under the generated directory, or null.</summary>
    string? PdfPath(Guid pdfId);
}
