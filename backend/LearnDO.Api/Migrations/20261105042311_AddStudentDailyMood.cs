using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddStudentDailyMood : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DailyStudyMoods",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    LocalDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Choice = table.Column<int>(type: "int", nullable: true),
                    CheckedInAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    DismissedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    StressBreakStartedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    LastStressBreakCompletedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DailyStudyMoods", x => x.Id);
                    table.CheckConstraint("CK_DailyStudyMoods_Choice", "(`Choice` IS NULL AND `CheckedInAt` IS NULL) OR (`Choice` BETWEEN 0 AND 3 AND `CheckedInAt` IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_DailyStudyMoods_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_DailyStudyMoods_UserId_LastStressBreakCompletedAt",
                table: "DailyStudyMoods",
                columns: new[] { "UserId", "LastStressBreakCompletedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_DailyStudyMoods_UserId_LocalDate",
                table: "DailyStudyMoods",
                columns: new[] { "UserId", "LocalDate" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DailyStudyMoods");
        }
    }
}
