using System.Data;
using System.Data.Common;
using System.Globalization;
using System.Text.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Xunit;

namespace LearnDO.Api.Tests;

// Provider metadata and generated SQL only. The interceptor prevents opening a DB.
public sealed class AuthenticationSchemaTests
{
    private const string Boundary = "20261025114329_AddSectionCore";

    private sealed class NoConnections : DbConnectionInterceptor
    {
        public override InterceptionResult ConnectionOpening(DbConnection connection, ConnectionEventData eventData,
            InterceptionResult result) => throw new InvalidOperationException("Schema tests must never open a database.");

        public override ValueTask<InterceptionResult> ConnectionOpeningAsync(DbConnection connection,
            ConnectionEventData eventData, InterceptionResult result, CancellationToken cancellationToken = default)
            => throw new InvalidOperationException("Schema tests must never open a database.");
    }

    private static AppDbContext Context() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseMySql("Server=127.0.0.1;Port=1;Database=learndo_schema_only;User ID=design_only;Pooling=false;Connection Timeout=1",
            new MySqlServerVersion(new Version(8, 0, 46)))
        .AddInterceptors(new NoConnections()).Options);

    private static IModel Model(AppDbContext context) => context.GetService<IDesignTimeModel>().Model;
    private static IEntityType Entity<T>(AppDbContext context) => Model(context).FindEntityType(typeof(T))!;

    private static Migration Migration(AppDbContext context, string name)
    {
        var assembly = context.GetService<IMigrationsAssembly>();
        var entry = Assert.Single(assembly.Migrations, m => m.Key.EndsWith("_" + name, StringComparison.Ordinal));
        return assembly.CreateMigration(entry.Value, context.Database.ProviderName!);
    }

    [Fact]
    public void New_migration_is_exactly_one_additive_step_after_the_eleven_preserved_migrations()
    {
        using var context = Context();
        var authenticationId = context.GetService<IMigrationsAssembly>().Migrations.Keys.Single(x => x.EndsWith("_AddStudentAuthentication", StringComparison.Ordinal));
        var ids = context.GetService<IMigrationsAssembly>().Migrations.Keys.Where(x => string.CompareOrdinal(x, authenticationId) <= 0).ToArray();
        Assert.Equal(12, ids.Length);
        Assert.Equal(Boundary, ids[^2]);
        Assert.EndsWith("_AddStudentAuthentication", ids[^1]);

        var operations = Migration(context, "AddStudentAuthentication").UpOperations;
        Assert.All(operations, o => Assert.True(o is AddColumnOperation or AddCheckConstraintOperation
            or CreateTableOperation or CreateIndexOperation, o.GetType().Name));
        var addedColumns = operations.OfType<AddColumnOperation>().ToArray();
        Assert.Equal(new[] {
            "PasswordResetTokens.CodeKeyId", "PasswordResetTokens.Generation", "PasswordResetTokens.InvalidatedAt",
            "PasswordResetTokens.Purpose", "PasswordResetTokens.RequestTokenHash", "Users.EmailConfirmedAt"
        }, addedColumns.Select(c => c.Table + "." + c.Name).Order().ToArray());
        Assert.All(addedColumns, c => {
            Assert.True(c.IsNullable); Assert.Null(c.DefaultValue); Assert.Null(c.DefaultValueSql);
        });
        Assert.Equal(new[] { "PendingRegistrations", "UserSessions" },
            operations.OfType<CreateTableOperation>().Select(t => t.Name).Order().ToArray());
        Assert.Equal(3, operations.OfType<AddCheckConstraintOperation>().Count());
        Assert.All(operations.OfType<AddCheckConstraintOperation>(), c => Assert.Equal("PasswordResetTokens", c.Table));
        Assert.Equal(3, operations.OfType<CreateIndexOperation>().Count());
        Assert.Equal(ConnectionState.Closed, context.Database.GetDbConnection().State);
    }

    [Fact]
    public void All_old_columns_indexes_foreign_keys_and_catalog_seed_rows_are_unchanged()
    {
        using var context = Context();
        var before = Migration(context, "AddSectionCore").TargetModel;
        var after = Model(context);
        Assert.Equal("utf8mb4_unicode_ci", before.GetCollation());
        Assert.Equal(before.GetCollation(), after.GetCollation());

        foreach (var oldEntity in before.GetEntityTypes())
        {
            var current = after.FindEntityType(oldEntity.Name)!;
            Assert.NotNull(current);
            Assert.Equal(oldEntity.GetTableName(), current.GetTableName());
            foreach (var oldProperty in oldEntity.GetProperties())
            {
                var property = current.FindProperty(oldProperty.Name)!;
                Assert.NotNull(property);
                Assert.Equal(oldProperty.GetColumnType(), property.GetColumnType());
                Assert.Equal(oldProperty.IsNullable, property.IsNullable);
                Assert.Equal(oldProperty.GetMaxLength(), property.GetMaxLength());
                Assert.Equal(oldProperty.GetCollation(), property.GetCollation());
                Assert.Equal(oldProperty.ValueGenerated, property.ValueGenerated);
                Assert.Equal(oldProperty.GetDefaultValueSql(), property.GetDefaultValueSql());
            }
            // Stage6C adds only these five independent nullable slots. Preserve the exact
            // original indexes/FKs below; Stage6CSchemaTests separately checks each addition.
            static bool NewEquipment(IEntityType e, IEnumerable<IProperty> properties)
            {
                var names=properties.Select(p=>p.Name).ToArray();
                return e.ClrType==typeof(Class)&&names.SequenceEqual(new[]{"UserId","PersonalSubjectId"}) || e.ClrType==typeof(UserPreferences)&&names.Length==1&&new[]{
                    nameof(UserPreferences.EquippedNameDesignId),nameof(UserPreferences.EquippedNameplateId),
                    nameof(UserPreferences.EquippedProfileBallId),nameof(UserPreferences.EquippedBannerId),
                    nameof(UserPreferences.EquippedStressObjectId)}.Contains(names[0]);
            }
            static string[] Indexes(IEntityType e) => e.GetIndexes().Where(i=>!NewEquipment(e,i.Properties)).Select(i =>
                string.Join(",", i.Properties.Select(p => p.Name)) + ":" + i.IsUnique).Order().ToArray();
            static string[] ForeignKeys(IEntityType e) => e.GetForeignKeys().Where(f=>!NewEquipment(e,f.Properties)).Select(f =>
                string.Join(",", f.Properties.Select(p => p.Name)) + "->" + f.PrincipalEntityType.Name + ":" + f.DeleteBehavior).Order().ToArray();
            static string[] Seeds(IEntityType e) => e.GetSeedData().Select(row =>
                JsonSerializer.Serialize(row.OrderBy(p => p.Key).ToDictionary(p => p.Key, p => p.Value?.ToString()))).Order().ToArray();
            Assert.Equal(Indexes(oldEntity), Indexes(current));
            Assert.Equal(ForeignKeys(oldEntity), ForeignKeys(current));
            Assert.Equal(Seeds(oldEntity), Seeds(current));
        }
        // This project seeds catalogs inside its historical migrations, not HasData.
        var shopSeed = Assert.Single(Migration(context, "AddShopItemsAndInventory").UpOperations.OfType<InsertDataOperation>());
        Assert.Equal("ShopItems", shopSeed.Table); Assert.Equal(10, shopSeed.Values.GetLength(0));
        var badgeSeed = Assert.Single(Migration(context, "AddAchievementBadgesAndClaims").UpOperations.OfType<InsertDataOperation>());
        Assert.Equal("AchievementBadges", badgeSeed.Table); Assert.Equal(21, badgeSeed.Values.GetLength(0));
    }

    [Fact]
    public void Existing_email_uniqueness_is_kept_and_pending_email_uses_the_same_collation()
    {
        using var context = Context();
        foreach (var entity in new[] { Entity<User>(context), Entity<PendingRegistration>(context) })
        {
            var email = entity.FindProperty("Email")!;
            Assert.False(email.IsNullable); Assert.Equal(255, email.GetMaxLength());
            Assert.Null(email.GetCollation()); // Inherits unchanged model/table collation.
            Assert.True(Assert.Single(entity.GetIndexes(), i => i.Properties.Select(p => p.Name).SequenceEqual(["Email"])).IsUnique);
            Assert.Null(entity.FindProperty("NormalizedEmail"));
        }
        Assert.Equal("utf8mb4_unicode_ci", Model(context).GetCollation());
        Assert.Equal(255, Entity<User>(context).FindProperty("PasswordHash")!.GetMaxLength());
        Assert.True(Entity<User>(context).FindProperty("EmailConfirmedAt")!.IsNullable);
    }

    [Fact]
    public void Lean_models_have_only_the_approved_columns_and_no_concurrency_framework()
    {
        using var context = Context();
        Assert.Equal(14, Entity<PendingRegistration>(context).GetProperties().Count());
        Assert.Equal(8, Entity<UserSession>(context).GetProperties().Count());
        Assert.Equal(12, Entity<PasswordResetToken>(context).GetProperties().Count());
        Assert.Empty(Entity<PendingRegistration>(context).GetForeignKeys());
        Assert.All(Model(context).GetEntityTypes().SelectMany(e => e.GetProperties()),
            p => Assert.Equal(p.Name=="Version" && (p.DeclaringType.ClrType==typeof(Class)||p.DeclaringType.ClrType==typeof(PersonalSubject)),p.IsConcurrencyToken));
        foreach (var name in new[] { "SecurityStamp", "ConcurrencyStamp", "AccessFailedCount", "LockoutEnd" })
            Assert.Null(Entity<User>(context).FindProperty(name));
    }

    [Theory]
    [InlineData(typeof(PendingRegistration), "RequestTokenHash", false)]
    [InlineData(typeof(PendingRegistration), "CodeMac", false)]
    [InlineData(typeof(PasswordResetToken), "RequestTokenHash", true)]
    [InlineData(typeof(UserSession), "TokenHash", false)]
    public void Verifiers_use_fixed_32_byte_binary_columns(Type type, string name, bool nullable)
    {
        using var context = Context();
        var property = Model(context).FindEntityType(type)!.FindProperty(name)!;
        Assert.Equal("binary(32)", property.GetColumnType()); Assert.Equal(nullable, property.IsNullable);
    }

    [Fact]
    public void All_authentication_timestamps_are_datetime6_without_automatic_sql_defaults()
    {
        using var context = Context();
        foreach (var type in new[] { typeof(PendingRegistration), typeof(PasswordResetToken), typeof(UserSession) })
        foreach (var property in Model(context).FindEntityType(type)!.GetProperties()
            .Where(p => (Nullable.GetUnderlyingType(p.ClrType) ?? p.ClrType) == typeof(DateTime)))
        {
            Assert.Equal("datetime(6)", property.GetColumnType());
            Assert.Null(property.GetDefaultValueSql());
        }
        Assert.Equal("datetime(6)", Entity<User>(context).FindProperty("EmailConfirmedAt")!.GetColumnType());
        Assert.Null(Entity<PasswordResetToken>(context).FindProperty("IssuedAt"));
        Assert.Null(Entity<PasswordResetToken>(context).FindProperty("ResendAvailableAt"));
    }

    [Fact]
    public void Session_digest_is_unique_and_deleting_a_user_cascades_only_to_their_sessions()
    {
        using var context = Context();
        var sessions = Entity<UserSession>(context);
        var digest = Assert.Single(sessions.GetIndexes(), i => i.Properties.Select(p => p.Name).SequenceEqual(["TokenHash"]));
        Assert.True(digest.IsUnique);
        var userIndex = Assert.Single(sessions.GetIndexes(), i => i.Properties.Select(p => p.Name).SequenceEqual(["UserId"]));
        Assert.False(userIndex.IsUnique);
        var fk = Assert.Single(sessions.GetForeignKeys());
        Assert.Equal(typeof(User).FullName, fk.PrincipalEntityType.Name); Assert.Equal(DeleteBehavior.Cascade, fk.DeleteBehavior);
        Assert.Equal("UserId", Assert.Single(fk.Properties).Name);
        var resetFk = Assert.Single(Entity<PasswordResetToken>(context).GetForeignKeys());
        Assert.Equal(DeleteBehavior.Cascade, resetFk.DeleteBehavior);
    }

    [Fact]
    public void Legacy_recovery_rows_have_no_automatic_purpose_receipt_or_generation_backfill()
    {
        using var context = Context();
        var migration = Migration(context, "AddStudentAuthentication");
        foreach (var field in new[] { "Purpose", "RequestTokenHash", "CodeKeyId", "Generation", "InvalidatedAt" })
        {
            Assert.True(Entity<PasswordResetToken>(context).FindProperty(field)!.IsNullable);
            var column = Assert.Single(migration.UpOperations.OfType<AddColumnOperation>(), c => c.Name == field);
            Assert.Null(column.DefaultValue); Assert.Null(column.DefaultValueSql);
        }
        Assert.Null(new PasswordResetToken().Purpose);
        Assert.Null(new PasswordResetToken().Generation);
        Assert.DoesNotContain(migration.UpOperations, o => o is SqlOperation or InsertDataOperation or UpdateDataOperation or DeleteDataOperation);
    }

    [Fact]
    public void Snapshot_matches_the_current_provider_model_without_connecting()
    {
        using var context = Context();
        Assert.False(context.Database.HasPendingModelChanges());
        // Preserve the original authentication checkpoint without forbidding later additive features.
        Assert.Equal(19, Migration(context, "AddStudentAuthentication").TargetModel.GetEntityTypes().Count());
        Assert.Equal(ConnectionState.Closed, context.Database.GetDbConnection().State);
        Assert.Equal(9, typeof(DbContext).Assembly.GetName().Version!.Major);
        Assert.Equal("Pomelo.EntityFrameworkCore.MySql", context.Database.ProviderName);
    }

    [Fact]
    public void Forward_sql_is_limited_to_the_approved_tables_and_one_history_insert()
    {
        using var context = Context();
        var id = context.GetService<IMigrationsAssembly>().Migrations.Keys.Single(x => x.EndsWith("_AddStudentAuthentication"));
        var sql = context.GetService<IMigrator>().GenerateScript(Boundary, id).Replace(((char)96).ToString(), "");
        Assert.Equal(2, System.Text.RegularExpressions.Regex.Matches(sql, @"CREATE TABLE ").Count);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(sql, @"INSERT INTO ").Cast<System.Text.RegularExpressions.Match>());
        Assert.Contains("INSERT INTO __EFMigrationsHistory", sql);
        Assert.Contains(id, sql);
        // ON DELETE CASCADE in the new FK is expected; data-changing statements are not.
        Assert.DoesNotMatch(@"(?im)^\s*(DROP|DELETE|UPDATE|ALTER DATABASE|CREATE DATABASE|USE)\b", sql);
        foreach (var forbidden in new[] { "utf8mb4_0900_ai_ci", "NormalizedEmail", "ShopItems", "AchievementBadges" })
            Assert.DoesNotContain(forbidden, sql, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(2, System.Text.RegularExpressions.Regex.Matches(sql, @"COLLATE=utf8mb4_unicode_ci").Count);
        Assert.Contains("MICROSECOND(CreatedAt) = 0", sql);
        Assert.Contains("DATE_ADD(CreatedAt, INTERVAL 10 MINUTE)", sql);
        Assert.Equal(ConnectionState.Closed, context.Database.GetDbConnection().State);
    }

    // Precision simulation only, not a real database/connector round trip.
    private static DateTime Persisted(DateTimeOffset value) => DateTime.SpecifyKind(
        DateTime.ParseExact(value.UtcDateTime.ToString("yyyy-MM-dd HH:mm:ss.ffffff", CultureInfo.InvariantCulture),
            "yyyy-MM-dd HH:mm:ss.ffffff", CultureInfo.InvariantCulture), DateTimeKind.Utc);

    [Fact]
    public void Recovery_created_at_rehydrates_the_code_and_supports_resend_attempt_and_one_use_limits()
    {
        var clock = new ManualTimeProvider(Fixtures.Now.AddTicks(1234567));
        using var protector = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), clock);
        var binding = Fixtures.Binding(EmailCodePurpose.PasswordRecovery, recipient: "synthetic-user-7", challenge: "synthetic-receipt-7");
        var issued = protector.Protect(binding, "000012");
        var row = new PasswordResetToken {
            Id = 7, UserId = 7, Purpose = EmailCodePurpose.PasswordRecovery, CodeKeyId = issued.Proof.KeyId,
            Generation = binding.Generation, RequestTokenHash = new byte[32],
            CodeHash = Convert.ToBase64String(issued.Proof.ExportVerifier()),
            CreatedAt = Persisted(issued.Proof.IssuedAt), ExpiresAt = Persisted(issued.Proof.ExpiresAt)
        };
        var proof = new EmailCodeProof(row.CodeKeyId, new DateTimeOffset(row.CreatedAt),
            new DateTimeOffset(row.ExpiresAt), Convert.FromBase64String(row.CodeHash));
        EmailCodeState State() => new(row.FailedAttempts, row.UsedAt.HasValue, row.InvalidatedAt.HasValue);
        Assert.True(protector.Verify(proof, binding, "000012", State()));
        Assert.Equal(0, row.CreatedAt.Ticks % TimeSpan.TicksPerSecond);
        clock.Set(proof.IssuedAt.AddSeconds(60).AddTicks(-1)); Assert.False(protector.CanResend(proof));
        clock.Advance(TimeSpan.FromTicks(1)); Assert.True(protector.CanResend(proof));
        row.FailedAttempts = 4; Assert.True(protector.Verify(proof, binding, "000012", State()));
        row.FailedAttempts = 5; Assert.False(protector.Verify(proof, binding, "000012", State()));
        row.FailedAttempts = 0; row.UsedAt = clock.GetUtcNow().UtcDateTime;
        Assert.False(protector.Verify(proof, binding, "000012", State()));
        row.UsedAt = null; row.InvalidatedAt = clock.GetUtcNow().UtcDateTime;
        Assert.False(protector.Verify(proof, binding, "000012", State()));
        row.InvalidatedAt = null; clock.Set(proof.ExpiresAt);
        Assert.False(protector.Verify(proof, binding, "000012", State()));
    }

    [Fact]
    public void Same_email_does_not_make_a_code_valid_for_a_replacement_registration_attempt()
    {
        var clock = new ManualTimeProvider(Fixtures.Now);
        using var protector = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), clock);
        var original = Fixtures.Binding(recipient: "student@example.invalid", challenge: "pending-12:receipt-A", generation: 1);
        var issued = protector.Protect(original, "000012");
        var row = new PendingRegistration {
            Id = 12, Email = "student@example.invalid", FullName = "Synthetic Student",
            PasswordHash = "synthetic-hash-not-a-password", RequestTokenHash = new byte[32],
            CodeMac = issued.Proof.ExportVerifier(), CodeKeyId = issued.Proof.KeyId, Generation = 1,
            IssuedAt = Persisted(issued.Proof.IssuedAt), ExpiresAt = Persisted(issued.Proof.ExpiresAt),
            CreatedAt = Persisted(Fixtures.Now)
        };
        var proof = new EmailCodeProof(row.CodeKeyId, new DateTimeOffset(row.IssuedAt), new DateTimeOffset(row.ExpiresAt), row.CodeMac);
        Assert.True(protector.Verify(proof, original, "000012", Fixtures.Open));
        Assert.False(protector.Verify(proof, Fixtures.Binding(recipient: row.Email, challenge: "pending-12:receipt-B"), "000012", Fixtures.Open));
        Assert.False(protector.Verify(proof, Fixtures.Binding(recipient: row.Email, challenge: "pending-12:receipt-A", generation: 2), "000012", Fixtures.Open));
        row.ConsumedAt = clock.GetUtcNow().UtcDateTime; row.PasswordHash = null;
        Assert.False(protector.Verify(proof, original, "000012",
            new(row.FailedAttempts, row.ConsumedAt.HasValue, row.InvalidatedAt.HasValue)));
    }
}

