using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddProfileCosmeticsAndStressObjects : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "EquippedBannerId",
                table: "UserPreferences",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "EquippedNameDesignId",
                table: "UserPreferences",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "EquippedNameplateId",
                table: "UserPreferences",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "EquippedProfileBallId",
                table: "UserPreferences",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "EquippedStressObjectId",
                table: "UserPreferences",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StressObjectCode",
                table: "DailyStudyMoods",
                type: "varchar(50)",
                maxLength: 50,
                nullable: true,
                collation: "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_UserPreferences_EquippedBannerId",
                table: "UserPreferences",
                column: "EquippedBannerId");

            migrationBuilder.CreateIndex(
                name: "IX_UserPreferences_EquippedNameDesignId",
                table: "UserPreferences",
                column: "EquippedNameDesignId");

            migrationBuilder.CreateIndex(
                name: "IX_UserPreferences_EquippedNameplateId",
                table: "UserPreferences",
                column: "EquippedNameplateId");

            migrationBuilder.CreateIndex(
                name: "IX_UserPreferences_EquippedProfileBallId",
                table: "UserPreferences",
                column: "EquippedProfileBallId");

            migrationBuilder.CreateIndex(
                name: "IX_UserPreferences_EquippedStressObjectId",
                table: "UserPreferences",
                column: "EquippedStressObjectId");

            migrationBuilder.AddForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedBannerId",
                table: "UserPreferences",
                column: "EquippedBannerId",
                principalTable: "ShopItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedNameDesignId",
                table: "UserPreferences",
                column: "EquippedNameDesignId",
                principalTable: "ShopItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedNameplateId",
                table: "UserPreferences",
                column: "EquippedNameplateId",
                principalTable: "ShopItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedProfileBallId",
                table: "UserPreferences",
                column: "EquippedProfileBallId",
                principalTable: "ShopItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedStressObjectId",
                table: "UserPreferences",
                column: "EquippedStressObjectId",
                principalTable: "ShopItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
            // Exact starting catalog approved together on November5; no balance/inventory seeds.
            migrationBuilder.InsertData(
                table: "ShopItems",
                columns: new[] { "Id", "Code", "Name", "Description", "ItemType", "Price", "SortOrder", "IsDefault", "IsActive", "CreatedAt" },
                values: new object[,] {
                    { 1001, "name_starlight", "Starlight Name Design", "A deep-violet name with a soft starlight accent.", 2, 150, 1, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1002, "nameplate_crescent", "Crescent Nameplate", "A quiet crescent and a midnight-sky nameplate.", 3, 250, 2, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1003, "ball_lunar_orbit", "Lunar Orbit Profile Ball", "A small moon circles your profile icon.", 4, 450, 3, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1004, "banner_night_sky", "Night Sky Banner", "Slow stars drift through an original midnight sky.", 5, 650, 4, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1005, "name_pastel", "Pastel Name Design", "A warm berry name with a gentle pastel accent.", 2, 150, 5, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1006, "nameplate_notebook", "Notebook Nameplate", "Cream paper, a tiny bookmark and room for your name.", 3, 250, 6, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1007, "ball_bubble_halo", "Bubble Halo Profile Ball", "Soft mint and pink bubbles float around your icon.", 4, 450, 7, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1008, "banner_floating_clouds", "Floating Clouds Banner", "Gentle clouds pass through a soft morning sky.", 5, 650, 8, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1009, "name_pixel", "Pixel Name Design", "A crisp arcade-inspired name style.", 2, 150, 9, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1010, "nameplate_arcade", "Arcade Nameplate", "An original pixel frame in cheerful arcade colors.", 3, 250, 10, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1011, "ball_pixel_pulse", "Pixel Pulse Profile Ball", "Tiny pixel lights pulse around your icon.", 4, 450, 11, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1012, "banner_pixel_garden", "Pixel Garden Banner", "A small pixel garden sways beneath a digital sky.", 5, 650, 12, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1013, "stress_slime", "Slime", "A soft little slime that squishes with a tap.", 6, 150, 13, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1014, "stress_pancake", "Pancake", "A cozy pancake with a gentle wobble.", 6, 200, 14, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) },
                    { 1015, "stress_cute_cat", "Cute Cat", "A sleepy cat with a tiny ear-and-face reaction.", 6, 300, 15, false, true, new DateTime(2026,11,5,0,0,0,DateTimeKind.Utc) }
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // These RESTRICT-protected catalog deletions precede DDL: owned/equipped items refuse downgrade.
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1001);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1002);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1003);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1004);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1005);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1006);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1007);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1008);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1009);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1010);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1011);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1012);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1013);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1014);
            migrationBuilder.DeleteData(table: "ShopItems", keyColumn: "Id", keyValue: 1015);

            migrationBuilder.DropForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedBannerId",
                table: "UserPreferences");

            migrationBuilder.DropForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedNameDesignId",
                table: "UserPreferences");

            migrationBuilder.DropForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedNameplateId",
                table: "UserPreferences");

            migrationBuilder.DropForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedProfileBallId",
                table: "UserPreferences");

            migrationBuilder.DropForeignKey(
                name: "FK_UserPreferences_ShopItems_EquippedStressObjectId",
                table: "UserPreferences");

            migrationBuilder.DropIndex(
                name: "IX_UserPreferences_EquippedBannerId",
                table: "UserPreferences");

            migrationBuilder.DropIndex(
                name: "IX_UserPreferences_EquippedNameDesignId",
                table: "UserPreferences");

            migrationBuilder.DropIndex(
                name: "IX_UserPreferences_EquippedNameplateId",
                table: "UserPreferences");

            migrationBuilder.DropIndex(
                name: "IX_UserPreferences_EquippedProfileBallId",
                table: "UserPreferences");

            migrationBuilder.DropIndex(
                name: "IX_UserPreferences_EquippedStressObjectId",
                table: "UserPreferences");

            migrationBuilder.DropColumn(
                name: "EquippedBannerId",
                table: "UserPreferences");

            migrationBuilder.DropColumn(
                name: "EquippedNameDesignId",
                table: "UserPreferences");

            migrationBuilder.DropColumn(
                name: "EquippedNameplateId",
                table: "UserPreferences");

            migrationBuilder.DropColumn(
                name: "EquippedProfileBallId",
                table: "UserPreferences");

            migrationBuilder.DropColumn(
                name: "EquippedStressObjectId",
                table: "UserPreferences");

            migrationBuilder.DropColumn(
                name: "StressObjectCode",
                table: "DailyStudyMoods");
        }
    }
}
