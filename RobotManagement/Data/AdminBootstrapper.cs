using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using RobotManagement.Auth;

namespace RobotManagement.Data;

/// <summary>
/// Creates the first (and only) user from Auth:BootstrapAdmin:Email/Password when the database has no users.
/// There is no self-registration, so this is how a fresh database gets an account. Never logs the password.
/// Identity failures (e.g. a password that fails the policy) are logged as errors and do not stop startup.
/// </summary>
public class AdminBootstrapper
{
    private readonly UserManager<IdentityUser> _userManager;
    private readonly RoleManager<IdentityRole> _roleManager;
    private readonly ILogger<AdminBootstrapper> _logger;

    public AdminBootstrapper(
        UserManager<IdentityUser> userManager,
        RoleManager<IdentityRole> roleManager,
        ILogger<AdminBootstrapper> logger)
    {
        _userManager = userManager;
        _roleManager = roleManager;
        _logger = logger;
    }

    public Task RunAsync(IConfiguration configuration) =>
        RunAsync(configuration[AuthSettings.BootstrapAdminEmailKey], configuration[AuthSettings.BootstrapAdminPasswordKey]);

    public async Task RunAsync(string? email, string? password)
    {
        var emailSet = !string.IsNullOrWhiteSpace(email);
        var passwordSet = !string.IsNullOrEmpty(password);

        if (await _userManager.Users.AnyAsync())
        {
            if (emailSet || passwordSet)
            {
                _logger.LogWarning(
                    "Users already exist, so {EmailKey}/{PasswordKey} are ignored. Remove them from your configuration " +
                    "(user-secrets, environment variables or .env)",
                    AuthSettings.BootstrapAdminEmailKey, AuthSettings.BootstrapAdminPasswordKey);
            }
            return;
        }

        if (!emailSet || !passwordSet)
        {
            _logger.LogWarning(
                "No users exist and {EmailKey}/{PasswordKey} are not both set, so nobody can sign in. Set them " +
                "(e.g. `dotnet user-secrets set Auth:BootstrapAdmin:Password ...` locally, or the " +
                "Auth__BootstrapAdmin__Email/Auth__BootstrapAdmin__Password environment variables) and restart",
                AuthSettings.BootstrapAdminEmailKey, AuthSettings.BootstrapAdminPasswordKey);
            return;
        }

        var normalizedEmail = email!.Trim();
        var user = new IdentityUser
        {
            UserName = normalizedEmail,
            Email = normalizedEmail,
            EmailConfirmed = true
        };

        var created = await _userManager.CreateAsync(user, password!);
        if (!created.Succeeded)
        {
            _logger.LogError(
                "Could not create the bootstrap admin {Email}: {Errors}. Fix {EmailKey}/{PasswordKey} and restart",
                normalizedEmail, Describe(created), AuthSettings.BootstrapAdminEmailKey, AuthSettings.BootstrapAdminPasswordKey);
            return;
        }

        if (!await _roleManager.RoleExistsAsync(AuthSettings.AdminRole))
        {
            var roleCreated = await _roleManager.CreateAsync(new IdentityRole(AuthSettings.AdminRole));
            if (!roleCreated.Succeeded)
            {
                _logger.LogError("Created the bootstrap admin {Email} but could not create role {Role}: {Errors}",
                    normalizedEmail, AuthSettings.AdminRole, Describe(roleCreated));
                return;
            }
        }

        var addedToRole = await _userManager.AddToRoleAsync(user, AuthSettings.AdminRole);
        if (!addedToRole.Succeeded)
        {
            _logger.LogError("Created the bootstrap admin {Email} but could not add it to role {Role}: {Errors}",
                normalizedEmail, AuthSettings.AdminRole, Describe(addedToRole));
            return;
        }

        _logger.LogInformation(
            "Created bootstrap admin {Email} in role {Role}. Remove {PasswordKey} from your configuration now",
            normalizedEmail, AuthSettings.AdminRole, AuthSettings.BootstrapAdminPasswordKey);
    }

    private static string Describe(IdentityResult result) =>
        string.Join(" ", result.Errors.Select(e => e.Description));
}
