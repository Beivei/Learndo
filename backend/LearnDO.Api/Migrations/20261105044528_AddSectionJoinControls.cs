using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddSectionJoinControls : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SectionBlockedUsers",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionId = table.Column<int>(type: "int", nullable: false),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    RemovedByUserId = table.Column<int>(type: "int", nullable: true),
                    Reason = table.Column<string>(type: "varchar(300)", maxLength: 300, nullable: false, collation: "utf8mb4_unicode_ci"),
                    RemovedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    NoticeDismissedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    ReturnPermittedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionBlockedUsers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SectionBlockedUsers_Sections_SectionId",
                        column: x => x.SectionId,
                        principalTable: "Sections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SectionBlockedUsers_Users_RemovedByUserId",
                        column: x => x.RemovedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_SectionBlockedUsers_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionJoinRequests",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionId = table.Column<int>(type: "int", nullable: false),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    SectionSemesterId = table.Column<int>(type: "int", nullable: true),
                    Status = table.Column<int>(type: "int", nullable: false),
                    SubmissionNumber = table.Column<int>(type: "int", nullable: false),
                    ChoicesVersion = table.Column<int>(type: "int", nullable: false),
                    RequestedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    DecidedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    LastAlertedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionJoinRequests", x => x.Id);
                    table.CheckConstraint("CK_SectionJoinRequests_ChoicesVersion", "`ChoicesVersion` >= 1");
                    table.CheckConstraint("CK_SectionJoinRequests_SubmissionNumber", "`SubmissionNumber` >= 1");
                    table.ForeignKey(
                        name: "FK_SectionJoinRequests_SectionSemesters_SectionSemesterId",
                        column: x => x.SectionSemesterId,
                        principalTable: "SectionSemesters",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_SectionJoinRequests_Sections_SectionId",
                        column: x => x.SectionId,
                        principalTable: "Sections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SectionJoinRequests_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "SectionMemberSemesterStatuses",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    SectionMemberId = table.Column<int>(type: "int", nullable: false),
                    SectionSemesterId = table.Column<int>(type: "int", nullable: false),
                    Choice = table.Column<int>(type: "int", nullable: false),
                    RemindAfter = table.Column<DateTime>(type: "datetime(6)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SectionMemberSemesterStatuses", x => x.Id);
                    table.CheckConstraint("CK_SectionMemberSemesterStatuses_Choice_RemindAfter", "(`Choice` = 0 AND `RemindAfter` IS NOT NULL) OR (`Choice` = 1 AND `RemindAfter` IS NULL)");
                    table.ForeignKey(
                        name: "FK_SectionMemberSemesterStatuses_SectionMembers_SectionMemberId",
                        column: x => x.SectionMemberId,
                        principalTable: "SectionMembers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SectionMemberSemesterStatuses_SectionSemesters_SectionSemest~",
                        column: x => x.SectionSemesterId,
                        principalTable: "SectionSemesters",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_SectionBlockedUsers_RemovedByUserId",
                table: "SectionBlockedUsers",
                column: "RemovedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionBlockedUsers_SectionId_UserId",
                table: "SectionBlockedUsers",
                columns: new[] { "SectionId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SectionBlockedUsers_UserId",
                table: "SectionBlockedUsers",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionJoinRequests_SectionId_Status",
                table: "SectionJoinRequests",
                columns: new[] { "SectionId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_SectionJoinRequests_SectionId_UserId",
                table: "SectionJoinRequests",
                columns: new[] { "SectionId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SectionJoinRequests_SectionSemesterId",
                table: "SectionJoinRequests",
                column: "SectionSemesterId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionJoinRequests_UserId",
                table: "SectionJoinRequests",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_SectionMemberSemesterStatuses_SectionMemberId_SectionSemeste~",
                table: "SectionMemberSemesterStatuses",
                columns: new[] { "SectionMemberId", "SectionSemesterId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SectionMemberSemesterStatuses_SectionSemesterId",
                table: "SectionMemberSemesterStatuses",
                column: "SectionSemesterId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SectionBlockedUsers");

            migrationBuilder.DropTable(
                name: "SectionJoinRequests");

            migrationBuilder.DropTable(
                name: "SectionMemberSemesterStatuses");
        }
    }
}
