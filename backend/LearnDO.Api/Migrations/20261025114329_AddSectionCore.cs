using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddSectionCore : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Sections",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    Name = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false, collation: "utf8mb4_unicode_ci"),
                    SchoolYearStart = table.Column<int>(type: "int", nullable: false),
                    TimeZoneId = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false, collation: "utf8mb4_unicode_ci"),
                    PresidentUserId = table.Column<int>(type: "int", nullable: false),
                    NormalCapacity = table.Column<int>(type: "int", nullable: false),
                    JoinCode = table.Column<string>(type: "varchar(12)", maxLength: 12, nullable: false, collation: "utf8mb4_unicode_ci"),
                    IsJoiningClosed = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    MuteJoinRequestAlerts = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    AcademicEndsAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    ScheduledDeletionAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    ExtensionCount = table.Column<int>(type: "int", nullable: false),
                    DeletionWarningDismissedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Sections", x => x.Id);
                    table.CheckConstraint("CK_Sections_NormalCapacity_AtLeastOne", "`NormalCapacity` >= 1");
                    table.ForeignKey(
                        name: "FK_Sections_Users_PresidentUserId",
                        column: x => x.PresidentUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionMembers",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionId = table.Column<int>(type: "int", nullable: false),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    OfficerRole = table.Column<int>(type: "int", nullable: true),
                    JoinedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionMembers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionMembers_Sections_SectionId",
                        column: x => x.SectionId,
                        principalTable: "Sections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SectionMembers_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionSemesters",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionId = table.Column<int>(type: "int", nullable: false),
                    SemesterNumber = table.Column<int>(type: "int", nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false),
                    ActivatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionSemesters", x => x.Id);
                    table.CheckConstraint("CK_SectionSemesters_SemesterNumber_OneOrTwo", "`SemesterNumber` IN (1, 2)");
                    table.ForeignKey(
                        name: "FK_SectionSemesters_Sections_SectionId",
                        column: x => x.SectionId,
                        principalTable: "Sections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_SectionMembers_SectionId_UserId",
                table: "SectionMembers",
                columns: new[] { "SectionId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SectionMembers_UserId",
                table: "SectionMembers",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_Sections_JoinCode",
                table: "Sections",
                column: "JoinCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Sections_PresidentUserId",
                table: "Sections",
                column: "PresidentUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Sections_ScheduledDeletionAt",
                table: "Sections",
                column: "ScheduledDeletionAt");

            migrationBuilder.CreateIndex(
                name: "IX_SectionSemesters_SectionId_SemesterNumber",
                table: "SectionSemesters",
                columns: new[] { "SectionId", "SemesterNumber" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SectionMembers");

            migrationBuilder.DropTable(
                name: "SectionSemesters");

            migrationBuilder.DropTable(
                name: "Sections");
        }
    }
}
