using System.Text;
using System.Text.Json.Serialization;

namespace LearnDO.Api.Authentication;

// Primitive purpose names only; no database enum/migration is defined here.
public enum EmailCodePurpose
{
    RegistrationVerification,
    ExistingAccountVerification,
    PasswordRecovery
}

public sealed class EmailCodeBinding
{
    public EmailCodePurpose Purpose { get; }
    [JsonIgnore] public string RecipientBinding { get; }
    [JsonIgnore] public string ChallengeBinding { get; }
    public int Generation { get; }

    // Recipient and challenge are opaque, ordinal UTF-8 bindings. No email
    // parsing, trimming, case folding, normalization or collation is chosen.
    public EmailCodeBinding(EmailCodePurpose purpose, string recipientBinding, string challengeBinding, int generation)
    {
        if (!Enum.IsDefined(purpose)) throw new ArgumentOutOfRangeException(nameof(purpose));
        if (string.IsNullOrEmpty(recipientBinding)) throw new ArgumentException("A recipient binding is required.", nameof(recipientBinding));
        if (string.IsNullOrEmpty(challengeBinding)) throw new ArgumentException("A challenge binding is required.", nameof(challengeBinding));
        if (generation < 1) throw new ArgumentOutOfRangeException(nameof(generation));
        // Fail on malformed UTF-16 rather than replacing characters in a MAC.
        var utf8 = new UTF8Encoding(false, true);
        try { utf8.GetByteCount(recipientBinding); utf8.GetByteCount(challengeBinding); }
        catch (EncoderFallbackException) { throw new ArgumentException("Bindings must contain valid Unicode."); }
        Purpose = purpose; RecipientBinding = recipientBinding; ChallengeBinding = challengeBinding; Generation = generation;
    }

    public override string ToString() => "EmailCodeBinding [REDACTED]";
}

// A future transaction must supply authoritative persisted state, not client flags.
// This value does not count attempts, consume a code or enforce concurrency.
public readonly record struct EmailCodeState(int FailedAttempts, bool Consumed, bool Invalidated);

public sealed class EmailCodeProof
{
    private readonly byte[] verifier;
    public string KeyId { get; }
    public DateTimeOffset IssuedAt { get; }
    public DateTimeOffset ExpiresAt { get; }

    public EmailCodeProof(string keyId, DateTimeOffset issuedAt, DateTimeOffset expiresAt, byte[] verifier)
    {
        if (!EmailCodeOptions.IsValidKeyId(keyId)) throw new ArgumentException("Invalid key identifier.", nameof(keyId));
        ArgumentNullException.ThrowIfNull(verifier);
        if (verifier.Length != 32) throw new ArgumentException("A code verifier must contain 32 bytes.", nameof(verifier));
        KeyId = keyId; IssuedAt = issuedAt.ToUniversalTime(); ExpiresAt = expiresAt.ToUniversalTime(); this.verifier = verifier.ToArray();
    }

    public byte[] ExportVerifier() => (byte[])verifier.Clone();
    // An explicit method keeps verifier bytes out of property-based serializers.
    internal ReadOnlySpan<byte> GetVerifierSpan() => verifier;
    public override string ToString() => "EmailCodeProof [REDACTED]";
}

public sealed class IssuedEmailCode
{
    public SensitiveValue Code { get; }
    public EmailCodeProof Proof { get; }
    internal IssuedEmailCode(string code, EmailCodeProof proof) { Code = new(code); Proof = proof; }
    public override string ToString() => "IssuedEmailCode [REDACTED]";
}

public sealed class SessionCredential
{
    private readonly byte[] verifier;
    public SensitiveValue Token { get; }
    internal SessionCredential(string token, byte[] verifier) { Token = new(token); this.verifier = (byte[])verifier.Clone(); }
    public byte[] ExportVerifier() => (byte[])verifier.Clone();
    public override string ToString() => "SessionCredential [REDACTED]";
}

public readonly record struct SessionWindow(DateTimeOffset IdleExpiresAt, DateTimeOffset AbsoluteExpiresAt);
