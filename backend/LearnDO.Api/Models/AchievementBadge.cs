namespace LearnDO.Api.Models;

// What kind of achievement a badge is. The numbers are saved in the database,
// so do not change them later.
public enum BadgeCategory
{
    Default = 0,      // The free Learner badge. No claim needed.
    Streak = 1,       // Needs a CURRENT streak. Can lock if the streak drops.
    Task = 2,         // Counts first completions of tasks. Permanent after claim.
    Focus = 3,        // Counts valid completed Focus sessions. Permanent after claim.
    WeeklyBonus = 4,  // Counts successful weekly bonuses. Permanent after claim.
    OnTimeTask = 5    // Counts first on-time task completions. Permanent after claim.
}

// One row = one badge in the catalog (table name: AchievementBadges).
// Badges are EARNED and claimed for free. They are NEVER bought with points.
// The server owns names and requirements. The mobile app uses Code to find the icon.
public class AchievementBadge
{
    // Primary key.
    public int Id { get; set; }

    // Stable key, for example "badge_task_beginner".
    // The mobile app matches its icon to this. It must be unique.
    // Max length and the unique index are set in AppDbContext.
    public string Code { get; set; } = string.Empty;

    // Name shown to the student, for example "Task Beginner".
    public string Name { get; set; } = string.Empty;

    // Short optional text. Max length is set in AppDbContext.
    public string? Description { get; set; }

    // Which kind of achievement this is.
    // Only Streak badges can lock. All other categories are permanent after claim.
    public BadgeCategory Category { get; set; }

    // The milestone to reach (7, 30, 10, 50, and so on).
    // 0 for the default Learner badge. A database CHECK keeps it at 0 or more.
    public int RequiredCount { get; set; }

    // True only for the free Learner badge.
    // Learner never gets a claim row. A null EquippedBadgeId means Learner.
    public bool IsDefault { get; set; }

    // Display order inside the same category.
    public int SortOrder { get; set; }

    // False blocks NEW claims only. Existing claims stay.
    public bool IsActive { get; set; } = true;

    // Stored in UTC time.
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}