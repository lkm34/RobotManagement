using Microsoft.Data.Sqlite;

namespace RobotManagement.Data;

/// <summary>
/// Pure helpers for resolving and validating the SQLite connection string at startup.
/// Kept free of host/DI dependencies so they can be unit-tested directly.
/// </summary>
public static class DatabaseSettings
{
    public const string ConnectionStringName = "Robots";
    public const string RequireExistingKey = "Database:RequireExisting";

    /// <summary>
    /// Validates the configured connection string. Throws when it is missing, blank, or has an
    /// empty Data Source, because SQLite would otherwise silently open a temporary database.
    /// </summary>
    public static string ResolveConnectionString(string? configured)
    {
        if (string.IsNullOrWhiteSpace(configured))
        {
            throw new InvalidOperationException(
                $"Connection string 'ConnectionStrings:{ConnectionStringName}' is missing or empty. " +
                "Set it in appsettings.json or via the ConnectionStrings__Robots environment variable, " +
                "e.g. \"Data Source=robots.db\".");
        }

        var dataSource = new SqliteConnectionStringBuilder(configured).DataSource;
        if (string.IsNullOrWhiteSpace(dataSource))
        {
            throw new InvalidOperationException(
                $"Connection string 'ConnectionStrings:{ConnectionStringName}' has no Data Source. " +
                "SQLite would open a temporary database; set e.g. \"Data Source=robots.db\".");
        }

        return configured;
    }

    /// <summary>
    /// Returns the absolute path of the SQLite database file, or null when the connection string
    /// does not point at a plain file (in-memory databases or file: URIs).
    /// Relative paths are resolved against <paramref name="baseDirectory"/>, defaulting to the
    /// current directory, which is how Microsoft.Data.Sqlite resolves them.
    /// </summary>
    public static string? GetDataSourcePath(string connectionString, string? baseDirectory = null)
    {
        var builder = new SqliteConnectionStringBuilder(connectionString);
        var dataSource = builder.DataSource;

        if (builder.Mode == SqliteOpenMode.Memory
            || string.IsNullOrWhiteSpace(dataSource)
            || dataSource.StartsWith(':')
            || dataSource.StartsWith("file:", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        return Path.GetFullPath(dataSource, baseDirectory ?? Directory.GetCurrentDirectory());
    }

    /// <summary>
    /// True when startup must abort: an existing database is required but the file is absent.
    /// Non-file databases (null path) are never treated as missing.
    /// </summary>
    public static bool IsRequiredDatabaseMissing(bool requireExisting, string? dataSourcePath) =>
        requireExisting && dataSourcePath is not null && !File.Exists(dataSourcePath);
}
