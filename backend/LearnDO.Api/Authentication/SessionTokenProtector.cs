using System.Security.Cryptography;

namespace LearnDO.Api.Authentication;

public static class SessionTokenProtector
{
    private const string Prefix = "ld1_";

    public static SessionCredential Generate()
    {
        var secret = RandomNumberGenerator.GetBytes(32);
        try { return new SessionCredential(Prefix + Encode(secret), SHA256.HashData(secret)); }
        finally { CryptographicOperations.ZeroMemory(secret); }
    }

    // Canonical token lookup grants no access; the stored session/receipt is
    // still checked by its owning transaction before any action is permitted.
    public static bool TryGetVerifier(string? token, out byte[] verifier)
    {
        verifier = [];
        if (token is not { Length: 47 } || !token.StartsWith(Prefix, StringComparison.Ordinal)) return false;
        var suffix = token.AsSpan(Prefix.Length);
        foreach (var c in suffix) if (!char.IsAsciiLetterOrDigit(c) && c is not '-' and not '_') return false;
        Span<byte> secret = stackalloc byte[32];
        try
        {
            var base64 = suffix.ToString().Replace('-', '+').Replace('_', '/') + "=";
            if (!Convert.TryFromBase64String(base64, secret, out var bytes) || bytes != 32 || Encode(secret) != suffix.ToString()) return false;
            verifier = SHA256.HashData(secret);
            return true;
        }
        finally { CryptographicOperations.ZeroMemory(secret); }
    }

    public static bool Verify(string? token, ReadOnlySpan<byte> expectedVerifier)
    {
        if (expectedVerifier.Length != 32 || !TryGetVerifier(token, out var actual)) return false;
        try { return CryptographicOperations.FixedTimeEquals(actual, expectedVerifier); }
        finally { CryptographicOperations.ZeroMemory(actual); }
    }

    private static string Encode(ReadOnlySpan<byte> value) => Convert.ToBase64String(value).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
