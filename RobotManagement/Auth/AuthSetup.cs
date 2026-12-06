using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using RobotManagement.Data;
using RobotManagement.Services;

namespace RobotManagement.Auth;

/// <summary>
/// Registers cookie-based ASP.NET Core Identity, the authorization fallback policy, the login
/// rate limiter and Data Protection. Kept in one extension so tests can build the same container.
/// </summary>
public static class AuthSetup
{
    public static IServiceCollection AddRobotManagementAuth(this IServiceCollection services, IConfiguration configuration)
    {
        var securePolicy = AuthSettings.ResolveSecurePolicy(
            configuration.GetValue<bool>(AuthSettings.RequireSecureCookieKey));
        var permitLimit = AuthSettings.ResolveLoginPermitLimit(
            configuration.GetValue<int?>(AuthSettings.LoginPermitLimitKey));
        var window = AuthSettings.ResolveLoginWindow(
            configuration.GetValue<int?>(AuthSettings.LoginWindowSecondsKey));
        var keysPath = AuthSettings.ResolveDataProtectionKeysPath(
            configuration[AuthSettings.DataProtectionKeysPathKey]);

        // Identity without its UI or MapIdentityApi endpoints: no self-registration.
        services.AddIdentityCore<IdentityUser>(ConfigureIdentity)
            .AddRoles<IdentityRole>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddSignInManager();

        services.AddAuthentication(IdentityConstants.ApplicationScheme)
            .AddIdentityCookies();

        services.ConfigureApplicationCookie(options => ConfigureCookie(options, securePolicy));

        // Every endpoint requires a signed-in user unless it opts out with [AllowAnonymous].
        services.AddAuthorizationBuilder()
            .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(AuthSettings.LoginRateLimitPolicy, httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = permitLimit,
                        Window = window,
                        QueueLimit = 0,
                        AutoReplenishment = true
                    }));
        });

        var dataProtection = services.AddDataProtection()
            .SetApplicationName(AuthSettings.DataProtectionApplicationName);
        if (keysPath is not null)
        {
            // Persist keys (e.g. on the Docker volume) so sign-in cookies survive restarts.
            dataProtection.PersistKeysToFileSystem(Directory.CreateDirectory(keysPath));
        }

        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<AdminBootstrapper>();

        return services;
    }

    public static void ConfigureIdentity(IdentityOptions options)
    {
        // Length over character classes.
        options.Password.RequiredLength = AuthSettings.PasswordRequiredLength;
        options.Password.RequireDigit = false;
        options.Password.RequireLowercase = false;
        options.Password.RequireUppercase = false;
        options.Password.RequireNonAlphanumeric = false;

        options.Lockout.MaxFailedAccessAttempts = AuthSettings.MaxFailedAccessAttempts;
        options.Lockout.DefaultLockoutTimeSpan = AuthSettings.LockoutDuration;
        options.Lockout.AllowedForNewUsers = true;

        // The email address doubles as the user name.
        options.User.RequireUniqueEmail = true;
    }

    public static void ConfigureCookie(CookieAuthenticationOptions options, CookieSecurePolicy securePolicy)
    {
        options.Cookie.Name = AuthSettings.CookieName;
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Strict;
        options.Cookie.SecurePolicy = securePolicy;
        options.ExpireTimeSpan = AuthSettings.CookieLifetime;
        options.SlidingExpiration = true;

        // This is an API: answer with status codes instead of redirecting to a login page.
        options.Events.OnRedirectToLogin = context =>
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        options.Events.OnRedirectToAccessDenied = context =>
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
    }
}
