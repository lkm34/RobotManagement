using System.Net;
using RobotManagement.Auth;
using RobotManagement.Controllers;

namespace RobotManagement.Tests.Integration;

public class LockoutIntegrationTests
{
    [Fact]
    public async Task Login_Returns401WithSameBody_WhenAccountIsLockedOutEvenWithCorrectPassword()
    {
        using var factory = new RobotApiFactory();
        var client = factory.CreateApiClient();

        HttpResponseMessage? lastFailure = null;
        for (var i = 0; i < AuthSettings.MaxFailedAccessAttempts; i++)
        {
            lastFailure = await client.LoginAsync(factory.AdminEmail, $"wrong-password-{i}");
            HttpTestHelpers.AssertUnauthorizedWithoutRedirect(lastFailure);
        }

        var correct = await client.LoginAsync(factory.AdminEmail, factory.AdminPassword);

        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(correct);
        Assert.Null(HttpTestHelpers.GetAuthSetCookie(correct));
        var lockedProblem = await correct.ReadJsonAsync();
        var failedProblem = await lastFailure!.ReadJsonAsync();
        Assert.Equal(AuthController.InvalidCredentialsTitle, lockedProblem.GetProperty("title").GetString());
        Assert.Equal(failedProblem.GetProperty("title").GetString(), lockedProblem.GetProperty("title").GetString());
        Assert.Equal(failedProblem.GetProperty("type").GetString(), lockedProblem.GetProperty("type").GetString());
        Assert.False(lockedProblem.TryGetProperty("detail", out _));
        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(await client.GetAsync("/api/robots"));
    }

    [Fact]
    public async Task Login_Succeeds_WhenFailuresStayBelowLockoutThreshold()
    {
        using var factory = new RobotApiFactory();
        var client = factory.CreateApiClient();

        for (var i = 0; i < AuthSettings.MaxFailedAccessAttempts - 1; i++)
            await client.LoginAsync(factory.AdminEmail, $"wrong-password-{i}");

        var correct = await client.LoginAsync(factory.AdminEmail, factory.AdminPassword);

        Assert.Equal(HttpStatusCode.NoContent, correct.StatusCode);
    }

    [Fact]
    public async Task Login_ResetsFailureCount_AfterSuccessfulLogin()
    {
        using var factory = new RobotApiFactory();
        var client = factory.CreateApiClient();

        for (var i = 0; i < AuthSettings.MaxFailedAccessAttempts - 1; i++)
            await client.LoginAsync(factory.AdminEmail, $"wrong-password-{i}");
        Assert.Equal(HttpStatusCode.NoContent, (await client.LoginAsync(factory.AdminEmail, factory.AdminPassword)).StatusCode);
        for (var i = 0; i < AuthSettings.MaxFailedAccessAttempts - 1; i++)
            await client.LoginAsync(factory.AdminEmail, $"wrong-password-{i}");

        var correct = await client.LoginAsync(factory.AdminEmail, factory.AdminPassword);

        Assert.Equal(HttpStatusCode.NoContent, correct.StatusCode);
    }
}

/// <summary>The only test using LowRateLimitFactory, so the fixed window cannot be shared with other tests.</summary>
public class RateLimitIntegrationTests : IClassFixture<LowRateLimitFactory>
{
    private readonly LowRateLimitFactory _factory;

    public RateLimitIntegrationTests(LowRateLimitFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Login_Returns429_WhenPermitLimitIsExceeded()
    {
        var client = _factory.CreateApiClient();

        // Unknown email, so these attempts cannot lock the admin out; only the limiter can reject them.
        for (var i = 0; i < LowRateLimitFactory.PermitLimit; i++)
            HttpTestHelpers.AssertUnauthorizedWithoutRedirect(await client.LoginAsync("nobody@example.test", "whatever-password"));

        // Even correct credentials are refused once the window is used up.
        var limited = await client.LoginAsync(_factory.AdminEmail, _factory.AdminPassword);

        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.Null(HttpTestHelpers.GetAuthSetCookie(limited));

        // A new client is the same remote address on TestServer, so it shares the partition.
        Assert.Equal(HttpStatusCode.TooManyRequests,
            (await _factory.CreateApiClient().LoginAsync(_factory.AdminEmail, _factory.AdminPassword)).StatusCode);

        // Other endpoints are not rate limited.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/healthz")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/auth/logout", null)).StatusCode);
    }
}
