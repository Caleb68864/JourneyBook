using System.Net;
using System.Net.Http.Json;
using JourneyBook.Application.Trips;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace JourneyBook.Tests.Api;

/// <summary>The trip routes over the real host, with the worker's side replaced by a script.</summary>
public sealed class TripApiFactory : PostgisApiFactory
{
    public string GeneratedDir { get; } = Path.Combine(Path.GetTempPath(), $"jb-trip-api-{Guid.NewGuid():N}");
    public ScriptedTrips Trips { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("GeneratedPdf:GeneratedDir", GeneratedDir);
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<ITripService>();
            services.AddSingleton<ITripService>(Trips);
        });
    }

    public sealed class ScriptedTrips : ITripService
    {
        public string? Refuse { get; set; }
        public Guid LastPdf { get; } = Guid.NewGuid();
        public string? GeneratedDir { get; set; }

        public Task<TripPlanResponse> PlanAsync(TripRequest request, CancellationToken ct = default) =>
            Refuse is { } r ? throw new TripRefusedException(400, r) : Task.FromResult(new TripPlanResponse(request.Trip, 2, 10, 30, "plan", [], []));
        public Task<TripRenderResponse> StartAsync(TripRequest request, CancellationToken ct = default) =>
            Task.FromResult(new TripRenderResponse("job-1", LastPdf, 10, [], "/api/trips/jobs/job-1", $"/api/trips/pdf/{LastPdf}"));
        public Task<TripJobStatus?> GetJobAsync(string jobId, CancellationToken ct = default) =>
            Task.FromResult<TripJobStatus?>(jobId == "job-1" ? new TripJobStatus("job-1", "rendering", 1, 10, "panel", null) : null);
        public Task<bool> CancelAsync(string jobId, CancellationToken ct = default) => Task.FromResult(jobId == "job-1");
        public string? PdfPath(Guid pdfId) => pdfId == LastPdf && GeneratedDir is { } d && File.Exists(Path.Combine(d, "x.pdf")) ? Path.Combine(d, "x.pdf") : null;
    }
}

public class TripApiTests(TripApiFactory factory) : IClassFixture<TripApiFactory>
{
    [Fact]
    public async Task Plan_answers_200_and_a_refused_trip_is_a_400_with_its_reason()
    {
        var client = factory.CreateClient();
        factory.Trips.Refuse = null;
        var ok = await client.PostAsJsonAsync("/api/trips/plan", new { trip = "title: T\n" });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal("title: T\n", (await ok.Content.ReadFromJsonAsync<TripPlanResponse>())!.Title);

        factory.Trips.Refuse = "route: needs at least two stops.";
        var bad = await client.PostAsJsonAsync("/api/trips/plan", new { trip = "x" });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Contains("needs at least two stops", await bad.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Render_is_202_with_the_job_and_the_download_url_and_the_job_can_be_polled_and_cancelled()
    {
        var client = factory.CreateClient();
        var res = await client.PostAsJsonAsync("/api/trips/render", new { trip = "title: T\n" });
        Assert.Equal(HttpStatusCode.Accepted, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<TripRenderResponse>())!;
        Assert.Equal("job-1", body.JobId);

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/trips/jobs/job-1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/trips/jobs/nope")).StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, (await client.DeleteAsync("/api/trips/jobs/job-1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync("/api/trips/jobs/nope")).StatusCode);
    }

    [Fact]
    public async Task The_pdf_is_served_when_it_exists_and_a_404_otherwise()
    {
        var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/trips/pdf/{factory.Trips.LastPdf}")).StatusCode);
        Directory.CreateDirectory(factory.GeneratedDir);
        await File.WriteAllBytesAsync(Path.Combine(factory.GeneratedDir, "x.pdf"), "%PDF-1.4"u8.ToArray());
        factory.Trips.GeneratedDir = factory.GeneratedDir;
        var res = await client.GetAsync($"/api/trips/pdf/{factory.Trips.LastPdf}");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("application/pdf", res.Content.Headers.ContentType!.MediaType);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/trips/pdf/not-a-guid")).StatusCode);
    }
}
