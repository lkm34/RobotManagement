using System.Security.Claims;
using RobotManagement.DTOs;
using RobotManagement.Services;

namespace RobotManagement.Tests;

/// <summary>
/// In-memory stand-in for IAuthService so AuthController tests don't need Identity or a database.
/// Configure the canned results, then inspect the recorded calls.
/// </summary>
public class FakeAuthService : IAuthService
{
    public bool LoginResult { get; set; }
    public CurrentUserDto? CurrentUser { get; set; }
    public ChangePasswordResult ChangePasswordResult { get; set; } = ChangePasswordResult.Success;

    public (string Email, string Password)? LastLogin { get; private set; }
    public int LogoutCalls { get; private set; }
    public ClaimsPrincipal? LastPrincipal { get; private set; }
    public (string CurrentPassword, string NewPassword)? LastChangePassword { get; private set; }

    public Task<bool> LoginAsync(string email, string password)
    {
        LastLogin = (email, password);
        return Task.FromResult(LoginResult);
    }

    public Task LogoutAsync()
    {
        LogoutCalls++;
        return Task.CompletedTask;
    }

    public Task<CurrentUserDto?> GetCurrentUserAsync(ClaimsPrincipal principal)
    {
        LastPrincipal = principal;
        return Task.FromResult(CurrentUser);
    }

    public Task<ChangePasswordResult> ChangePasswordAsync(ClaimsPrincipal principal, string currentPassword, string newPassword)
    {
        LastPrincipal = principal;
        LastChangePassword = (currentPassword, newPassword);
        return Task.FromResult(ChangePasswordResult);
    }
}
