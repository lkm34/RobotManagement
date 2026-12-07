namespace RobotManagement.DTOs;

public class CurrentUserDto
{
    public string Email { get; set; } = string.Empty;

    public IReadOnlyList<string> Roles { get; set; } = Array.Empty<string>();
}
