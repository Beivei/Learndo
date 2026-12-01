using Microsoft.EntityFrameworkCore;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using LearnDO.Api.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Xunit;
namespace LearnDO.Api.Tests;
public sealed class StressCatalogOfflineTests
{
 [Fact] public void Actual_catalog_has_exactly_the_four_approved_objects_and_prices(){var items=CosmeticCatalog.Items.Where(i=>i.Type==ShopItemType.StressObject).OrderBy(i=>i.Price).ToArray();Assert.Equal(new[]{"stress_slime","stress_pancake","stress_marshmallow","stress_pop_it"},items.Select(i=>i.Code));Assert.Equal(new[]{0,200,300,400},items.Select(i=>i.Price));}
 [Fact] public void Free_entitlement_needs_no_inventory_and_retired_objects_are_ineligible(){Assert.True(StressCatalogPolicy.Free("stress_slime"));Assert.Equal(new[]{"stress_slime"},StressCatalogPolicy.Eligible([]));Assert.Equal(new[]{"stress_slime"},StressCatalogPolicy.Eligible(["stress_cute_cat","stress_coffee_cup"]));Assert.False(StressCatalogPolicy.Active("stress_coffee_cup"));Assert.False(StressCatalogPolicy.Active("stress_cute_cat"));}
 [Fact] public void Paid_eligibility_is_owned_only_and_historical_duplicates_do_not_add_choices(){Assert.Equal(new[]{"stress_slime","stress_pancake","stress_marshmallow"},StressCatalogPolicy.Eligible(["stress_pancake","stress_marshmallow","stress_marshmallow"]));Assert.False(StressCatalogPolicy.Free("stress_pop_it"));}
 [Fact] public void Retired_equipment_falls_back_without_mutating_inventory(){foreach(var code in new[]{"stress_coffee_cup","stress_cute_cat","unknown"})Assert.Equal("stress_slime",StressCatalogPolicy.Fallback(code));Assert.Equal("stress_pancake",StressCatalogPolicy.Fallback("stress_pancake"));}
 [Fact] public void Catalog_migration_preserves_inventory_points_and_existing_rows(){var ops=new UpdateApprovedStressCatalog().UpOperations;Assert.Empty(ops.OfType<DeleteDataOperation>());Assert.Empty(ops.OfType<DropTableOperation>());var insert=Assert.Single(ops.OfType<InsertDataOperation>());Assert.Equal("ShopItems",insert.Table);Assert.Equal(2,insert.Values.GetLength(0));var sql=string.Join("\n",ops.OfType<SqlOperation>().Select(o=>o.Sql));Assert.DoesNotContain("UserInventory",sql);Assert.DoesNotContain("PointTransactions",sql);Assert.DoesNotContain("UserPreferences",sql);Assert.Contains("`Price`=0",sql);Assert.Contains("`IsActive`=FALSE",sql);}
 [Fact] public void Catalog_down_refuses_deleting_new_purchase_history()=>Assert.Throws<InvalidOperationException>(()=>new UpdateApprovedStressCatalog().DownOperations);

 [Fact] public void Catalog_insert_covers_every_required_nongenerated_column_with_explicit_utc_creation_times(){
  using var db=new LearnDO.Api.Data.AppDbContext(new Microsoft.EntityFrameworkCore.DbContextOptionsBuilder<LearnDO.Api.Data.AppDbContext>()
   .UseMySql("Server=127.0.0.1;Database=learndo_design_only;User ID=not_a_login;Password=not_a_credential;",new Microsoft.EntityFrameworkCore.MySqlServerVersion(new Version(8,0,46))).Options);
  var required=db.Model.FindEntityType(typeof(ShopItem))!.GetProperties().Where(p=>!p.IsNullable&&p.ValueGenerated==Microsoft.EntityFrameworkCore.Metadata.ValueGenerated.Never&&p.FindAnnotation(Microsoft.EntityFrameworkCore.Metadata.RelationalAnnotationNames.DefaultValue)==null&&p.GetDefaultValueSql()==null).Select(p=>p.Name);
  var insert=Assert.Single(new UpdateApprovedStressCatalog().UpOperations.OfType<InsertDataOperation>());
  Assert.Empty(required.Except(insert.Columns,StringComparer.Ordinal));var at=Array.IndexOf(insert.Columns,"CreatedAt");Assert.True(at>=0);
  for(var row=0;row<insert.Values.GetLength(0);row++)Assert.Equal(DateTimeKind.Utc,Assert.IsType<DateTime>(insert.Values[row,at]).Kind);
 }
}
