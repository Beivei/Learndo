namespace LearnDO.Api.Models;

// The state of a Focus session. The numbers are saved in the database,
// so do not change them later.
public enum FocusSessionStatus
{
    Running = 0,
    Paused = 1,
    Completed = 2,
    Cancelled = 3,
    Expired = 4
}

// How the student felt after a completed session. Optional.
public enum FocusMood
{
    Focused = 0,
    Okay = 1,
    Tired = 2
}

// One row = one Focus Timer session (table name: FocusSessions).
// The SERVER decides all times and all rules. The phone never sends a clock time.
public class FocusSession
{
    // Primary key.
    public int Id { get; set; }

    // Which student owns this session (foreign key to Users).
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    // Planned length in minutes. Defaults to 25 and is validated by the server.
    public int PlannedMinutes { get; set; } = 25;

    // Running, Paused, Completed, Cancelled or Expired.
    public FocusSessionStatus Status { get; set; } = FocusSessionStatus.Running;

    // When the student pressed Start (UTC). There is no CreatedAt column,
    // because this is the same moment.
    public DateTime StartedAt { get; set; }

    // Running time already "banked" from earlier running periods, in seconds.
    // Paused time is never added here.
    public int ActiveSeconds { get; set; } = 0;

    // When the timer last started running (UTC).
    // null while the session is Paused or finished.
    public DateTime? LastResumedAt { get; set; }

    // Time (UTC) of the last Start, Pause or Resume.
    // Session expiry is measured from this moment. Long running sessions receive extra study time.
    public DateTime LastStateChangedAt { get; set; }

    // When the session was Completed, Cancelled or Expired (UTC).
    // For an Expired session, the server sets this to the expiry moment
    // rather than the moment it noticed.
    public DateTime? EndedAt { get; set; }


    // Set ONCE when the reward is processed (UTC), even if 0 points were paid
    // because the Focus cap was reached. It is NEVER cleared.
    public DateTime? RewardProcessedAt { get; set; }

    // Set ONLY when the student dismisses the "session expired" notice (UTC).
    // Checking or returning the session must NOT set it.
    // The notice is pending when Status is Expired and this is null.
    public DateTime? ExpiredNoticeSeenAt { get; set; }
}