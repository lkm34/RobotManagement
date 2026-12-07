using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Hosting;

namespace RobotManagement.Tests.Integration;

/// <summary>
/// Hosts the real API in memory (TestServer) against a throwaway SQLite file in its own temp
/// directory. Every factory instance gets a fresh directory, so it can never touch
/// RobotManagement/robots.db. The directory (database, Data Protection keys, web root) is deleted
/// on dispose.
///
/// Settings go through UseSetting, which WebApplicationFactory passes to Program as command-line
/// arguments. That matters because Program.cs reads the connection string and the auth settings
/// before builder.Build(), and command-line arguments also beat environment variables.
/// The environment is "Testing" so Development-only user secrets (which may hold a real bootstrap
/// password) are never loaded.
/// </summary>
public class RobotApiFactory : WebApplicationFactory<Program>
{
    public const string IndexHtmlMarker = "robot-dashboard-test-index";

    /// <summary>Throwaway credentials generated per factory; never real secrets.</summary>
    public string AdminEmail { get; } = $"admin-{Guid.NewGuid():N}@example.test";
    public string AdminPassword { get; } = $"test-pass-{Guid.NewGuid():N}";

    public string TempDirectory { get; }
    public string DatabasePath { get; }

    private readonly int _loginPermitLimit;
    private readonly bool _bootstrapAdmin;
    private readonly bool _requireSecureCookie;

    // xUnit class fixtures need exactly one public constructor; variants are the subclasses below.
    public RobotApiFactory() : this(loginPermitLimit: 1000) { }

    protected RobotApiFactory(int loginPermitLimit = 1000, bool bootstrapAdmin = true, bool requireSecureCookie = false)
    {
        _loginPermitLimit = loginPermitLimit;
        _bootstrapAdmin = bootstrapAdmin;
        _requireSecureCookie = requireSecureCookie;

        TempDirectory = Path.Combine(Path.GetTempPath(), "RobotManagement.IntegrationTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(TempDirectory);
        DatabasePath = Path.Combine(TempDirectory, "robots-test.db");

        // A web root with an index.html so the anonymous static-file path can be exercised.
        var webRoot = Path.Combine(TempDirectory, "wwwroot");
        Directory.CreateDirectory(webRoot);
        File.WriteAllText(Path.Combine(webRoot, "index.html"),
            $"<!doctype html><html><body>{IndexHtmlMarker}</body></html>");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting(WebHostDefaults.WebRootKey, Path.Combine(TempDirectory, "wwwroot"));
        builder.UseSetting("ConnectionStrings:Robots", $"Data Source={DatabasePath}");
        builder.UseSetting("Database:RequireExisting", "false");
        builder.UseSetting("DataProtection:KeysPath", Path.Combine(TempDirectory, "keys"));
        builder.UseSetting("Auth:RequireSecureCookie", _requireSecureCookie ? "true" : "false");
        builder.UseSetting("Auth:LoginRateLimit:PermitLimit", _loginPermitLimit.ToString());
        builder.UseSetting("Auth:LoginRateLimit:WindowSeconds", "600");
        // Explicit empty values when disabled, so nothing from the environment can supply an admin.
        builder.UseSetting("Auth:BootstrapAdmin:Email", _bootstrapAdmin ? AdminEmail : "");
        builder.UseSetting("Auth:BootstrapAdmin:Password", _bootstrapAdmin ? AdminPassword : "");
        builder.UseSetting("Logging:LogLevel:Default", "Warning");
    }

    /// <summary>A cookie-aware client that never follows redirects, so a 302 would be visible.</summary>
    public HttpClient CreateApiClient() =>
        CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });

    /// <summary>A client already signed in as the bootstrap admin.</summary>
    public async Task<HttpClient> CreateSignedInClientAsync()
    {
        var client = CreateApiClient();
        var response = await client.PostAsJsonAsync("/api/auth/login", new { email = AdminEmail, password = AdminPassword });
        if (response.StatusCode != System.Net.HttpStatusCode.NoContent)
            throw new InvalidOperationException($"Test sign-in failed with {(int)response.StatusCode}.");
        return client;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (!disposing)
            return;

        // Pooled connections keep the file open; release them before deleting the directory.
        SqliteConnection.ClearAllPools();
        try
        {
            Directory.Delete(TempDirectory, recursive: true);
        }
        catch (IOException)
        {
            // Best effort: a leftover temp directory must not fail the test run.
        }
        catch (UnauthorizedAccessException)
        {
        }
    }
}

/// <summary>Login rate limit of 3 per window, for the 429 test.</summary>
public sealed class LowRateLimitFactory : RobotApiFactory
{
    public const int PermitLimit = 3;
    public LowRateLimitFactory() : base(loginPermitLimit: PermitLimit) { }
}

/// <summary>No Auth:BootstrapAdmin settings, so the database starts with no users.</summary>
public sealed class NoBootstrapAdminFactory : RobotApiFactory
{
    public NoBootstrapAdminFactory() : base(bootstrapAdmin: false) { }
}

/// <summary>Auth:RequireSecureCookie=true.</summary>
public sealed class SecureCookieFactory : RobotApiFactory
{
    public SecureCookieFactory() : base(requireSecureCookie: true) { }
}
