using System.Net;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using RobotManagement.Auth;
using RobotManagement.Data;

namespace RobotManagement.Tests.Integration;

public class BootstrapAdminIntegrationTests : IClassFixture<RobotApiFactory>
{
    private readonly RobotApiFactory _factory;

    public BootstrapAdminIntegrationTests(RobotApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Startup_CreatesSingleAdminInAdminRole_WhenDatabaseStartsEmptyAndSettingsAreSet()
    {
        _ = _factory.Server; // starts the host, which migrates and bootstraps

        using var scope = _factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>();
        var all = await users.Users.ToListAsync();

        var admin = Assert.Single(all);
        Assert.Equal(_factory.AdminEmail, admin.Email);
        Assert.Equal(_factory.AdminEmail, admin.UserName);
        Assert.True(await users.IsInRoleAsync(admin, AuthSettings.AdminRole));
        Assert.True(await users.CheckPasswordAsync(admin, _factory.AdminPassword));
        // The password is stored hashed, never in plain text.
        Assert.DoesNotContain(_factory.AdminPassword, admin.PasswordHash ?? "");
    }
}

public class NoBootstrapAdminIntegrationTests : IClassFixture<NoBootstrapAdminFactory>
{
    private readonly NoBootstrapAdminFactory _factory;

    public NoBootstrapAdminIntegrationTests(NoBootstrapAdminFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Startup_CreatesNoUsers_WhenBootstrapSettingsAreAbsent()
    {
        _ = _factory.Server;

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        Assert.Equal(0, await db.Set<IdentityUser>().CountAsync());
        Assert.Equal(0, await db.Set<IdentityRole>().CountAsync());
    }

    [Fact]
    public async Task Login_Returns401_WhenNoUsersExist()
    {
        var client = _factory.CreateApiClient();

        var response = await client.LoginAsync(_factory.AdminEmail, _factory.AdminPassword);

        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(response);
        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(await client.GetAsync("/api/robots"));
    }
}

public class SecureCookieIntegrationTests : IClassFixture<SecureCookieFactory>
{
    private readonly SecureCookieFactory _factory;

    public SecureCookieIntegrationTests(SecureCookieFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Login_SetsSecureCookie_WhenSecureCookieIsRequiredEvenOverHttp()
    {
        var client = _factory.CreateApiClient();

        var response = await client.LoginAsync(_factory.AdminEmail, _factory.AdminPassword);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var setCookie = HttpTestHelpers.GetAuthSetCookie(response);
        Assert.NotNull(setCookie);
        var attributes = HttpTestHelpers.CookieAttributes(setCookie);
        Assert.Contains("secure", attributes);
        Assert.Contains("httponly", attributes);
        Assert.Contains("samesite=strict", attributes);
    }
}

/// <summary>Guards the guarantee that integration tests never touch RobotManagement/robots.db.</summary>
public class DatabaseIsolationIntegrationTests : IClassFixture<RobotApiFactory>
{
    private readonly RobotApiFactory _factory;

    public DatabaseIsolationIntegrationTests(RobotApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public void Host_UsesThrowawayDatabaseInTempDirectory()
    {
        using var scope = _factory.Services.CreateScope();
        var connectionString = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.GetConnectionString();

        var dataSource = new SqliteConnectionStringBuilder(connectionString).DataSource;
        Assert.Equal(_factory.DatabasePath, dataSource);
        Assert.StartsWith(Path.GetTempPath(), dataSource);
        Assert.NotEqual("robots.db", Path.GetFileName(dataSource));
        Assert.True(File.Exists(_factory.DatabasePath));
    }

    [Fact]
    public async Task Database_HasRobotsAndIdentityTables_AfterStartupMigration()
    {
        _ = _factory.Server;
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        Assert.Empty(await db.Database.GetPendingMigrationsAsync());
        Assert.Contains("20261206212820_AddIdentity", await db.Database.GetAppliedMigrationsAsync());
    }

    [Fact]
    public void Factory_DeletesTempDirectory_OnDispose()
    {
        var factory = new RobotApiFactory();
        _ = factory.Server;
        var directory = factory.TempDirectory;
        Assert.True(File.Exists(factory.DatabasePath));

        factory.Dispose();

        Assert.False(Directory.Exists(directory));
    }
}
