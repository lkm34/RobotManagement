using System.ComponentModel.DataAnnotations;
using RobotManagement.Models;

namespace RobotManagement.DTOs;

public class CreateRobotDto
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

    // Optional; defaults to RobotModelType.A when omitted.
    [EnumDataType(typeof(RobotModelType))]
    public RobotModelType? ModelType { get; set; }
}
