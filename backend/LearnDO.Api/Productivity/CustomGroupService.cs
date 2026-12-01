using System.Security.Cryptography;
using System.Text;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;
namespace LearnDO.Api.Productivity;

public sealed record GroupNameInput(string Name, string? Description = null);
public sealed record GroupJoinInput(string Code);
public sealed record GroupMemberInput(int UserId);
public sealed record CustomTaskInput(string Title, string? Description, DateTime? DueAt, bool DueTimeIsDefault, string Priority, int[] AssigneeUserIds, int Version = 0);
public sealed record CustomCompletionInput(int AssignmentId, bool Completed);
public sealed record CustomTaskVersion(int Version);
public sealed record CustomMemberView(int UserId, string Name, string Role, DateTime JoinedAt, StudentAppearance? Appearance = null);
public sealed record CustomContribution(int AssignmentId, int UserId, string Name, DateTime? CompletedAt);
public sealed record CustomTaskView(int Id, string Title, string? Description, DateTime? DueAt, bool DueTimeIsDefault, string Priority, int Version, int? CreatedByUserId, bool CanManage, bool IsComplete, CustomContribution[] Assignees, GroupAttachmentView[]? Attachments = null);
public sealed record CustomGroupSummary(int Id, string Name, string Role, int MemberCount, int TaskCount = 0, int WaitingCount = 0);
public sealed record CustomGroupView(int Id, string Name, int OwnerUserId, string JoinCode, CustomMemberView[] Members, CustomTaskView[] Tasks, string? Notice = null, string? Description = null);

public sealed partial class CustomGroupService(AppDbContext db, AuthIdentityTransaction unit, TimeProvider clock)
{
    DateTime Now() { var n=clock.GetUtcNow().UtcDateTime; return new(n.Ticks-n.Ticks%10,DateTimeKind.Utc); }
    static DateTime U(DateTime n)=>RewardPeriods.Utc(n);
    static AuthApiException Missing()=>new(404,"group_unavailable","This group is not available. Refresh your groups.");
    static AuthApiException InvalidCode() => new(404, "group_code_unavailable", "This code isn't valid or is no longer available.");
    static AuthApiException Invalid(string text)=>new(400,"invalid_group",text);
    static AuthApiException Stale()=>new(409,"group_changed","This group or task changed. Refresh before continuing.");
    static string Clean(string? value,int max,bool required=true) { var s=value?.Trim()??""; if(required&&s.Length==0 || s.EnumerateRunes().Count()>max)throw Invalid($"Use between 1 and {max} characters for required fields.");return s; }
    static string Code()=>Convert.ToHexString(RandomNumberGenerator.GetBytes(6));
    // The actor lock serializes duplicate IDs and the receipt commits with the mutation.
    Task<T> Mutate<T>(AccountProfile actor, Guid? op, Func<CancellationToken, Task<T>> change, Func<T, int> groupId, CancellationToken ct) =>
        unit.RunAsync(actor.Email, async token =>
        {
            if (op is { } operation && (operation == Guid.Empty ||
                await db.CustomGroupOperations.AnyAsync(r => r.UserId == actor.Id && r.OperationId == operation, token)))
                throw new AuthApiException(409, "group_operation_known", "Check status for this change.");
            var result = await change(token);
            if (op is { } id) db.CustomGroupOperations.Add(new() { UserId = actor.Id, OperationId = id, GroupId = groupId(result) });
            return result;
        }, ct);

    public async Task<object> Status(AccountProfile actor, Guid op, CancellationToken ct)
    {
        var receipt = await db.CustomGroupOperations.AsNoTracking()
            .SingleOrDefaultAsync(r => r.UserId == actor.Id && r.OperationId == op, ct);
        if (receipt is null) return new { Status = "unknown" };
        var accessible = await db.CustomGroupMembers.AnyAsync(m => m.CustomGroupId == receipt.GroupId
            && m.UserId == actor.Id && m.Status == CustomMembershipStatus.Active && m.CustomGroup.DeletedAt == null, ct);
        return new { Status = "committed", GroupId = accessible ? (int?)receipt.GroupId : null };
    }

