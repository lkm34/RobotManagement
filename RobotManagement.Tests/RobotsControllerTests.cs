using Microsoft.AspNetCore.Mvc;
using RobotManagement.Controllers;
using RobotManagement.DTOs;
using RobotManagement.Models;

namespace RobotManagement.Tests;

public class RobotsControllerTests
{
    private static List<Robot> SeedRobots() => new()
    {
        new Robot { Id = 1, Name = "Alpha", Model = "R1", ModelType = RobotModelType.A, IsOnline = true,  OperatingTemperature = 40.5m },
        new Robot { Id = 2, Name = "Beta",  Model = "R2", ModelType = RobotModelType.B, IsOnline = false, OperatingTemperature = 22m },
        new Robot { Id = 3, Name = "Gamma", Model = "R3", ModelType = RobotModelType.C, IsOnline = true,  OperatingTemperature = 65m },
    };

    private static (RobotsController controller, FakeRobotService service) CreateController(
        IEnumerable<Robot>? seed = null)
    {
        var service = new FakeRobotService(seed ?? SeedRobots());
        return (new RobotsController(service), service);
    }

    // ---------- GetAll ----------

    [Fact]
    public async Task GetAll_ReturnsOk_WithAllRobotsMappedToDtos()
    {
        var (controller, _) = CreateController();

        var result = await controller.GetAll();

        var ok = Assert.IsType<OkObjectResult>(result);
        var robots = Assert.IsAssignableFrom<IEnumerable<RobotResponseDto>>(ok.Value).ToList();
        Assert.Equal(3, robots.Count);

        var alpha = robots.Single(r => r.Id == 1);
        Assert.Equal("Alpha", alpha.Name);
        Assert.Equal("R1", alpha.Model);
        Assert.Equal(RobotModelType.A, alpha.ModelType);
        Assert.True(alpha.IsOnline);
        Assert.Equal(40.5m, alpha.OperatingTemperature);

        Assert.Equal(RobotModelType.B, robots.Single(r => r.Id == 2).ModelType);
        Assert.Equal(RobotModelType.C, robots.Single(r => r.Id == 3).ModelType);
    }

    [Fact]
    public async Task GetAll_ReturnsOk_WithEmptyList_WhenNoRobots()
    {
        var (controller, _) = CreateController(new List<Robot>());

        var result = await controller.GetAll();

        var ok = Assert.IsType<OkObjectResult>(result);
        var robots = Assert.IsAssignableFrom<IEnumerable<RobotResponseDto>>(ok.Value);
        Assert.Empty(robots);
    }

    // ---------- GetOnlineRobots ----------

    [Fact]
    public async Task GetOnlineRobots_ReturnsOnlyOnlineRobots()
    {
        var (controller, _) = CreateController();

        var result = await controller.GetOnlineRobots();

        var ok = Assert.IsType<OkObjectResult>(result);
        var robots = Assert.IsAssignableFrom<IEnumerable<RobotResponseDto>>(ok.Value).ToList();
        Assert.Equal(2, robots.Count);
        Assert.All(robots, r => Assert.True(r.IsOnline));
        Assert.Equal(new[] { 1, 3 }, robots.Select(r => r.Id).OrderBy(id => id));
    }

    [Fact]
    public async Task GetOnlineRobots_ReturnsEmpty_WhenAllOffline()
    {
        var (controller, _) = CreateController(new List<Robot>
        {
            new Robot { Id = 1, Name = "Off1", Model = "X", IsOnline = false },
            new Robot { Id = 2, Name = "Off2", Model = "Y", IsOnline = false },
        });

        var result = await controller.GetOnlineRobots();

        var ok = Assert.IsType<OkObjectResult>(result);
        Assert.Empty(Assert.IsAssignableFrom<IEnumerable<RobotResponseDto>>(ok.Value));
    }

    // ---------- GetById ----------

