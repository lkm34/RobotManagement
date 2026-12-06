using System.Net;
using System.Net.Http.Json;
using System.Text;

namespace RobotManagement.Tests.Integration;

/// <summary>Requests without a sign-in cookie. Nothing here signs in, so the shared factory is safe.</summary>
public class AnonymousAccessIntegrationTests : IClassFixture<RobotApiFactory>
{
    private readonly RobotApiFactory _factory;

    public AnonymousAccessIntegrationTests(RobotApiFactory factory)
    {
        _factory = factory;
    }

    public static TheoryData<string, string> ProtectedEndpoints => new()
    {
        { "GET", "/api/robots" },
        { "GET", "/api/robots/online" },
        { "GET", "/api/robots/1" },
        { "POST", "/api/robots" },
        { "PUT", "/api/robots/1" },
        { "PATCH", "/api/robots/1/status" },
        { "DELETE", "/api/robots/1" },
        { "GET", "/api/auth/me" },
        { "POST", "/api/auth/change-password" },
        // Not mapped: the fallback policy still applies, so it must not reveal a 404.
        { "GET", "/api/does-not-exist" },
    };

    [Theory]
    [MemberData(nameof(ProtectedEndpoints))]
    public async Task ProtectedEndpoint_Returns401WithoutLocation_WhenAnonymous(string method, string path)
    {
        var client = _factory.CreateApiClient();
        var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (method is "POST" or "PUT" or "PATCH")
        {
            // A valid body, so a 401 can only come from authorization, not from validation.
            request.Content = path switch
            {
                "/api/auth/change-password" => JsonContent.Create(new { currentPassword = "x", newPassword = "y" }),
                "/api/robots/1/status" => JsonContent.Create(new { isOnline = true }),
                _ => JsonContent.Create(new { name = "Anon", model = "M", modelType = "A", operatingTemperature = 20 })
            };
        }

        var response = await client.SendAsync(request);

        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(response);
    }

    [Fact]
    public async Task ProtectedEndpoint_Returns401_WhenAuthCookieIsForged()
    {
        var client = _factory.CreateApiClient();
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/robots");
        request.Headers.Add("Cookie", "rm_auth=CfDJ8-not-a-real-ticket");

        var response = await client.SendAsync(request);

        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(response);
    }

    [Fact]
    public async Task Healthz_Returns200Healthy_WhenAnonymous()
    {
        var client = _factory.CreateApiClient();

        var response = await client.GetAsync("/healthz");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Logout_Returns204_WhenAnonymous()
    {
        var client = _factory.CreateApiClient();

        var response = await client.PostAsync("/api/auth/logout", content: null);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/index.html")]
    public async Task StaticIndex_Returns200_WhenAnonymous(string path)
    {
        var client = _factory.CreateApiClient();

        var response = await client.GetAsync(path);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains(RobotApiFactory.IndexHtmlMarker, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Request_Returns400_WhenHostHeaderIsNotAllowed()
    {
        // Sanity check that host filtering is active, which proves the default "localhost" host passes on merit.
        var client = _factory.CreateApiClient();
        var request = new HttpRequestMessage(HttpMethod.Get, "/healthz");
        request.Headers.Host = "evil.example";

        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Login_Returns415_WhenContentTypeIsNotJson()
    {
        // A cross-site HTML form cannot send application/json without a CORS preflight; this is part of the CSRF defence.
        var client = _factory.CreateApiClient();
        var body = new StringContent($"email={_factory.AdminEmail}&password={_factory.AdminPassword}",
            Encoding.UTF8, "application/x-www-form-urlencoded");

        var response = await client.PostAsync("/api/auth/login", body);

        Assert.Equal(HttpStatusCode.UnsupportedMediaType, response.StatusCode);
        Assert.Null(HttpTestHelpers.GetAuthSetCookie(response));
    }

    [Fact]
    public async Task Login_Returns415_WhenContentTypeIsTextPlain()
    {
        var client = _factory.CreateApiClient();
        var body = new StringContent(
            $"{{\"email\":\"{_factory.AdminEmail}\",\"password\":\"{_factory.AdminPassword}\"}}",
            Encoding.UTF8, "text/plain");

        var response = await client.PostAsync("/api/auth/login", body);

        Assert.Equal(HttpStatusCode.UnsupportedMediaType, response.StatusCode);
        Assert.Null(HttpTestHelpers.GetAuthSetCookie(response));
    }
}
