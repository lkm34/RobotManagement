using RobotManagement.Models;

namespace RobotManagement.DTOs;

public class RobotResponseDto
{
    public int Id { get; set; }

    public string Name { get; set; } = string.Empty;

    public string Model { get; set; } = string.Empty;

    public RobotModelType ModelType { get; set; }

    public bool IsOnline { get; set; }

    public decimal OperatingTemperature { get; set; }
}
