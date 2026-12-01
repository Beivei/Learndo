namespace LearnDO.Api.Models;

// One row per user. Stores the settings shown on the Profile screen.
public class UserPreferences
{
    // Primary key.
    public int Id { get; set; }

    // Which user owns these settings.
    // This is a foreign key: it must match an Id in the Users table.
    public int UserId { get; set; }

    // Link back to the User. EF Core uses this to understand the relationship.
    public User User { get; set; } = null!;

    public bool SoundEffectsEnabled { get; set; } = true;

    // Equipped items. NULL always means "use the free default":
    //   ActiveThemeId   -> ShopItems.Id (a Theme).         NULL = Classic Blue
    //   EquippedSoundId -> ShopItems.Id (a Sound).         NULL = Classic Ding
    //   EquippedBadgeId -> AchievementBadges.Id (a badge). NULL = Learner
    // EquippedBadgeId points to AchievementBadges, NEVER to ShopItems, because badges are earned, not bought.
    // The database only checks that the row exists. The service checks the item type,
    // ownership, badge claim and streak eligibility.
    public int? ActiveThemeId { get; set; }
    public ShopItem? ActiveTheme { get; set; }

    public int? EquippedBadgeId { get; set; }
    public AchievementBadge? EquippedBadge { get; set; }

    public int? EquippedSoundId { get; set; }
    public ShopItem? EquippedSound { get; set; }

    // Independent Stage6C slots. Null is always the free original appearance/Coffee Cup.
    // Services validate type and permanent inventory ownership before saving a slot.
    public int? EquippedNameDesignId { get; set; }
    public int? EquippedNameplateId { get; set; }
    public int? EquippedProfileBallId { get; set; }
    public int? EquippedBannerId { get; set; }
    public int? EquippedStressObjectId { get; set; }

    // The time of day when the daily reward allowance starts again.
    // Both the Tasks cap (200 points) and the Focus cap (30 points) use it.
    // Default is midnight (00:00). This is NOT the streak day: streaks always use
    // the student's local calendar day.
    public TimeOnly DailyRewardResetTime { get; set; } = TimeOnly.MinValue;

    // A new reset time that the student chose but that has not started yet.
    // null means there is no change waiting. The server decides when it is safe to start.
    public TimeOnly? PendingDailyRewardResetTime { get; set; }

    // The moment (UTC) when the pending reset time becomes active.
    // It is the first time the NEW reset time happens at or after the end of the
    // current reward period, so no early extra allowance is possible.
    // It is saved in the database, so closing the app does not lose it.
    // null when there is no pending change.
    public DateTime? PendingResetEffectiveAt { get; set; }
}
