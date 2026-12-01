namespace LearnDO.Api.Models;

// An unconfirmed registration attempt, not a User account or a login session.
public class PendingRegistration
{
    public int Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;

    // Clear after consumption/invalidation. An open attempt must retain its own hash.
    public string? PasswordHash { get; set; }

    // SHA-256 of the opaque attempt receipt and HMAC-SHA256 of the six-digit code.
    // Never store the raw receipt, code, password or HMAC key here.
    public byte[] RequestTokenHash { get; set; } = [];
    public byte[] CodeMac { get; set; } = [];
    public string CodeKeyId { get; set; } = string.Empty;
    public int Generation { get; set; } = 1;
    public int FailedAttempts { get; set; }

    // UTC only. IssuedAt/ExpiresAt use Stage 1's canonical whole seconds.
    // Resend advances Generation and IssuedAt; CreatedAt retains attempt creation.
    public DateTime IssuedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? ConsumedAt { get; set; }
    public DateTime? InvalidatedAt { get; set; }
    public DateTime CreatedAt { get; set; }
}
