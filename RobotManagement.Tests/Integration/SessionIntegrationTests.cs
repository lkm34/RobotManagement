using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using RobotManagement.Auth;

namespace RobotManagement.Tests.Integration;

/// <summary>Signed-in behaviour: robots CRUD through the cookie, /me and logout.</summary>
public class SessionIntegrationTests : IClassFixture<RobotApiFactory>
{
    private readonly RobotApiFactory _factory;

    public SessionIntegrationTests(RobotApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task GetRobots_Returns200_WhenSignedIn()
    {
        var client = await _factory.CreateSignedInClientAsync();

        var response = await client.GetAsync("/api/robots");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(JsonValueKind.Array, (await response.ReadJsonAsync()).ValueKind);
    }

    [Fact]
    public async Task Me_ReturnsBootstrapEmailAndAdminRole_WhenSignedIn()
    {
        var client = await _factory.CreateSignedInClientAsync();

        var response = await client.GetAsync("/api/auth/me");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var me = await response.ReadJsonAsync();
        Assert.Equal(_factory.AdminEmail, me.GetProperty("email").GetString());
        var roles = me.GetProperty("roles").EnumerateArray().Select(r => r.GetString()).ToList();
        Assert.Equal(new[] { AuthSettings.AdminRole }, roles);
        // Nothing sensitive beyond the contract.
        Assert.Equal(new[] { "email", "roles" }, me.EnumerateObject().Select(p => p.Name).OrderBy(n => n));
    }

    [Fact]
    public async Task Logout_EndsSession_WhenSignedIn()
    {
        var client = await _factory.CreateSignedInClientAsync();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/robots")).StatusCode);

        var logout = await client.PostAsync("/api/auth/logout", content: null);

        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        // The cookie is expired in the response, so the cookie container drops it.
        var cleared = HttpTestHelpers.GetAuthSetCookie(logout);
        Assert.NotNull(cleared);
        Assert.Contains(HttpTestHelpers.CookieAttributes(cleared), a => a.StartsWith("expires=", StringComparison.Ordinal));
        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(await client.GetAsync("/api/robots"));
        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(await client.GetAsync("/api/auth/me"));
    }

    [Fact]
    public async Task Logout_DoesNotAffectOtherSessions()
    {
        var first = await _factory.CreateSignedInClientAsync();
        var second = await _factory.CreateSignedInClientAsync();

        await first.PostAsync("/api/auth/logout", content: null);

        Assert.Equal(HttpStatusCode.OK, (await second.GetAsync("/api/robots")).StatusCode);
    }

    [Fact]
    public async Task RobotsCrudAndStatus_Work_WhenSignedIn()
    {
        var client = await _factory.CreateSignedInClientAsync();

        // Create
        var create = await client.PostAsJsonAsync("/api/robots",
            new { name = "Integration Bot", model = "IB-1", modelType = "B", operatingTemperature = 42.5m });
        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        Assert.NotNull(create.Headers.Location);
        var created = await create.ReadJsonAsync();
        var id = created.GetProperty("id").GetInt32();
        Assert.Equal("Integration Bot", created.GetProperty("name").GetString());
        Assert.Equal("B", created.GetProperty("modelType").GetString());
        Assert.False(created.GetProperty("isOnline").GetBoolean());

        // Read back
        var read = await client.GetAsync($"/api/robots/{id}");
        Assert.Equal(HttpStatusCode.OK, read.StatusCode);
        var robot = await read.ReadJsonAsync();
        Assert.Equal("IB-1", robot.GetProperty("model").GetString());
        Assert.Equal(42.5m, robot.GetProperty("operatingTemperature").GetDecimal());

        // Update
        var update = await client.PutAsJsonAsync($"/api/robots/{id}",
            new { name = "Integration Bot 2", model = "IB-2", modelType = "C", operatingTemperature = -10 });
        Assert.Equal(HttpStatusCode.NoContent, update.StatusCode);

        // Status
        var status = await client.PatchAsJsonAsync($"/api/robots/{id}/status", new { isOnline = true });
        Assert.Equal(HttpStatusCode.NoContent, status.StatusCode);

        var afterUpdate = await (await client.GetAsync($"/api/robots/{id}")).ReadJsonAsync();
        Assert.Equal("Integration Bot 2", afterUpdate.GetProperty("name").GetString());
        Assert.Equal("C", afterUpdate.GetProperty("modelType").GetString());
        Assert.Equal(-10m, afterUpdate.GetProperty("operatingTemperature").GetDecimal());
        Assert.True(afterUpdate.GetProperty("isOnline").GetBoolean());

        var online = await (await client.GetAsync("/api/robots/online")).ReadJsonAsync();
        Assert.Contains(online.EnumerateArray(), r => r.GetProperty("id").GetInt32() == id);

        // Delete
        var delete = await client.DeleteAsync($"/api/robots/{id}");
        Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/robots/{id}")).StatusCode);
    }

    [Fact]
    public async Task Robots_ValidationAndNotFound_StillApply_WhenSignedIn()
    {
        var client = await _factory.CreateSignedInClientAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/robots/999999")).StatusCode);
        var invalid = await client.PostAsJsonAsync("/api/robots", new { name = "X", model = "M", operatingTemperature = 20 });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        var integerEnum = await client.PostAsJsonAsync("/api/robots",
            new { name = "Valid", model = "M", modelType = 1, operatingTemperature = 20 });
        Assert.Equal(HttpStatusCode.BadRequest, integerEnum.StatusCode);
    }

    [Fact]
    public async Task CreatedRobot_IsReadableBySeparateSession_AndAnonymousStillGets401()
    {
        var writer = await _factory.CreateSignedInClientAsync();
        var create = await writer.PostAsJsonAsync("/api/robots",
            new { name = "Shared Bot", model = "SB", operatingTemperature = 0 });
        var id = (await create.ReadJsonAsync()).GetProperty("id").GetInt32();

        var reader = await _factory.CreateSignedInClientAsync();
        var read = await reader.GetAsync($"/api/robots/{id}");

        Assert.Equal(HttpStatusCode.OK, read.StatusCode);
        var robot = await read.ReadJsonAsync();
        Assert.Equal("Shared Bot", robot.GetProperty("name").GetString());
        Assert.Equal("A", robot.GetProperty("modelType").GetString());
        HttpTestHelpers.AssertUnauthorizedWithoutRedirect(await _factory.CreateApiClient().GetAsync($"/api/robots/{id}"));
    }
}
