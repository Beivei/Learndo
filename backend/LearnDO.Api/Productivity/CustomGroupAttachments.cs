using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

public sealed partial class CustomGroupService
{
    public async Task<CustomGroupView> AddAttachments(AccountProfile actor, int groupId, int taskId,
        GroupAttachmentsInput input, CancellationToken ct, Guid? operation)
    {
        if (operation is null || operation == Guid.Empty) throw CustomGroupAttachmentPolicy.Invalid();
        await Mutate(actor, operation, async token =>
        {
            // The group lock serializes additions with revocation, deletion and quota checks.
            await Group(groupId, actor.Id, token, true);
            if (!await db.CustomGroupTasks.AnyAsync(t => t.CustomGroupId == groupId && t.Id == taskId, token))
                throw Missing();
            if (input.Items is not { Length: > 0 and <= CustomGroupAttachmentPolicy.MaxBatchSize })
                throw CustomGroupAttachmentPolicy.Invalid();
            var items = input.Items.Select(CustomGroupAttachmentPolicy.Validate).ToArray();
            var bytes = items.Sum(item => item.Content?.Length ?? 0);
            if (bytes > CustomGroupAttachmentPolicy.BatchLimit) throw CustomGroupAttachmentPolicy.Invalid();

            var stored = db.CustomGroupAttachments.Where(a => a.CustomGroupTaskId == taskId);
            var storedCount = await stored.CountAsync(token);
            var storedBytes = await stored.SumAsync(a => (long)a.ByteCount, token);
            if (storedCount + items.Length > CustomGroupAttachmentPolicy.MaxFilesPerTask ||
                storedBytes + bytes > CustomGroupAttachmentPolicy.TaskLimit)
                throw new AuthApiException(409, "group_attachment_limit", "This task has reached its attachment limit.");
            var groupAttachments = db.CustomGroupAttachments.Where(a => a.Task.CustomGroupId == groupId);
            if (await groupAttachments.CountAsync(token) + items.Length > CustomGroupAttachmentPolicy.MaxFilesPerGroup ||
                await groupAttachments.SumAsync(a => (long)a.ByteCount, token) + bytes > CustomGroupAttachmentPolicy.GroupLimit)
                throw new AuthApiException(409, "group_attachment_limit", "This group has reached its attachment limit.");
            foreach (var entry in items)
            {
                db.CustomGroupAttachments.Add(new()
                {
                    CustomGroupTaskId = taskId,
                    UploadedByUserId = actor.Id,
                    Kind = entry.Kind,
                    Title = entry.Title,
                    Url = entry.Url,
                    FileName = entry.FileName,
                    MimeType = entry.MimeType,
                    ByteCount = entry.Content?.Length ?? 0,
                    Content = entry.Content
                });
            }
            return true;
        }, _ => groupId, ct);
        return await Read(actor, groupId, ct, "Attachments added.");
    }

    public async Task<GroupAttachmentContent> ReadAttachment(AccountProfile actor, int groupId, int taskId,
        int attachmentId, CancellationToken ct)
    {
        // Read the bytes and authorize access in the same query.
        var result = await db.CustomGroupAttachments.AsNoTracking()
            .Where(a => a.Id == attachmentId && a.CustomGroupTaskId == taskId && a.Task.CustomGroupId == groupId
                && a.Task.CustomGroup.DeletedAt == null && db.CustomGroupMembers.Any(m =>
                    m.CustomGroupId == groupId && m.UserId == actor.Id && m.Status == CustomMembershipStatus.Active))
            .Select(a => new GroupAttachmentContent(
                new(a.Id, a.Kind, a.Title, a.Url, a.FileName, a.MimeType, a.ByteCount), a.Content))
            .SingleOrDefaultAsync(ct);
        if (result is not null) return result;
        await Group(groupId, actor.Id, ct);
        throw new AuthApiException(404, "group_attachment_unavailable", "This attachment is no longer available.");
    }
}
