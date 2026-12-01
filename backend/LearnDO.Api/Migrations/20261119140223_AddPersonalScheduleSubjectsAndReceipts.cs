using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddPersonalScheduleSubjectsAndReceipts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "PersonalSubjectId",
                table: "Classes",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Version",
                table: "Classes",
                type: "int",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.CreateTable(
                name: "PersonalSubjects",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    Code = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Name = table.Column<string>(type: "varchar(150)", maxLength: 150, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Professor = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: true, collation: "utf8mb4_unicode_ci"),
                    Version = table.Column<int>(type: "int", nullable: false, defaultValue: 1)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PersonalSubjects", x => x.Id);
                    table.UniqueConstraint("AK_PersonalSubjects_UserId_Id", x => new { x.UserId, x.Id });
                    table.CheckConstraint("CK_PersonalSubjects_Version", "`Version` >= 1");
                    table.ForeignKey(
                        name: "FK_PersonalSubjects_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "ScheduleOperationReceipts",
                columns: table => new
                {
                    UserId = table.Column<int>(type: "int", nullable: false),
                    OperationId = table.Column<string>(type: "varchar(36)", maxLength: 36, nullable: false, collation: "ascii_bin").Annotation("MySql:CharSet", "ascii"),
                    RequestHash = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false, collation: "ascii_bin").Annotation("MySql:CharSet", "ascii"),
                    Kind = table.Column<string>(type: "varchar(30)", maxLength: 30, nullable: false, collation: "utf8mb4_unicode_ci"),
                    CommittedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    ResultJson = table.Column<string>(type: "varchar(16000)", maxLength: 16000, nullable: true, collation: "utf8mb4_unicode_ci")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ScheduleOperationReceipts", x => new { x.UserId, x.OperationId });
                    table.ForeignKey(
                        name: "FK_ScheduleOperationReceipts_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            // Conservative one-to-one backfill: IDs and original Class values are untouched.
            migrationBuilder.Sql("INSERT INTO `PersonalSubjects` (`Id`,`UserId`,`Code`,`Name`,`Professor`,`Version`) SELECT `Id`,`UserId`,`CourseCode`,`CourseName`,`ProfessorName`,1 FROM `Classes`;");
            migrationBuilder.Sql("UPDATE `Classes` SET `PersonalSubjectId`=`Id`;");
            migrationBuilder.AlterColumn<int>(name: "PersonalSubjectId", table: "Classes", type: "int", nullable: false, oldClrType: typeof(int), oldType: "int", oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Classes_UserId_PersonalSubjectId",
                table: "Classes",
                columns: new[] { "UserId", "PersonalSubjectId" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_Classes_Version",
                table: "Classes",
                sql: "`Version` >= 1");

            migrationBuilder.CreateIndex(
                name: "IX_ScheduleOperationReceipts_CommittedAt",
                table: "ScheduleOperationReceipts",
                column: "CommittedAt");

            migrationBuilder.AddForeignKey(
                name: "FK_Classes_PersonalSubjects_UserId_PersonalSubjectId",
                table: "Classes",
                columns: new[] { "UserId", "PersonalSubjectId" },
                principalTable: "PersonalSubjects",
                principalColumns: new[] { "UserId", "Id" },
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new InvalidOperationException("Personal Schedule rollback requires a separately approved data and replay-receipt recovery plan. Automatic Down is prohibited.");
        }
    }
}
