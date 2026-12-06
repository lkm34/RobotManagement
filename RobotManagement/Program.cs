using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using RobotManagement.Data;
using RobotManagement.Services;

var builder = WebApplication.CreateBuilder(args);

// Overridable via the ConnectionStrings__Robots environment variable (e.g. in Docker).
// Throws on a missing/blank value rather than letting SQLite open a temporary database.
var connectionString = DatabaseSettings.ResolveConnectionString(
    builder.Configuration.GetConnectionString(DatabaseSettings.ConnectionStringName));

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlite(connectionString));

builder.Services.AddScoped<IRobotService, RobotService>();

builder.Services.AddControllers()
    .AddJsonOptions(options =>
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter(allowIntegerValues: false)));

builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database");

var app = builder.Build();

var dataSourcePath = DatabaseSettings.GetDataSourcePath(connectionString);
app.Logger.LogInformation("Using SQLite database at {DataSource}", dataSourcePath ?? connectionString);

// Opt-in (set in compose.yaml): refuse to start rather than silently creating a fresh, empty
// database when the expected file is missing, e.g. because the Docker volume is empty.
if (DatabaseSettings.IsRequiredDatabaseMissing(
        app.Configuration.GetValue<bool>(DatabaseSettings.RequireExistingKey), dataSourcePath))
{
    app.Logger.LogCritical(
        "Database file {DataSource} does not exist and {Setting} is true. Refusing to create an empty database. " +
        "Import the existing robots.db into the data volume first; see \"Run in Docker\" in CLAUDE.md at the repository root",
        dataSourcePath, DatabaseSettings.RequireExistingKey);
    // Dispose so the console logger flushes the message before the process exits.
    await app.DisposeAsync();
    return 1;
}

// Serves the SPA from wwwroot when present (Docker image); a no-op locally where wwwroot does not exist.
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapControllers();
app.MapHealthChecks("/healthz");

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();
}

app.Run();
return 0;
