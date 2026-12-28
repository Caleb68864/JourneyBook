using System.Net;
using System.Text;
using System.Text.Json;
using JourneyBook.Application.Common;
using JourneyBook.Application.Rendering;
using JourneyBook.Domain.Entities;
using JourneyBook.Infrastructure.Rendering;

namespace JourneyBook.Tests.Rendering;

public class ChallengeWireTests
{
    private sealed class CaptureHandler : HttpMessageHandler
    {
        public string? Body { get; private set; }
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (request.Method == HttpMethod.Post)
            {
                Body = await request.Content!.ReadAsStringAsync(cancellationToken);
                return Json(HttpStatusCode.Accepted, "{\"jobId\":\"job-1\",\"state\":\"rendering\",\"statusUrl\":\"/jobs/job-1\"}");
            }
            return Json(HttpStatusCode.OK, "{\"id\":\"job-1\",\"state\":\"completed\",\"page\":1,\"pageCount\":1,\"outputPath\":\"atlas.pdf\"}");
        }
        private static HttpResponseMessage Json(HttpStatusCode status, string body) =>
            new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    }

    private static RenderWorkerRequest Request(bool challenge = false) => new(
        "usgs-7-5-min", 2, "Portrait", 0, new RenderMarginsDto(.5, .5, .5, .5), null,
        [new RenderLocationDto(-96.7, 40.8), new RenderLocationDto(-96.68, 40.81)], "atlas.pdf",
        Challenge: challenge);

    [Fact]
    public async Task T04_challenge_is_camel_case_and_omitted_by_default()
    {
        foreach (var enabled in new[] { true, false })
        {
            var handler = new CaptureHandler();
            using var http = new HttpClient(handler) { BaseAddress = new Uri("http://render-worker:8090") };
            var client = new HttpRenderWorkerClient(http, new RenderWorkerPollOptions(TimeSpan.FromMilliseconds(1)));
            await client.RenderAsync(Request(enabled));
            using var json = JsonDocument.Parse(handler.Body!);
            var root = json.RootElement;
            Assert.Equal(enabled, root.TryGetProperty("challenge", out var value));
            if (enabled) Assert.True(value.GetBoolean());
        }
    }

    [Fact]
    public void T06_challenge_validation_checks_tier_before_location_count()
    {
        var project = new Project { Name = "Prairie Atlas" };
        Assert.Equal("The Explorer Challenge is for levels 1 to 3: use tier 1, 2 or 3.",
            RenderService.ChallengeError(new RenderProjectRequest(Tier: 4, Challenge: true), project));
        Assert.Equal("The Explorer Challenge needs at least two locations.",
            RenderService.ChallengeError(new RenderProjectRequest(Tier: 3, Challenge: true), project));
        project.Locations.Add(Location("One", 1));
        Assert.Equal("The Explorer Challenge needs at least two locations.",
            RenderService.ChallengeError(new RenderProjectRequest(Tier: 3, Challenge: true), project));
        project.Locations.Add(Location("Two", 2));
        Assert.Null(RenderService.ChallengeError(new RenderProjectRequest(Tier: 3, Challenge: true), project));
    }

    [Fact]
    public void T07_challenge_validation_accepts_tiers_one_and_two_with_two_locations()
    {
        var project = new Project { Name = "Prairie Atlas" };
        project.Locations.Add(Location("One", 1));
        project.Locations.Add(Location("Two", 2));
        Assert.Null(RenderService.ChallengeError(new RenderProjectRequest(Tier: 1, Challenge: true), project));
        Assert.Null(RenderService.ChallengeError(new RenderProjectRequest(Tier: 2, Challenge: true), project));
    }

    [Fact]
    public async Task T08_route_path_is_camel_case_sent_only_with_route_and_two_points()
    {
        var path = new[] { new RenderPointDto(-96.7, 40.8), new RenderPointDto(-96.66, 40.82) };
        foreach (var (route, points, expected) in new[] { (true, path, true), (false, path, false), (true, path[..1], false), (true, (RenderPointDto[]?)null, false) })
        {
            var handler = new CaptureHandler();
            using var http = new HttpClient(handler) { BaseAddress = new Uri("http://render-worker:8090") };
            var client = new HttpRenderWorkerClient(http, new RenderWorkerPollOptions(TimeSpan.FromMilliseconds(1)));
            await client.RenderAsync(Request() with { Route = route, RoutePath = points });
            using var json = JsonDocument.Parse(handler.Body!);
            Assert.Equal(expected, json.RootElement.TryGetProperty("routePath", out var value));
            if (expected)
            {
                Assert.Equal(2, value.GetArrayLength());
                Assert.Equal(-96.7, value[0].GetProperty("lng").GetDouble());
                Assert.Equal(40.82, value[1].GetProperty("lat").GetDouble());
            }
        }
    }

    [Fact]
    public void T10_the_webs_lng_lat_json_binds_to_the_request()
    {
        // The editor posts `{ "lng", "lat" }`; the endpoint reads with the web defaults.
        var json = """{"route":true,"routePath":[{"lng":-96.7,"lat":40.8},{"lng":-96.66,"lat":40.82}]}""";
        var request = JsonSerializer.Deserialize<RenderProjectRequest>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        Assert.Equal(-96.7, request.RoutePath![0].Lng);
        Assert.Equal(40.82, request.RoutePath[1].Lat);
        Assert.Null(RenderService.RoutePathError(request));
    }

    [Fact]
    public void T09_route_path_validation()
    {
        var ok = new[] { new RenderPointDto(-96.7, 40.8), new RenderPointDto(-96.66, 40.82) };
        Assert.Null(RenderService.RoutePathError(new RenderProjectRequest(Route: true)));
        Assert.Null(RenderService.RoutePathError(new RenderProjectRequest(Route: true, RoutePath: ok)));
        Assert.Contains("needs Route on", RenderService.RoutePathError(new RenderProjectRequest(RoutePath: ok)));
        Assert.Contains("at least two", RenderService.RoutePathError(new RenderProjectRequest(Route: true, RoutePath: ok[..1])));
        Assert.Contains("at most 5000", RenderService.RoutePathError(new RenderProjectRequest(Route: true,
            RoutePath: Enumerable.Range(0, 5001).Select(i => new RenderPointDto(-96, 40)).ToArray())));
        Assert.Contains("longitude", RenderService.RoutePathError(new RenderProjectRequest(Route: true,
            RoutePath: [ok[0], new RenderPointDto(181, 40)])));
        Assert.Contains("latitude", RenderService.RoutePathError(new RenderProjectRequest(Route: true,
            RoutePath: [ok[0], new RenderPointDto(-96, double.NaN)])));
    }

    private static ImportantLocation Location(string name, int number) => new()
    {
        Name = name,
        Location = new NetTopologySuite.Geometries.Point(-96.7 + number * .01, 40.8) { SRID = 4326 },
        LocationNumber = number,
    };

    [Fact]
    public async Task T11_levels_and_spacing_reach_the_worker_only_with_the_challenge()
    {
        var request = Request(true) with { ChallengeLevels = [1, 2, 3], ChallengeSpacing = 2 };
        foreach (var challenge in new[] { true, false })
        {
            var handler = new CaptureHandler();
            using var http = new HttpClient(handler) { BaseAddress = new Uri("http://render-worker:8090") };
            var client = new HttpRenderWorkerClient(http, new RenderWorkerPollOptions(TimeSpan.FromMilliseconds(1)));
            await client.RenderAsync(request with { Challenge = challenge });
            using var json = JsonDocument.Parse(handler.Body!);
            var root = json.RootElement;
            Assert.Equal(challenge, root.TryGetProperty("challengeLevels", out var levels));
            Assert.Equal(challenge, root.TryGetProperty("challengeSpacing", out var spacing));
            if (challenge)
            {
                Assert.Equal([1, 2, 3], levels.EnumerateArray().Select(v => v.GetInt32()).ToArray());
                Assert.Equal(2, spacing.GetInt32());
            }
        }
    }

    [Fact]
    public void T12_levels_and_spacing_are_checked_before_a_render_is_accepted()
    {
        var project = new Project { Name = "Prairie Atlas" };
        project.Locations.Add(Location("One", 1));
        project.Locations.Add(Location("Two", 2));
        string? Check(RenderProjectRequest r) => RenderService.ChallengeError(r, project);
        Assert.Null(Check(new(Tier: 3, Challenge: true, ChallengeLevels: [1, 2, 3], ChallengeSpacing: 1)));
        Assert.Contains("need the Explorer Challenge", Check(new(Tier: 3, ChallengeLevels: [1, 2])));
        Assert.Contains("need the Explorer Challenge", Check(new(Tier: 3, ChallengeSpacing: 2)));
        Assert.Contains("spacing", Check(new(Tier: 3, Challenge: true, ChallengeSpacing: 4)));
        Assert.Contains("needs more than 2 locations", Check(new(Tier: 3, Challenge: true, ChallengeSpacing: 2)));
        Assert.Contains("easiest to hardest", Check(new(Tier: 3, Challenge: true, ChallengeLevels: [3, 1])));
        Assert.Contains("at most three", Check(new(Tier: 3, Challenge: true, ChallengeLevels: [1, 1, 2, 3])));
        Assert.Contains("tier 3 or higher", Check(new(Tier: 2, Challenge: true, ChallengeLevels: [1, 3])));
    }
}
