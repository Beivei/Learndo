using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddStreakRestorationsAndTaskAchievementTracking : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "FirstCompletionWasOnTime",
                table: "Tasks",
                type: "tinyint(1)",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "StreakRestorations",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    RestoredDate = table.Column<DateOnly>(type: "date", nullable: false),
                    RestoredAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    RestoreMonth = table.Column<DateOnly>(type: "date", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StreakRestorations", x => x.Id);
                    table.ForeignKey(
                        name: "FK_StreakRestorations_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_StreakRestorations_UserId_RestoredDate",
                table: "StreakRestorations",
                columns: new[] { "UserId", "RestoredDate" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_StreakRestorations_UserId_RestoreMonth",
                table: "StreakRestorations",
                columns: new[] { "UserId", "RestoreMonth" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "StreakRestorations");

            migrationBuilder.DropColumn(
                name: "FirstCompletionWasOnTime",
                table: "Tasks");
        }
    }
}
