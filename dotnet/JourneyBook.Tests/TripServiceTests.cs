using System.Net;
using System.Text;
using System.Text.Json;
using JourneyBook.Application.Trips;
using JourneyBook.Infrastructure.Trips;
using Microsoft.Extensions.Configuration;

namespace JourneyBook.Tests;

/// <summary><see cref="TripService"/> against a scripted worker, Docker-free. No tile proxy is configured, so the database is never touched.</summary>
public class TripServiceTests : IDisposable
{
    private sealed class ScriptedWorker(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public List<(HttpMethod Method, string Path, string Body)> Calls { get; } = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls.Add((request.Method, request.RequestUri!.AbsolutePath, request.Content is null ? "" : await request.Content.ReadAsStringAsync(ct)));
            return new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        }
    }

    private readonly string _dir = Path.Combine(Path.GetTempPath(), $"jb-trip-test-{Guid.NewGuid():N}");

    public void Dispose()
    {
        if (Directory.Exists(_dir)) Directory.Delete(_dir, recursive: true);
    }

    private TripService Service(ScriptedWorker worker) => new(
        new HttpClient(worker) { BaseAddress = new Uri("http://render-worker:8090") },
        db: null!,
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["GeneratedPdf:GeneratedDir"] = _dir }).Build());

    [Fact]
    public async Task Plan_posts_the_trip_text_and_maps_the_answer()
    {
        var worker = new ScriptedWorker(HttpStatusCode.OK, """{"title":"Three","tier":2,"pages":25,"budget":30,"plan":"Trip plan: Three","notes":[],"warnings":["w"]}""");
        var plan = await Service(worker).PlanAsync(new TripRequest("title: Three\n", Explorer: "  ", Date: "2026"));

        Assert.Equal(("Three", 25, 30, "Trip plan: Three"), (plan.Title, plan.Pages, plan.Budget, plan.Plan));
        Assert.Equal(["w"], plan.Warnings);
        var (method, path, body) = Assert.Single(worker.Calls);
        Assert.Equal((HttpMethod.Post, "/trip-plan"), (method, path));
        using var json = JsonDocument.Parse(body);
        Assert.Equal("title: Three\n", json.RootElement.GetProperty("trip").GetString());
        Assert.Equal("yaml", json.RootElement.GetProperty("format").GetString());
        Assert.Equal("2026", json.RootElement.GetProperty("date").GetString());
        Assert.False(json.RootElement.TryGetProperty("explorer", out _)); // blank is absent, not ""
    }

    [Fact]
    public async Task A_trip_over_1_MB_or_empty_or_in_an_unknown_format_is_refused_without_asking_the_worker()
    {
        var worker = new ScriptedWorker(HttpStatusCode.OK, "{}");
        var service = Service(worker);
        foreach (var bad in new[] { new TripRequest(""), new TripRequest(new string('é', 600_000)), new TripRequest("a: b", Format: "toml") })
        {
            var ex = await Assert.ThrowsAsync<TripRefusedException>(() => service.PlanAsync(bad));
            Assert.Equal(400, ex.Status);
        }
        Assert.Empty(worker.Calls);
    }

    [Fact]
    public async Task The_workers_400_passes_through_with_its_message_and_anything_else_is_a_502()
    {
        var invalid = await Assert.ThrowsAsync<TripRefusedException>(() =>
            Service(new ScriptedWorker(HttpStatusCode.BadRequest, """{"error":"Trip file failed (1 problem(s)): route: needs at least two stops."}""")).PlanAsync(new TripRequest("route: [A]")));
        Assert.Equal((400, "Trip file failed (1 problem(s)): route: needs at least two stops."), (invalid.Status, invalid.Message));

        var busy = await Assert.ThrowsAsync<TripRefusedException>(() =>
            Service(new ScriptedWorker(HttpStatusCode.TooManyRequests, """{"error":"busy"}""")).StartAsync(new TripRequest("a: b")));
        Assert.Equal(429, busy.Status);

        var broken = await Assert.ThrowsAsync<TripRefusedException>(() =>
            Service(new ScriptedWorker(HttpStatusCode.InternalServerError, "oops")).PlanAsync(new TripRequest("a: b")));
        Assert.Equal(502, broken.Status);
    }

    [Fact]
    public async Task Start_names_the_output_after_the_pdf_id_and_hands_back_the_job()
    {
        var worker = new ScriptedWorker(HttpStatusCode.Accepted, """{"jobId":"job-7","state":"rendering","pages":25,"warnings":["over budget"]}""");
        var started = await Service(worker).StartAsync(new TripRequest("a: b", Basemap: false));

        Assert.Equal("job-7", started.JobId);
        Assert.Equal(25, started.Pages);
        Assert.Equal(["over budget"], started.Warnings);
        Assert.Equal($"/api/trips/pdf/{started.PdfId}", started.DownloadUrl);
        using var json = JsonDocument.Parse(worker.Calls.Single().Body);
        Assert.Equal($"trips/trip-{started.PdfId:N}.pdf", json.RootElement.GetProperty("outputPath").GetString());
        Assert.False(json.RootElement.TryGetProperty("basemap", out _));
    }

    [Fact]
    public async Task The_pdf_is_found_only_where_the_service_put_its_name()
    {
        var service = Service(new ScriptedWorker(HttpStatusCode.OK, "{}"));
        var id = Guid.NewGuid();
        Assert.Null(service.PdfPath(id));
        Directory.CreateDirectory(Path.Combine(_dir, "trips"));
        var file = Path.Combine(_dir, "trips", $"trip-{id:N}.pdf");
        await File.WriteAllBytesAsync(file, [1, 2, 3]);
        Assert.Equal(Path.GetFullPath(file), service.PdfPath(id));
        Assert.Null(service.PdfPath(Guid.NewGuid()));
    }

    [Fact]
    public async Task A_job_the_worker_forgot_is_null_and_a_known_one_is_summarised()
    {
        Assert.Null(await Service(new ScriptedWorker(HttpStatusCode.NotFound, """{"error":"no"}""")).GetJobAsync("x"));
        var job = await Service(new ScriptedWorker(HttpStatusCode.OK, """{"id":"j","state":"rendering","page":3,"pageCount":25,"phase":"panel","startedAt":1}""")).GetJobAsync("j");
        Assert.Equal(("j", "rendering", 3, 25, "panel"), (job!.Id, job.State, job.Page, job.PageCount, job.Phase));
    }
}
