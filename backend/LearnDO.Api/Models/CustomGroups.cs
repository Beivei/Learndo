namespace LearnDO.Api.Models;

public enum CustomMembershipStatus { Active, Left, Removed }

public sealed class CustomGroup
{
    public int Id { get; set; }
    public int OwnerUserId { get; set; }
    public User Owner { get; set; } = null!;
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public DateTime? DeletedAt { get; set; }
    public string JoinCode { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}
public sealed class CustomGroupMember
{
    public int Id { get; set; }
    public int CustomGroupId { get; set; }
    public CustomGroup CustomGroup { get; set; } = null!;
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public CustomMembershipStatus Status { get; set; }
    public DateTime JoinedAt { get; set; }
}
public sealed class CustomGroupTask
{
    public int Id { get; set; }
    public int CustomGroupId { get; set; }
    public CustomGroup CustomGroup { get; set; } = null!;
    public int? CreatedByUserId { get; set; }
    public User? CreatedBy { get; set; }
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public DateTime? DueAt { get; set; }
    public bool DueTimeIsDefault { get; set; }
    public TaskItemPriority Priority { get; set; }
    public int Version { get; set; } = 1;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}
public sealed class CustomGroupAssignment
{
    public int Id { get; set; }
    public int CustomGroupTaskId { get; set; }
    public CustomGroupTask CustomGroupTask { get; set; } = null!;
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public DateTime? CompletedAt { get; set; }
}

// A receipt holds only the actor and group reference, never form values or invitation codes.
public sealed class CustomGroupOperation
{
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public Guid OperationId { get; set; }
    public int GroupId { get; set; }
}
