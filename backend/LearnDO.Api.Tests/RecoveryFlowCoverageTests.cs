using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using LearnDO.Api.Tests.Stage3;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace LearnDO.Api.Tests;

// Test-only coverage. No application hooks; the existing restricted host owns
// every fixture, and the same opt-in/ledger guard runs before fixture writes.
public sealed partial class RecoveryFlowTests
{
    private sealed record AuthSnapshot(string PasswordHash, string Challenges, string Sessions);

    private static async Task<AuthSnapshot> Snapshot(AppDbContext db, int owner, CancellationToken ct)
    {
        var password = Assert.IsType<string>(await db.Users.AsNoTracking().Where(x => x.Id == owner).Select(x => x.PasswordHash).SingleAsync(ct));
        var challenges = await db.PasswordResetTokens.AsNoTracking().Where(x => x.UserId == owner).OrderBy(x => x.Id)
            .Select(x => new { x.Id, x.UserId, x.CodeHash, x.Purpose, x.RequestTokenHash, x.CodeKeyId,
                x.Generation, x.InvalidatedAt, x.ExpiresAt, x.UsedAt, x.FailedAttempts, x.CreatedAt }).ToArrayAsync(ct);
        var sessions = await db.UserSessions.AsNoTracking().Where(x => x.UserId == owner).OrderBy(x => x.Id).ToArrayAsync(ct);
        // Only digests are compared; no challenge/session/password values are logged.
        string Digest(object value) => Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(value)));
        return new(password, Digest(challenges), Digest(sessions));
    }

    [Fact]
    public async Task Policy_rejection_allows_corrected_password_with_same_ticket_then_consumes_once()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var h = await AuthTestHost.Start();
        var a = h.NewEmail(); var b = h.NewEmail();
        var owner = await h.Register(a); var other = await h.Register(b);
        var first = await h.Login(a); var second = await h.Login(a); var otherSession = await h.Login(b);
        var receipt = await h.Forgot(a); var grant = await Verify(h, a, receipt);
        await using var db = h.Database();
        var before = await Snapshot(db, owner.Id, ct); var beforeOther = await Snapshot(db, other.Id, ct);

        using (var rejected = await h.Post("/api/auth/password/reset-verified", Reset(a, receipt, grant.RecoveryToken, "short")))
        {
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            using var body = JsonDocument.Parse(await rejected.Content.ReadAsStringAsync(ct));
            Assert.Equal("password_rejected", body.RootElement.GetProperty("code").GetString());
        }
        Assert.True(before == await Snapshot(db, owner.Id, ct), "Policy refusal changed owner password/challenges/sessions.");
        Assert.True(beforeOther == await Snapshot(db, other.Id, ct), "Policy refusal changed the other owner.");
        Assert.True(h.Clock.GetUtcNow() < grant.ExpiresAt);

        // Deliberately reuse the very same receipt/generation/ticket, with no resend/reverify.
        using (var corrected = await h.Post("/api/auth/password/reset-verified", Reset(a, receipt, grant.RecoveryToken)))
            Assert.Equal(HttpStatusCode.OK, corrected.StatusCode);
        var after = await Snapshot(db, owner.Id, ct);
        Assert.NotEqual(before.PasswordHash, after.PasswordHash);
        Assert.NotNull((await db.PasswordResetTokens.AsNoTracking().SingleAsync(x => x.UserId == owner.Id, ct)).UsedAt);
        using (var replay = await h.Post("/api/auth/password/reset-verified", Reset(a, receipt, grant.RecoveryToken)))
            Assert.Equal(HttpStatusCode.BadRequest, replay.StatusCode);
        Assert.True(after == await Snapshot(db, owner.Id, ct), "Replay changed consumed authorization or sessions.");
        using (var me = await h.Me(first.Token)) Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
        using (var me = await h.Me(second.Token)) Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
        using (var me = await h.Me(otherSession.Token)) Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        using (var old = await h.Post("/api/auth/login", new { email = a, password = AuthTestHost.Password }))
            Assert.Equal(HttpStatusCode.Unauthorized, old.StatusCode);
        await h.Login(a, AuthTestHost.NewPassword);
    }

    [Fact]
    public async Task Delayed_verification_preserves_original_persisted_deadlines_and_caps_ticket()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var h = await AuthTestHost.Start(); var email = h.NewEmail();
        var owner = await h.Register(email); var session = await h.Login(email); var receipt = await h.Forgot(email);
        await using var db = h.Database();
        var original = await db.PasswordResetTokens.AsNoTracking().SingleAsync(x => x.UserId == owner.Id, ct);
        var before = await Snapshot(db, owner.Id, ct);
        h.Clock.Advance(TimeSpan.FromMinutes(6) + TimeSpan.FromSeconds(30));
        var grant = await Verify(h, email, receipt);
        var after = await db.PasswordResetTokens.AsNoTracking().SingleAsync(x => x.Id == original.Id, ct);
        Assert.Equal(original.CreatedAt, after.CreatedAt); Assert.Equal(original.ExpiresAt, after.ExpiresAt);
        Assert.Equal(original.FailedAttempts, after.FailedAttempts); Assert.Null(after.UsedAt); Assert.Null(after.InvalidatedAt);
        Assert.True(before == await Snapshot(db, owner.Id, ct), "Verification changed persisted authorization/session state.");
        Assert.True(grant.ServerNow > AuthUtc.Read(original.CreatedAt));
        Assert.Equal(AuthUtc.Read(original.ExpiresAt), grant.ExpiresAt);
        Assert.True(grant.ExpiresAt - grant.ServerNow > TimeSpan.Zero);
        Assert.True(grant.ExpiresAt - grant.ServerNow < TimeSpan.FromMinutes(5));
        h.Clock.Set(grant.ExpiresAt);
        using (var expired = await h.Post("/api/auth/password/reset-verified", Reset(email, receipt, grant.RecoveryToken)))
            Assert.Equal(HttpStatusCode.BadRequest, expired.StatusCode);
        Assert.True(before == await Snapshot(db, owner.Id, ct), "Deadline refusal changed persistent account state.");
        using var me = await h.Me(session.Token); Assert.Equal(HttpStatusCode.OK, me.StatusCode);
    }

    [Fact]
    public async Task Direct_fresh_forgot_invalidates_prior_ticket_without_resend_and_preserves_cooldown()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var h = await AuthTestHost.Start(); var email = h.NewEmail();
        var owner = await h.Register(email); var session = await h.Login(email);
        var oldReceipt = await h.Forgot(email); var oldGrant = await Verify(h, email, oldReceipt);
        await using var db = h.Database(); var original = await Snapshot(db, owner.Id, ct);
        var oldRow = await db.PasswordResetTokens.AsNoTracking().SingleAsync(x => x.UserId == owner.Id, ct);
        var messages = h.Mail.Count(email);
        var cold = await h.Forgot(email); // Same privacy-safe accepted response, no real resend.
        Assert.Equal(oldReceipt.Message, cold.Message); Assert.Equal(oldReceipt.Generation, cold.Generation);
        Assert.Equal(oldReceipt.RequestToken.Length, cold.RequestToken.Length);
        Assert.Equal(messages, h.Mail.Count(email));
        Assert.True(original == await Snapshot(db, owner.Id, ct), "Cooldown request changed current challenge or sessions.");

        h.Clock.Advance(TimeSpan.FromSeconds(60)); Assert.True(h.Clock.GetUtcNow() < oldGrant.ExpiresAt);
        var nextReceipt = await h.Forgot(email); // Direct request, never /password/resend.
        Assert.Equal(messages + 1, h.Mail.Count(email)); Assert.NotEqual(oldReceipt.RequestToken, nextReceipt.RequestToken);
        var rows = await db.PasswordResetTokens.AsNoTracking().Where(x => x.UserId == owner.Id).OrderBy(x => x.Id).ToArrayAsync(ct);
        Assert.Equal(2, rows.Length); Assert.NotNull(rows.Single(x => x.Id == oldRow.Id).InvalidatedAt);
        Assert.Null(rows.Single(x => x.Id == oldRow.Id).UsedAt);
        var replaced = await Snapshot(db, owner.Id, ct);
        using (var old = await h.Post("/api/auth/password/reset-verified", Reset(email, oldReceipt, oldGrant.RecoveryToken)))
            Assert.Equal(HttpStatusCode.BadRequest, old.StatusCode);
        Assert.True(replaced == await Snapshot(db, owner.Id, ct), "Invalidated old authorization changed the replacement or password.");
        var newGrant = await Verify(h, email, nextReceipt);
        using (var reset = await h.Post("/api/auth/password/reset-verified", Reset(email, nextReceipt, newGrant.RecoveryToken)))
            Assert.Equal(HttpStatusCode.OK, reset.StatusCode);
        using (var me = await h.Me(session.Token)) Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
        await h.Login(email, AuthTestHost.NewPassword);
    }

    private sealed class AfterResetFlush(Func<AppDbContext, CancellationToken, Task> check) : SaveChangesInterceptor
    {
        public int Calls { get; private set; }
        public override async ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData data, int result, CancellationToken ct = default)
        {
            Assert.IsType<AppDbContext>(data.Context); Assert.Equal(0, Calls++);
            // This is EF's completed-save event: SQL has flushed, transaction has not committed.
            await check((AppDbContext)data.Context!, ct); return result;
        }
    }

    [Fact]
    public async Task Expiry_after_reset_flush_before_commit_rolls_back_all_auth_state()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var h = await AuthTestHost.Start(); var email = h.NewEmail(); var otherEmail = h.NewEmail();
        var owner = await h.Register(email); var other = await h.Register(otherEmail);
        var first = await h.Login(email); var second = await h.Login(email); var otherSession = await h.Login(otherEmail);
        await h.Forgot(otherEmail); // Other owner's challenges must also remain unchanged.
        var key = SHA256.HashData("synthetic post-flush deadline fixture only"u8);
        var options = new StudentAuthOptions { CodeKeyId = "post-flush-test", CodeKeyBase64 = Convert.ToBase64String(key) };
        using var codes = new EmailCodeProtector(new EmailCodeOptions { CurrentKeyId = options.CodeKeyId }, new Dictionary<string, byte[]> { [options.CodeKeyId] = key }, h.Clock);
        using var grants = new RecoveryGrantProtector(options.CodeKeyId, key, h.Clock);
        using var limiter = new LoginAttemptLimiter(options);
        var credential = SessionTokenProtector.Generate(); var stamp = AuthUtc.CodeNow(h.Clock);
        await using var seed = h.Database();
        var connection = seed.Database.GetConnectionString()!; // Capture the already guarded options before any connection opens.
        PasswordResetToken Row(DateTime created) => new() { UserId = owner.Id, Purpose = EmailCodePurpose.PasswordRecovery,
            RequestTokenHash = credential.ExportVerifier(), Generation = 1, CodeKeyId = options.CodeKeyId,
            CodeHash = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)), CreatedAt = created, ExpiresAt = created.AddMinutes(10) };
        var activeOther = Row(stamp.AddSeconds(-2)); var alreadyInvalid = Row(stamp.AddSeconds(-1)); alreadyInvalid.InvalidatedAt = stamp.AddSeconds(-1);
        seed.PasswordResetTokens.AddRange(activeOther, alreadyInvalid); await seed.SaveChangesAsync(ct);
        var target = Row(stamp); seed.PasswordResetTokens.Add(target); await seed.SaveChangesAsync(ct);
        var binding = new EmailCodeBinding(EmailCodePurpose.PasswordRecovery, email, "recovery:" + target.Id + ":" + Convert.ToHexString(target.RequestTokenHash!), 1);
        var issued = codes.Issue(binding); target.CodeHash = Convert.ToBase64String(issued.Proof.ExportVerifier()); await seed.SaveChangesAsync(ct);
        var grant = grants.Issue(new(owner.Id, target.Id, email, target.RequestTokenHash!, 1, AuthUtc.Read(target.CreatedAt), AuthUtc.Read(target.ExpiresAt)));
        var deadline = grant.ExpiresAt;
        var before = await Snapshot(seed, owner.Id, ct); var beforeOther = await Snapshot(seed, other.Id, ct);
        var ownerSessions = await seed.UserSessions.Where(x => x.UserId == owner.Id).OrderBy(x => x.Id).Select(x => x.Id).ToArrayAsync(ct);
        var otherSessionId = await seed.UserSessions.Where(x => x.UserId == other.Id).Select(x => x.Id).SingleAsync(ct);
        Assert.Equal(2, ownerSessions.Length); bool observedWrites = false, observedUncommitted = false;
        var probe = new AfterResetFlush(async (context, token) =>
        {
            Assert.True(h.Clock.GetUtcNow() < deadline, "Clock expired before the completed-save boundary.");
            Assert.NotNull(context.Database.CurrentTransaction);
            using var command = context.Database.GetDbConnection().CreateCommand(); command.Transaction = context.Database.CurrentTransaction!.GetDbTransaction();
            command.CommandText = "SELECT (SELECT COUNT(*) FROM users WHERE Id=@owner AND BINARY PasswordHash<>BINARY @oldHash)," +
                "(SELECT COUNT(*) FROM passwordresettokens WHERE Id=@target AND UsedAt IS NOT NULL)," +
                "(SELECT COUNT(*) FROM passwordresettokens WHERE Id=@other AND InvalidatedAt IS NOT NULL)," +
                "(SELECT COUNT(*) FROM usersessions WHERE Id IN (@s1,@s2) AND RevokedAt IS NOT NULL)," +
                "(SELECT COUNT(*) FROM usersessions WHERE Id=@safe AND RevokedAt IS NULL)";
            void Parameter(string name, object value) { var p = command.CreateParameter(); p.ParameterName = name; p.Value = value; command.Parameters.Add(p); }
            Parameter("@owner", owner.Id); Parameter("@oldHash", before.PasswordHash); Parameter("@target", target.Id); Parameter("@other", activeOther.Id);
            Parameter("@s1", ownerSessions[0]); Parameter("@s2", ownerSessions[1]); Parameter("@safe", otherSessionId);
            await using (var reader = await command.ExecuteReaderAsync(token))
            {
                Assert.True(await reader.ReadAsync(token));
                foreach (var i in new[] { 0, 1, 2, 4 }) Assert.Equal(1L, Convert.ToInt64(reader.GetValue(i)));
                Assert.Equal(2L, Convert.ToInt64(reader.GetValue(3)));
            }
            observedWrites = true;
            // A fresh, ordinary nonlocking connection still sees the original committed state.
            await using var outside = h.Database();
            Assert.True(before == await Snapshot(outside, owner.Id, token), "Flushed reset state committed before the boundary.");
            Assert.True(beforeOther == await Snapshot(outside, other.Id, token), "Other owner's state changed before commit.");
            observedUncommitted = true; h.Clock.Set(deadline);
            Console.WriteLine($"POST_FLUSH_PROBE: flushed password/consumption/invalidation/revocations observed; separate connection sees original state; clock advanced to exact deadline.");
        });
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseMySql(connection, new MySqlServerVersion(new Version(8, 0, 46))).AddInterceptors(probe).Options);
        var passwords = new PasswordHashing(new PasswordHashingOptions(), new AuthPasswordPolicy(options.PasswordPolicy(), h.Screening));
        var service = new StudentAuthService(db, new AuthIdentityTransaction(db, NullLogger<AuthIdentityTransaction>.Instance), options, passwords, codes,
            new SessionExpiryPolicy(options.SessionPolicy(), h.Clock), h.Clock, h.Mail, limiter, new DummyPasswordHash());
        var refusal = await Assert.ThrowsAsync<AuthApiException>(async () =>
        {
            await service.ResetVerifiedAsync(new() { Email = email, RequestToken = credential.Token.Reveal(), Generation = 1, RecoveryToken = grant.Token.Reveal(), NewPassword = AuthTestHost.NewPassword, ConfirmNewPassword = AuthTestHost.NewPassword }, ct);
        });
        Assert.Equal("recovery_expired", refusal.Code); Assert.False(refusal.CommitState);
        Assert.Equal(1, probe.Calls); Assert.True(observedWrites); Assert.True(observedUncommitted);
        await using var after = h.Database();
        Assert.True(before == await Snapshot(after, owner.Id, ct), "Refused transaction failed to restore owner password/all challenges/all sessions.");
        Assert.True(beforeOther == await Snapshot(after, other.Id, ct), "Refused transaction changed other owner's state.");
        using (var me = await h.Me(first.Token)) Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        using (var me = await h.Me(second.Token)) Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        using (var me = await h.Me(otherSession.Token)) Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        using (var invalidNew = await h.Post("/api/auth/login", new { email, password = AuthTestHost.NewPassword })) Assert.Equal(HttpStatusCode.Unauthorized, invalidNew.StatusCode);
        await h.Login(email, AuthTestHost.Password); CryptographicOperations.ZeroMemory(key);
        Console.WriteLine($"POST_FLUSH_ROLLBACK: expiry refused commit; original password, all challenges and all sessions preserved.");
    }
}