    [Fact]
    public async Task GetById_ReturnsOk_WithRobotDto_WhenRobotExists()
    {
        var (controller, _) = CreateController();

        var result = await controller.GetById(2);

        var ok = Assert.IsType<OkObjectResult>(result);
        var dto = Assert.IsType<RobotResponseDto>(ok.Value);
        Assert.Equal(2, dto.Id);
        Assert.Equal("Beta", dto.Name);
        Assert.Equal("R2", dto.Model);
        Assert.Equal(RobotModelType.B, dto.ModelType);
        Assert.False(dto.IsOnline);
        Assert.Equal(22m, dto.OperatingTemperature);
    }

    [Fact]
    public async Task GetById_ReturnsNotFound_WhenRobotDoesNotExist()
    {
        var (controller, _) = CreateController();

        var result = await controller.GetById(999);

        Assert.IsType<NotFoundResult>(result);
    }

    // ---------- Create ----------

    [Fact]
    public async Task Create_ReturnsCreatedAtAction_PointingToGetById()
    {
        var (controller, _) = CreateController();
        var dto = new CreateRobotDto { Name = "Delta", Model = "R4", OperatingTemperature = 30m };

        var result = await controller.Create(dto);

        var created = Assert.IsType<CreatedAtActionResult>(result);
        Assert.Equal(nameof(RobotsController.GetById), created.ActionName);

        var robot = Assert.IsType<RobotResponseDto>(created.Value);
        Assert.Equal(robot.Id, created.RouteValues!["id"]);
        Assert.Equal("Delta", robot.Name);
        Assert.Equal("R4", robot.Model);
        Assert.Equal(30m, robot.OperatingTemperature);
        Assert.False(robot.IsOnline);
    }

    [Fact]
    public async Task Create_DefaultsModelTypeToA_WhenNotProvided()
    {
        var (controller, service) = CreateController(new List<Robot>());
        var dto = new CreateRobotDto { Name = "Zeta", Model = "R6", OperatingTemperature = 15m };

        var result = await controller.Create(dto);

        var created = Assert.IsType<CreatedAtActionResult>(result);
        var response = Assert.IsType<RobotResponseDto>(created.Value);
        Assert.Equal(RobotModelType.A, response.ModelType);
        Assert.Equal(RobotModelType.A, service.LastCreated!.ModelType);
    }

    [Fact]
    public async Task Create_UsesProvidedModelType()
    {
        var (controller, service) = CreateController(new List<Robot>());
        var dto = new CreateRobotDto
        {
            Name = "Eta", Model = "R7", OperatingTemperature = 15m, ModelType = RobotModelType.C
        };

        var result = await controller.Create(dto);

        var created = Assert.IsType<CreatedAtActionResult>(result);
        var response = Assert.IsType<RobotResponseDto>(created.Value);
        Assert.Equal(RobotModelType.C, response.ModelType);
        Assert.Equal(RobotModelType.C, service.LastCreated!.ModelType);
    }

    [Fact]
    public async Task Create_AlwaysSetsIsOnlineToFalse_AndPassesRobotToService()
    {
        var (controller, service) = CreateController(new List<Robot>());
        var dto = new CreateRobotDto { Name = "Epsilon", Model = "R5", OperatingTemperature = 10m };

        await controller.Create(dto);

        Assert.NotNull(service.LastCreated);
        Assert.False(service.LastCreated!.IsOnline);
        Assert.Equal("Epsilon", service.LastCreated.Name);
        Assert.Single(await service.GetAllAsync());
    }

    // ---------- Update ----------

    [Fact]
    public async Task Update_ReturnsNoContent_AndUpdatesRobot_WhenRobotExists()
    {
        var (controller, service) = CreateController();
        var updated = new UpdateRobotDto
        {
            Name = "Alpha v2", Model = "R1X", ModelType = RobotModelType.A, OperatingTemperature = 50m
        };

        var result = await controller.Update(1, updated);

        Assert.IsType<NoContentResult>(result);
        var robot = await service.GetByIdAsync(1);
        Assert.Equal("Alpha v2", robot!.Name);
        Assert.Equal("R1X", robot.Model);
        Assert.Equal(50m, robot.OperatingTemperature);
    }

