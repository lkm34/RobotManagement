using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RobotManagement.DTOs;
using RobotManagement.Models;
using RobotManagement.Services;

namespace RobotManagement.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class RobotsController : ControllerBase
{
    private readonly IRobotService _robotService;

    public RobotsController(IRobotService robotService)
    {
        _robotService = robotService;
    }

    // GET: api/robots
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var robots = await _robotService.GetAllAsync();
        var response = robots.Select(ToDto).ToList();
        return Ok(response);
    }

    // GET: api/robots/online
    [HttpGet("online")]
    public async Task<IActionResult> GetOnlineRobots()
    {
        var robots = await _robotService.GetOnlineAsync();
        var onlineRobots = robots.Select(ToDto).ToList();
        return Ok(onlineRobots);
    }

    // GET: api/robots/1
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var robot = await _robotService.GetByIdAsync(id);

        if (robot is null)
            return NotFound();

        return Ok(ToDto(robot));
    }

    // POST: api/robots
    [HttpPost]
    public async Task<IActionResult> Create(CreateRobotDto dto)
    {
        var robot = new Robot
        {
            Name = dto.Name,
            Model = dto.Model,
            ModelType = dto.ModelType ?? RobotModelType.A,
            // [Required] guarantees a value once model validation passes.
            OperatingTemperature = dto.OperatingTemperature!.Value,
            IsOnline = false
        };
        var createdRobot = await _robotService.CreateAsync(robot);

        return CreatedAtAction(
            nameof(GetById),
            new { id = createdRobot.Id },
            ToDto(createdRobot)
        );
    }

    // PUT: api/robots/1
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, UpdateRobotDto dto)
    {
        // [Required] on the nullable properties guarantees values once model validation passes.
        // IsOnline is not part of PUT; RobotService.UpdateAsync ignores it. Use PATCH {id}/status.
        var robot = new Robot
        {
            Name = dto.Name,
            Model = dto.Model,
            ModelType = dto.ModelType!.Value,
            OperatingTemperature = dto.OperatingTemperature!.Value
        };

        var updated = await _robotService.UpdateAsync(id, robot);

        if (!updated)
            return NotFound();

        return NoContent();
    }

    // PATCH: api/robots/1/status
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateStatus(int id, UpdateRobotStatusDto dto)
    {
        var updated = await _robotService.SetOnlineAsync(id, dto.IsOnline!.Value);

        if (!updated)
            return NotFound();

        return NoContent();
    }

    // DELETE: api/robots/1
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var deleted = await _robotService.DeleteAsync(id);

        if (!deleted)
            return NotFound();

        return NoContent();
    }

    private static RobotResponseDto ToDto(Robot robot) => new()
    {
        Id = robot.Id,
        Name = robot.Name,
        Model = robot.Model,
        ModelType = robot.ModelType,
        IsOnline = robot.IsOnline,
        OperatingTemperature = robot.OperatingTemperature
    };
}
