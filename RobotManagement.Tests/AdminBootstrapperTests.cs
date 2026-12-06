using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using RobotManagement.Auth;
using RobotManagement.Data;

namespace RobotManagement.Tests;

/// <summary>
/// Runs AdminBootstrapper with the real Identity stack against a private in-memory SQLite database
/// (never robots.db). The connection stays open so the database lives for the whole test.
/// </summary>
public sealed class AdminBootstrapperTests : IDisposable
{
    private const string Email = "admin@example.com";
    private const string StrongPassword = "a-long-enough-passphrase";

    private readonly SqliteConnection _connection;
    private readonly ServiceProvider _provider;
    private readonly CapturingLoggerProvider _logs = new();

    public AdminBootstrapperTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();

        var services = new ServiceCollection();
        services.AddLogging(logging => logging.AddProvider(_logs));
        services.AddDbContext<AppDbContext>(options => options.UseSqlite(_connection));
        services.AddRobotManagementAuth(new ConfigurationBuilder().Build());
        _provider = services.BuildServiceProvider();

        using var scope = _provider.CreateScope();
        scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreated();
    }

    public void Dispose()
    {
        _provider.Dispose();
        _connection.Dispose();
    }

    private async Task RunAsync(string? email, string? password)
    {
        using var scope = _provider.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AdminBootstrapper>().RunAsync(email, password);
    }

    private async Task<List<IdentityUser>> UsersAsync()
    {
        using var scope = _provider.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>().Users.ToListAsync();
    }

    private async Task CreateExistingUserAsync(string email)
    {
        using var scope = _provider.CreateScope();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>();
        var result = await userManager.CreateAsync(new IdentityUser { UserName = email, Email = email }, StrongPassword);
        Assert.True(result.Succeeded);
    }

    [Fact]
    public async Task NoUsers_WithSettings_CreatesAdminInAdminRole()
    {
        await RunAsync(Email, StrongPassword);

        using var scope = _provider.CreateScope();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>();
        var user = Assert.Single(await userManager.Users.ToListAsync());
        Assert.Equal(Email, user.Email);
        Assert.Equal(Email, user.UserName);
        Assert.True(await userManager.CheckPasswordAsync(user, StrongPassword));
        Assert.Equal(new[] { AuthSettings.AdminRole }, await userManager.GetRolesAsync(user));
        Assert.Contains(_logs.Entries, e => e.Level == LogLevel.Information && e.Message.Contains("Created bootstrap admin"));
    }

    [Fact]
    public async Task NoUsers_WithSettings_ReusesExistingAdminRole()
    {
        using (var scope = _provider.CreateScope())
        {
            var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();
            Assert.True((await roleManager.CreateAsync(new IdentityRole(AuthSettings.AdminRole))).Succeeded);
        }

        await RunAsync(Email, StrongPassword);

        using var verify = _provider.CreateScope();
        var userManager = verify.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>();
        var user = Assert.Single(await userManager.Users.ToListAsync());
        Assert.True(await userManager.IsInRoleAsync(user, AuthSettings.AdminRole));
        Assert.Single(await verify.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>().Roles.ToListAsync());
    }

    [Fact]
    public async Task UsersExist_WithSettings_DoesNotCreate_AndWarns()
    {
        await CreateExistingUserAsync("existing@example.com");

        await RunAsync(Email, StrongPassword);

        var user = Assert.Single(await UsersAsync());
        Assert.Equal("existing@example.com", user.Email);
        Assert.Contains(_logs.Entries, e => e.Level == LogLevel.Warning && e.Message.Contains("ignored"));
    }

    [Fact]
    public async Task UsersExist_WithoutSettings_DoesNothingQuietly()
    {
        await CreateExistingUserAsync("existing@example.com");

        await RunAsync(null, null);

        Assert.Single(await UsersAsync());
        Assert.DoesNotContain(_logs.Entries, e => e.Level >= LogLevel.Warning && e.Category == typeof(AdminBootstrapper).FullName);
    }

    [Fact]
    public async Task WeakPassword_DoesNotThrow_CreatesNoUser_AndLogsError()
    {
        const string weak = "short";

        await RunAsync(Email, weak);

        Assert.Empty(await UsersAsync());
        var error = Assert.Single(_logs.Entries, e => e.Level == LogLevel.Error && e.Category == typeof(AdminBootstrapper).FullName);
        Assert.Contains("12", error.Message); // Identity's "at least 12 characters" description
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("", "")]
    [InlineData(Email, null)]
    [InlineData(null, StrongPassword)]
    [InlineData("   ", StrongPassword)]
    public async Task NoUsers_MissingSettings_CreatesNoUser_AndWarnsNobodyCanSignIn(string? email, string? password)
    {
        await RunAsync(email, password);

        Assert.Empty(await UsersAsync());
        Assert.Contains(_logs.Entries, e => e.Level == LogLevel.Warning && e.Message.Contains("nobody can sign in"));
    }

    [Fact]
    public async Task RunAsync_FromConfiguration_ReadsBootstrapKeys()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Auth:BootstrapAdmin:Email"] = Email,
                ["Auth:BootstrapAdmin:Password"] = StrongPassword
            })
            .Build();

        using (var scope = _provider.CreateScope())
            await scope.ServiceProvider.GetRequiredService<AdminBootstrapper>().RunAsync(configuration);

        Assert.Equal(Email, Assert.Single(await UsersAsync()).Email);
    }

    [Theory]
    [InlineData(StrongPassword)]
    [InlineData("tiny-secret")]
    public async Task Password_IsNeverLogged(string password)
    {
        await RunAsync(Email, password);
        await RunAsync(Email, password); // second run hits the "users exist" path when the first succeeded

        Assert.NotEmpty(_logs.Entries);
        Assert.DoesNotContain(_logs.Entries, e => e.Message.Contains(password));
    }

    private sealed record LogEntry(string Category, LogLevel Level, string Message);

    private sealed class CapturingLoggerProvider : ILoggerProvider
    {
        private readonly List<LogEntry> _entries = new();

        public IReadOnlyList<LogEntry> Entries
        {
            get { lock (_entries) return _entries.ToList(); }
        }

        public ILogger CreateLogger(string categoryName) => new CapturingLogger(categoryName, this);

        public void Dispose() { }

        private void Add(LogEntry entry)
        {
            lock (_entries) _entries.Add(entry);
        }

        private sealed class CapturingLogger(string category, CapturingLoggerProvider owner) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
                Func<TState, Exception?, string> formatter) =>
                owner.Add(new LogEntry(category, logLevel, formatter(state, exception)));
        }
    }
}
