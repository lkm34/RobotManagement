using Microsoft.EntityFrameworkCore;
using RobotManagement.Data;
using RobotManagement.Models;

namespace RobotManagement.Services;

public class RobotService : IRobotService
{
    private readonly AppDbContext _db;
    private readonly ILogger<RobotService> _logger;

    public RobotService(AppDbContext db, ILogger<RobotService> logger)
    {
        _db = db;
        _logger = logger;
    }

    public async Task<List<Robot>> GetAllAsync()
    {
        _logger.LogInformation("Retrieving all robots");

        return await _db.Robots.AsNoTracking().ToListAsync();
    }

    public async Task<List<Robot>> GetOnlineAsync()
    {
        _logger.LogInformation("Retrieving online robots");

        return await _db.Robots.AsNoTracking().Where(r => r.IsOnline).ToListAsync();
    }

    public async Task<Robot?> GetByIdAsync(int id)
    {
        _logger.LogInformation("Retrieving robot with ID {RobotId}", id);

        return await _db.Robots.FindAsync(id);
    }

    public async Task<Robot> CreateAsync(Robot robot)
    {
        _logger.LogInformation("Creating robot {RobotName}", robot.Name);

        _db.Robots.Add(robot);
        await _db.SaveChangesAsync();

        _logger.LogInformation("Robot created with ID {RobotId}", robot.Id);

        return robot;
    }

    public async Task<bool> UpdateAsync(int id, Robot updatedRobot)
    {
        var robot = await _db.Robots.FindAsync(id);

        if (robot is null)
        {
            _logger.LogWarning("Robot with ID {RobotId} not found for update", id);
            return false;
        }

        _logger.LogInformation("Updating robot with ID {RobotId}", id);

        // IsOnline is intentionally not copied: it is written only by SetOnlineAsync.
        robot.Name = updatedRobot.Name;
        robot.Model = updatedRobot.Model;
        robot.ModelType = updatedRobot.ModelType;
        robot.OperatingTemperature = updatedRobot.OperatingTemperature;

        await _db.SaveChangesAsync();

        return true;
    }

    public async Task<bool> SetOnlineAsync(int id, bool isOnline)
    {
        var robot = await _db.Robots.FindAsync(id);

        if (robot is null)
        {
            _logger.LogWarning("Robot with ID {RobotId} not found for status change", id);
            return false;
        }

        _logger.LogInformation(
            "Setting robot {RobotId} online status to {IsOnline}", id, isOnline);

        robot.IsOnline = isOnline;
        await _db.SaveChangesAsync();

        return true;
    }

    public async Task<bool> DeleteAsync(int id)
    {
        var robot = await _db.Robots.FindAsync(id);

        if (robot is null)
        {
            _logger.LogWarning("Robot with ID {RobotId} not found for deletion", id);
            return false;
        }

        _logger.LogInformation("Deleting robot with ID {RobotId}", id);

        _db.Robots.Remove(robot);
        await _db.SaveChangesAsync();

        return true;
    }
}
