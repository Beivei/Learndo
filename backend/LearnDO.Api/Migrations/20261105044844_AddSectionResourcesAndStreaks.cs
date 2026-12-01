using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddSectionResourcesAndStreaks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SectionContentChangeRequests",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionSubjectId = table.Column<int>(type: "int", nullable: false),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    Kind = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Action = table.Column<string>(type: "varchar(10)", maxLength: 10, nullable: false, collation: "utf8mb4_unicode_ci"),
                    EntityId = table.Column<int>(type: "int", nullable: true),
                    ExpectedVersion = table.Column<int>(type: "int", nullable: false),
                    Payload = table.Column<string>(type: "longtext", nullable: false, collation: "utf8mb4_unicode_ci"),
                    Status = table.Column<int>(type: "int", nullable: false),
                    RequestedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    DecidedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionContentChangeRequests", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionContentChangeRequests_SectionSubjects_SectionSubjectId",
                        column: x => x.SectionSubjectId,
                        principalTable: "SectionSubjects",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SectionContentChangeRequests_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionResources",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionSubjectId = table.Column<int>(type: "int", nullable: false),
                    Kind = table.Column<int>(type: "int", nullable: false),
                    Title = table.Column<string>(type: "varchar(150)", maxLength: 150, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Url = table.Column<string>(type: "varchar(2000)", maxLength: 2000, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Version = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionResources", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionResources_SectionSubjects_SectionSubjectId",
                        column: x => x.SectionSubjectId,
                        principalTable: "SectionSubjects",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionWeeks",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionId = table.Column<int>(type: "int", nullable: false),
                    WeekStart = table.Column<DateOnly>(type: "date", nullable: false),
                    Outcome = table.Column<int>(type: "int", nullable: false),
                    EligibleCount = table.Column<int>(type: "int", nullable: false),
                    ParticipantCount = table.Column<int>(type: "int", nullable: false),
                    TargetCount = table.Column<int>(type: "int", nullable: false),
                    FinalizedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionWeeks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionWeeks_Sections_SectionId",
                        column: x => x.SectionId,
                        principalTable: "Sections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionStreakRestores",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionWeekId = table.Column<int>(type: "int", nullable: false),
                    SectionId = table.Column<int>(type: "int", nullable: false),
                    RestoreMonth = table.Column<DateOnly>(type: "date", nullable: false),
                    RestoredAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionStreakRestores", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionStreakRestores_SectionWeeks_SectionWeekId",
                        column: x => x.SectionWeekId,
                        principalTable: "SectionWeeks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SectionStreakRestores_Sections_SectionId",
                        column: x => x.SectionId,
                        principalTable: "Sections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionWeekParticipants",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionWeekId = table.Column<int>(type: "int", nullable: false),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    DidParticipate = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    SectionTaskId = table.Column<int>(type: "int", nullable: true),
                    FirstCompletedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    FirstCompletionWasOnTime = table.Column<bool>(type: "tinyint(1)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionWeekParticipants", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionWeekParticipants_SectionTasks_SectionTaskId",
                        column: x => x.SectionTaskId,
                        principalTable: "SectionTasks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_SectionWeekParticipants_SectionWeeks_SectionWeekId",
                        column: x => x.SectionWeekId,
                        principalTable: "SectionWeeks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SectionWeekParticipants_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_SectionContentChangeRequests_SectionSubjectId_Status",
                table: "SectionContentChangeRequests",
                columns: new[] { "SectionSubjectId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_SectionContentChangeRequests_UserId",
                table: "SectionContentChangeRequests",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionResources_SectionSubjectId",
                table: "SectionResources",
                column: "SectionSubjectId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionStreakRestores_SectionId_RestoreMonth",
                table: "SectionStreakRestores",
                columns: new[] { "SectionId", "RestoreMonth" });

            migrationBuilder.CreateIndex(
                name: "IX_SectionStreakRestores_SectionWeekId",
                table: "SectionStreakRestores",
                column: "SectionWeekId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SectionWeekParticipants_SectionTaskId",
                table: "SectionWeekParticipants",
                column: "SectionTaskId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionWeekParticipants_SectionWeekId_UserId",
                table: "SectionWeekParticipants",
                columns: new[] { "SectionWeekId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SectionWeekParticipants_UserId",
                table: "SectionWeekParticipants",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionWeeks_SectionId_WeekStart",
                table: "SectionWeeks",
                columns: new[] { "SectionId", "WeekStart" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SectionContentChangeRequests");

            migrationBuilder.DropTable(
                name: "SectionResources");

            migrationBuilder.DropTable(
                name: "SectionStreakRestores");

            migrationBuilder.DropTable(
                name: "SectionWeekParticipants");

            migrationBuilder.DropTable(
                name: "SectionWeeks");
        }
    }
}
