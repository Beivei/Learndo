using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddRewardResetTime : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<TimeOnly>(
                name: "DailyRewardResetTime",
                table: "UserPreferences",
                type: "time(6)",
                nullable: false,
                defaultValue: new TimeOnly(0, 0, 0));

            migrationBuilder.AddColumn<TimeOnly>(
                name: "PendingDailyRewardResetTime",
                table: "UserPreferences",
                type: "time(6)",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "PendingResetEffectiveAt",
                table: "UserPreferences",
                type: "datetime(6)",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DailyRewardResetTime",
                table: "UserPreferences");

            migrationBuilder.DropColumn(
                name: "PendingDailyRewardResetTime",
                table: "UserPreferences");

            migrationBuilder.DropColumn(
                name: "PendingResetEffectiveAt",
                table: "UserPreferences");
        }
    }
}
