using System.Globalization;
using System.Security.Cryptography;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Authentication;

public sealed partial class StudentAuthService(
    AppDbContext db, AuthIdentityTransaction unit, StudentAuthOptions options,
    PasswordHashing passwords, EmailCodeProtector codes, SessionExpiryPolicy expiry,
    TimeProvider clock, IEmailCodeSender emailSender, LoginAttemptLimiter loginLimiter, DummyPasswordHash dummy)
{
    private static AccountProfile Profile(User user) => new(user.Id, user.Email, user.FullName, user.TimeZoneId);
    private void RequireMail()
    {
        if (!emailSender.IsConfigured) throw AuthApiException.Unavailable();
    }
    private async Task SendAsync(string recipient, EmailCodePurpose purpose, IssuedEmailCode issued, CancellationToken token)
    {
        try { await emailSender.SendAsync(new EmailCodeDelivery(recipient, purpose, issued.Code), token); }
        catch (OperationCanceledException) when (token.IsCancellationRequested) { throw new OperationCanceledException(token); }
        catch { throw AuthApiException.Unavailable(); }
    }
    private async Task<User?> UserForUpdate(string email, CancellationToken token) =>
        (await db.Users.FromSqlInterpolated($"SELECT * FROM Users WHERE Email = {email} FOR UPDATE").ToListAsync(token)).SingleOrDefault();
    private async Task<PendingRegistration?> PendingForUpdate(string email, CancellationToken token) =>
        (await db.PendingRegistrations.FromSqlInterpolated($"SELECT * FROM PendingRegistrations WHERE Email = {email} FOR UPDATE").ToListAsync(token)).SingleOrDefault();
    private async Task<PasswordResetToken?> RecoveryForUpdate(int userId, CancellationToken token) =>
        (await db.PasswordResetTokens.FromSqlInterpolated(
            $"SELECT * FROM PasswordResetTokens WHERE UserId = {userId} AND Purpose = {2} ORDER BY Id DESC LIMIT 1 FOR UPDATE")
            .ToListAsync(token)).SingleOrDefault();
    private static EmailCodeBinding Binding(string kind, int id, string email, byte[] receipt, int generation, EmailCodePurpose purpose) =>
        new(purpose, email, kind + ":" + id.ToString(CultureInfo.InvariantCulture) + ":" + Convert.ToHexString(receipt), generation);
    private static EmailCodeBinding RegistrationBinding(PendingRegistration p) =>
        Binding("pending", p.Id, p.Email, p.RequestTokenHash, p.Generation, EmailCodePurpose.RegistrationVerification);
    private static EmailCodeBinding RecoveryBinding(PasswordResetToken p, string email) =>
        Binding("recovery", p.Id, email, p.RequestTokenHash!, p.Generation!.Value, EmailCodePurpose.PasswordRecovery);
    private static EmailCodeProof RegistrationProof(PendingRegistration p) =>
        new(p.CodeKeyId, AuthUtc.Read(p.IssuedAt), AuthUtc.Read(p.ExpiresAt), p.CodeMac);
    private static EmailCodeProof RecoveryProof(PasswordResetToken p) =>
        new(p.CodeKeyId!, AuthUtc.Read(p.CreatedAt), AuthUtc.Read(p.ExpiresAt), Convert.FromBase64String(p.CodeHash));
    private static bool ReceiptMatches(string? raw, byte[]? hash) =>
        hash is { Length: 32 } && SessionTokenProtector.Verify(raw, hash);
    private static CodeReceipt Receipt(SessionCredential receipt, int generation = 1) => new(receipt.Token.Reveal(), generation);
    private void RequireCooldown(DateTime issued)
    {
        var ready = AuthUtc.Read(issued) + TimeSpan.FromSeconds(60);
        var remaining = ready - clock.GetUtcNow();
        if (remaining > TimeSpan.Zero)
            throw new AuthApiException(429, "resend_cooldown", "Please wait before requesting another code.",
                retryAfterSeconds: Math.Max(1, (int)Math.Ceiling(remaining.TotalSeconds)));
    }
    private static bool RecoveryMetadataValid(PasswordResetToken? p) =>
        p is { Purpose: EmailCodePurpose.PasswordRecovery, RequestTokenHash.Length: 32, Generation: >= 1 }
        && !string.IsNullOrEmpty(p.CodeKeyId) && p.FailedAttempts is >= 0 and <= 5;
    private async Task InvalidateOtherRecovery(int userId, int exceptId, CancellationToken token)
    {
        var now = AuthUtc.Now(clock);
        await db.PasswordResetTokens.Where(p => p.UserId == userId && p.Purpose == EmailCodePurpose.PasswordRecovery
            && p.Id != exceptId && p.UsedAt == null && p.InvalidatedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.InvalidatedAt, (DateTime?)now), token);
    }
    private void VerifyPendingCode(PendingRegistration pending, VerifyCodeRequest request)
    {
        if (!ReceiptMatches(request.RequestToken, pending.RequestTokenHash) || request.Generation != pending.Generation
            || pending.ConsumedAt != null || pending.InvalidatedAt != null || pending.PasswordHash == null)
            throw AuthApiException.InvalidCode();
        if (clock.GetUtcNow() >= AuthUtc.Read(pending.ExpiresAt))
        {
            // The expired generation is unusable by the clock. Keep this
            // attempt's hash so its owner can request a fresh generation.
            throw AuthApiException.InvalidCode();
        }
        if (!codes.Verify(RegistrationProof(pending), RegistrationBinding(pending), request.Code,
            new EmailCodeState(pending.FailedAttempts, false, false)))
        {
            if (pending.FailedAttempts < 5) pending.FailedAttempts++;
            throw AuthApiException.InvalidCode(commit: true);
        }
    }
    private void VerifyRecoveryCode(PasswordResetToken? challenge, User user, VerifyCodeRequest request)
    {
        if (!RecoveryMetadataValid(challenge) || !ReceiptMatches(request.RequestToken, challenge!.RequestTokenHash)
            || request.Generation != challenge.Generation || challenge.UsedAt != null || challenge.InvalidatedAt != null)
            throw AuthApiException.InvalidCode();
        if (clock.GetUtcNow() >= AuthUtc.Read(challenge.ExpiresAt))
        {
            challenge.InvalidatedAt = AuthUtc.Now(clock);
            throw AuthApiException.InvalidCode(commit: true);
        }
        bool valid;
        try { valid = codes.Verify(RecoveryProof(challenge), RecoveryBinding(challenge, user.Email), request.Code,
            new EmailCodeState(challenge.FailedAttempts, false, false)); }
        catch (ArgumentException) { valid = false; }
        catch (FormatException) { valid = false; }
        if (!valid)
        {
            if (challenge.FailedAttempts < 5) challenge.FailedAttempts++;
            throw AuthApiException.InvalidCode(commit: true);
        }
    }
}

