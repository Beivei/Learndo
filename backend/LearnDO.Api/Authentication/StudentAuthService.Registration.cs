using System.Security.Cryptography;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Authentication;

public sealed partial class StudentAuthService
{
    public async Task<CodeReceipt> RegisterAsync(RegisterRequest request, CancellationToken token)
    {
        var email = AuthInput.Email(request.Email); var name = AuthInput.Name(request.FullName);
        RequireMail();
        var hash = await passwords.HashNewAsync(new User(), request.Password ?? string.Empty, token);
        var receipt = SessionTokenProtector.Generate();
        return await unit.RunAsync(email, async ct =>
        {
            // The same response shape is used for unavailable/existing identities.
            if (await UserForUpdate(email, ct) is not null) return Receipt(receipt);
            var pending = await PendingForUpdate(email, ct);
            var now = AuthUtc.CodeNow(clock);
            if (pending is not null && clock.GetUtcNow() < AuthUtc.Read(pending.IssuedAt).AddSeconds(60))
                return Receipt(receipt);
            if (pending is null)
            {
                pending = new PendingRegistration(); db.PendingRegistrations.Add(pending);
            }
            pending.Email = email; pending.FullName = name; pending.PasswordHash = hash.Reveal();
            pending.RequestTokenHash = receipt.ExportVerifier(); pending.Generation = 1;
            pending.CodeKeyId = options.CodeKeyId; pending.CodeMac = RandomNumberGenerator.GetBytes(32);
            pending.CreatedAt = now; pending.IssuedAt = now; pending.ExpiresAt = now.AddMinutes(10);
            pending.ConsumedAt = null; pending.InvalidatedAt = null; pending.FailedAttempts = 0;
            // Obtain the row id before binding it into the code MAC. Neither save
            // is visible until this same InnoDB transaction commits.
            await db.SaveChangesAsync(ct);
            var issued = codes.Issue(RegistrationBinding(pending));
            ApplyRegistrationProof(pending, issued);
            await db.SaveChangesAsync(ct);
            await SendAsync(pending.Email, EmailCodePurpose.RegistrationVerification, issued, ct);
            return Receipt(receipt);
        }, token);
    }
    public async Task<AccountProfile> VerifyRegistrationAsync(VerifyCodeRequest request, CancellationToken token)
    {
        var email = AuthInput.Email(request.Email);
        return await unit.RunAsync(email, async ct =>
        {
            var pending = await PendingForUpdate(email, ct);
            if (pending is null || !AuthInput.SameIdentity(pending.Email, email)) throw AuthApiException.InvalidCode();
            VerifyPendingCode(pending, request);
            if (await UserForUpdate(email, ct) is not null)
            {
                pending.InvalidatedAt = AuthUtc.Now(clock); pending.PasswordHash = null;
                throw AuthApiException.InvalidCode(commit: true);
            }
            var now = AuthUtc.Now(clock);
            var user = new User { Email = pending.Email, FullName = pending.FullName, PasswordHash = pending.PasswordHash,
                EmailConfirmedAt = now, CreatedAt = now, TimeZoneId = "Asia/Manila" };
            db.Users.Add(user);
            db.UserPreferences.Add(new UserPreferences { User = user });
            pending.ConsumedAt = now; pending.PasswordHash = null;
            await db.SaveChangesAsync(ct);
            return Profile(user);
        }, token);
    }
    public async Task<CodeReceipt> ResendRegistrationAsync(ResendCodeRequest request, CancellationToken token)
    {
        var email = AuthInput.Email(request.Email); RequireMail();
        return await unit.RunAsync(email, async ct =>
        {
            var pending = await PendingForUpdate(email, ct);
            if (pending is null || !AuthInput.SameIdentity(pending.Email, email)
                || !ReceiptMatches(request.RequestToken, pending.RequestTokenHash)
                || request.Generation != pending.Generation || pending.ConsumedAt != null
                || pending.InvalidatedAt != null || pending.PasswordHash == null
                || await UserForUpdate(email, ct) is not null) throw AuthApiException.InvalidCode();
            RequireCooldown(pending.IssuedAt);
            pending.Generation = checked(pending.Generation + 1); pending.FailedAttempts = 0;
            var issued = codes.Issue(RegistrationBinding(pending));
            ApplyRegistrationProof(pending, issued);
            await db.SaveChangesAsync(ct);
            await SendAsync(pending.Email, EmailCodePurpose.RegistrationVerification, issued, ct);
            return new CodeReceipt(request.RequestToken, pending.Generation);
        }, token);
    }
    private static void ApplyRegistrationProof(PendingRegistration pending, IssuedEmailCode issued)
    {
        pending.CodeMac = issued.Proof.ExportVerifier(); pending.CodeKeyId = issued.Proof.KeyId;
        pending.IssuedAt = issued.Proof.IssuedAt.UtcDateTime; pending.ExpiresAt = issued.Proof.ExpiresAt.UtcDateTime;
    }
}

