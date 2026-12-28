using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using JourneyBook.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace JourneyBook.Tests.Api;

/// <summary>
/// The real <c>TripService</c> over the real database, with only the worker's HTTP side captured: this covers
/// the tile-proxy branch of StartAsync (the tile source's MaxZoom is read from PostGIS), which the Docker-free
/// unit tests cannot reach.
/// </summary>
public sealed class TripTileProxyFactory : PostgisApiFactory
{
    public CapturingWorker Worker { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Tiles:ProxyBaseUrl", "http://api:8080/api/tiles");
        builder.UseSetting("Tiles:DefaultSource", "trip-test-source");
        builder.ConfigureServices(services =>
            services.AddHttpClient<JourneyBook.Application.Trips.ITripService, JourneyBook.Infrastructure.Trips.TripService>()
                .ConfigurePrimaryHttpMessageHandler(() => Worker));
    }

    public sealed class CapturingWorker : HttpMessageHandler
    {
        public string? Path { get; private set; }
        public string? Body { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Path = request.RequestUri!.AbsolutePath;
            Body = request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken);
            return new HttpResponseMessage(HttpStatusCode.Accepted)
            {
                Content = new StringContent("{\"jobId\":\"job-7\",\"pages\":12}", Encoding.UTF8, "application/json"),
            };
        }
    }
}

public class TripTileProxyApiTests(TripTileProxyFactory factory) : IClassFixture<TripTileProxyFactory>
{
    [Fact]
    public async Task A_basemap_trip_sends_the_proxy_url_source_and_that_source_s_max_zoom_from_the_database()
    {
        var client = factory.CreateClient();
        // A source that is not the code's default, with a max zoom that is not the engine's default (16),
        // so the test fails if either is hard-coded instead of read.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<JourneyBookDbContext>();
            db.TileSources.Add(new JourneyBook.Domain.Entities.TileSource
            {
                Key = "trip-test-source", Provider = "test", SourceUrl = "https://tiles.example/{z}/{x}/{y}.png",
                Attribution = "test", MaxZoom = 13,
            });
            await db.SaveChangesAsync();
        }
        var res = await client.PostAsJsonAsync("/api/trips/render", new { trip = "title: T\n", basemap = true });
        Assert.Equal(HttpStatusCode.Accepted, res.StatusCode);
        const int dbMaxZoom = 13;
        Assert.Equal("/render-trip", factory.Worker.Path);
        using var body = JsonDocument.Parse(factory.Worker.Body!);
        var root = body.RootElement;
        Assert.True(root.GetProperty("basemap").GetBoolean());
        Assert.Equal("http://api:8080/api/tiles", root.GetProperty("tileBaseUrl").GetString());
        Assert.Equal("trip-test-source", root.GetProperty("tileSourceId").GetString());
        Assert.Equal(dbMaxZoom, root.GetProperty("tileMaxZoom").GetInt32());
        Assert.StartsWith("trips/trip-", root.GetProperty("outputPath").GetString());
    }

    [Fact]
    public async Task A_trip_without_a_basemap_sends_no_tile_fields()
    {
        var client = factory.CreateClient();
        var res = await client.PostAsJsonAsync("/api/trips/render", new { trip = "title: T\n", basemap = false });
        Assert.Equal(HttpStatusCode.Accepted, res.StatusCode);
        using var body = JsonDocument.Parse(factory.Worker.Body!);
        var root = body.RootElement;
        Assert.False(root.TryGetProperty("tileBaseUrl", out _));
        Assert.False(root.TryGetProperty("tileMaxZoom", out _));
        Assert.False(root.TryGetProperty("basemap", out _));
    }
}
