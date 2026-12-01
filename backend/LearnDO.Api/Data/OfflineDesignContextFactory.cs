using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
namespace LearnDO.Api.Data;

// Explicit opt-in, no host startup, secrets, AutoDetect or database connection.
public sealed class OfflineDesignContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        if (Environment.GetEnvironmentVariable("LEARNDO_OFFLINE_SCHEMA_MODEL") != "1")
            throw new InvalidOperationException("Offline schema generation requires explicit opt-in.");
        return new(new DbContextOptionsBuilder<AppDbContext>().UseMySql(
            "Server=127.0.0.1;Database=learndo_design_only;User ID=not_a_login;Password=not_a_credential;",
            new MySqlServerVersion(new Version(8, 0, 36))).Options);
    }
}
