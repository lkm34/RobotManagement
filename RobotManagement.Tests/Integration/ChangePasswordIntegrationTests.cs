using System.Net;
using System.Net.Http.Json;
using RobotManagement.Controllers;

namespace RobotManagement.Tests.Integration;

/// <summary>POST /api/auth/change-password. Each test mutates the admin, so each gets its own factory.</summary>
public class ChangePasswordIntegrationTests
{
    private const string NewPassword = "a-brand-new-long-passphrase";

    [Fact]
    public async Task ChangePassword_Returns400WithCurrentPasswordError_WhenCurrentPasswordIsWrong()
    {
        using var factory = new RobotApiFactory();
        var client = await factory.CreateSignedInClientAsync();

        var response = await client.ChangePasswordAsync("not-the-current-password", NewPassword);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadJsonAsync();
        var error = HttpTestHelpers.FindError(problem, "currentPassword");
        Assert.NotNull(error);
        Assert.Equal("currentPassword", error.Value.Key); // camelCase, as the frontend reads it
        Assert.Contains(AuthController.WrongCurrentPasswordMessage, error.Value.Messages);
        Assert.Null(HttpTestHelpers.FindError(problem, "newPassword"));
        // The old password still works.
        Assert.Equal(HttpStatusCode.NoContent, (await factory.CreateApiClient().LoginAsync(factory.AdminEmail, factory.AdminPassword)).StatusCode);
    }

    [Theory]
    [InlineData("short")]
    [InlineData("elevenchars")] // PasswordRequiredLength - 1
    public async Task ChangePassword_Returns400WithNewPasswordError_WhenNewPasswordIsTooShort(string tooShort)
    {
        using var factory = new RobotApiFactory();
        var client = await factory.CreateSignedInClientAsync();

        var response = await client.ChangePasswordAsync(factory.AdminPassword, tooShort);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadJsonAsync();
        var error = HttpTestHelpers.FindError(problem, "newPassword");
        Assert.NotNull(error);
        Assert.Equal("newPassword", error.Value.Key);
        Assert.NotEmpty(error.Value.Messages);
        Assert.Contains(error.Value.Messages, m => m.Contains("12"));
        // Nothing changed.
        Assert.Equal(HttpStatusCode.NoContent, (await factory.CreateApiClient().LoginAsync(factory.AdminEmail, factory.AdminPassword)).StatusCode);
    }

    [Fact]
    public async Task ChangePassword_Succeeds_WhenNewPasswordIsExactlyMinimumLength()
    {
        using var factory = new RobotApiFactory();
        var client = await factory.CreateSignedInClientAsync();

        var response = await client.ChangePasswordAsync(factory.AdminPassword, "twelve-chars");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    [Fact]
    public async Task ChangePassword_Returns400_WhenFieldsAreMissing()
    {
        using var factory = new RobotApiFactory();
        var client = await factory.CreateSignedInClientAsync();

        var response = await client.PostAsJsonAsync("/api/auth/change-password", new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadJsonAsync();
        Assert.NotNull(HttpTestHelpers.FindError(problem, "currentPassword"));
        Assert.NotNull(HttpTestHelpers.FindError(problem, "newPassword"));
    }

    [Fact]
    public async Task ChangePassword_KeepsSessionAndSwapsPasswords_WhenSuccessful()
    {
        using var factory = new RobotApiFactory();
        var client = await factory.CreateSignedInClientAsync();

        var response = await client.ChangePasswordAsync(factory.AdminPassword, NewPassword);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.NotNull(HttpTestHelpers.GetAuthSetCookie(response)); // cookie reissued with the new security stamp
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/robots")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);

        var oldLogin = await factory.CreateApiClient().LoginAsync(factory.AdminEmail, factory.AdminPassword);
        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(oldLogin);

        var newLogin = await factory.CreateApiClient().LoginAsync(factory.AdminEmail, NewPassword);
        Assert.Equal(HttpStatusCode.NoContent, newLogin.StatusCode);
    }

    [Fact]
    public async Task ChangePassword_WrongCurrentPasswordCountsTowardLockout()
    {
        using var factory = new RobotApiFactory();
        var client = await factory.CreateSignedInClientAsync();

        for (var i = 0; i < RobotManagement.Auth.AuthSettings.MaxFailedAccessAttempts; i++)
            Assert.Equal(HttpStatusCode.BadRequest, (await client.ChangePasswordAsync("wrong-current-password", NewPassword)).StatusCode);

        var login = await factory.CreateApiClient().LoginAsync(factory.AdminEmail, factory.AdminPassword);
        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(login);
    }
}
