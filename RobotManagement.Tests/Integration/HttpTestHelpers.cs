using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace RobotManagement.Tests.Integration;

internal static class HttpTestHelpers
{
    public static Task<HttpResponseMessage> LoginAsync(this HttpClient client, string email, string password) =>
        client.PostAsJsonAsync("/api/auth/login", new { email, password });

    public static Task<HttpResponseMessage> ChangePasswordAsync(this HttpClient client, string currentPassword, string newPassword) =>
        client.PostAsJsonAsync("/api/auth/change-password", new { currentPassword, newPassword });

    public static async Task<JsonElement> ReadJsonAsync(this HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        using var document = JsonDocument.Parse(text);
        return document.RootElement.Clone();
    }

    /// <summary>The API must answer unauthenticated requests with a bare 401: never a redirect to a login page.</summary>
    public static void AssertUnauthorizedWithoutRedirect(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Null(response.Headers.Location);
    }

    /// <summary>Returns the Set-Cookie header for the auth cookie, or null when none was sent.</summary>
    public static string? GetAuthSetCookie(HttpResponseMessage response) =>
        response.Headers.TryGetValues("Set-Cookie", out var values)
            ? values.FirstOrDefault(v => v.StartsWith(RobotManagement.Auth.AuthSettings.CookieName + "=", StringComparison.Ordinal))
            : null;

    /// <summary>Cookie attributes (after the name=value pair), lower-cased and trimmed.</summary>
    public static IReadOnlyList<string> CookieAttributes(string setCookie) =>
        setCookie.Split(';').Skip(1).Select(a => a.Trim().ToLowerInvariant()).ToList();

    /// <summary>Finds a key in a ValidationProblemDetails "errors" object, ignoring case, and returns its messages.</summary>
    public static (string Key, string[] Messages)? FindError(JsonElement problem, string key)
    {
        if (!problem.TryGetProperty("errors", out var errors))
            return null;

        foreach (var property in errors.EnumerateObject())
        {
            if (string.Equals(property.Name, key, StringComparison.OrdinalIgnoreCase))
                return (property.Name, property.Value.EnumerateArray().Select(e => e.GetString() ?? "").ToArray());
        }

        return null;
    }
}
