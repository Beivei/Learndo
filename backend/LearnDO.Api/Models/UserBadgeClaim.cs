namespace LearnDO.Api.Models;

// One row = one badge that a student has claimed (table name: UserBadgeClaims).
// Claiming is FREE and manual. A claim row is a permanent record.
// It stays even when a streak badge is temporarily locked.
// The free default Learner badge never gets a claim row.
public class UserBadgeClaim
{
    // Primary key.
    public int Id { get; set; }

    // Which student claimed the badge (foreign key to Users).
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    // Which badge was claimed (foreign key to AchievementBadges).
    public int AchievementBadgeId { get; set; }
    public AchievementBadge AchievementBadge { get; set; } = null!;

    // When the student tapped Claim (UTC).
    public DateTime ClaimedAt { get; set; } = DateTime.UtcNow;
}