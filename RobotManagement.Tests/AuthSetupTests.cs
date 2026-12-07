using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using RobotManagement.Auth;
using RobotManagement.Data;
using RobotManagement.Services;

namespace RobotManagement.Tests;

/// <summary>
/// Builds a real ServiceCollection with AddRobotManagementAuth and checks the resulting options.
/// Uses a private in-memory SQLite database and temp directories, never robots.db.
/// </summary>
public sealed class AuthSetupTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly string _tempDir;

    public AuthSetupTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        _tempDir = Path.Combine(Path.GetTempPath(), "RobotManagementTests-" + Guid.NewGuid().ToString("N"));
    }

    public void Dispose()
    {
        _connection.Dispose();
        if (Directory.Exists(_tempDir))
            Directory.Delete(_tempDir, recursive: true);
    }

    private ServiceProvider BuildProvider(Dictionary<string, string?>? settings = null)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(settings ?? new Dictionary<string, string?>())
            .Build();

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDbContext<AppDbContext>(options => options.UseSqlite(_connection));
        services.AddRobotManagementAuth(configuration);
        return services.BuildServiceProvider();
    }

    private static CookieAuthenticationOptions ApplicationCookie(IServiceProvider provider) =>
        provider.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(IdentityConstants.ApplicationScheme);

    private static RedirectContext<CookieAuthenticationOptions> RedirectContext(CookieAuthenticationOptions options)
    {
        var scheme = new AuthenticationScheme(IdentityConstants.ApplicationScheme, null, typeof(CookieAuthenticationHandler));
        return new RedirectContext<CookieAuthenticationOptions>(
            new DefaultHttpContext(), scheme, options, new AuthenticationProperties(), "/Account/Login?ReturnUrl=%2Fapi%2Frobots");
    }

    [Fact]
    public void FallbackPolicy_RequiresAuthenticatedUser()
    {
        using var provider = BuildProvider();

        var fallback = provider.GetRequiredService<IOptions<AuthorizationOptions>>().Value.FallbackPolicy;

        Assert.NotNull(fallback);
        Assert.Contains(fallback.Requirements, r => r is DenyAnonymousAuthorizationRequirement);
    }

    [Fact]
    public void DefaultScheme_IsIdentityApplicationCookie()
    {
        using var provider = BuildProvider();

        var options = provider.GetRequiredService<IOptions<AuthenticationOptions>>().Value;

        Assert.Equal(IdentityConstants.ApplicationScheme, options.DefaultScheme);
    }

    [Fact]
    public void ApplicationCookie_HasHardenedDefaults()
    {
        using var provider = BuildProvider();

        var options = ApplicationCookie(provider);

        Assert.Equal("rm_auth", options.Cookie.Name);
        Assert.True(options.Cookie.HttpOnly);
        Assert.Equal(SameSiteMode.Strict, options.Cookie.SameSite);
        Assert.Equal(CookieSecurePolicy.SameAsRequest, options.Cookie.SecurePolicy);
        Assert.Equal(TimeSpan.FromHours(8), options.ExpireTimeSpan);
        Assert.True(options.SlidingExpiration);
    }

    [Fact]
    public void ApplicationCookie_RequireSecureCookie_UsesAlways()
    {
        using var provider = BuildProvider(new() { ["Auth:RequireSecureCookie"] = "true" });

        Assert.Equal(CookieSecurePolicy.Always, ApplicationCookie(provider).Cookie.SecurePolicy);
    }

    [Fact]
    public async Task RedirectToLogin_Returns401_WithoutRedirect()
    {
        using var provider = BuildProvider();
        var options = ApplicationCookie(provider);
        var context = RedirectContext(options);

        await options.Events.RedirectToLogin(context);

        Assert.Equal(StatusCodes.Status401Unauthorized, context.Response.StatusCode);
        Assert.False(context.Response.Headers.ContainsKey("Location"));
    }

    [Fact]
    public async Task RedirectToAccessDenied_Returns403_WithoutRedirect()
    {
        using var provider = BuildProvider();
        var options = ApplicationCookie(provider);
        var context = RedirectContext(options);

        await options.Events.RedirectToAccessDenied(context);

        Assert.Equal(StatusCodes.Status403Forbidden, context.Response.StatusCode);
        Assert.False(context.Response.Headers.ContainsKey("Location"));
    }

    [Fact]
    public void IdentityOptions_PasswordPolicy_IsLengthBased()
    {
        using var provider = BuildProvider();

        var password = provider.GetRequiredService<IOptions<IdentityOptions>>().Value.Password;

        Assert.Equal(12, password.RequiredLength);
        Assert.False(password.RequireDigit);
        Assert.False(password.RequireLowercase);
        Assert.False(password.RequireUppercase);
        Assert.False(password.RequireNonAlphanumeric);
    }

    [Fact]
    public void IdentityOptions_LockoutAndUser_AreConfigured()
    {
        using var provider = BuildProvider();

        var options = provider.GetRequiredService<IOptions<IdentityOptions>>().Value;

        Assert.Equal(5, options.Lockout.MaxFailedAccessAttempts);
        Assert.Equal(TimeSpan.FromMinutes(15), options.Lockout.DefaultLockoutTimeSpan);
        Assert.True(options.Lockout.AllowedForNewUsers);
        Assert.True(options.User.RequireUniqueEmail);
    }

    [Fact]
    public void RateLimiter_RejectsWith429()
    {
        using var provider = BuildProvider();

        var options = provider.GetRequiredService<IOptions<RateLimiterOptions>>().Value;

        Assert.Equal(StatusCodes.Status429TooManyRequests, options.RejectionStatusCode);
    }

    [Fact]
    public void InvalidRateLimitSetting_FailsAtRegistration()
    {
        var ex = Assert.Throws<InvalidOperationException>(() =>
            BuildProvider(new() { ["Auth:LoginRateLimit:PermitLimit"] = "0" }));

        Assert.Contains("Auth:LoginRateLimit:PermitLimit", ex.Message);
    }

    [Fact]
    public void DataProtectionKeysPath_CreatesDirectory()
    {
        var keysPath = Path.Combine(_tempDir, "dp-keys");

        using var provider = BuildProvider(new() { ["DataProtection:KeysPath"] = keysPath });

        Assert.True(Directory.Exists(keysPath));
    }

    [Fact]
    public void Services_ResolveInAScope()
    {
        using var provider = BuildProvider();
        using var scope = provider.CreateScope();

        Assert.IsType<AuthService>(scope.ServiceProvider.GetRequiredService<IAuthService>());
        Assert.NotNull(scope.ServiceProvider.GetRequiredService<AdminBootstrapper>());
        Assert.NotNull(scope.ServiceProvider.GetRequiredService<SignInManager<IdentityUser>>());
        Assert.NotNull(scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>());
    }
}
