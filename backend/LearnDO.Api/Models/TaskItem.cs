namespace LearnDO.Api.Models;

// Normal is the default. High is an optional checkbox. Both earn the same points.
public enum TaskItemPriority
{
    Normal = 0,
    High = 1
}

// In Progress shows under the Pending tab with a small label.
public enum TaskItemStatus
{
    Pending = 0,
    InProgress = 1,
    Completed = 2
}

// One task or assignment. The table will be named "Tasks".
// We call the class TaskItem so it does not clash with the built-in .NET "Task" type.
public class TaskItem
{
    public int Id { get; set; }

    // The owner. This always comes from the login token, never from the app.
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    // ---------- What the task is ----------

    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }

    // The subject is saved as plain text. There is NO link to a Class row.
    // The student can pick it from their schedule or type it in.
    // Example: SubjectCode = OOPRGR, SubjectName = Object Oriented Programming
    public string? SubjectCode { get; set; }
    public string? SubjectName { get; set; }

    public TaskItemPriority Priority { get; set; } = TaskItemPriority.Normal;
    public TaskItemStatus Status { get; set; } = TaskItemStatus.Pending;

    // ---------- Deadline ----------

    // The current deadline, saved in UTC. The server converts it using User.TimeZoneId.
    // The red/yellow/green urgency color is worked out from this value. It is NOT saved.
    public DateTime DueAt { get; set; }

    // True when the student gave no time and the server used 11:59 PM.
    // The app shows "(Default)" next to the time.
    public bool DueTimeIsDefault { get; set; }

    // ---------- Original deadline (for the weekly bonus) ----------

    // A copy of DueAt made when the task is created. It NEVER changes, even if the student edits the deadline.
    public DateTime OriginalDueAt { get; set; }

    // The Monday of the week that OriginalDueAt falls in, in the student's time zone.
    // The server sets it once at creation. The weekly bonus uses it to find "tasks due this week".
    public DateOnly OriginalDueWeekStart { get; set; }

    // ---------- Completion and rewards ----------

    // When the task was completed (UTC). Empty while the task is not completed.
    // If the student unticks the task, the server clears this value.
    public DateTime? CompletedAt { get; set; }

    // When the server first processed this task's completion reward (UTC).
    // The server sets it ONCE and NEVER clears it.
    // It is set even if 0 points were paid because the daily reward cap was already reached.
    // So unticking and completing the task again, on any day, can never earn points from it again.
    // The real point amounts live in PointTransactions later, not here.
    // PointTransactions will also enforce the one-time rule with a unique index.
    public DateTime? RewardProcessedAt { get; set; }

    // Whether the task's FIRST completion was on time.
    // Set ONCE by the server, even if 0 points are awarded.
    // Never change this when the task is unchecked, edited, or deleted.
    // Null means the task has never been completed.
    public bool? FirstCompletionWasOnTime { get; set; }

    // ---------- Deletion ----------

    // We do not erase a deleted task from the database. We only mark it as deleted ("soft delete").
    // The server needs the record to enforce the weekly bonus rules and to keep reward history.
    // Later, normal task lists must skip tasks where DeletedAt is not empty.
    public DateTime? DeletedAt { get; set; }

    // Set by the server when an UNFINISHED task is deleted on Friday to Sunday of its original due week.
    // True means it still counts as unfinished for that week's bonus.
    public bool DeletedCountsAsUnfinished { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}