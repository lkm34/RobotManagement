using System.Security.Claims;
using RobotManagement.DTOs;

namespace RobotManagement.Services;

public enum ChangePasswordStatus
{
    Succeeded,
    // The signed-in principal no longer maps to a user (e.g. the user was deleted).
    UserNotFound,
    WrongCurrentPassword,
    InvalidNewPassword
}

/// <param name="Errors">Identity's error descriptions when <see cref="Status"/> is InvalidNewPassword; otherwise empty.</param>
public sealed record ChangePasswordResult(ChangePasswordStatus Status, IReadOnlyList<string> Errors)
{
    public static ChangePasswordResult Success { get; } = new(ChangePasswordStatus.Succeeded, Array.Empty<string>());

    public static ChangePasswordResult From(ChangePasswordStatus status) => new(status, Array.Empty<string>());
}

/// <summary>
/// Thin wrapper over Identity's SignInManager/UserManager so AuthController can be unit-tested with a fake.
/// </summary>
public interface IAuthService
{
    // Signs in with a non-persistent cookie. False for wrong credentials, lockout or a disallowed sign-in;
    // callers must not tell these apart in their response.
    Task<bool> LoginAsync(string email, string password);

    Task LogoutAsync();

    // Null when the principal is not signed in or no longer maps to a user.
    Task<CurrentUserDto?> GetCurrentUserAsync(ClaimsPrincipal principal);

    // On success the sign-in cookie is refreshed so the session stays valid after the security stamp changes.
    Task<ChangePasswordResult> ChangePasswordAsync(ClaimsPrincipal principal, string currentPassword, string newPassword);
}
