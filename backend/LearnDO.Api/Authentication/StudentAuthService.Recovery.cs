using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Authentication;

public sealed partial class StudentAuthService
{
    public async Task<CodeReceipt> ForgotPasswordAsync(EmailRequest request, CancellationToken token)
    {
        var email = AuthInput.Email(request.Email); RequireMail();
        var receipt = SessionTokenProtector.Generate();
        var started = System.Diagnostics.Stopwatch.GetTimestamp();
        try { return await unit.RunAsync(email, async ct =>
        {
            var user = await UserForUpdate(email, ct);
            if (user is null || !AuthInput.SameIdentity(user.Email, email) || user.EmailConfirmedAt is null)
                return Receipt(receipt);
            var previous = await RecoveryForUpdate(user.Id, ct);
            if (previous is not null && clock.GetUtcNow() < AuthUtc.Read(previous.CreatedAt).AddSeconds(60))
                return Receipt(receipt);
            await InvalidateOtherRecovery(user.Id, 0, ct);
            var challenge = await NewRecovery(user, receipt.ExportVerifier(), 1, ct);
            var issued = codes.Issue(RecoveryBinding(challenge, user.Email));
            ApplyRecoveryProof(challenge, issued);
            await db.SaveChangesAsync(ct);
            // Always the account's stored address, never a caller's alternative.
            await SendAsync(user.Email, EmailCodePurpose.PasswordRecovery, issued, ct);
            return Receipt(receipt);
        }, token); }
        finally
        {
            // Remove the obvious local lookup/send timing difference. Real SMTP
            // latency/failure behavior must be checked with Stage 4's adapter.
            var remaining = TimeSpan.FromMilliseconds(350) - System.Diagnostics.Stopwatch.GetElapsedTime(started);
            if (remaining > TimeSpan.Zero) await Task.Delay(remaining, token);
        }
    }
    public async Task<CodeReceipt> ResendRecoveryAsync(ResendCodeRequest request, CancellationToken token)
    {
        var email = AuthInput.Email(request.Email); RequireMail();
        return await unit.RunAsync(email, async ct =>
        {
            var user = await UserForUpdate(email, ct);
            if (user is null || !AuthInput.SameIdentity(user.Email, email) || user.EmailConfirmedAt is null)
                throw AuthApiException.InvalidCode();
            var old = await RecoveryForUpdate(user.Id, ct);
            if (!RecoveryMetadataValid(old) || old!.UsedAt != null
                || !ReceiptMatches(request.RequestToken, old.RequestTokenHash) || request.Generation != old.Generation)
                throw AuthApiException.InvalidCode();
            RequireCooldown(old.CreatedAt);
            var receiptHash = old.RequestTokenHash!.ToArray();
            var generation = checked(old.Generation!.Value + 1);
            await InvalidateOtherRecovery(user.Id, 0, ct);
            var challenge = await NewRecovery(user, receiptHash, generation, ct);
            var issued = codes.Issue(RecoveryBinding(challenge, user.Email));
            ApplyRecoveryProof(challenge, issued);
            await db.SaveChangesAsync(ct);
            await SendAsync(user.Email, EmailCodePurpose.PasswordRecovery, issued, ct);
            return new CodeReceipt(request.RequestToken, generation);
        }, token);
    }
    private async Task<PasswordResetToken> NewRecovery(User user, byte[] receipt, int generation, CancellationToken token)
    {
        var now = AuthUtc.CodeNow(clock);
        var challenge = new PasswordResetToken { UserId = user.Id, Purpose = EmailCodePurpose.PasswordRecovery,
            RequestTokenHash = receipt, Generation = generation, CodeKeyId = options.CodeKeyId,
            CodeHash = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)),
            FailedAttempts = 0, CreatedAt = now, ExpiresAt = now.AddMinutes(10) };
        db.PasswordResetTokens.Add(challenge);
        await db.SaveChangesAsync(token);
        return challenge;
    }
    private static void ApplyRecoveryProof(PasswordResetToken challenge, IssuedEmailCode issued)
    {
        challenge.CodeHash = Convert.ToBase64String(issued.Proof.ExportVerifier());
        challenge.CodeKeyId = issued.Proof.KeyId;
        challenge.CreatedAt = issued.Proof.IssuedAt.UtcDateTime; challenge.ExpiresAt = issued.Proof.ExpiresAt.UtcDateTime;
    }
}

