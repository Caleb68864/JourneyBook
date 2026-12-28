using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using JourneyBook.Application.Trips;
using JourneyBook.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace JourneyBook.Infrastructure.Trips;

/// <summary>
/// Trip atlases through the render worker's <c>/trip-plan</c> and <c>/render-trip</c>. Stateless: the
/// worker owns the job, and the PDF is a file under the generated directory named for the id this
/// service made, so nothing here needs a table. A trip is a file the person brought, not a project.
/// </summary>
public sealed class TripService(HttpClient http, JourneyBookDbContext db, IConfiguration configuration) : ITripService
{
    /// <summary>The command line's own limit; the worker enforces it again.</summary>
    public const int MaxTripBytes = 1_048_576;

    /// <summary>Where trip PDFs go, relative to the generated directory.</summary>
    public const string Folder = "trips";

    private static readonly JsonSerializerOptions s_json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public async Task<TripPlanResponse> PlanAsync(TripRequest request, CancellationToken ct = default)
    {
        Check(request);
        using var res = await http.PostAsJsonAsync("/trip-plan", new { trip = request.Trip, format = Format(request), explorer = Blank(request.Explorer), date = Blank(request.Date) }, s_json, ct);
        if (!res.IsSuccessStatusCode) throw await Refused(res, ct);
        return (await res.Content.ReadFromJsonAsync<TripPlanResponse>(s_json, ct))!;
    }

    public async Task<TripRenderResponse> StartAsync(TripRequest request, CancellationToken ct = default)
    {
        Check(request);
        var pdfId = Guid.NewGuid();
        var payload = new Dictionary<string, object?>
        {
            ["trip"] = request.Trip,
            ["format"] = Format(request),
            ["explorer"] = Blank(request.Explorer),
            ["date"] = Blank(request.Date),
            ["outputPath"] = $"{Folder}/trip-{pdfId:N}.pdf",
        };
        if (request.Basemap)
        {
            payload["basemap"] = true;
            // The worker fetches tiles through this API's proxy when it is configured, as a project render does.
            var proxy = configuration["Tiles:ProxyBaseUrl"] is { Length: > 0 } u ? u : null;
            if (proxy is not null)
            {
                var sourceId = configuration["Tiles:DefaultSource"] is { Length: > 0 } s ? s : "usgs-topo";
                payload["tileBaseUrl"] = proxy;
                payload["tileSourceId"] = sourceId;
                var maxZoom = await db.TileSources.Where(t => t.Key == sourceId).Select(t => (int?)t.MaxZoom).FirstOrDefaultAsync(ct);
                if (maxZoom is not null) payload["tileMaxZoom"] = maxZoom;
            }
        }
        using var res = await http.PostAsJsonAsync("/render-trip", payload, s_json, ct);
        if (res.StatusCode != HttpStatusCode.Accepted) throw await Refused(res, ct);
        var accepted = (await res.Content.ReadFromJsonAsync<Accepted>(s_json, ct))!;
        return new TripRenderResponse(
            accepted.JobId, pdfId, accepted.Pages, accepted.Warnings ?? [],
            $"/api/trips/jobs/{Uri.EscapeDataString(accepted.JobId)}", $"/api/trips/pdf/{pdfId}");
    }

    public async Task<TripJobStatus?> GetJobAsync(string jobId, CancellationToken ct = default)
    {
        using var res = await http.GetAsync($"/jobs/{Uri.EscapeDataString(jobId)}", ct);
        if (res.StatusCode == HttpStatusCode.NotFound) return null;
        res.EnsureSuccessStatusCode();
        var job = (await res.Content.ReadFromJsonAsync<WorkerJob>(s_json, ct))!;
        return new TripJobStatus(job.Id, job.State, job.Page, job.PageCount, job.Phase, job.Error);
    }

    public async Task<bool> CancelAsync(string jobId, CancellationToken ct = default)
    {
        using var res = await http.DeleteAsync($"/jobs/{Uri.EscapeDataString(jobId)}", ct);
        if (res.StatusCode == HttpStatusCode.NotFound) return false;
        res.EnsureSuccessStatusCode();
        return true;
    }

    public string? PdfPath(Guid pdfId)
    {
        var generatedDir = configuration["GeneratedPdf:GeneratedDir"] is { Length: > 0 } d ? d : "data/generated";
        var root = Path.GetFullPath(generatedDir);
        var path = Path.GetFullPath(Path.Combine(root, Folder, $"trip-{pdfId:N}.pdf"));
        // The name is built from a Guid, so it cannot leave the folder; the prefix check is belt and braces.
        var prefix = root.EndsWith(Path.DirectorySeparatorChar) ? root : root + Path.DirectorySeparatorChar;
        return path.StartsWith(prefix, StringComparison.Ordinal) && File.Exists(path) ? path : null;
    }

    private static void Check(TripRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Trip)) throw new TripRefusedException(400, "The trip is empty.");
        if (Encoding.UTF8.GetByteCount(request.Trip) > MaxTripBytes) throw new TripRefusedException(400, "That trip is larger than 1 MB.");
        if (request.Format is not null && request.Format is not ("yaml" or "json")) throw new TripRefusedException(400, "Format must be yaml or json.");
    }

    private static string Format(TripRequest request) => request.Format ?? "yaml";
    private static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static async Task<TripRefusedException> Refused(HttpResponseMessage res, CancellationToken ct)
    {
        string message = $"The render worker answered {(int)res.StatusCode}.";
        try
        {
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
            if (doc.RootElement.TryGetProperty("error", out var e) && e.ValueKind == JsonValueKind.String) message = e.GetString()!;
        }
        catch (JsonException)
        {
        }
        // The caller's mistakes pass through; anything else is the worker's trouble, not theirs.
        var status = res.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.TooManyRequests ? (int)res.StatusCode : 502;
        return new TripRefusedException(status, message);
    }

    private sealed record Accepted(string JobId, int Pages, List<string>? Warnings);

    private sealed record WorkerJob(string Id, string State, int Page, int PageCount, string? Phase, string? Error);
}
