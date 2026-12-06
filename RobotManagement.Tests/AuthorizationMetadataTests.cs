using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using RobotManagement.Auth;
using RobotManagement.Controllers;

namespace RobotManagement.Tests;

/// <summary>
/// Guards the authorization and rate-limiting attributes, which unit tests of action results cannot see.
/// </summary>
public class AuthorizationMetadataTests
{
    private static MethodInfo Action<TController>(string name) =>
        typeof(TController).GetMethod(name, BindingFlags.Public | BindingFlags.Instance)
        ?? throw new InvalidOperationException($"{typeof(TController).Name}.{name} not found");

    private static IEnumerable<MethodInfo> Actions<TController>() =>
        typeof(TController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly);

    [Fact]
    public void RobotsController_RequiresAuthorization()
    {
        Assert.NotNull(typeof(RobotsController).GetCustomAttribute<AuthorizeAttribute>());
    }

    [Fact]
    public void RobotsController_HasNoAnonymousActions()
    {
        Assert.Null(typeof(RobotsController).GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.All(Actions<RobotsController>(), action =>
            Assert.Null(action.GetCustomAttribute<AllowAnonymousAttribute>()));
    }

    [Fact]
    public void AuthController_RequiresAuthorizationByDefault()
    {
        Assert.NotNull(typeof(AuthController).GetCustomAttribute<AuthorizeAttribute>());
        Assert.Null(typeof(AuthController).GetCustomAttribute<AllowAnonymousAttribute>());
    }

    [Theory]
    [InlineData(nameof(AuthController.Login))]
    [InlineData(nameof(AuthController.Logout))]
    public void AuthController_LoginAndLogout_AllowAnonymous(string actionName)
    {
        Assert.NotNull(Action<AuthController>(actionName).GetCustomAttribute<AllowAnonymousAttribute>());
    }

    [Theory]
    [InlineData(nameof(AuthController.Me))]
    [InlineData(nameof(AuthController.ChangePassword))]
    public void AuthController_MeAndChangePassword_RequireSignIn(string actionName)
    {
        Assert.Null(Action<AuthController>(actionName).GetCustomAttribute<AllowAnonymousAttribute>());
    }

    [Theory]
    [InlineData(nameof(AuthController.Login))]
    [InlineData(nameof(AuthController.ChangePassword))]
    public void AuthController_PasswordEndpoints_UseLoginRateLimit(string actionName)
    {
        var attribute = Action<AuthController>(actionName).GetCustomAttribute<EnableRateLimitingAttribute>();

        Assert.NotNull(attribute);
        Assert.Equal("login", attribute.PolicyName);
        Assert.Equal(AuthSettings.LoginRateLimitPolicy, attribute.PolicyName);
    }

    [Theory]
    [InlineData(nameof(AuthController.Login), "login")]
    [InlineData(nameof(AuthController.Logout), "logout")]
    [InlineData(nameof(AuthController.ChangePassword), "change-password")]
    public void AuthController_PostRoutes_MatchContract(string actionName, string template)
    {
        var post = Action<AuthController>(actionName).GetCustomAttribute<HttpPostAttribute>();

        Assert.NotNull(post);
        Assert.Equal(template, post.Template);
    }

    [Fact]
    public void AuthController_MeRoute_MatchesContract()
    {
        var get = Action<AuthController>(nameof(AuthController.Me)).GetCustomAttribute<HttpGetAttribute>();

        Assert.NotNull(get);
        Assert.Equal("me", get.Template);
        Assert.Equal("api/[controller]", typeof(AuthController).GetCustomAttribute<RouteAttribute>()?.Template);
    }
}
