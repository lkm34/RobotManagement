using Microsoft.AspNetCore.Http;

namespace RobotManagement.Auth;

/// <summary>
/// Configuration keys, constants and pure validation helpers for authentication.
/// Kept free of host/DI dependencies so they can be unit-tested directly.
/// </summary>
public static class AuthSettings
{
    public const string CookieName = "rm_auth";
    public const string AdminRole = "Admin";
    public const string LoginRateLimitPolicy = "login";
    public const string DataProtectionApplicationName = "RobotManagement";

    public const string RequireSecureCookieKey = "Auth:RequireSecureCookie";
    public const string LoginPermitLimitKey = "Auth:LoginRateLimit:PermitLimit";
    public const string LoginWindowSecondsKey = "Auth:LoginRateLimit:WindowSeconds";
    public const string BootstrapAdminEmailKey = "Auth:BootstrapAdmin:Email";
    public const string BootstrapAdminPasswordKey = "Auth:BootstrapAdmin:Password";
    public const string DataProtectionKeysPathKey = "DataProtection:KeysPath";

    public const int DefaultLoginPermitLimit = 5;
    public const int DefaultLoginWindowSeconds = 60;

    public static readonly TimeSpan CookieLifetime = TimeSpan.FromHours(8);
    public const int PasswordRequiredLength = 12;
    public const int MaxFailedAccessAttempts = 5;
    public static readonly TimeSpan LockoutDuration = TimeSpan.FromMinutes(15);

    /// <summary>
    /// Maps Auth:RequireSecureCookie to the cookie policy. False (the default, for plain-HTTP local
    /// and Docker use) sends the cookie with the Secure flag only on HTTPS requests.
    /// </summary>
    public static CookieSecurePolicy ResolveSecurePolicy(bool requireSecureCookie) =>
        requireSecureCookie ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest;

    /// <summary>Returns the login rate-limit permit count, defaulting when unset. Throws when not positive.</summary>
    public static int ResolveLoginPermitLimit(int? configured)
    {
        if (configured is null)
            return DefaultLoginPermitLimit;

        if (configured < 1)
        {
            throw new InvalidOperationException(
                $"'{LoginPermitLimitKey}' must be at least 1 (was {configured}).");
        }

        return configured.Value;
    }

    /// <summary>Returns the login rate-limit window, defaulting when unset. Throws when not positive.</summary>
    public static TimeSpan ResolveLoginWindow(int? configuredSeconds)
    {
        if (configuredSeconds is null)
            return TimeSpan.FromSeconds(DefaultLoginWindowSeconds);

        if (configuredSeconds < 1)
        {
            throw new InvalidOperationException(
                $"'{LoginWindowSecondsKey}' must be at least 1 second (was {configuredSeconds}).");
        }

        return TimeSpan.FromSeconds(configuredSeconds.Value);
    }

    /// <summary>Returns the Data Protection key directory, or null when unset/blank (use the default location).</summary>
    public static string? ResolveDataProtectionKeysPath(string? configured) =>
        string.IsNullOrWhiteSpace(configured) ? null : configured.Trim();
}
