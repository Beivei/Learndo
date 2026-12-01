using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddCustomGroups : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CustomGroups",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    OwnerUserId = table.Column<int>(type: "int", nullable: false),
                    Name = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false, collation: "utf8mb4_unicode_ci"),
                    JoinCode = table.Column<string>(type: "varchar(12)", maxLength: 12, nullable: false, collation: "utf8mb4_unicode_ci"),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CustomGroups", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CustomGroups_Users_OwnerUserId",
                        column: x => x.OwnerUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "CustomGroupMembers",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    CustomGroupId = table.Column<int>(type: "int", nullable: false),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    JoinedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CustomGroupMembers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CustomGroupMembers_CustomGroups_CustomGroupId",
                        column: x => x.CustomGroupId,
                        principalTable: "CustomGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CustomGroupMembers_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "CustomGroupTasks",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    CustomGroupId = table.Column<int>(type: "int", nullable: false),
                    CreatedByUserId = table.Column<int>(type: "int", nullable: true),
                    Title = table.Column<string>(type: "varchar(150)", maxLength: 150, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Description = table.Column<string>(type: "varchar(1000)", maxLength: 1000, nullable: true, collation: "utf8mb4_unicode_ci"),
                    DueAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    DueTimeIsDefault = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    Priority = table.Column<int>(type: "int", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CustomGroupTasks", x => x.Id);
                    table.CheckConstraint("CK_CustomGroupTasks_Version", "`Version` >= 1");
                    table.ForeignKey(
                        name: "FK_CustomGroupTasks_CustomGroups_CustomGroupId",
                        column: x => x.CustomGroupId,
                        principalTable: "CustomGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CustomGroupTasks_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "CustomGroupAssignments",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    CustomGroupTaskId = table.Column<int>(type: "int", nullable: false),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    CompletedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CustomGroupAssignments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CustomGroupAssignments_CustomGroupTasks_CustomGroupTaskId",
                        column: x => x.CustomGroupTaskId,
                        principalTable: "CustomGroupTasks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CustomGroupAssignments_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_CustomGroupAssignments_CustomGroupTaskId_UserId",
                table: "CustomGroupAssignments",
                columns: new[] { "CustomGroupTaskId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CustomGroupAssignments_UserId",
                table: "CustomGroupAssignments",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_CustomGroupMembers_CustomGroupId_UserId",
                table: "CustomGroupMembers",
                columns: new[] { "CustomGroupId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CustomGroupMembers_UserId",
                table: "CustomGroupMembers",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_CustomGroups_JoinCode",
                table: "CustomGroups",
                column: "JoinCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CustomGroups_OwnerUserId",
                table: "CustomGroups",
                column: "OwnerUserId");

            migrationBuilder.CreateIndex(
                name: "IX_CustomGroupTasks_CreatedByUserId",
                table: "CustomGroupTasks",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_CustomGroupTasks_CustomGroupId",
                table: "CustomGroupTasks",
                column: "CustomGroupId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CustomGroupAssignments");

            migrationBuilder.DropTable(
                name: "CustomGroupMembers");

            migrationBuilder.DropTable(
                name: "CustomGroupTasks");

            migrationBuilder.DropTable(
                name: "CustomGroups");
        }
    }
}
