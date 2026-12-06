using System.Net;
using System.Text;
using RobotManagement.Controllers;

namespace RobotManagement.Tests.Integration;

/// <summary>
/// POST /api/auth/login. The shared factory only sees requests that cannot lock the admin out
/// (successful logins, unknown emails, invalid bodies); wrong-password tests get their own factory.
/// </summary>
public class LoginIntegrationTests : IClassFixture<RobotApiFactory>
{
    private readonly RobotApiFactory _factory;

    public LoginIntegrationTests(RobotApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Login_Returns204AndHttpOnlyStrictCookie_WhenCredentialsAreValid()
    {
        var client = _factory.CreateApiClient();

        var response = await client.LoginAsync(_factory.AdminEmail, _factory.AdminPassword);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var setCookie = HttpTestHelpers.GetAuthSetCookie(response);
        Assert.NotNull(setCookie);
        var attributes = HttpTestHelpers.CookieAttributes(setCookie);
        Assert.Contains("httponly", attributes);
        Assert.Contains("samesite=strict", attributes);
        Assert.Contains("path=/", attributes);
        // Default Auth:RequireSecureCookie=false is SameAsRequest, and the test server speaks plain HTTP.
        Assert.DoesNotContain("secure", attributes);
    }

    [Fact]
    public async Task Login_SetsSecureCookie_WhenRequestIsHttpsAndSecureCookieIsNotRequired()
    {
        var client = _factory.CreateClient(new()
        {
            AllowAutoRedirect = false,
            BaseAddress = new Uri("https://localhost")
        });

        var response = await client.LoginAsync(_factory.AdminEmail, _factory.AdminPassword);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var setCookie = HttpTestHelpers.GetAuthSetCookie(response);
        Assert.NotNull(setCookie);
        Assert.Contains("secure", HttpTestHelpers.CookieAttributes(setCookie));
    }

    [Fact]
    public async Task Login_IsCaseInsensitiveForEmail_WhenEmailCasingDiffers()
    {
        var client = _factory.CreateApiClient();

        var response = await client.LoginAsync(_factory.AdminEmail.ToUpperInvariant(), _factory.AdminPassword);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    [Fact]
    public async Task Login_Returns401ProblemDetails_WhenEmailIsUnknown()
    {
        var client = _factory.CreateApiClient();

        var response = await client.LoginAsync("nobody@example.test", _factory.AdminPassword);

        await AssertInvalidCredentialsAsync(response);
    }

    [Fact]
    public async Task Login_Returns401ProblemDetails_WhenPasswordIsWrong()
    {
        using var factory = new RobotApiFactory();
        var client = factory.CreateApiClient();

        var response = await client.LoginAsync(factory.AdminEmail, factory.AdminPassword + "-wrong");

        await AssertInvalidCredentialsAsync(response);
    }

    [Fact]
    public async Task Login_ReturnsIdenticalBody_ForWrongPasswordAndUnknownEmail()
    {
        using var factory = new RobotApiFactory();
        var client = factory.CreateApiClient();

        var wrongPassword = await client.LoginAsync(factory.AdminEmail, "definitely-not-the-password");
        var unknownEmail = await client.LoginAsync("nobody@example.test", "definitely-not-the-password");

        Assert.Equal(wrongPassword.StatusCode, unknownEmail.StatusCode);
        Assert.Equal(StripTraceId(await wrongPassword.Content.ReadAsStringAsync()),
                     StripTraceId(await unknownEmail.Content.ReadAsStringAsync()));
    }

    [Fact]
    public async Task Login_Returns401_WhenPasswordHasDifferentCase()
    {
        using var factory = new RobotApiFactory();
        var client = factory.CreateApiClient();

        var response = await client.LoginAsync(factory.AdminEmail, factory.AdminPassword.ToUpperInvariant());

        await AssertInvalidCredentialsAsync(response);
    }

    public static TheoryData<string> InvalidBodies => new()
    {
        "{}",
        "{\"email\":\"admin@example.test\"}",
        "{\"password\":\"something-long-enough\"}",
        "{\"email\":\"\",\"password\":\"\"}",
        "{\"email\":\"not-an-email\",\"password\":\"something-long-enough\"}",
        "{\"email\":null,\"password\":null}",
        "{\"email\":\"admin@example.test\",",
        "not json at all",
        "[]",
    };

    [Theory]
    [MemberData(nameof(InvalidBodies))]
    public async Task Login_Returns400_WhenBodyIsMalformedOrIncomplete(string json)
    {
        var client = _factory.CreateApiClient();

        var response = await client.PostAsync("/api/auth/login", new StringContent(json, Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null(HttpTestHelpers.GetAuthSetCookie(response));
    }

    [Fact]
    public async Task Login_Returns400_WhenBodyIsEmpty()
    {
        var client = _factory.CreateApiClient();

        var response = await client.PostAsync("/api/auth/login", new StringContent("", Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    private static async Task AssertInvalidCredentialsAsync(HttpResponseMessage response)
    {
        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(response);
        Assert.Null(HttpTestHelpers.GetAuthSetCookie(response));
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.ReadJsonAsync();
        Assert.Equal(AuthController.InvalidCredentialsTitle, problem.GetProperty("title").GetString());
        Assert.Equal(401, problem.GetProperty("status").GetInt32());
    }

    // ProblemDetails carries a per-request traceId; everything else must match.
    private static string StripTraceId(string json) =>
        System.Text.RegularExpressions.Regex.Replace(json, "\"traceId\":\"[^\"]*\"", "\"traceId\":\"\"");
}
