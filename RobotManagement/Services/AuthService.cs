using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using RobotManagement.DTOs;

namespace RobotManagement.Services;

public class AuthService : IAuthService
{
    private readonly SignInManager<IdentityUser> _signInManager;
    private readonly UserManager<IdentityUser> _userManager;
    private readonly ILogger<AuthService> _logger;

    public AuthService(
        SignInManager<IdentityUser> signInManager,
        UserManager<IdentityUser> userManager,
        ILogger<AuthService> logger)
    {
        _signInManager = signInManager;
        _userManager = userManager;
        _logger = logger;
    }

    public async Task<bool> LoginAsync(string email, string password)
    {
        // The email is the user name (see AdminBootstrapper). lockoutOnFailure counts failed attempts.
        var result = await _signInManager.PasswordSignInAsync(email, password, isPersistent: false, lockoutOnFailure: true);

        if (result.Succeeded)
        {
            _logger.LogInformation("User signed in");
            return true;
        }

        if (result.IsLockedOut)
            _logger.LogWarning("Sign-in rejected because the account is locked out");
        else
            _logger.LogWarning("Sign-in failed");

        return false;
    }

    public async Task LogoutAsync()
    {
        await _signInManager.SignOutAsync();
        _logger.LogInformation("User signed out");
    }

    public async Task<CurrentUserDto?> GetCurrentUserAsync(ClaimsPrincipal principal)
    {
        var user = await _userManager.GetUserAsync(principal);
        if (user is null)
            return null;

        var roles = await _userManager.GetRolesAsync(user);
        return new CurrentUserDto
        {
            Email = user.Email ?? user.UserName ?? string.Empty,
            Roles = roles.OrderBy(r => r, StringComparer.Ordinal).ToList()
        };
    }

    public async Task<ChangePasswordResult> ChangePasswordAsync(ClaimsPrincipal principal, string currentPassword, string newPassword)
    {
        var user = await _userManager.GetUserAsync(principal);
        if (user is null)
            return ChangePasswordResult.From(ChangePasswordStatus.UserNotFound);

        // Checked through SignInManager so wrong guesses count towards lockout, like the login endpoint.
        var check = await _signInManager.CheckPasswordSignInAsync(user, currentPassword, lockoutOnFailure: true);
        if (!check.Succeeded)
        {
            _logger.LogWarning("Password change rejected for user {UserId}: current password check failed (locked out: {LockedOut})",
                user.Id, check.IsLockedOut);
            return ChangePasswordResult.From(ChangePasswordStatus.WrongCurrentPassword);
        }

        var result = await _userManager.ChangePasswordAsync(user, currentPassword, newPassword);
        if (!result.Succeeded)
        {
            // PasswordMismatch only happens if the password changed between the two calls.
            if (result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.PasswordMismatch)))
                return ChangePasswordResult.From(ChangePasswordStatus.WrongCurrentPassword);

            _logger.LogInformation("Password change rejected for user {UserId}: new password does not meet the policy", user.Id);
            return new ChangePasswordResult(
                ChangePasswordStatus.InvalidNewPassword,
                result.Errors.Select(e => e.Description).ToList());
        }

        // ChangePasswordAsync rotates the security stamp; reissue the cookie so this session stays valid.
        await _signInManager.RefreshSignInAsync(user);
        _logger.LogInformation("Password changed for user {UserId}", user.Id);
        return ChangePasswordResult.Success;
    }
}
