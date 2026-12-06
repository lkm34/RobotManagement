using System.ComponentModel.DataAnnotations;
using RobotManagement.Models;

namespace RobotManagement.DTOs;

// Full replacement of a robot's editable fields. IsOnline is deliberately absent: online state
// changes only through PATCH /api/robots/{id}/status. Unknown JSON properties (e.g. a stale
// client still sending "isOnline") are ignored by System.Text.Json's default settings.
public class UpdateRobotDto
{
    [Required]
    [StringLength(100, MinimumLength = 2)]
    public string Name { get; set; } = string.Empty;

    [Required]
    [StringLength(100)]
    public string Model { get; set; } = string.Empty;

    // Nullable + [Required] so an omitted temperature is a 400 instead of silently becoming 0.
    [Required]
    [Range(typeof(decimal), "-50", "200", ParseLimitsInInvariantCulture = true, ConvertValueInInvariantCulture = true)]
    public decimal? OperatingTemperature { get; set; }

    [Required]
    [EnumDataType(typeof(RobotModelType))]
    public RobotModelType? ModelType { get; set; }
}
