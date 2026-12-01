namespace LearnDO.Api.Models;

// One row = one missed local date that a student restored (table name: StreakRestorations).
// A restore bridges a gap in the streak. It is NOT a productive day:
// it never creates a StreakActivity row, never awards points, and never counts
// as a completed task or Focus session.
// The SERVER decides every value here. The phone never sends a date label or a clock time.
public class StreakRestoration
{
    // Primary key.
    public int Id { get; set; }

    // Which student used the restore (foreign key to Users).
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    // The MISSED local calendar date that was restored (in the student's time zone).
    // A student can restore each missed date only once.
    // A unique index on UserId + RestoredDate is set in AppDbContext later.
    public DateOnly RestoredDate { get; set; }

    // The moment the student tapped Restore (UTC).
    public DateTime RestoredAt { get; set; } = DateTime.UtcNow;

    // The FIRST day of the student's local month when the restore was USED
    // (for example 2026-10-01). The monthly limit of 3 counts by this label.
    // The server calculates and saves it once, so a later time zone change
    // cannot move the restore into a different month.
    public DateOnly RestoreMonth { get; set; }
}