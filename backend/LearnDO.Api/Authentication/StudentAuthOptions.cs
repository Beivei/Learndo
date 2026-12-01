using System.Text.Json.Serialization;

namespace LearnDO.Api.Authentication;

// Stage 3 provisional choices. Confirm these before real-account activation.
public sealed class StudentAuthOptions
{
    public bool Enabled { get; set; }
    public bool ActivationPoliciesConfirmed { get; set; }
    public int MaximumPasswordCodePoints { get; set; } = 128;
    public PasswordNormalizationMode PasswordNormalization { get; set; } = PasswordNormalizationMode.UnicodeNfc;
    public TimeSpan SessionIdleTimeout { get; set; } = TimeSpan.FromHours(24);
    public TimeSpan SessionAbsoluteLifetime { get; set; } = TimeSpan.FromDays(7);
    public string CodeKeyId { get; set; } = "v1";
    [JsonIgnore] public string CodeKeyBase64 { get; set; } = string.Empty;
    public int LoginRequestsPerMinute { get; set; } = 10;
    public int CodeRequestsPerMinute { get; set; } = 20;
    public int LoginAttemptsPerEmailPerMinute { get; set; } = 5;
    public bool AllowIsolatedTestHttp { get; set; }

    public PasswordPolicyOptions PasswordPolicy() => new() {
        MaximumCodePoints = MaximumPasswordCodePoints, Normalization = PasswordNormalization
    };
    public SessionExpiryOptions SessionPolicy() => new() {
        IdleTimeout = SessionIdleTimeout, AbsoluteLifetime = SessionAbsoluteLifetime
    };
    public void Validate(bool isolatedTestHost)
    {
        PasswordPolicy().Validate();
        SessionPolicy().Validate();
        new EmailCodeOptions { CurrentKeyId = CodeKeyId }.Validate();
        if (LoginRequestsPerMinute < 1 || CodeRequestsPerMinute < 1 || LoginAttemptsPerEmailPerMinute < 1)
            throw new InvalidOperationException("Authentication rate limits must be positive.");
        if (!Enabled) return;
        if (!ActivationPoliciesConfirmed)
            throw new InvalidOperationException("Confirm the provisional password/session policies before enabling student authentication.");
        if (AllowIsolatedTestHttp && !isolatedTestHost)
            throw new InvalidOperationException("Test HTTP is permitted only in an explicitly isolated Testing host.");
        byte[] key;
        try { key = Convert.FromBase64String(CodeKeyBase64); }
        catch { throw new InvalidOperationException("A backend-only email-code key is required."); }
        try { if (key.Length < 32) throw new InvalidOperationException("The email-code key requires at least 32 bytes."); }
        finally { System.Security.Cryptography.CryptographicOperations.ZeroMemory(key); }
    }
    public override string ToString() => "StudentAuthOptions [REDACTED]";
}

