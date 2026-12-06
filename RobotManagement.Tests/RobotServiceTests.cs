using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using RobotManagement.Data;
using RobotManagement.Models;
using RobotManagement.Services;

namespace RobotManagement.Tests;

/// <summary>
/// Tests the real RobotService against a private in-memory SQLite database (never robots.db).
/// The connection stays open for the lifetime of the test so the in-memory database survives.
/// </summary>
public sealed class RobotServiceTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly DbContextOptions<AppDbContext> _options;

    public RobotServiceTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        _options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options;

        using var db = new AppDbContext(_options);
        db.Database.EnsureCreated();
        db.Robots.AddRange(
            new Robot { Name = "Alpha", Model = "R1", ModelType = RobotModelType.A, IsOnline = true,  OperatingTemperature = 40.5m },
            new Robot { Name = "Beta",  Model = "R2", ModelType = RobotModelType.B, IsOnline = false, OperatingTemperature = 22m },
            new Robot { Name = "Gamma", Model = "R3", ModelType = RobotModelType.C, IsOnline = true,  OperatingTemperature = 65m });
        db.SaveChanges();
    }

    public void Dispose() => _connection.Dispose();

    private (RobotService service, AppDbContext db) CreateService()
    {
        var db = new AppDbContext(_options);
        return (new RobotService(db, NullLogger<RobotService>.Instance), db);
    }

    [Fact]
    public async Task GetOnlineAsync_ReturnsOnlyOnlineRobots()
    {
        var (service, db) = CreateService();
        using var _ = db;

        var robots = await service.GetOnlineAsync();

        Assert.Equal(new[] { "Alpha", "Gamma" }, robots.Select(r => r.Name).OrderBy(n => n));
    }

    [Fact]
    public async Task GetAllAndGetOnline_DoNotTrackEntities()
    {
        var (service, db) = CreateService();
        using var _ = db;

        await service.GetAllAsync();
        await service.GetOnlineAsync();

        Assert.Empty(db.ChangeTracker.Entries());
    }

    [Theory]
    [InlineData("Alpha", true)]
    [InlineData("Beta", false)]
    public async Task UpdateAsync_UpdatesEditableFields_ButLeavesIsOnlineUnchanged(string name, bool originalIsOnline)
    {
        int id;
        using (var seedDb = new AppDbContext(_options))
            id = seedDb.Robots.Single(r => r.Name == name).Id;

        var (service, db) = CreateService();
        using (db)
        {
            // IsOnline on the incoming entity is the opposite of the stored value and must be ignored.
            var updated = await service.UpdateAsync(id, new Robot
            {
                Name = "Renamed", Model = "RX", ModelType = RobotModelType.C,
                OperatingTemperature = -12.25m, IsOnline = !originalIsOnline
            });
            Assert.True(updated);
        }

        using var verifyDb = new AppDbContext(_options);
        var robot = verifyDb.Robots.Single(r => r.Id == id);
        Assert.Equal("Renamed", robot.Name);
        Assert.Equal("RX", robot.Model);
        Assert.Equal(RobotModelType.C, robot.ModelType);
        Assert.Equal(-12.25m, robot.OperatingTemperature);
        Assert.Equal(originalIsOnline, robot.IsOnline);
    }

    [Fact]
    public async Task UpdateAsync_ReturnsFalse_WhenRobotDoesNotExist()
    {
        var (service, db) = CreateService();
        using var _ = db;

        Assert.False(await service.UpdateAsync(999, new Robot { Name = "Ghost", Model = "X" }));
    }

    [Fact]
    public async Task SetOnlineAsync_PersistsNewStatus()
    {
        int id;
        using (var seedDb = new AppDbContext(_options))
            id = seedDb.Robots.Single(r => r.Name == "Beta").Id;

        var (service, db) = CreateService();
        using (db)
            Assert.True(await service.SetOnlineAsync(id, true));

        using var verifyDb = new AppDbContext(_options);
        Assert.True(verifyDb.Robots.Single(r => r.Id == id).IsOnline);
    }
}
