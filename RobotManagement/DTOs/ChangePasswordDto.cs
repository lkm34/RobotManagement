using System.ComponentModel.DataAnnotations;

namespace RobotManagement.DTOs;

public class ChangePasswordDto
{
    [Required]
    public string CurrentPassword { get; set; } = string.Empty;

    // The password policy (minimum length etc.) is enforced by Identity, not here.
    [Required]
    public string NewPassword { get; set; } = string.Empty;
}
