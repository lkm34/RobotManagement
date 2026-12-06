using RobotManagement.Models;

namespace RobotManagement.Services;

public interface IRobotService
{
    Task<List<Robot>> GetAllAsync();

    Task<List<Robot>> GetOnlineAsync();

    Task<Robot?> GetByIdAsync(int id);

    Task<Robot> CreateAsync(Robot robot);

    // Updates Name, Model, ModelType and OperatingTemperature. Never changes IsOnline.
    Task<bool> UpdateAsync(int id, Robot updatedRobot);

    // The only operation that writes IsOnline.
    Task<bool> SetOnlineAsync(int id, bool isOnline);

    Task<bool> DeleteAsync(int id);
}
