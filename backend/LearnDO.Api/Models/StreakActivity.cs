namespace LearnDO.Api.Models;

// One row in the StreakActivities table = one productive day for one student.
// The streak number is NEVER stored. The server calculates it by counting
// consecutive ActivityDate rows.
public class StreakActivity
{
    // Primary key. The database creates this number automatically.
    public int Id { get; set; }

    // The student who earned the streak credit. Always comes from the login token, never from the phone.
    public int UserId { get; set; }
    public User? User { get; set; }

    // The student's LOCAL calendar date (midnight to midnight in User.TimeZoneId).
    // This is separate from the daily reward reset time.
    // Only one row per student per date is allowed. We will enforce this with
    // a unique index (UserId + ActivityDate) in AppDbContext.cs later.
    public DateOnly ActivityDate { get; set; }

    // Stored in UTC time.
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}