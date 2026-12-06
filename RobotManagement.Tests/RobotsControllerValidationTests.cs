using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using RobotManagement.Controllers;
using RobotManagement.DTOs;
using RobotManagement.Models;

namespace RobotManagement.Tests;

/// <summary>
/// Edge-case tests for DTO validation (DataAnnotations), the JSON wire contract
/// (System.Text.Json configured like Program.cs), and controller not-found paths.
/// </summary>
public class RobotsControllerValidationTests
{
    // Mirrors MVC defaults (JsonSerializerDefaults.Web) plus the converter registered in Program.cs
    // (allowIntegerValues: false, so only enum names are accepted on the wire).
    private static readonly JsonSerializerOptions JsonOptions = CreateJsonOptions();

    private static JsonSerializerOptions CreateJsonOptions()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new JsonStringEnumConverter(allowIntegerValues: false));
        return options;
    }

    private static List<ValidationResult> Validate(object dto)
    {
        var results = new List<ValidationResult>();
        Validator.TryValidateObject(dto, new ValidationContext(dto), results, validateAllProperties: true);
        return results;
    }

    private static bool IsValid(object dto) => Validate(dto).Count == 0;

    private static bool HasErrorFor(object dto, string memberName) =>
        Validate(dto).Any(r => r.MemberNames.Contains(memberName));

    private static CreateRobotDto ValidCreateDto() => new()
    {
        Name = "Alpha",
        Model = "R1",
        OperatingTemperature = 25m,
        ModelType = RobotModelType.B
    };

    private static UpdateRobotDto ValidUpdateDto() => new()
    {
        Name = "Alpha",
        Model = "R1",
        OperatingTemperature = 25m,
        ModelType = RobotModelType.C
    };

    // ---------- Baseline ----------

    [Fact]
    public void ValidDtos_PassValidation()
    {
        Assert.Empty(Validate(ValidCreateDto()));
        Assert.Empty(Validate(ValidUpdateDto()));
        Assert.Empty(Validate(new UpdateRobotStatusDto { IsOnline = false }));
    }

    [Fact]
    public void CreateRobotDto_IsValid_WhenModelTypeOmitted()
    {
        var dto = ValidCreateDto();
        dto.ModelType = null;

        Assert.True(IsValid(dto));
    }

    // ---------- Name ----------

    public static TheoryData<int, bool> NameLengthCases => new()
    {
        { 1, false },
        { 2, true },
        { 100, true },
        { 101, false },
    };

    [Theory]
    [MemberData(nameof(NameLengthCases))]
    public void CreateRobotDto_NameLength_ValidatesBoundaries(int length, bool expectedValid)
    {
        var dto = ValidCreateDto();
        dto.Name = new string('a', length);

        Assert.Equal(expectedValid, !HasErrorFor(dto, nameof(CreateRobotDto.Name)));
    }

    [Theory]
    [MemberData(nameof(NameLengthCases))]
    public void UpdateRobotDto_NameLength_ValidatesBoundaries(int length, bool expectedValid)
    {
        var dto = ValidUpdateDto();
        dto.Name = new string('a', length);

        Assert.Equal(expectedValid, !HasErrorFor(dto, nameof(UpdateRobotDto.Name)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    [InlineData("     ")]
    public void CreateRobotDto_IsInvalid_WhenNameEmptyOrWhitespace(string name)
    {
        var dto = ValidCreateDto();
        dto.Name = name;

        Assert.True(HasErrorFor(dto, nameof(CreateRobotDto.Name)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    [InlineData("     ")]
    public void UpdateRobotDto_IsInvalid_WhenNameEmptyOrWhitespace(string name)
    {
        var dto = ValidUpdateDto();
        dto.Name = name;

        Assert.True(HasErrorFor(dto, nameof(UpdateRobotDto.Name)));
    }

    [Fact]
    public void CreateRobotDto_IsInvalid_WhenNameNull()
    {
        var dto = ValidCreateDto();
        dto.Name = null!;

        Assert.True(HasErrorFor(dto, nameof(CreateRobotDto.Name)));
    }

    // ---------- Model ----------

    [Theory]
    [InlineData(1, true)]
    [InlineData(100, true)]
    [InlineData(101, false)]
    public void CreateRobotDto_ModelLength_ValidatesBoundaries(int length, bool expectedValid)
    {
        var dto = ValidCreateDto();
        dto.Model = new string('m', length);

        Assert.Equal(expectedValid, !HasErrorFor(dto, nameof(CreateRobotDto.Model)));
    }

    [Theory]
    [InlineData(1, true)]
    [InlineData(100, true)]
    [InlineData(101, false)]
    public void UpdateRobotDto_ModelLength_ValidatesBoundaries(int length, bool expectedValid)
    {
        var dto = ValidUpdateDto();
        dto.Model = new string('m', length);

        Assert.Equal(expectedValid, !HasErrorFor(dto, nameof(UpdateRobotDto.Model)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void UpdateRobotDto_IsInvalid_WhenModelEmptyOrWhitespace(string model)
    {
        var dto = ValidUpdateDto();
        dto.Model = model;

        Assert.True(HasErrorFor(dto, nameof(UpdateRobotDto.Model)));
    }

    // ---------- OperatingTemperature ----------

    [Theory]
    [InlineData("-50", true)]
    [InlineData("0", true)]
    [InlineData("200", true)]
    [InlineData("-51", false)]
    [InlineData("201", false)]
    public void CreateRobotDto_Temperature_ValidatesWholeNumberBoundaries(string temperature, bool expectedValid)
    {
        var dto = ValidCreateDto();
        dto.OperatingTemperature = decimal.Parse(temperature, System.Globalization.CultureInfo.InvariantCulture);

        Assert.Equal(expectedValid, !HasErrorFor(dto, nameof(CreateRobotDto.OperatingTemperature)));
    }

    [Theory]
    [InlineData("-50", true)]
    [InlineData("200", true)]
    [InlineData("-51", false)]
    [InlineData("201", false)]
    public void UpdateRobotDto_Temperature_ValidatesWholeNumberBoundaries(string temperature, bool expectedValid)
    {
        var dto = ValidUpdateDto();
        dto.OperatingTemperature = decimal.Parse(temperature, System.Globalization.CultureInfo.InvariantCulture);

        Assert.Equal(expectedValid, !HasErrorFor(dto, nameof(UpdateRobotDto.OperatingTemperature)));
    }

    // Regression: [Range(-50, 200)] (int overload) rounded decimals via Convert.ToInt32, so values
    // just outside the range passed. The decimal-typed Range must reject them.
    [Theory]
    [InlineData("-50.01")]
    [InlineData("200.01")]
    [InlineData("200.5")]
    public void CreateRobotDto_IsInvalid_WhenTemperatureJustOutsideRange(string temperature)
    {
        var dto = ValidCreateDto();
        dto.OperatingTemperature = decimal.Parse(temperature, System.Globalization.CultureInfo.InvariantCulture);

        Assert.True(HasErrorFor(dto, nameof(CreateRobotDto.OperatingTemperature)));
    }

    [Theory]
    [InlineData("-50.01")]
    [InlineData("200.01")]
    [InlineData("200.5")]
    public void UpdateRobotDto_IsInvalid_WhenTemperatureJustOutsideRange(string temperature)
    {
        var dto = ValidUpdateDto();
        dto.OperatingTemperature = decimal.Parse(temperature, System.Globalization.CultureInfo.InvariantCulture);

        Assert.True(HasErrorFor(dto, nameof(UpdateRobotDto.OperatingTemperature)));
    }

    [Theory]
    [InlineData("-50.00")]
    [InlineData("-49.99")]
    [InlineData("199.99")]
    [InlineData("200.00")]
    public void UpdateRobotDto_IsValid_WhenFractionalTemperatureInsideRange(string temperature)
    {
        var dto = ValidUpdateDto();
        dto.OperatingTemperature = decimal.Parse(temperature, System.Globalization.CultureInfo.InvariantCulture);

        Assert.False(HasErrorFor(dto, nameof(UpdateRobotDto.OperatingTemperature)));
    }

    // ---------- Required nullable fields ----------

    [Fact]
    public void CreateRobotDto_IsInvalid_WhenOperatingTemperatureMissing()
    {
        var dto = ValidCreateDto();
        dto.OperatingTemperature = null;

        Assert.True(HasErrorFor(dto, nameof(CreateRobotDto.OperatingTemperature)));
    }

    [Fact]
    public void UpdateRobotDto_IsInvalid_WhenModelTypeMissing()
    {
        var dto = ValidUpdateDto();
        dto.ModelType = null;

        Assert.True(HasErrorFor(dto, nameof(UpdateRobotDto.ModelType)));
    }

    [Fact]
    public void UpdateRobotStatusDto_IsInvalid_WhenIsOnlineMissing()
    {
        var dto = new UpdateRobotStatusDto();

        Assert.True(HasErrorFor(dto, nameof(UpdateRobotStatusDto.IsOnline)));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void UpdateRobotStatusDto_IsValid_ForBothBooleanValues(bool isOnline)
    {
        Assert.True(IsValid(new UpdateRobotStatusDto { IsOnline = isOnline }));
    }

    // ---------- JSON contract: serialization ----------

    [Fact]
    public void RobotResponseDto_Serializes_ModelTypeAsString_WithCamelCaseKeys()
    {
        var dto = new RobotResponseDto
        {
            Id = 7,
            Name = "Beta",
            Model = "R2",
            ModelType = RobotModelType.B,
            IsOnline = true,
            OperatingTemperature = 22.5m
        };

        var json = JsonSerializer.Serialize(dto, JsonOptions);
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;

        Assert.Equal(JsonValueKind.String, root.GetProperty("modelType").ValueKind);
        Assert.Equal("B", root.GetProperty("modelType").GetString());
        Assert.Equal(7, root.GetProperty("id").GetInt32());
        Assert.Equal("Beta", root.GetProperty("name").GetString());
        Assert.Equal("R2", root.GetProperty("model").GetString());
        Assert.True(root.GetProperty("isOnline").GetBoolean());
        Assert.Equal(22.5m, root.GetProperty("operatingTemperature").GetDecimal());

        var keys = root.EnumerateObject().Select(p => p.Name).ToList();
        Assert.Equal(
            new[] { "id", "name", "model", "modelType", "isOnline", "operatingTemperature" }.OrderBy(k => k),
            keys.OrderBy(k => k));
    }

    // ---------- JSON contract: deserialization ----------

    [Theory]
    [InlineData("\"A\"", RobotModelType.A)]
    [InlineData("\"B\"", RobotModelType.B)]
    [InlineData("\"C\"", RobotModelType.C)]
    public void CreateRobotDto_Deserializes_ModelTypeFromString(string jsonValue, RobotModelType expected)
    {
        var json = $$"""{"name":"Alpha","model":"R1","operatingTemperature":10,"modelType":{{jsonValue}}}""";

        var dto = JsonSerializer.Deserialize<CreateRobotDto>(json, JsonOptions)!;

        Assert.Equal(expected, dto.ModelType);
    }

    [Fact]
    public void CreateRobotDto_Deserialization_Throws_WhenModelTypeUnknownString()
    {
        var json = """{"name":"Alpha","model":"R1","modelType":"Z"}""";

        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<CreateRobotDto>(json, JsonOptions));
    }

    // Recorded behavior: JsonStringEnumConverter matches enum names case-insensitively on read.
    [Fact]
    public void CreateRobotDto_Deserializes_LowercaseModelType_CaseInsensitively()
    {
        var json = """{"name":"Alpha","model":"R1","modelType":"c"}""";

        var dto = JsonSerializer.Deserialize<CreateRobotDto>(json, JsonOptions)!;

        Assert.Equal(RobotModelType.C, dto.ModelType);
    }

    [Fact]
    public void CreateRobotDto_Deserializes_NullModelType_AsNull()
    {
        var json = """{"name":"Alpha","model":"R1","modelType":null}""";

        var dto = JsonSerializer.Deserialize<CreateRobotDto>(json, JsonOptions)!;

        Assert.Null(dto.ModelType);
    }

    // Program.cs registers JsonStringEnumConverter(allowIntegerValues: false): only names are accepted.
    [Theory]
    [InlineData("1")]
    [InlineData("99")]
    public void CreateRobotDto_Deserialization_Throws_WhenModelTypeIsInteger(string jsonValue)
    {
        var json = $$"""{"name":"Alpha","model":"R1","modelType":{{jsonValue}}}""";

        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<CreateRobotDto>(json, JsonOptions));
    }

    // Second layer: even if an undefined value bypasses the JSON converter, [EnumDataType] rejects it.
    [Fact]
    public void CreateAndUpdateDtos_AreInvalid_WhenModelTypeIsUndefinedValue()
    {
        var create = ValidCreateDto();
        create.ModelType = (RobotModelType)99;
        var update = ValidUpdateDto();
        update.ModelType = (RobotModelType)99;

        Assert.True(HasErrorFor(create, nameof(CreateRobotDto.ModelType)));
        Assert.True(HasErrorFor(update, nameof(UpdateRobotDto.ModelType)));
    }

    // PUT no longer carries isOnline; a stale client that still sends it must not fail or change anything.
    [Fact]
    public void UpdateRobotDto_FromJson_IsValid_WhenIsOnlineOmitted()
    {
        var json = """{"name":"Alpha","model":"R1","operatingTemperature":10,"modelType":"A"}""";

        var dto = JsonSerializer.Deserialize<UpdateRobotDto>(json, JsonOptions)!;

        Assert.True(IsValid(dto));
    }

    [Fact]
    public void UpdateRobotDto_FromJson_IgnoresStaleIsOnlineProperty()
    {
        var json = """{"name":"Alpha","model":"R1","operatingTemperature":10,"modelType":"A","isOnline":true}""";

        var dto = JsonSerializer.Deserialize<UpdateRobotDto>(json, JsonOptions)!;

        Assert.True(IsValid(dto));
        Assert.Null(typeof(UpdateRobotDto).GetProperty("IsOnline"));
    }

    [Fact]
    public void UpdateRobotDto_FromJson_IsInvalid_WhenModelTypeOmitted()
    {
        var json = """{"name":"Alpha","model":"R1","operatingTemperature":10}""";

        var dto = JsonSerializer.Deserialize<UpdateRobotDto>(json, JsonOptions)!;

        Assert.Null(dto.ModelType);
        Assert.True(HasErrorFor(dto, nameof(UpdateRobotDto.ModelType)));
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("""{"isOnline":null}""")]
    public void UpdateRobotStatusDto_FromJson_IsInvalid_WhenIsOnlineMissingOrNull(string json)
    {
        var dto = JsonSerializer.Deserialize<UpdateRobotStatusDto>(json, JsonOptions)!;

        Assert.Null(dto.IsOnline);
        Assert.False(IsValid(dto));
    }

    [Fact]
    public void UpdateRobotStatusDto_Deserialization_Throws_WhenIsOnlineIsString()
    {
        Assert.Throws<JsonException>(() =>
            JsonSerializer.Deserialize<UpdateRobotStatusDto>("""{"isOnline":"true"}""", JsonOptions));
    }

    // Regression: an omitted temperature used to deserialize to 0 and silently overwrite the stored value on PUT.
    [Fact]
    public void UpdateRobotDto_FromJson_IsInvalid_WhenOperatingTemperatureOmitted()
    {
        var json = """{"name":"Alpha","model":"R1","modelType":"B"}""";

        var dto = JsonSerializer.Deserialize<UpdateRobotDto>(json, JsonOptions)!;

        Assert.False(IsValid(dto));
    }

    [Fact]
    public void UpdateRobotDto_FromJson_IsInvalid_WhenOperatingTemperatureNull()
    {
        var json = """{"name":"Alpha","model":"R1","operatingTemperature":null,"modelType":"B"}""";

        var dto = JsonSerializer.Deserialize<UpdateRobotDto>(json, JsonOptions)!;

        Assert.Null(dto.OperatingTemperature);
        Assert.True(HasErrorFor(dto, nameof(UpdateRobotDto.OperatingTemperature)));
    }

    // Regression: an omitted temperature on POST used to deserialize to 0 and create a robot at 0 degrees.
    [Fact]
    public void CreateRobotDto_FromJson_IsInvalid_WhenOperatingTemperatureOmitted()
    {
        var json = """{"name":"Alpha","model":"R1","modelType":"B"}""";

        var dto = JsonSerializer.Deserialize<CreateRobotDto>(json, JsonOptions)!;

        Assert.Null(dto.OperatingTemperature);
        Assert.True(HasErrorFor(dto, nameof(CreateRobotDto.OperatingTemperature)));
    }

    [Fact]
    public void CreateRobotDto_FromJson_IsInvalid_WhenOperatingTemperatureNull()
    {
        var json = """{"name":"Alpha","model":"R1","operatingTemperature":null}""";

        var dto = JsonSerializer.Deserialize<CreateRobotDto>(json, JsonOptions)!;

        Assert.Null(dto.OperatingTemperature);
        Assert.True(HasErrorFor(dto, nameof(CreateRobotDto.OperatingTemperature)));
    }

    [Fact]
    public void CreateRobotDto_FromJson_IsValid_WhenOperatingTemperatureZero()
    {
        var json = """{"name":"Alpha","model":"R1","operatingTemperature":0}""";

        var dto = JsonSerializer.Deserialize<CreateRobotDto>(json, JsonOptions)!;

        Assert.Equal(0m, dto.OperatingTemperature);
        Assert.True(IsValid(dto));
    }

    // ---------- Routing ----------

    // Every route that takes an id must constrain it to int, so /api/robots/abc is a 404 rather than a 400.
    [Theory]
    [InlineData(nameof(RobotsController.GetById), "{id:int}")]
    [InlineData(nameof(RobotsController.Update), "{id:int}")]
    [InlineData(nameof(RobotsController.UpdateStatus), "{id:int}/status")]
    [InlineData(nameof(RobotsController.Delete), "{id:int}")]
    public void IdRoutes_UseIntConstraint(string actionName, string expectedTemplate)
    {
        var method = typeof(RobotsController).GetMethod(actionName)!;
        var route = method.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute), inherit: false)
            .Cast<Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute>()
            .Single();

        Assert.Equal(expectedTemplate, route.Template);
    }

    // ---------- Controller edge cases ----------

    private static (RobotsController controller, FakeRobotService service) CreateController() =>
        CreateControllerWith(new Robot
        {
            Id = 1, Name = "Alpha", Model = "R1", ModelType = RobotModelType.B,
            IsOnline = false, OperatingTemperature = 40.5m
        });

    private static (RobotsController controller, FakeRobotService service) CreateControllerWith(params Robot[] seed)
    {
        var service = new FakeRobotService(seed);
        return (new RobotsController(service), service);
    }

    [Fact]
    public async Task UpdateStatus_ReturnsNotFound_WhenRobotWasDeleted()
    {
        var (controller, _) = CreateController();
        await controller.Delete(1);

        var result = await controller.UpdateStatus(1, new UpdateRobotStatusDto { IsOnline = true });

        Assert.IsType<NotFoundResult>(result);
    }

    [Fact]
    public async Task Update_ReturnsNotFound_WhenRobotWasDeleted()
    {
        var (controller, _) = CreateController();
        await controller.Delete(1);

        var result = await controller.Update(1, ValidUpdateDto());

        Assert.IsType<NotFoundResult>(result);
    }

    [Fact]
    public async Task UpdateStatus_ChangesOnlyIsOnline_LeavingOtherFieldsIntact()
    {
        var (controller, service) = CreateController();

        var result = await controller.UpdateStatus(1, new UpdateRobotStatusDto { IsOnline = true });

        Assert.IsType<NoContentResult>(result);
        var robot = (await service.GetByIdAsync(1))!;
        Assert.True(robot.IsOnline);
        Assert.Equal("Alpha", robot.Name);
        Assert.Equal("R1", robot.Model);
        Assert.Equal(RobotModelType.B, robot.ModelType);
        Assert.Equal(40.5m, robot.OperatingTemperature);
    }

    [Fact]
    public async Task UpdateStatus_IsIdempotent_WhenSettingSameValueTwice()
    {
        var (controller, service) = CreateController();

        var first = await controller.UpdateStatus(1, new UpdateRobotStatusDto { IsOnline = true });
        var second = await controller.UpdateStatus(1, new UpdateRobotStatusDto { IsOnline = true });

        Assert.IsType<NoContentResult>(first);
        Assert.IsType<NoContentResult>(second);
        Assert.True((await service.GetByIdAsync(1))!.IsOnline);
    }

    [Fact]
    public async Task Create_ReturnsResponseDto_WithDefaultModelTypeA_AndOffline()
    {
        var (controller, _) = CreateControllerWith();
        var dto = ValidCreateDto();
        dto.ModelType = null;

        var result = await controller.Create(dto);

        var created = Assert.IsType<CreatedAtActionResult>(result);
        var body = Assert.IsType<RobotResponseDto>(created.Value);
        Assert.Equal(RobotModelType.A, body.ModelType);
        Assert.False(body.IsOnline);
        Assert.Equal(1, body.Id);
    }

    [Fact]
    public async Task Create_PreservesBoundaryTemperatureAndMaxLengthName()
    {
        var (controller, service) = CreateControllerWith();
        var name = new string('n', 100);
        var dto = new CreateRobotDto { Name = name, Model = "R1", OperatingTemperature = -50m };

        await controller.Create(dto);

        Assert.Equal(name, service.LastCreated!.Name);
        Assert.Equal(-50m, service.LastCreated.OperatingTemperature);
    }
}
