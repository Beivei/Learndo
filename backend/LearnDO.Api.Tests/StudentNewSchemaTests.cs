using LearnDO.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Xunit;
namespace LearnDO.Api.Tests;
public sealed class StudentNewSchemaTests
{
    [Theory]
    [InlineData("AddStudentDailyMood",1)]
    [InlineData("AddCustomGroups",4)]
    [InlineData("AddSectionJoinControls",3)]
    [InlineData("AddSectionSubjects",4)]
    [InlineData("AddSectionTasks",2)]
    [InlineData("AddSectionResourcesAndStreaks",5)]
    public void New_migrations_only_create_their_own_tables_and_indexes(string name,int count)
    {
        using var db=new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseMySql("Server=127.0.0.1;Port=1;Database=schema_only;User ID=unused",new MySqlServerVersion(new Version(8,0,46))).Options);
        var assembly=db.GetService<IMigrationsAssembly>();var m=assembly.Migrations.Single(x=>x.Key.EndsWith("_"+name,StringComparison.Ordinal));var migration=assembly.CreateMigration(m.Value,db.Database.ProviderName!);
        Assert.Equal(count,migration.UpOperations.OfType<CreateTableOperation>().Count());Assert.All(migration.UpOperations,x=>Assert.True(x is CreateTableOperation or CreateIndexOperation));
        Assert.All(migration.DownOperations,x=>Assert.IsType<DropTableOperation>(x));Assert.False(db.Database.HasPendingModelChanges());
    }
}
