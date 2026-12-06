using RobotManagement.Models;
using RobotManagement.Services;

namespace RobotManagement.Tests;

/// <summary>
/// In-memory stand-in for IRobotService so controller tests don't touch the database.
/// </summary>
public class FakeRobotService : IRobotService
{
    private readonly List<Robot> _robots;
    private int _nextId;

    public FakeRobotService(IEnumerable<Robot>? seed = null)
    {
        _robots = seed?.ToList() ?? new List<Robot>();
        _nextId = _robots.Count == 0 ? 1 : _robots.Max(r => r.Id) + 1;
    }

    public Robot? LastCreated { get; private set; }

    public Task<List<Robot>> GetAllAsync() => Task.FromResult(_robots.ToList());

    public Task<List<Robot>> GetOnlineAsync() => Task.FromResult(_robots.Where(r => r.IsOnline).ToList());

    public Task<Robot?> GetByIdAsync(int id) =>
        Task.FromResult(_robots.FirstOrDefault(r => r.Id == id));

    public Task<Robot> CreateAsync(Robot robot)
    {
        robot.Id = _nextId++;
        _robots.Add(robot);
        LastCreated = robot;
        return Task.FromResult(robot);
    }

    public Task<bool> UpdateAsync(int id, Robot updatedRobot)
    {
        var existing = _robots.FirstOrDefault(r => r.Id == id);
        if (existing is null)
            return Task.FromResult(false);

        existing.Name = updatedRobot.Name;
        existing.Model = updatedRobot.Model;
        existing.ModelType = updatedRobot.ModelType;
        // IsOnline is intentionally not copied, matching RobotService: only SetOnlineAsync writes it.
        existing.OperatingTemperature = updatedRobot.OperatingTemperature;
        return Task.FromResult(true);
    }

    public Task<bool> SetOnlineAsync(int id, bool isOnline)
    {
        var existing = _robots.FirstOrDefault(r => r.Id == id);
        if (existing is null)
            return Task.FromResult(false);

        existing.IsOnline = isOnline;
        return Task.FromResult(true);
    }

    public Task<bool> DeleteAsync(int id)
    {
        var existing = _robots.FirstOrDefault(r => r.Id == id);
        if (existing is null)
            return Task.FromResult(false);

        _robots.Remove(existing);
        return Task.FromResult(true);
    }
}
