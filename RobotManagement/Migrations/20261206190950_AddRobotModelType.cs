using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RobotManagement.Migrations
{
    /// <inheritdoc />
    public partial class AddRobotModelType : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ModelType",
                table: "Robots",
                type: "TEXT",
                maxLength: 1,
                nullable: false,
                defaultValue: "A");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ModelType",
                table: "Robots");
        }
    }
}
