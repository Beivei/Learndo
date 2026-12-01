namespace LearnDO.Api.Models;

public sealed class CustomGroupAttachment
{
    public int Id { get; set; }
    public int CustomGroupTaskId { get; set; }
    public CustomGroupTask Task { get; set; } = null!;
    public int? UploadedByUserId { get; set; }
    public User? UploadedBy { get; set; }
    public string Kind { get; set; } = "";
    public string Title { get; set; } = "";
    public string? Url { get; set; }
    public string? FileName { get; set; }
    public string? MimeType { get; set; }
    public int ByteCount { get; set; }
    public byte[]? Content { get; set; }
}
