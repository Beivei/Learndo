using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class UpdateApprovedStressCatalog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Conflict on either reserved ID/code refuses before modifying any retained catalog item.
            migrationBuilder.InsertData(table: "ShopItems",
                columns: new[]{"Id","Code","Name","Description","ItemType","Price","IsDefault","IsActive","SortOrder","CreatedAt"},
                values: new object[,] {
                    {1016,"stress_marshmallow","Marshmallow","A soft marshmallow with a rubbery squish.",6,300,false,true,16,new System.DateTime(2026,11,19,14,34,3,System.DateTimeKind.Utc)},
                    {1017,"stress_pop_it","Pop It","Gentle silicone bubbles with a two-bubble rhythm.",6,400,false,true,17,new System.DateTime(2026,11,19,14,34,3,System.DateTimeKind.Utc)}
                });
            migrationBuilder.Sql("UPDATE `ShopItems` SET `Price`=0,`IsDefault`=TRUE,`IsActive`=TRUE WHERE `Code`='stress_slime' AND `ItemType`=6;");
            migrationBuilder.Sql("UPDATE `ShopItems` SET `Price`=200,`IsDefault`=FALSE,`IsActive`=TRUE WHERE `Code`='stress_pancake' AND `ItemType`=6;");
            migrationBuilder.Sql("UPDATE `ShopItems` SET `IsActive`=FALSE,`IsDefault`=FALSE WHERE `Code` IN ('stress_coffee_cup','stress_cute_cat') AND `ItemType`=6;");
            // Inventory, preferences, sessions and point transactions are intentionally not rewritten.
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new System.InvalidOperationException("Catalog rollback requires a separately approved ownership-preserving plan. Automatic item deletion or price/refund reversal is prohibited.");
        }
    }
}
