using System.Security.Cryptography;
using LearnDO.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace LearnDO.Api.Authentication;

public sealed class PasswordHashing
{
    private readonly PasswordHasher<User> hasher;
    private readonly AuthPasswordPolicy policy;

    public PasswordHashing(PasswordHashingOptions options, AuthPasswordPolicy policy)
    {
        ArgumentNullException.ThrowIfNull(options); ArgumentNullException.ThrowIfNull(policy);
        options.Validate(); this.policy = policy;
        hasher = new PasswordHasher<User>(Options.Create(new PasswordHasherOptions
        {
            CompatibilityMode = PasswordHasherCompatibilityMode.IdentityV3,
            IterationCount = options.IterationCount
        }));
    }

    public async ValueTask<SensitiveValue> HashNewAsync(User user, string password, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(user);
        var prepared = await policy.PrepareNewAsync(password, cancellationToken);
        return new SensitiveValue(hasher.HashPassword(user, prepared));
    }

    // No mutation or automatic rehash: a future authenticated transaction must
    // decide when to persist SuccessRehashNeeded. Verification does not re-run
    // new-password screening or silently enforce a new minimum on an old hash.
    public PasswordVerificationResult Verify(User user, string? storedHash, string? password)
    {
        ArgumentNullException.ThrowIfNull(user);
        if (string.IsNullOrEmpty(storedHash) || password is null) return PasswordVerificationResult.Failed;
        try { return hasher.VerifyHashedPassword(user, storedHash, policy.PrepareForVerification(password)); }
        catch (PasswordPolicyException) { return PasswordVerificationResult.Failed; }
        catch (FormatException) { return PasswordVerificationResult.Failed; }
        catch (ArgumentException) { return PasswordVerificationResult.Failed; }
        catch (CryptographicException) { return PasswordVerificationResult.Failed; }
    }
}
