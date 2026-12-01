using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace LearnDO.Api.Authentication;

public sealed class EmailCodeProtector : IDisposable
{
    private readonly EmailCodeOptions options;
    private readonly TimeProvider time;
    private readonly Dictionary<string, byte[]> keys = new(StringComparer.Ordinal);
    private bool disposed;

    public EmailCodeProtector(EmailCodeOptions options, IReadOnlyDictionary<string, byte[]> keys, TimeProvider time)
    {
        ArgumentNullException.ThrowIfNull(options); ArgumentNullException.ThrowIfNull(keys); ArgumentNullException.ThrowIfNull(time);
        options.Validate();
        foreach (var pair in keys)
        {
            if (!EmailCodeOptions.IsValidKeyId(pair.Key) || pair.Value is null || pair.Value.Length < 32)
                throw new ArgumentException("Code keys require valid identifiers and at least 32 bytes of key material.", nameof(keys));
        }
        if (!keys.ContainsKey(options.CurrentKeyId)) throw new ArgumentException("The current code key is not available.", nameof(keys));
        foreach (var pair in keys) this.keys.Add(pair.Key, (byte[])pair.Value.Clone());
        this.options = options; this.time = time;
    }

    public IssuedEmailCode Issue(EmailCodeBinding binding) => Protect(binding,
        RandomNumberGenerator.GetInt32(1_000_000).ToString("D6", CultureInfo.InvariantCulture));

    // Protect an already supplied six-digit value; normal issuing uses Issue's
    // CSPRNG. This also permits deterministic leading-zero format/vector tests.
    public IssuedEmailCode Protect(EmailCodeBinding binding, string code)
    {
        ObjectDisposedException.ThrowIf(disposed, this); ArgumentNullException.ThrowIfNull(binding);
        if (!IsCode(code)) throw new ArgumentException("A code must contain exactly six ASCII digits.", nameof(code));
        // Canonical whole-second UTC values survive datetime(6) persistence exactly.
        var issued = DateTimeOffset.FromUnixTimeSeconds(time.GetUtcNow().ToUnixTimeSeconds());
        var expires = issued + options.Lifetime;
        var mac = Mac(keys[options.CurrentKeyId], options.CurrentKeyId, binding, issued, expires, code);
        return new IssuedEmailCode(code, new EmailCodeProof(options.CurrentKeyId, issued, expires, mac));
    }

    public bool Verify(EmailCodeProof proof, EmailCodeBinding binding, string? code, EmailCodeState state)
    {
        ObjectDisposedException.ThrowIf(disposed, this); ArgumentNullException.ThrowIfNull(proof); ArgumentNullException.ThrowIfNull(binding);
        if (state.FailedAttempts < 0) throw new ArgumentOutOfRangeException(nameof(state));
        if (state.Consumed || state.Invalidated || state.FailedAttempts >= options.MaximumFailedAttempts || !IsCode(code)) return false;
        var now = time.GetUtcNow();
        if (!HasCanonicalTimestamps(proof) || now < proof.IssuedAt || now >= proof.ExpiresAt
            || !keys.TryGetValue(proof.KeyId, out var key)) return false;
        var expected = Mac(key, proof.KeyId, binding, proof.IssuedAt, proof.ExpiresAt, code!);
        try { return CryptographicOperations.FixedTimeEquals(expected, proof.GetVerifierSpan()); }
        finally { CryptographicOperations.ZeroMemory(expected); }
    }

    // Timing predicate only. A future transaction must also check ownership,
    // generation, send budgets and persisted state before actually resending.
    public bool CanResend(EmailCodeProof proof)
    {
        ObjectDisposedException.ThrowIf(disposed, this); ArgumentNullException.ThrowIfNull(proof);
        return HasCanonicalTimestamps(proof) && time.GetUtcNow() >= proof.IssuedAt + options.ResendCooldown;
    }

    // Validate the stored values as issued; never silently round a tampered proof.
    private bool HasCanonicalTimestamps(EmailCodeProof proof)
        => proof.IssuedAt.UtcTicks % TimeSpan.TicksPerSecond == 0
        && proof.ExpiresAt.UtcTicks % TimeSpan.TicksPerSecond == 0
        && proof.ExpiresAt - proof.IssuedAt == options.Lifetime;

    private static bool IsCode(string? value) => value is { Length: 6 } && value.All(c => c is >= '0' and <= '9');

    // v1 transcript: UTF-8 fields prefixed by unsigned-equivalent 32-bit
    // big-endian byte lengths; generation is BE int32, UTC ticks are BE int64.
    // The timestamp fields retain this layout and contain canonical whole seconds.
    // Exact ordinal recipient bytes are used; this is NOT email normalization.
    private static byte[] Mac(byte[] key, string keyId, EmailCodeBinding binding, DateTimeOffset issued, DateTimeOffset expires, string code)
    {
        using var stream = new MemoryStream();
        var utf8 = new UTF8Encoding(false, true);
        void Field(string value)
        {
            var bytes = utf8.GetBytes(value); Span<byte> size = stackalloc byte[4];
            BinaryPrimitives.WriteInt32BigEndian(size, bytes.Length); stream.Write(size); stream.Write(bytes);
            CryptographicOperations.ZeroMemory(bytes);
        }
        Field("LearnDO.EmailCode.v1"); Field(keyId);
        Field(binding.Purpose switch
        {
            EmailCodePurpose.RegistrationVerification => "registration-verification",
            EmailCodePurpose.ExistingAccountVerification => "existing-account-verification",
            EmailCodePurpose.PasswordRecovery => "password-recovery",
            _ => throw new ArgumentOutOfRangeException(nameof(binding))
        });
        Field(binding.RecipientBinding); Field(binding.ChallengeBinding);
        Span<byte> number = stackalloc byte[8];
        BinaryPrimitives.WriteInt32BigEndian(number[..4], binding.Generation); stream.Write(number[..4]);
        BinaryPrimitives.WriteInt64BigEndian(number, issued.UtcTicks); stream.Write(number);
        BinaryPrimitives.WriteInt64BigEndian(number, expires.UtcTicks); stream.Write(number);
        Field(code);
        try { return HMACSHA256.HashData(key, stream.GetBuffer().AsSpan(0, checked((int)stream.Length))); }
        finally { CryptographicOperations.ZeroMemory(stream.GetBuffer().AsSpan(0, checked((int)stream.Length))); }
    }

    public void Dispose()
    {
        if (disposed) return;
        foreach (var key in keys.Values) CryptographicOperations.ZeroMemory(key);
        keys.Clear(); disposed = true;
    }
}
