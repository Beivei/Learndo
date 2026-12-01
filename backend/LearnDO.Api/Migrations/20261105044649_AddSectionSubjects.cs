using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddSectionSubjects : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SectionSubjects",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionSemesterId = table.Column<int>(type: "int", nullable: false),
                    Code = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Name = table.Column<string>(type: "varchar(150)", maxLength: 150, nullable: false, collation: "utf8mb4_unicode_ci"),
                    IsDeleted = table.Column<bool>(type: "tinyint(1)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionSubjects", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionSubjects_SectionSemesters_SectionSemesterId",
                        column: x => x.SectionSemesterId,
                        principalTable: "SectionSemesters",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionClassMeetings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionSubjectId = table.Column<int>(type: "int", nullable: false),
                    Weekday = table.Column<int>(type: "int", nullable: false),
                    StartTime = table.Column<TimeOnly>(type: "time(6)", nullable: false),
                    EndTime = table.Column<TimeOnly>(type: "time(6)", nullable: false),
                    Building = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: true, collation: "utf8mb4_unicode_ci"),
                    Room = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: true, collation: "utf8mb4_unicode_ci")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionClassMeetings", x => x.Id);
                    table.CheckConstraint("CK_SectionClassMeetings_Time", "`Weekday` BETWEEN 1 AND 6 AND `StartTime` < `EndTime`");
                    table.ForeignKey(
                        name: "FK_SectionClassMeetings_SectionSubjects_SectionSubjectId",
                        column: x => x.SectionSubjectId,
                        principalTable: "SectionSubjects",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionSubjectEnrollments",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionMemberId = table.Column<int>(type: "int", nullable: false),
                    SectionSubjectId = table.Column<int>(type: "int", nullable: false),
                    SyncTasks = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    SyncSchedule = table.Column<bool>(type: "tinyint(1)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionSubjectEnrollments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionSubjectEnrollments_SectionMembers_SectionMemberId",
                        column: x => x.SectionMemberId,
                        principalTable: "SectionMembers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SectionSubjectEnrollments_SectionSubjects_SectionSubjectId",
                        column: x => x.SectionSubjectId,
                        principalTable: "SectionSubjects",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionJoinRequestSubjects",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionJoinRequestId = table.Column<int>(type: "int", nullable: false),
                    SectionSubjectId = table.Column<int>(type: "int", nullable: false),
                    IsSwitch = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    SwitchFromEnrollmentId = table.Column<int>(type: "int", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionJoinRequestSubjects", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionJoinRequestSubjects_SectionJoinRequests_SectionJoinRe~",
                        column: x => x.SectionJoinRequestId,
                        principalTable: "SectionJoinRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SectionJoinRequestSubjects_SectionSubjectEnrollments_SwitchF~",
                        column: x => x.SwitchFromEnrollmentId,
                        principalTable: "SectionSubjectEnrollments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_SectionJoinRequestSubjects_SectionSubjects_SectionSubjectId",
                        column: x => x.SectionSubjectId,
                        principalTable: "SectionSubjects",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_SectionClassMeetings_SectionSubjectId",
                table: "SectionClassMeetings",
                column: "SectionSubjectId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionJoinRequestSubjects_SectionJoinRequestId_SectionSubje~",
                table: "SectionJoinRequestSubjects",
                columns: new[] { "SectionJoinRequestId", "SectionSubjectId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SectionJoinRequestSubjects_SectionSubjectId",
                table: "SectionJoinRequestSubjects",
                column: "SectionSubjectId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionJoinRequestSubjects_SwitchFromEnrollmentId",
                table: "SectionJoinRequestSubjects",
                column: "SwitchFromEnrollmentId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionSubjectEnrollments_SectionMemberId_SectionSubjectId",
                table: "SectionSubjectEnrollments",
                columns: new[] { "SectionMemberId", "SectionSubjectId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SectionSubjectEnrollments_SectionSubjectId",
                table: "SectionSubjectEnrollments",
                column: "SectionSubjectId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionSubjects_SectionSemesterId_Code",
                table: "SectionSubjects",
                columns: new[] { "SectionSemesterId", "Code" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SectionClassMeetings");

            migrationBuilder.DropTable(
                name: "SectionJoinRequestSubjects");

            migrationBuilder.DropTable(
                name: "SectionSubjectEnrollments");

            migrationBuilder.DropTable(
                name: "SectionSubjects");
        }
    }
}
