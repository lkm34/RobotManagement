using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using RobotManagement.Controllers;
using RobotManagement.DTOs;
using RobotManagement.Services;

namespace RobotManagement.Tests;

public class AuthControllerTests
{
    private static readonly ClaimsPrincipal SignedInUser = new(new ClaimsIdentity(
        new[] { new Claim(ClaimTypes.NameIdentifier, "user-1"), new Claim(ClaimTypes.Name, "admin@example.com") },
        authenticationType: "Test"));

    private static (AuthController controller, FakeAuthService service) CreateController(ClaimsPrincipal? user = null)
    {
        var service = new FakeAuthService();
        var controller = new AuthController(service)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = user ?? SignedInUser }
            }
        };
        return (controller, service);
    }

    private static List<ValidationResult> Validate(object dto)
    {
        var results = new List<ValidationResult>();
        Validator.TryValidateObject(dto, new ValidationContext(dto), results, validateAllProperties: true);
        return results;
    }

    // ---------- Login ----------

    [Fact]
    public async Task Login_ValidCredentials_ReturnsNoContent_AndPassesCredentialsThrough()
    {
        var (controller, service) = CreateController();
        service.LoginResult = true;

        var result = await controller.Login(new LoginDto { Email = "admin@example.com", Password = "correct horse battery" });

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(("admin@example.com", "correct horse battery"), service.LastLogin);
    }

    [Fact]
    public async Task Login_InvalidCredentialsOrLockout_Returns401ProblemDetails_WithGenericTitle()
    {
        var (controller, service) = CreateController();
        service.LoginResult = false;

        var result = await controller.Login(new LoginDto { Email = "admin@example.com", Password = "wrong" });

        var objectResult = Assert.IsType<ObjectResult>(result);
        Assert.Equal(StatusCodes.Status401Unauthorized, objectResult.StatusCode);
        var problem = Assert.IsType<ProblemDetails>(objectResult.Value);
        Assert.Equal("Invalid email or password.", problem.Title);
        Assert.Equal(StatusCodes.Status401Unauthorized, problem.Status);
    }

    [Theory]
    [InlineData("", "password", "Email")]
    [InlineData("not-an-email", "password", "Email")]
    [InlineData("admin@example.com", "", "Password")]
    public void LoginDto_Invalid_HasErrorForMember(string email, string password, string member)
    {
        var results = Validate(new LoginDto { Email = email, Password = password });

        Assert.Contains(results, r => r.MemberNames.Contains(member));
    }

    [Fact]
    public void LoginDto_Valid_HasNoErrors()
    {
        Assert.Empty(Validate(new LoginDto { Email = "admin@example.com", Password = "x" }));
    }

    // ---------- Logout ----------

    [Fact]
    public async Task Logout_ReturnsNoContent_AndSignsOut()
    {
        var (controller, service) = CreateController(new ClaimsPrincipal(new ClaimsIdentity()));

        var result = await controller.Logout();

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(1, service.LogoutCalls);
    }

    // ---------- Me ----------

    [Fact]
    public async Task Me_SignedIn_ReturnsOkWithEmailAndRoles()
    {
        var (controller, service) = CreateController();
        service.CurrentUser = new CurrentUserDto { Email = "admin@example.com", Roles = new[] { "Admin" } };

        var result = await controller.Me();

        var ok = Assert.IsType<OkObjectResult>(result);
        var dto = Assert.IsType<CurrentUserDto>(ok.Value);
        Assert.Equal("admin@example.com", dto.Email);
        Assert.Equal(new[] { "Admin" }, dto.Roles);
        Assert.Same(SignedInUser, service.LastPrincipal);
    }

    [Fact]
    public async Task Me_UserNotFound_ReturnsUnauthorized()
    {
        var (controller, service) = CreateController();
        service.CurrentUser = null;

        var result = await controller.Me();

        Assert.IsType<UnauthorizedResult>(result);
    }

    // ---------- ChangePassword ----------

    [Fact]
    public async Task ChangePassword_Success_ReturnsNoContent_AndPassesPasswordsThrough()
    {
        var (controller, service) = CreateController();
        service.ChangePasswordResult = ChangePasswordResult.Success;

        var result = await controller.ChangePassword(new ChangePasswordDto { CurrentPassword = "old", NewPassword = "a-new-long-password" });

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(("old", "a-new-long-password"), service.LastChangePassword);
        Assert.Same(SignedInUser, service.LastPrincipal);
    }

    [Fact]
    public async Task ChangePassword_WrongCurrentPassword_Returns400_WithErrorUnderCurrentPassword()
    {
        var (controller, service) = CreateController();
        service.ChangePasswordResult = ChangePasswordResult.From(ChangePasswordStatus.WrongCurrentPassword);

        var result = await controller.ChangePassword(new ChangePasswordDto { CurrentPassword = "bad", NewPassword = "a-new-long-password" });

        var problem = AssertValidationProblem(result);
        Assert.Equal(new[] { "currentPassword" }, problem.Errors.Keys);
        Assert.Equal(new[] { AuthController.WrongCurrentPasswordMessage }, problem.Errors["currentPassword"]);
    }

    [Fact]
    public async Task ChangePassword_PolicyFailure_Returns400_WithIdentityErrorsUnderNewPassword()
    {
        var (controller, service) = CreateController();
        service.ChangePasswordResult = new ChangePasswordResult(
            ChangePasswordStatus.InvalidNewPassword,
            new[] { "Passwords must be at least 12 characters.", "Another rule." });

        var result = await controller.ChangePassword(new ChangePasswordDto { CurrentPassword = "old", NewPassword = "short" });

        var problem = AssertValidationProblem(result);
        Assert.Equal(new[] { "newPassword" }, problem.Errors.Keys);
        Assert.Equal(new[] { "Passwords must be at least 12 characters.", "Another rule." }, problem.Errors["newPassword"]);
    }

    [Fact]
    public async Task ChangePassword_PolicyFailureWithoutDescriptions_StillReportsNewPasswordError()
    {
        var (controller, service) = CreateController();
        service.ChangePasswordResult = ChangePasswordResult.From(ChangePasswordStatus.InvalidNewPassword);

        var result = await controller.ChangePassword(new ChangePasswordDto { CurrentPassword = "old", NewPassword = "short" });

        var problem = AssertValidationProblem(result);
        Assert.Equal(new[] { AuthController.InvalidNewPasswordMessage }, problem.Errors["newPassword"]);
    }

    [Fact]
    public async Task ChangePassword_UserNotFound_ReturnsUnauthorized()
    {
        var (controller, service) = CreateController();
        service.ChangePasswordResult = ChangePasswordResult.From(ChangePasswordStatus.UserNotFound);

        var result = await controller.ChangePassword(new ChangePasswordDto { CurrentPassword = "old", NewPassword = "a-new-long-password" });

        Assert.IsType<UnauthorizedResult>(result);
    }

    [Theory]
    [InlineData("", "new-password-123", "CurrentPassword")]
    [InlineData("old", "", "NewPassword")]
    public void ChangePasswordDto_MissingField_HasErrorForMember(string current, string next, string member)
    {
        var results = Validate(new ChangePasswordDto { CurrentPassword = current, NewPassword = next });

        Assert.Contains(results, r => r.MemberNames.Contains(member));
    }

    private static ValidationProblemDetails AssertValidationProblem(IActionResult result)
    {
        var objectResult = Assert.IsAssignableFrom<ObjectResult>(result);
        var problem = Assert.IsType<ValidationProblemDetails>(objectResult.Value);
        Assert.Equal(StatusCodes.Status400BadRequest, objectResult.StatusCode ?? problem.Status);
        return problem;
    }
}
