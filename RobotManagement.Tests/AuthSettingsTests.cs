using Microsoft.AspNetCore.Http;
using RobotManagement.Auth;

namespace RobotManagement.Tests;

public class AuthSettingsTests
{
    [Fact]
    public void ResolveSecurePolicy_False_IsSameAsRequest()
    {
        Assert.Equal(CookieSecurePolicy.SameAsRequest, AuthSettings.ResolveSecurePolicy(false));
    }

    [Fact]
    public void ResolveSecurePolicy_True_IsAlways()
    {
        Assert.Equal(CookieSecurePolicy.Always, AuthSettings.ResolveSecurePolicy(true));
    }

    [Fact]
    public void ResolveLoginPermitLimit_Unset_DefaultsToFive()
    {
        Assert.Equal(5, AuthSettings.ResolveLoginPermitLimit(null));
    }

    [Fact]
    public void ResolveLoginPermitLimit_Configured_ReturnsValue()
    {
        Assert.Equal(1000, AuthSettings.ResolveLoginPermitLimit(1000));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void ResolveLoginPermitLimit_NotPositive_Throws(int configured)
    {
        var ex = Assert.Throws<InvalidOperationException>(() => AuthSettings.ResolveLoginPermitLimit(configured));
        Assert.Contains(AuthSettings.LoginPermitLimitKey, ex.Message);
    }

    [Fact]
    public void ResolveLoginWindow_Unset_DefaultsToOneMinute()
    {
        Assert.Equal(TimeSpan.FromMinutes(1), AuthSettings.ResolveLoginWindow(null));
    }

    [Fact]
    public void ResolveLoginWindow_Configured_ReturnsSeconds()
    {
        Assert.Equal(TimeSpan.FromSeconds(30), AuthSettings.ResolveLoginWindow(30));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    public void ResolveLoginWindow_NotPositive_Throws(int configured)
    {
        var ex = Assert.Throws<InvalidOperationException>(() => AuthSettings.ResolveLoginWindow(configured));
        Assert.Contains(AuthSettings.LoginWindowSecondsKey, ex.Message);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void ResolveDataProtectionKeysPath_Blank_ReturnsNull(string? configured)
    {
        Assert.Null(AuthSettings.ResolveDataProtectionKeysPath(configured));
    }

    [Fact]
    public void ResolveDataProtectionKeysPath_Set_ReturnsTrimmedPath()
    {
        Assert.Equal("/data/dp-keys", AuthSettings.ResolveDataProtectionKeysPath(" /data/dp-keys "));
    }

    [Fact]
    public void Constants_MatchContract()
    {
        Assert.Equal("rm_auth", AuthSettings.CookieName);
        Assert.Equal("login", AuthSettings.LoginRateLimitPolicy);
        Assert.Equal("Admin", AuthSettings.AdminRole);
    }
}
