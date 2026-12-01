using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddStudentAuthentication : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "EmailConfirmedAt",
                table: "Users",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CodeKeyId",
                table: "PasswordResetTokens",
                type: "varchar(32)",
                maxLength: 32,
                nullable: true,
                collation: "utf8mb4_unicode_ci");

            migrationBuilder.AddColumn<int>(
                name: "Generation",
                table: "PasswordResetTokens",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "InvalidatedAt",
                table: "PasswordResetTokens",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Purpose",
                table: "PasswordResetTokens",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<byte[]>(
                name: "RequestTokenHash",
                table: "PasswordResetTokens",
                type: "binary(32)",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "PendingRegistrations",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    Email = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: false, collation: "utf8mb4_unicode_ci"),
                    FullName = table.Column<string>(type: "varchar(150)", maxLength: 150, nullable: false, collation: "utf8mb4_unicode_ci"),
                    PasswordHash = table.Column<string>(type: "varchar(255)", maxLength: 255, nullable: true, collation: "utf8mb4_unicode_ci"),
                    RequestTokenHash = table.Column<byte[]>(type: "binary(32)", nullable: false),
                    CodeMac = table.Column<byte[]>(type: "binary(32)", nullable: false),
                    CodeKeyId = table.Column<string>(type: "varchar(32)", maxLength: 32, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Generation = table.Column<int>(type: "int", nullable: false),
                    FailedAttempts = table.Column<int>(type: "int", nullable: false),
                    IssuedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    ExpiresAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    ConsumedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    InvalidatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PendingRegistrations", x => x.Id);
                    table.CheckConstraint("CK_PendingRegistrations_CodeWindow", "MICROSECOND(`IssuedAt`) = 0 AND `ExpiresAt` = DATE_ADD(`IssuedAt`, INTERVAL 10 MINUTE)");
                    table.CheckConstraint("CK_PendingRegistrations_FailedAttempts", "`FailedAttempts` BETWEEN 0 AND 5");
                    table.CheckConstraint("CK_PendingRegistrations_Generation", "`Generation` >= 1");
                    table.CheckConstraint("CK_PendingRegistrations_PasswordHash", "`PasswordHash` IS NOT NULL OR `ConsumedAt` IS NOT NULL OR `InvalidatedAt` IS NOT NULL");
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "UserSessions",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    TokenHash = table.Column<byte[]>(type: "binary(32)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    LastSeenAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    IdleExpiresAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    AbsoluteExpiresAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    RevokedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserSessions", x => x.Id);
                    table.CheckConstraint("CK_UserSessions_RevokedAt", "`RevokedAt` IS NULL OR `RevokedAt` >= `CreatedAt`");
                    table.CheckConstraint("CK_UserSessions_TimeWindow", "`CreatedAt` <= `LastSeenAt` AND `LastSeenAt` < `IdleExpiresAt` AND `IdleExpiresAt` <= `AbsoluteExpiresAt`");
                    table.ForeignKey(
                        name: "FK_UserSessions_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PasswordResetTokens_ChallengeMetadata",
                table: "PasswordResetTokens",
                sql: "(`Purpose` IS NULL AND `RequestTokenHash` IS NULL AND `CodeKeyId` IS NULL AND `Generation` IS NULL) OR (`Purpose` IS NOT NULL AND `Purpose` IN (1, 2) AND `RequestTokenHash` IS NOT NULL AND `CodeKeyId` IS NOT NULL AND CHAR_LENGTH(`CodeKeyId`) >= 1 AND `Generation` IS NOT NULL AND `Generation` >= 1)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PasswordResetTokens_CodeWindow",
                table: "PasswordResetTokens",
                sql: "`Purpose` IS NULL OR (MICROSECOND(`CreatedAt`) = 0 AND `ExpiresAt` = DATE_ADD(`CreatedAt`, INTERVAL 10 MINUTE))");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PasswordResetTokens_FailedAttempts",
                table: "PasswordResetTokens",
                sql: "`Purpose` IS NULL OR `FailedAttempts` BETWEEN 0 AND 5");

            migrationBuilder.CreateIndex(
                name: "IX_PendingRegistrations_Email",
                table: "PendingRegistrations",
                column: "Email",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_UserSessions_TokenHash",
                table: "UserSessions",
                column: "TokenHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_UserSessions_UserId",
                table: "UserSessions",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PendingRegistrations");

            migrationBuilder.DropTable(
                name: "UserSessions");

            migrationBuilder.DropCheckConstraint(
                name: "CK_PasswordResetTokens_ChallengeMetadata",
                table: "PasswordResetTokens");

            migrationBuilder.DropCheckConstraint(
                name: "CK_PasswordResetTokens_CodeWindow",
                table: "PasswordResetTokens");

            migrationBuilder.DropCheckConstraint(
                name: "CK_PasswordResetTokens_FailedAttempts",
                table: "PasswordResetTokens");

            migrationBuilder.DropColumn(
                name: "EmailConfirmedAt",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "CodeKeyId",
                table: "PasswordResetTokens");

            migrationBuilder.DropColumn(
                name: "Generation",
                table: "PasswordResetTokens");

            migrationBuilder.DropColumn(
                name: "InvalidatedAt",
                table: "PasswordResetTokens");

            migrationBuilder.DropColumn(
                name: "Purpose",
                table: "PasswordResetTokens");

            migrationBuilder.DropColumn(
                name: "RequestTokenHash",
                table: "PasswordResetTokens");
        }
    }
}
