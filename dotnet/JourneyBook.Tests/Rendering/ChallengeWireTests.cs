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

    private static ImportantLocation Location(string name, int number) => new()
    {
        Name = name,
        Location = new NetTopologySuite.Geometries.Point(-96.7 + number * .01, 40.8) { SRID = 4326 },
        LocationNumber = number,
    };
}
