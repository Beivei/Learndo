using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddShopPreferenceKeys : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_UserPreferences_ActiveThemeId",
                table: "UserPreferences",
                column: "ActiveThemeId");

            migrationBuilder.CreateIndex(
                name: "IX_UserPreferences_EquippedBadgeId",
                table: "UserPreferences",
                column: "EquippedBadgeId");

            migrationBuilder.CreateIndex(
                name: "IX_UserPreferences_EquippedSoundId",
                table: "UserPreferences",
                column: "EquippedSoundId");

            migrationBuilder.AddForeignKey(
                name: "FK_UserPreferences_AchievementBadges_EquippedBadgeId",
                table: "UserPreferences",
                column: "EquippedBadgeId",
                principalTable: "AchievementBadges",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_UserPreferences_ShopItems_ActiveThemeId",
                table: "UserPreferences",
                column: "ActiveThemeId",
                principalTable: "ShopItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedSoundId",
                table: "UserPreferences",
                column: "EquippedSoundId",
                principalTable: "ShopItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_UserPreferences_AchievementBadges_EquippedBadgeId",
                table: "UserPreferences");

            migrationBuilder.DropForeignKey(
                name: "FK_UserPreferences_ShopItems_ActiveThemeId",
                table: "UserPreferences");

            migrationBuilder.DropForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedSoundId",
                table: "UserPreferences");

            migrationBuilder.DropIndex(
                name: "IX_UserPreferences_ActiveThemeId",
                table: "UserPreferences");

            migrationBuilder.DropIndex(
                name: "IX_UserPreferences_EquippedBadgeId",
                table: "UserPreferences");

            migrationBuilder.DropIndex(
                name: "IX_UserPreferences_EquippedSoundId",
                table: "UserPreferences");
        }
    }
}
