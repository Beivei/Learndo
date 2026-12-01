namespace LearnDO.Api.Models;

public enum DailyMoodChoice { Focused = 0, Tired = 1, Stressed = 2, Unmotivated = 3 }

// Daily optional check-in. This does not change the older per-Focus-session Mood field.
// The latest break timestamps also provide a persistent cross-midnight cooldown.
public sealed class DailyStudyMood
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public DateOnly LocalDate { get; set; }
    public DailyMoodChoice? Choice { get; set; }
    public DateTime? CheckedInAt { get; set; }
    public DateTime? DismissedAt { get; set; }
    public DateTime? StressBreakStartedAt { get; set; }
    // Server-selected owned/default object; frozen for this round even after equipment changes.
    public string? StressObjectCode { get; set; }
    public DateTime? LastStressBreakCompletedAt { get; set; }
}
