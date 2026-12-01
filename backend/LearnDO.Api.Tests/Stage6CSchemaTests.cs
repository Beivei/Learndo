using LearnDO.Api.Data;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Xunit;
namespace LearnDO.Api.Tests;
public sealed class Stage6CSchemaTests
{
    [Fact] public void Stage6C_only_adds_nullable_slots_round_object_and_the_exact_approved_new_catalog(){
        using var db=new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseMySql("Server=127.0.0.1;Port=1;Database=schema_only;User ID=unused",new MySqlServerVersion(new Version(8,0,46))).Options);
        var assembly=db.GetService<IMigrationsAssembly>();var pair=assembly.Migrations.Single(p=>p.Key.EndsWith("_AddProfileCosmeticsAndStressObjects"));var migration=assembly.CreateMigration(pair.Value,db.Database.ProviderName!);
        var columns=migration.UpOperations.OfType<AddColumnOperation>().ToArray();Assert.Equal(6,columns.Length);Assert.All(columns,c=>Assert.True(c.IsNullable));Assert.Equal(5,columns.Count(c=>c.Table=="UserPreferences"));Assert.Single(columns,c=>c.Table=="DailyStudyMoods"&&c.Name=="StressObjectCode");
        Assert.Equal(5,migration.UpOperations.OfType<CreateIndexOperation>().Count());var fks=migration.UpOperations.OfType<AddForeignKeyOperation>().ToArray();Assert.Equal(5,fks.Length);Assert.All(fks,f=>{Assert.Equal("UserPreferences",f.Table);Assert.Equal("ShopItems",f.PrincipalTable);Assert.Equal(ReferentialAction.Restrict,f.OnDelete);});
        var insert=Assert.Single(migration.UpOperations.OfType<InsertDataOperation>());Assert.Equal("ShopItems",insert.Table);Assert.Equal(15,insert.Values.GetLength(0));
        int Column(string n)=>Array.IndexOf(insert.Columns,n);for(var row=0;row<15;row++){
            Assert.Equal(1001+row,insert.Values[row,Column("Id")]);
            var code=row<12?CosmeticCatalog.Items[row].Code:new[]{"stress_slime","stress_pancake","stress_cute_cat"}[row-12];
            var price=row<12?CosmeticCatalog.Items[row].Price:new[]{150,200,300}[row-12];
            Assert.Equal(code,insert.Values[row,Column("Code")]);Assert.Equal(price,insert.Values[row,Column("Price")]);Assert.Equal(row<12?(int)CosmeticCatalog.Items[row].Type:6,insert.Values[row,Column("ItemType")]);Assert.False((bool)insert.Values[row,Column("IsDefault")]!);
        }
        Assert.All(migration.UpOperations,o=>Assert.True(o is AddColumnOperation or CreateIndexOperation or AddForeignKeyOperation or InsertDataOperation));Assert.False(db.Database.HasPendingModelChanges());
        Assert.IsType<DeleteDataOperation>(migration.DownOperations[0]);Assert.All(migration.DownOperations.OfType<DeleteDataOperation>(),d=>Assert.Equal("ShopItems",d.Table));
    }
}
