#if LEARNDO_ISOLATED_PREPARATION
using System.Reflection;
using Microsoft.EntityFrameworkCore.Migrations;
using LearnDO.Api.Authentication;
using MySqlConnector;

namespace LearnDO.Api.Development;

// Current phone-test policy. Historical trial comparators/fixtures remain unchanged.
public static class DiscoveryTestDatabasePolicy
{
    public const string ServerUuid="4fc63891-11a4-4ce9-8c37-b4b251bd9150";
    public static string[] ExpectedGrants => [
        "GRANT USAGE ON *.* TO `ld_auth_study`@`localhost`",
        "GRANT SELECT, INSERT, UPDATE, DELETE ON `learndo\\_auth\\_study`.* TO `ld_auth_study`@`localhost`"];
    public static bool GrantsMatch(IEnumerable<string> rows)=>rows.Order(StringComparer.Ordinal).SequenceEqual(ExpectedGrants.Order(StringComparer.Ordinal),StringComparer.Ordinal);
    public static bool IdentityMatches(string? database,string? account,string? uuid,string? host,string? port,string? roles,
        string? mandatory,string? automaticRoles,string? partialRevokes,string? casing)=>
        database==IsolatedStartup.DatabaseName&&account==IsolatedStartup.DatabaseLogin+"@localhost"&&uuid==ServerUuid
        &&string.Equals(host,Environment.MachineName,StringComparison.OrdinalIgnoreCase)&&port=="3306"
        &&roles=="NONE"&&mandatory==""&&automaticRoles=="0"&&partialRevokes=="0"&&casing=="1";

    // Called only AFTER activation/private/certificate gates. No writes, retries, schema changes or production probes.
    public static void Verify(SensitiveValue connection)
    {
        using var sql=new MySqlConnection(IsolatedStartup.ValidateConnection(connection.Reveal()).Reveal());sql.Open();
        using var transaction=sql.BeginTransaction(System.Data.IsolationLevel.RepeatableRead,true);
        using(var c=new MySqlCommand("SELECT DATABASE(),CURRENT_USER(),@@server_uuid,@@hostname,@@port,CURRENT_ROLE(),@@GLOBAL.mandatory_roles,@@GLOBAL.activate_all_roles_on_login,@@GLOBAL.partial_revokes,@@lower_case_table_names",sql,transaction))
        using(var r=c.ExecuteReader()) {
            if(!r.Read()||!IdentityMatches(r.GetString(0),r.GetString(1),r.GetString(2),r.GetString(3),r.GetValue(4).ToString(),r.GetString(5),r.GetString(6),r.GetValue(7).ToString(),r.GetValue(8).ToString(),r.GetValue(9).ToString()))
                throw new DiscoveryTestStartupException("database_identity_mismatch");
        }
        var grants=new List<string>();
        using(var c=new MySqlCommand("SHOW GRANTS FOR CURRENT_USER()",sql,transaction))using(var r=c.ExecuteReader())while(r.Read())grants.Add(r.GetString(0));
        if(!GrantsMatch(grants))throw new DiscoveryTestStartupException("unexpected_clone_permissions");
        // Aggregate fixture check only, after grants/identity. No row/password/token values logged.
        using(var c=new MySqlCommand("SELECT COUNT(*),COUNT(IF(Id=134 AND EmailConfirmedAt IS NOT NULL AND UPPER(SHA2(Email,256))=@email AND UPPER(SHA2(FullName,256))=@name,1,NULL)) FROM users",sql,transaction)) {
            c.Parameters.AddWithValue("@email","EBEB6B0FA5123D1E74369ADCB67644BA8A8CDEAB95B6DE1E191D01F2E4820A68");
            c.Parameters.AddWithValue("@name","62EF3E3273C36C8C69A22815C71255B8946B0F81AEA7C3B77C03A51DB90475CF");
            using var r=c.ExecuteReader();if(!r.Read()||r.GetInt64(0)!=1||r.IsDBNull(1)||r.GetInt64(1)!=1)throw new DiscoveryTestStartupException("synthetic_fixture_mismatch");
        }
        using(var c=new MySqlCommand("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND ENGINE='InnoDB'",sql,transaction))
            if(Convert.ToInt32(c.ExecuteScalar())!=39)throw new DiscoveryTestStartupException("schema_mismatch");
        var expected=typeof(IsolatedStartup).Assembly.GetTypes().Select(t=>t.GetCustomAttribute<MigrationAttribute>()?.Id).Where(x=>x is not null).Order(StringComparer.Ordinal).ToArray();
        var applied=new List<string>();
        using(var c=new MySqlCommand("SELECT MigrationId FROM __efmigrationshistory ORDER BY MigrationId",sql,transaction))using(var r=c.ExecuteReader())while(r.Read())applied.Add(r.GetString(0));
        if(expected.Length!=20||!applied.SequenceEqual(expected,StringComparer.Ordinal))throw new DiscoveryTestStartupException("migration_mismatch");
        using(var c=new MySqlCommand("SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA=DATABASE() AND REFERENCED_TABLE_SCHEMA IS NOT NULL AND REFERENCED_TABLE_SCHEMA<>DATABASE()",sql,transaction))
            if(Convert.ToInt32(c.ExecuteScalar())!=0)throw new DiscoveryTestStartupException("cross_schema_relationship");
        transaction.Rollback();
    }
}
#endif