    [Fact]
    public async Task Update_LeavesIsOnlineUnchanged()
    {
        var (controller, service) = CreateController();
        // Robot 1 (Alpha) is seeded online; Robot 2 (Beta) offline. PUT must not flip either.
        var dto = new UpdateRobotDto
        {
            Name = "Renamed", Model = "RX", ModelType = RobotModelType.B, OperatingTemperature = 10m
        };

        var first = await controller.Update(1, dto);
        var second = await controller.Update(2, dto);

        Assert.IsType<NoContentResult>(first);
        Assert.IsType<NoContentResult>(second);
        Assert.True((await service.GetByIdAsync(1))!.IsOnline);
        Assert.False((await service.GetByIdAsync(2))!.IsOnline);
    }

    [Fact]
    public async Task Update_ChangesModelType()
    {
        var (controller, service) = CreateController();
        var updated = new UpdateRobotDto
        {
            Name = "Alpha", Model = "R1", ModelType = RobotModelType.C, OperatingTemperature = 40.5m
        };

        var result = await controller.Update(1, updated);

        Assert.IsType<NoContentResult>(result);
        Assert.Equal(RobotModelType.C, (await service.GetByIdAsync(1))!.ModelType);
    }

    [Fact]
    public async Task Update_ReturnsNotFound_WhenRobotDoesNotExist()
    {
        var (controller, _) = CreateController();

        var result = await controller.Update(999, new UpdateRobotDto
        {
            Name = "Ghost", Model = "X", ModelType = RobotModelType.A, OperatingTemperature = 20m
        });

        Assert.IsType<NotFoundResult>(result);
    }

    // ---------- UpdateStatus ----------

    [Fact]
    public async Task UpdateStatus_ReturnsNoContent_AndPersistsOnlineFlag()
    {
        var (controller, service) = CreateController();

        var result = await controller.UpdateStatus(2, new UpdateRobotStatusDto { IsOnline = true });

        Assert.IsType<NoContentResult>(result);
        var robot = await service.GetByIdAsync(2);
        Assert.True(robot!.IsOnline);
        // Other fields are untouched.
        Assert.Equal("Beta", robot.Name);
        Assert.Equal(RobotModelType.B, robot.ModelType);
    }

    [Fact]
    public async Task UpdateStatus_CanSetRobotOffline()
    {
        var (controller, service) = CreateController();

        var result = await controller.UpdateStatus(1, new UpdateRobotStatusDto { IsOnline = false });

        Assert.IsType<NoContentResult>(result);
        Assert.False((await service.GetByIdAsync(1))!.IsOnline);
    }

    [Fact]
    public async Task UpdateStatus_ReturnsNotFound_WhenRobotDoesNotExist()
    {
        var (controller, _) = CreateController();

        var result = await controller.UpdateStatus(999, new UpdateRobotStatusDto { IsOnline = true });

        Assert.IsType<NotFoundResult>(result);
    }

    // ---------- Delete ----------

    [Fact]
    public async Task Delete_ReturnsNoContent_AndRemovesRobot_WhenRobotExists()
    {
        var (controller, service) = CreateController();

        var result = await controller.Delete(3);

        Assert.IsType<NoContentResult>(result);
        Assert.Null(await service.GetByIdAsync(3));
        Assert.Equal(2, (await service.GetAllAsync()).Count);
    }

    [Fact]
    public async Task Delete_ReturnsNotFound_WhenRobotDoesNotExist()
    {
        var (controller, service) = CreateController();

        var result = await controller.Delete(999);

        Assert.IsType<NotFoundResult>(result);
        Assert.Equal(3, (await service.GetAllAsync()).Count);
    }
}
