namespace LearnDO.Api.Productivity;

public sealed class StudentTaskInput
{
    public string Title { get; init; } = "";
    public string Description { get; init; } = "";
    public string SubjectCode { get; init; } = "";
    public string SubjectName { get; init; } = "";
    public string DueDate { get; init; } = "";
    public string? DueTime { get; init; }
    public string Priority { get; init; } = "normal";
    public string Status { get; init; } = "pending";
}
public sealed record CompletionInput(bool Completed);
public sealed record SharedTaskSource(string Kind, int GroupId, string GroupName, int AssignmentId);
public sealed record StudentTaskView(string Id, string Title, string? Description, string? SubjectCode,
    string? SubjectName, string Priority, string Status, string TimeZone, DateTime? DueAt,
    bool DueTimeIsDefault, DateTime? OriginalDueAt, DateOnly? OriginalDueWeekStart,
    DateTime? CompletedAt, DateTime? DeletedAt, DateTime CreatedAt, DateTime UpdatedAt, SharedTaskSource? SharedSource = null);
public sealed record RewardResetView(string CurrentTime, string? PendingTime, DateTime? EffectiveAt);
public sealed record StudentTaskWorkspace(StudentTaskView[] Tasks, int PointsBalance,
    int TaskPointsThisPeriod, DateOnly RewardDate, DateTime ServerNow, string? Notice, RewardResetView? RewardReset = null);
