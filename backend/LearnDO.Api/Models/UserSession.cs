namespace LearnDO.Api.Models;

// Server-side session state. A raw bearer token is never persisted.
public class UserSession
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public byte[] TokenHash { get; set; } = [];

    // UTC only. Runtime idle/absolute duration policy is a later service decision.
    public DateTime CreatedAt { get; set; }
    public DateTime LastSeenAt { get; set; }
    public DateTime IdleExpiresAt { get; set; }
    public DateTime AbsoluteExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
}
