using System.Security.Cryptography;
using LearnDO.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace LearnDO.Api.Authentication;

// Timing-only dummy for unknown identities. It is not an account/credential,
// is never persisted, and cannot bypass the new-password screening policy.
public sealed class DummyPasswordHash
{
    public User User { get; } = new();
    public string Hash { get; }
    public DummyPasswordHash()
    {
        var hasher = new PasswordHasher<User>(Options.Create(new PasswordHasherOptions {
            CompatibilityMode = PasswordHasherCompatibilityMode.IdentityV3, IterationCount = PasswordHashingOptions.MinimumIterations
        }));
        Hash = hasher.HashPassword(User, Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)));
    }
    public override string ToString() => "DummyPasswordHash [REDACTED]";
}

