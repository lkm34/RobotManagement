using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using RobotManagement.Auth;
using RobotManagement.DTOs;
using RobotManagement.Services;

namespace RobotManagement.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class AuthController : ControllerBase
{
    public const string InvalidCredentialsTitle = "Invalid email or password.";
    public const string WrongCurrentPasswordMessage = "The current password is incorrect.";
    public const string InvalidNewPasswordMessage = "The new password does not meet the password policy.";

    private readonly IAuthService _authService;

    public AuthController(IAuthService authService)
    {
        _authService = authService;
    }

    // POST: api/auth/login
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSettings.LoginRateLimitPolicy)]
    public async Task<IActionResult> Login(LoginDto dto)
    {
        // Same response for wrong credentials and lockout so neither leaks account state.
        if (!await _authService.LoginAsync(dto.Email, dto.Password))
            return Problem(statusCode: StatusCodes.Status401Unauthorized, title: InvalidCredentialsTitle);

        return NoContent();
    }

    // POST: api/auth/logout
    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout()
    {
        await _authService.LogoutAsync();
        return NoContent();
    }

    // GET: api/auth/me
    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        var user = await _authService.GetCurrentUserAsync(User);

        if (user is null)
            return Unauthorized();

        return Ok(user);
    }

    // POST: api/auth/change-password
    [HttpPost("change-password")]
    [EnableRateLimiting(AuthSettings.LoginRateLimitPolicy)]
    public async Task<IActionResult> ChangePassword(ChangePasswordDto dto)
    {
        var result = await _authService.ChangePasswordAsync(User, dto.CurrentPassword, dto.NewPassword);

        switch (result.Status)
        {
            case ChangePasswordStatus.Succeeded:
                return NoContent();

            case ChangePasswordStatus.UserNotFound:
                return Unauthorized();

            case ChangePasswordStatus.WrongCurrentPassword:
                ModelState.AddModelError("currentPassword", WrongCurrentPasswordMessage);
                return ValidationProblem(statusCode: StatusCodes.Status400BadRequest, modelStateDictionary: ModelState);

            default:
                foreach (var error in result.Errors.DefaultIfEmpty(InvalidNewPasswordMessage))
                    ModelState.AddModelError("newPassword", error);
                return ValidationProblem(statusCode: StatusCodes.Status400BadRequest, modelStateDictionary: ModelState);
        }
    }
}