    async Task<CustomGroup> Group(int id,int caller,CancellationToken ct,bool locked=false)
    {
        var g=locked?(await db.CustomGroups.FromSqlInterpolated($"SELECT * FROM CustomGroups WHERE Id={id} FOR UPDATE").ToArrayAsync(ct)).SingleOrDefault():await db.CustomGroups.AsNoTracking().SingleOrDefaultAsync(g=>g.Id==id,ct);
        if(g is null || g.DeletedAt != null || !await db.CustomGroupMembers.AnyAsync(m=>m.CustomGroupId==id&&m.UserId==caller&&m.Status==CustomMembershipStatus.Active,ct))throw Missing(); return g;
    }
    static void Owner(CustomGroup g,int caller) { if(g.OwnerUserId!=caller)throw new AuthApiException(403,"group_owner_required","Only this group's current owner can do that."); }
    public async Task<CustomGroupSummary[]> List(AccountProfile owner,CancellationToken ct)=>await db.CustomGroups.AsNoTracking().Where(g=>g.DeletedAt==null&&db.CustomGroupMembers.Any(m=>m.CustomGroupId==g.Id&&m.UserId==owner.Id&&m.Status==CustomMembershipStatus.Active)).OrderBy(g=>g.Name)
        .Select(g=>new CustomGroupSummary(g.Id,g.Name,g.OwnerUserId==owner.Id?"Owner":"Member",db.CustomGroupMembers.Count(m=>m.CustomGroupId==g.Id&&m.Status==CustomMembershipStatus.Active),
            db.CustomGroupTasks.Count(t=>t.CustomGroupId==g.Id),
            db.CustomGroupAssignments.Count(a=>a.CustomGroupTask.CustomGroupId==g.Id&&a.UserId==owner.Id&&a.CompletedAt==null))).ToArrayAsync(ct);
    public async Task<CustomGroupView> Read(AccountProfile owner,int id,CancellationToken ct,string? notice=null)
    {
        await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead,ct);
        var g=await Group(id,owner.Id,ct);var members=await db.CustomGroupMembers.AsNoTracking().Where(m=>m.CustomGroupId==id&&m.Status==CustomMembershipStatus.Active).OrderBy(m=>m.JoinedAt).Select(m=>new CustomMemberView(m.UserId,m.User.FullName,g.OwnerUserId==m.UserId?"Owner":"Member",m.JoinedAt)).ToArrayAsync(ct);
        var tasks=await db.CustomGroupTasks.AsNoTracking().Where(t=>t.CustomGroupId==id).OrderBy(t=>t.DueAt==null).ThenBy(t=>t.DueAt).ThenBy(t=>t.Id).ToArrayAsync(ct);
        var assignments=await db.CustomGroupAssignments.AsNoTracking().Where(a=>a.CustomGroupTask.CustomGroupId==id).Select(a=>new {a.CustomGroupTaskId,a.Id,a.UserId,a.User.FullName,a.CompletedAt}).ToArrayAsync(ct);
        var attachments = (await db.CustomGroupAttachments.AsNoTracking()
            .Where(a => a.Task.CustomGroupId == id).OrderBy(a => a.Id)
            .Select(a => new { a.CustomGroupTaskId, Item = new GroupAttachmentView(a.Id, a.Kind, a.Title, a.Url, a.FileName, a.MimeType, a.ByteCount) })
            .ToArrayAsync(ct)).ToLookup(a => a.CustomGroupTaskId, a => a.Item);
        var appearances=await StudentAppearanceReader.Read(db,members.Select(m=>m.UserId).ToArray(),Now(),ct);
        await tx.CommitAsync(ct);
        return new(g.Id,g.Name,g.OwnerUserId,g.JoinCode,members.Select(m=>m with{JoinedAt=U(m.JoinedAt),Appearance=appearances[m.UserId]}).ToArray(),tasks.Select(t=>{
            var a=assignments.Where(a=>a.CustomGroupTaskId==t.Id).Select(a=>new CustomContribution(a.Id,a.UserId,a.FullName,a.CompletedAt is {} c?U(c):null)).ToArray();
            return new CustomTaskView(t.Id,t.Title,t.Description,t.DueAt is {} due ? U(due) : null,t.DueTimeIsDefault,t.Priority==TaskItemPriority.High?"high":"normal",t.Version,t.CreatedByUserId,g.OwnerUserId==owner.Id||t.CreatedByUserId==owner.Id,a.Length>0&&a.All(x=>x.CompletedAt!=null),a,attachments[t.Id].ToArray());
        }).ToArray(),notice,g.Description);
    }
    public async Task<CustomGroupView> Create(AccountProfile owner,GroupNameInput input,CancellationToken ct,Guid? op=null)
    {
        var name=Clean(input.Name,100);var description=Clean(input.Description,1000,false);var id=await Mutate(owner,op,async token=>{var g=new CustomGroup{OwnerUserId=owner.Id,Name=name,Description=description.Length==0?null:description,JoinCode=Code(),CreatedAt=Now()};db.CustomGroups.Add(g);await db.SaveChangesAsync(token);db.CustomGroupMembers.Add(new(){CustomGroupId=g.Id,UserId=owner.Id,JoinedAt=Now()});return g.Id;}, key=>key, ct);
        return await Read(owner,id,ct,"Custom Group created. Share its invitation code privately.");
    }
    public async Task<CustomGroupView> Join(AccountProfile owner,string code,CancellationToken ct,Guid? op=null)
    {
        code=(code??"").Trim().ToUpperInvariant();if(code.Length!=12 || code.Any(c=>!char.IsAsciiHexDigit(c)))throw InvalidCode();
        var id=await Mutate(owner,op,async token=>{
            var id=await db.CustomGroups.Where(g=>g.JoinCode==code&&g.DeletedAt==null).Select(g=>(int?)g.Id).SingleOrDefaultAsync(token)??throw InvalidCode();
            var g=(await db.CustomGroups.FromSqlInterpolated($"SELECT * FROM CustomGroups WHERE Id={id} FOR UPDATE").ToArrayAsync(token)).SingleOrDefault();
            if(g?.JoinCode!=code||g.DeletedAt!=null)throw InvalidCode();
            var member=await db.CustomGroupMembers.SingleOrDefaultAsync(m=>m.CustomGroupId==id&&m.UserId==owner.Id,token);
            if(member?.Status==CustomMembershipStatus.Removed)throw InvalidCode();
            if(member is null)db.CustomGroupMembers.Add(new(){CustomGroupId=id,UserId=owner.Id,JoinedAt=Now()});
            else if(member.Status==CustomMembershipStatus.Left){member.Status=CustomMembershipStatus.Active;member.JoinedAt=Now();}
            return id;
        },key=>key,ct);return await Read(owner,id,ct,"Joined. Custom Group tasks do not award personal points.");
    }
    public async Task<CustomGroupView> Settings(AccountProfile owner,int id,GroupNameInput input,CancellationToken ct,Guid? op=null)
    {
        var name=Clean(input.Name,100);
        var description=Clean(input.Description,1000,false);
        await Mutate(owner,op,async token=>{
            var g=await Group(id,owner.Id,token,true); Owner(g,owner.Id);
            g.Name=name;
            if(input.Description is not null) g.Description=description.Length==0?null:description;
            return true;
        },_=>id,ct);
        return await Read(owner,id,ct,"Group settings saved.");
    }
    public async Task Leave(AccountProfile owner,int id,int? removeUser,CancellationToken ct,Guid? op=null)
    {
        await Mutate(owner,op,async token=>{
            var g=await Group(id,owner.Id,token,true);var target=removeUser??owner.Id;if(removeUser!=null)Owner(g,owner.Id);
            if(target==g.OwnerUserId)throw new AuthApiException(409,"group_owner_leave","The owner cannot leave the group.");
            var m=await db.CustomGroupMembers.SingleOrDefaultAsync(m=>m.CustomGroupId==id&&m.UserId==target&&m.Status==CustomMembershipStatus.Active,token)??throw Missing();
            db.CustomGroupAssignments.RemoveRange(await db.CustomGroupAssignments.Where(a=>a.CustomGroupTask.CustomGroupId==id&&a.UserId==target&&a.CompletedAt==null).ToArrayAsync(token));
            m.Status=removeUser is null?CustomMembershipStatus.Left:CustomMembershipStatus.Removed;return true;
        },_=>id,ct);
    }
    public async Task Delete(AccountProfile owner,int id,CancellationToken ct,Guid? op=null)
    {
        await Mutate(owner,op,async token=>{var g=await Group(id,owner.Id,token,true);Owner(g,owner.Id);g.DeletedAt=Now();return true;},_=>id,ct);
    }
    public async Task<CustomGroupView> SaveTask(AccountProfile owner,int id,int? taskId,CustomTaskInput input,CancellationToken ct,Guid? op=null)
    {
        var title=Clean(input.Title,150);var description=Clean(input.Description,1000,false);var due=input.DueAt;
        if((due is {} value && (value.Kind!=DateTimeKind.Utc||value.Year<1000)) || due is null && input.DueTimeIsDefault || input.Priority is not("normal" or "high"))throw Invalid("Choose a valid deadline and priority.");
        var assignees=(input.AssigneeUserIds??[]).Distinct().ToArray();if(assignees.Length==0)throw Invalid("Choose at least one current group member.");
        await Mutate(owner,op,async token=>{
            var g=await Group(id,owner.Id,token,true);
            var t=taskId is {} key?await db.CustomGroupTasks.SingleOrDefaultAsync(t=>t.Id==key&&t.CustomGroupId==id,token)??throw Missing():new CustomGroupTask{CustomGroupId=id,CreatedByUserId=owner.Id,CreatedAt=Now()};
            if(taskId!=null){if(t.CreatedByUserId!=owner.Id&&g.OwnerUserId!=owner.Id)throw new AuthApiException(403,"group_task_owner","Only the task creator or group owner may edit or delete it.");if(input.Version!=t.Version)throw Stale();t.Version=checked(t.Version+1);}
            var valid=await db.CustomGroupMembers.Where(m=>m.CustomGroupId==id&&m.Status==CustomMembershipStatus.Active).Select(m=>m.UserId).ToArrayAsync(token);if(assignees.Except(valid).Any())throw Stale();
            t.Title=title;t.Description=description.Length==0?null:description;t.DueAt=due;t.DueTimeIsDefault=input.DueTimeIsDefault;t.Priority=input.Priority=="high"?TaskItemPriority.High:TaskItemPriority.Normal;t.UpdatedAt=Now();
            if(taskId==null){db.CustomGroupTasks.Add(t);await db.SaveChangesAsync(token);}
            var saved=await db.CustomGroupAssignments.Where(a=>a.CustomGroupTaskId==t.Id).ToArrayAsync(token);
            db.CustomGroupAssignments.RemoveRange(saved.Where(a=>a.CompletedAt==null&&!assignees.Contains(a.UserId)));
            foreach(var user in assignees.Except(saved.Select(a=>a.UserId)))db.CustomGroupAssignments.Add(new(){CustomGroupTaskId=t.Id,UserId=user});return true;
        },_=>id,ct);return await Read(owner,id,ct,"Shared task saved. Each assignee has their own contribution.");
    }
    public async Task RemoveTask(AccountProfile owner,int id,int taskId,int version,CancellationToken ct,Guid? op=null)
    {
        await Mutate(owner,op,async token=>{var g=await Group(id,owner.Id,token,true);var t=await db.CustomGroupTasks.SingleOrDefaultAsync(t=>t.Id==taskId&&t.CustomGroupId==id,token)??throw Missing();if(t.CreatedByUserId!=owner.Id&&g.OwnerUserId!=owner.Id)throw new AuthApiException(403,"group_task_owner","Only the task creator or owner can delete it.");if(t.Version!=version)throw Stale();db.CustomGroupTasks.Remove(t);return true;},_=>id,ct);
    }
    public async Task Complete(AccountProfile owner,int id,int taskId,CustomCompletionInput input,CancellationToken ct,Guid? op=null)
    {
        await Mutate(owner,op,async token=>{await Group(id,owner.Id,token,true);var a=await db.CustomGroupAssignments.SingleOrDefaultAsync(a=>a.Id==input.AssignmentId&&a.CustomGroupTaskId==taskId&&a.CustomGroupTask.CustomGroupId==id&&a.UserId==owner.Id,token)??throw Missing();if(input.Completed)a.CompletedAt??=Now();else a.CompletedAt=null;return true;},_=>id,ct);
    }
    // Linked projection only: never insert a private Tasks row or a reward transaction.
    public static async Task<StudentTaskView[]> PersonalTasks(AppDbContext db,AccountProfile owner,CancellationToken ct)
    {
        var rows=await db.CustomGroupAssignments.AsNoTracking().Where(a=>a.UserId==owner.Id&&a.CustomGroupTask.CustomGroup.DeletedAt==null&&db.CustomGroupMembers.Any(m=>m.CustomGroupId==a.CustomGroupTask.CustomGroupId&&m.UserId==owner.Id&&m.Status==CustomMembershipStatus.Active))
            .Select(a=>new {a.Id,a.CompletedAt,Task=a.CustomGroupTask,Group=a.CustomGroupTask.CustomGroup}).ToArrayAsync(ct);
        return rows.Select(a => {
            var due = a.Task.DueAt is {} value ? U(value) : (DateTime?)null;
            DateOnly? week = due is {} date ? DateOnly.FromDateTime(date).AddDays(-(((int)date.DayOfWeek+6)%7)) : null;
            return new StudentTaskView("custom:"+a.Task.Id,a.Task.Title,a.Task.Description,null,"Custom Group Â· "+a.Group.Name,
                a.Task.Priority==TaskItemPriority.High?"high":"normal",a.CompletedAt!=null?"completed":"pending",owner.TimeZoneId,
                due,a.Task.DueTimeIsDefault,due,week,a.CompletedAt is {} time?U(time):null,null,U(a.Task.CreatedAt),U(a.Task.UpdatedAt),
                new("custom",a.Group.Id,a.Group.Name,a.Id));
        }).ToArray();
    }
}
