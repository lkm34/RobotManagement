using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using RobotManagement.Data;

namespace RobotManagement.Tests;

/// <summary>
/// Tests the startup connection-string helpers. Uses a private temp directory, never robots.db.
/// </summary>
public sealed class DatabaseSettingsTests : IDisposable
{
    private readonly string _tempDir;

    public DatabaseSettingsTests()
    {
        _tempDir = Path.Combine(Path.GetTempPath(), "RobotManagementTests-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_tempDir);
    }

    public void Dispose() => Directory.Delete(_tempDir, recursive: true);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("Data Source=")]
    [InlineData("Data Source=   ")]
    public void ResolveConnectionString_MissingOrEmpty_Throws(string? configured)
    {
        var ex = Assert.Throws<InvalidOperationException>(() => DatabaseSettings.ResolveConnectionString(configured));
        Assert.Contains("ConnectionStrings:Robots", ex.Message);
    }

    [Fact]
    public void ResolveConnectionString_Valid_ReturnsUnchanged()
    {
        Assert.Equal("Data Source=robots.db", DatabaseSettings.ResolveConnectionString("Data Source=robots.db"));
    }

    [Fact]
    public void GetDataSourcePath_Relative_ResolvesAgainstBaseDirectory()
    {
        var path = DatabaseSettings.GetDataSourcePath("Data Source=robots.db", _tempDir);

        Assert.Equal(Path.Combine(_tempDir, "robots.db"), path);
    }

    [Fact]
    public void GetDataSourcePath_Absolute_ReturnsSamePath()
    {
        var absolute = Path.Combine(_tempDir, "sub", "robots.db");

        var path = DatabaseSettings.GetDataSourcePath($"Data Source={absolute}", "/somewhere/else");

        Assert.Equal(absolute, path);
    }

    [Theory]
    [InlineData("Data Source=:memory:")]
    [InlineData("Data Source=shared;Mode=Memory")]
    [InlineData("Data Source=file:robots.db?mode=ro")]
    public void GetDataSourcePath_NonFileDatabase_ReturnsNull(string connectionString)
    {
        Assert.Null(DatabaseSettings.GetDataSourcePath(connectionString, _tempDir));
    }

    [Fact]
    public void IsRequiredDatabaseMissing_RequiredAndFileMissing_ReturnsTrue()
    {
        var path = Path.Combine(_tempDir, "robots.db");

        Assert.True(DatabaseSettings.IsRequiredDatabaseMissing(requireExisting: true, path));
    }

    [Fact]
    public void IsRequiredDatabaseMissing_RequiredAndFileExists_ReturnsFalse()
    {
        var path = Path.Combine(_tempDir, "robots.db");
        File.WriteAllText(path, string.Empty);

        Assert.False(DatabaseSettings.IsRequiredDatabaseMissing(requireExisting: true, path));
    }

    [Fact]
    public void IsRequiredDatabaseMissing_NotRequired_ReturnsFalseEvenIfMissing()
    {
        var path = Path.Combine(_tempDir, "robots.db");

        Assert.False(DatabaseSettings.IsRequiredDatabaseMissing(requireExisting: false, path));
    }

    [Fact]
    public void IsRequiredDatabaseMissing_NonFileDatabase_ReturnsFalse()
    {
        Assert.False(DatabaseSettings.IsRequiredDatabaseMissing(requireExisting: true, dataSourcePath: null));
    }
}

/// <summary>
/// Tests the /healthz database check against a private in-memory SQLite database.
/// </summary>
public sealed class DatabaseHealthCheckTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly DbContextOptions<AppDbContext> _options;

    public DatabaseHealthCheckTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        _options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options;
    }

    public void Dispose() => _connection.Dispose();

    [Fact]
    public async Task CheckHealthAsync_SchemaPresent_ReturnsHealthy()
    {
        await using var db = new AppDbContext(_options);
        await db.Database.EnsureCreatedAsync();

        var result = await new DatabaseHealthCheck(db).CheckHealthAsync(new HealthCheckContext());

        Assert.Equal(HealthStatus.Healthy, result.Status);
    }

    [Fact]
    public async Task CheckHealthAsync_QueryFails_ReturnsUnhealthy()
    {
        // No schema created, so querying Robots fails with "no such table".
        await using var db = new AppDbContext(_options);

        var result = await new DatabaseHealthCheck(db).CheckHealthAsync(new HealthCheckContext());

        Assert.Equal(HealthStatus.Unhealthy, result.Status);
        Assert.NotNull(result.Exception);
    }
}
