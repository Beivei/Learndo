namespace LearnDO.Api.Models;

public sealed class PersonalSubject
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Professor { get; set; }
    public int Version { get; set; } = 1;
}

// No raw request, subject text, images or tokens. A retained hash is a replay tombstone.
public sealed class ScheduleOperationReceipt
{
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public string OperationId { get; set; } = "";
    public string RequestHash { get; set; } = "";
    public string Kind { get; set; } = "";
    public DateTime CommittedAt { get; set; }
    public string? ResultJson { get; set; }
}
