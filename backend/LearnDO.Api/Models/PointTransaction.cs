namespace LearnDO.Api.Models;

// Why a point transaction was made.
// Do not change the numbers of existing reasons. They are saved in the database as numbers.
public enum PointTransactionReason
{
    TaskCompleted = 0,
    FocusCompleted = 1,
    WeeklyBonus = 2,
    ShopPurchase = 3,
    SectionTaskCompleted = 4,
    GroupBonus = 5,
    DemoCredit = 6
}

// One row in the PointTransactions table = one change to a student's points.
// Earned points are positive. Spent points are negative. Zero is allowed.
// A student's point balance is NEVER stored. It is the SUM of Amount for that student.
public class PointTransaction
{
    // Primary key. The database creates this number automatically.
    public int Id { get; set; }

    // The student who earned or spent the points. Always comes from the login token, never from the phone.
    public int UserId { get; set; }
    public User? User { get; set; }

    // Positive = earned, negative = spent. Zero is allowed.
    // Zero is saved when a reward cap was already full, so the reward cannot be claimed again.
    public int Amount { get; set; }

    // Why the points changed.
    public PointTransactionReason Reason { get; set; }

    // What this row is about. It is required (never empty), so the unique index
    // (UserId + Reason + ReferenceId) can block duplicate rewards.
    //   TaskCompleted  = the Task Id
    //   FocusCompleted = the FocusSession Id
    //   WeeklyBonus    = the Monday of the week as a number, for example 20261019 (YYYYMMDD)
    //   ShopPurchase   = the ShopItem Id
    //   DemoCredit     = the fixed reference for the defense credit batch
    public int ReferenceId { get; set; }

    // The reward period this row belongs to. The server sets it once and never changes it.
    // The daily caps add up rows that have the same RewardDate.
    public DateOnly RewardDate { get; set; }

    // Stored in UTC time.
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
