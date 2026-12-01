using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddShopItemsAndInventory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ShopItems",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    Code = table.Column<string>(type: "varchar(50)", maxLength: 50, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Name = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Description = table.Column<string>(type: "varchar(200)", maxLength: 200, nullable: true, collation: "utf8mb4_unicode_ci"),
                    ItemType = table.Column<int>(type: "int", nullable: false),
                    Price = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    IsDefault = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    IsActive = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShopItems", x => x.Id);
                    table.CheckConstraint("CK_ShopItems_Price_NonNegative", "`Price` >= 0");
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "UserInventory",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    ShopItemId = table.Column<int>(type: "int", nullable: false),
                    PurchasedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserInventory", x => x.Id);
                    table.ForeignKey(
                        name: "FK_UserInventory_ShopItems_ShopItemId",
                        column: x => x.ShopItemId,
                        principalTable: "ShopItems",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_UserInventory_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_ShopItems_Code",
                table: "ShopItems",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ShopItems_ItemType_SortOrder",
                table: "ShopItems",
                columns: new[] { "ItemType", "SortOrder" });

            migrationBuilder.CreateIndex(
                name: "IX_UserInventory_ShopItemId",
                table: "UserInventory",
                column: "ShopItemId");

            migrationBuilder.CreateIndex(
                name: "IX_UserInventory_UserId_ShopItemId",
                table: "UserInventory",
                columns: new[] { "UserId", "ShopItemId" },
                unique: true);

                            // ---------- Seed: the 10 approved starting shop items ----------
            // Id is left out on purpose: MySQL assigns 1 to 10 automatically.
            // ItemType: Theme = 0, Sound = 1.
            migrationBuilder.InsertData(
                table: "ShopItems",
                columns: new[]
                {
                    "Code", "Name", "Description", "ItemType",
                    "Price", "SortOrder", "IsDefault", "IsActive", "CreatedAt"
                },
                values: new object[,]
                {
                    // ----- Themes -----
                    { "theme_classic_blue", "Classic Blue",
                      "The original LearnDO look with blue and white.",
                      0, 0, 1, true, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) },
                    { "theme_lavender_dreams", "Lavender Dreams",
                      "Soft lavender colors for a calm, gentle feel.",
                      0, 250, 2, false, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) },
                    { "theme_mint_breeze", "Mint Breeze",
                      "Fresh mint colors for a light, clean look.",
                      0, 300, 3, false, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) },
                    { "theme_cosmic_galaxy", "Cosmic Galaxy",
                      "A dark space look with deep purple and navy.",
                      0, 3000, 4, false, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) },

                    // ----- Sounds -----
                    { "sound_classic_ding", "Classic Ding",
                      "A short, pleasant completion tone.",
                      1, 0, 1, true, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) },
                    { "sound_bubble_pop", "Bubble Pop",
                      "A soft, cute pop sound.",
                      1, 100, 2, false, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) },
                    { "sound_gentle_chimes", "Gentle Chimes",
                      "Calm, soothing chimes.",
                      1, 200, 3, false, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) },
                    { "sound_pixel_level_up", "Pixel Level Up",
                      "A retro game level-up effect.",
                      1, 300, 4, false, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) },
                    { "sound_victory_fanfare", "Victory Fanfare",
                      "A short, celebratory fanfare.",
                      1, 400, 5, false, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) },
                    { "sound_cosmic_echo", "Cosmic Echo",
                      "A futuristic, space-like echo effect.",
                      1, 600, 6, false, true, new DateTime(2026, 10, 23, 0, 0, 0, DateTimeKind.Utc) }
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "UserInventory");

            migrationBuilder.DropTable(
                name: "ShopItems");
        }
    }
}
