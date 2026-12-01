using LearnDO.Api.Authentication;

namespace LearnDO.Api.Models;

// One row = one password reset request.
// A user can have many of these over time (one user, many tokens).
public class PasswordResetToken
{
    // Primary key.
    public int Id { get; set; }

    // Which user asked for the reset (foreign key to Users).
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    // A hash of the code we emailed. NEVER the real code.
    public string CodeHash { get; set; } = string.Empty;

    // New challenges store a Base64 HMAC in CodeHash, never the emailed code.
    // NULL metadata identifies legacy rows; future authentication must reject them.
    // Registration uses PendingRegistrations, not this user-owned table.
    public EmailCodePurpose? Purpose { get; set; }
    public byte[]? RequestTokenHash { get; set; }
    public string? CodeKeyId { get; set; }
    public int? Generation { get; set; }
    public DateTime? InvalidatedAt { get; set; }

    // For a new challenge, exactly ten minutes after canonical CreatedAt (UTC).
    public DateTime ExpiresAt { get; set; }

    // Set when the code is used successfully. null means "not used yet".
    // A code that was already used must be rejected.
    public DateTime? UsedAt { get; set; }

    // Counts wrong guesses. We will block the code after too many tries.
    public int FailedAttempts { get; set; } = 0;

    // Creation AND issuance time for this challenge, in whole-second UTC.
    // A resend creates a replacement row and invalidates the previous challenge.
    // The latest issuance also provides the sixty-second resend timing anchor.
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
