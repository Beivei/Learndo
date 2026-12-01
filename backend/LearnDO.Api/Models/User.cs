namespace LearnDO.Api.Models;

// One row in the Users table = one student account.
public class User
{
    // Primary key. The database creates this number automatically.
    public int Id { get; set; }

    // Login email. Must be unique. We will enforce this later in AppDbContext.
    public string Email { get; set; } = string.Empty;

    // UTC time when email ownership was confirmed. Existing accounts stay unconfirmed.
    public DateTime? EmailConfirmedAt { get; set; }

    // The BCrypt hash of the password. NEVER the real password.
    // It is nullable (string?) because a student who signs up only with
    // Google or Facebook will not have a password.
    public string? PasswordHash { get; set; }

    // Profile information. Shown on the Profile screen.
    public string FullName { get; set; } = string.Empty;

    // Used later for daily streaks, so "today" matches the student's local day.
    public string TimeZoneId { get; set; } = "Asia/Manila";

    // Stored in UTC time.
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // Link to this user's settings.
    public UserPreferences? Preferences { get; set; }

    // All password reset requests made by this user.
    public List<PasswordResetToken> PasswordResetTokens { get; set; } = new();


    // All classes belonging to this student.
    public List<Class> Classes { get; set; } = new();

    // All tasks belonging to this student (including soft-deleted ones).
    public List<TaskItem> Tasks { get; set; } = new();

    // All Focus Timer sessions belonging to this student.
    public List<FocusSession> FocusSessions { get; set; } = new();

    // All point changes (earned and spent) belonging to this student.
    // The point balance is the SUM of Amount in these rows. It is never stored.
    public List<PointTransaction> PointTransactions { get; set; } = new();

    // All productive days (streak credits) belonging to this student.
    // The streak number is calculated from these dates. It is never stored.
    public List<StreakActivity> StreakActivities { get; set; } = new();

    // All missed streak dates this student has manually restored.
    public List<StreakRestoration> StreakRestorations { get; set; } = new();

    // All Reward Shop items (themes and sounds) this student has bought.
    // Free defaults (Classic Blue, Classic Ding) have no row here.
    // Stored in the table named UserInventory.
    public List<UserInventoryItem> UserInventory { get; set; } = new();

    // All achievement badges this student has claimed.
    // Streak badge claims remain saved even if the streak breaks.
    public List<UserBadgeClaim> UserBadgeClaims { get; set; } = new();
}
