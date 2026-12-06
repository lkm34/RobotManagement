using System.ComponentModel.DataAnnotations;

namespace RobotManagement.DTOs;

public class UpdateRobotStatusDto
{
    // Nullable + [Required] so a missing field is a 400 instead of a silent false.
    [Required]
    public bool? IsOnline { get; set; }
}
