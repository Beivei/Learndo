using System.Globalization;
using System.Text;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

public sealed class StudentTaskService(AppDbContext db, AuthIdentityTransaction unit, TimeProvider clock)
{
    static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);
    static DateTime? Utc(DateTime? value) => value is { } d ? Utc(d) : null;
    DateTime Now() { var value=clock.GetUtcNow().UtcDateTime; return new DateTime(value.Ticks-value.Ticks%10,DateTimeKind.Utc); }
    static AuthApiException Invalid(string message) => new(400, "invalid_task", message);
    static AuthApiException Missing() => new(404, "task_unavailable", "This task is not available. Refresh your list.");
    static TimeZoneInfo Zone(AccountProfile owner)
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById(owner.TimeZoneId); }
        catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException)
        { throw AuthApiException.Unavailable(); }
    }
    static DateOnly LocalDate(DateTime utc, TimeZoneInfo zone) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(Utc(utc), zone));
    static DateOnly Monday(DateOnly date) => date.AddDays(-(((int)date.DayOfWeek + 6) % 7));
    static DateOnly RewardDate(DateTime now, TimeZoneInfo zone, UserPreferences? preferences) => RewardPeriods.Date(now, zone, preferences);
    static string Text(string? value, int max, bool required = false)
    {
        var text = value?.Trim() ?? "";
        if (required && text.Length == 0) throw Invalid("Please enter a task title.");
        if (text.EnumerateRunes().Count() > max) throw Invalid($"Please keep task fields within their shown limits ({max} characters).");
        return text;
    }
    sealed record Prepared(string Title, string? Description, string? Code, string? Name,
        DateTime DueAt, bool DefaultTime, DateOnly LocalDueDate, TaskItemPriority Priority, TaskItemStatus Status);
    static Prepared Prepare(StudentTaskInput input, AccountProfile owner)
    {
        var title = Text(input.Title,150,true); var description = Text(input.Description,1000);
        var code = Text(input.SubjectCode,20); var name = Text(input.SubjectName,150);
        if (!DateOnly.TryParseExact(input.DueDate,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out var date) || date.Year < 1000)
            throw Invalid("Please choose a valid due date.");
        var time = new TimeOnly(23,59);
        if (input.DueTime is not null && !TimeOnly.TryParseExact(input.DueTime,"HH:mm",CultureInfo.InvariantCulture,DateTimeStyles.None,out time))
            throw Invalid("Please choose a valid due time.");
        var zone = Zone(owner); var local = date.ToDateTime(time,DateTimeKind.Unspecified);
        if (zone.IsInvalidTime(local)) throw Invalid("That local time is unavailable. Please choose another time.");
        DateTime due;
        try { due = TimeZoneInfo.ConvertTimeToUtc(local,zone); }
        catch (ArgumentException) { throw Invalid("Please choose a valid due date and time."); }
        if (due.Year < 1000) throw Invalid("Please choose a valid due date.");
        var priority = input.Priority switch { "normal" => TaskItemPriority.Normal, "high" => TaskItemPriority.High, _ => throw Invalid("Choose Normal or High priority.") };
        var status = input.Status switch { "pending" => TaskItemStatus.Pending, "inProgress" => TaskItemStatus.InProgress, "completed" => TaskItemStatus.Completed, _ => throw Invalid("Choose a valid task status.") };
        return new(title,description.Length==0?null:description,code.Length==0?null:code,name.Length==0?null:name,due,input.DueTime is null,date,priority,status);
    }
    static StudentTaskView View(TaskItem t, string zone) => new(t.Id.ToString(CultureInfo.InvariantCulture),t.Title,t.Description,t.SubjectCode,t.SubjectName,
        t.Priority == TaskItemPriority.High ? "high" : "normal",
        t.Status == TaskItemStatus.Completed ? "completed" : t.Status == TaskItemStatus.InProgress ? "inProgress" : "pending",
        zone,Utc(t.DueAt),t.DueTimeIsDefault,Utc(t.OriginalDueAt),t.OriginalDueWeekStart,Utc(t.CompletedAt),Utc(t.DeletedAt),Utc(t.CreatedAt),Utc(t.CreatedAt));

    public async Task<StudentTaskWorkspace> Read(AccountProfile owner, CancellationToken ct, string? notice = null)
    {
        // One consistent read snapshot; never use phone-global demo data or a supplied owner ID.
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead,ct);
        var tasks = await db.Tasks.AsNoTracking().Where(t=>t.UserId==owner.Id && t.DeletedAt==null).OrderBy(t=>t.DueAt).ThenBy(t=>t.Id).ToArrayAsync(ct);
        var shared = await CustomGroupService.PersonalTasks(db,owner,ct);
        var preferences = await db.UserPreferences.AsNoTracking().SingleOrDefaultAsync(p=>p.UserId==owner.Id,ct);
        var now = Now(); var date = RewardDate(now,Zone(owner),preferences);
        var balance = await db.PointTransactions.Where(p=>p.UserId==owner.Id).SumAsync(p=>(int?)p.Amount,ct) ?? 0;
        var earned = await db.PointTransactions.Where(p=>p.UserId==owner.Id && (p.Reason==PointTransactionReason.TaskCompleted || p.Reason==PointTransactionReason.SectionTaskCompleted) && p.RewardDate==date).SumAsync(p=>(int?)p.Amount,ct) ?? 0;
        await transaction.CommitAsync(ct);
        return new(tasks.Select(t=>View(t,owner.TimeZoneId)).Concat(shared).OrderBy(t=>t.DueAt==null).ThenBy(t=>t.DueAt).ToArray(),balance,earned,date,now,notice,RewardPeriods.Describe(preferences,now));
    }
    async Task<UserPreferences> LockPreferences(int owner, CancellationToken ct)
    {
        // Existing per-user transaction coordination comes first; reward row precedes task locks.
        var preferences = (await db.UserPreferences.FromSqlInterpolated($"SELECT * FROM UserPreferences WHERE UserId={owner} FOR UPDATE").ToListAsync(ct)).SingleOrDefault();
        if (preferences is null) { preferences = new UserPreferences { UserId=owner }; db.UserPreferences.Add(preferences); }
        return preferences;
    }
    async Task<TaskItem> LockTask(int id, int owner, CancellationToken ct) =>
        (await db.Tasks.FromSqlInterpolated($"SELECT * FROM Tasks WHERE Id={id} AND UserId={owner} FOR UPDATE").ToListAsync(ct)).SingleOrDefault() ?? throw Missing();
    async Task<int> Complete(TaskItem task, AccountProfile owner, UserPreferences preferences, DateTime now, CancellationToken ct)
    {
        if (task.Status != TaskItemStatus.Completed) task.CompletedAt = now;
        task.Status = TaskItemStatus.Completed;
        if (task.RewardProcessedAt is not null) return 0;
        if (await db.PointTransactions.AnyAsync(p=>p.UserId==owner.Id && p.Reason==PointTransactionReason.TaskCompleted && p.ReferenceId==task.Id,ct))
            throw new AuthApiException(409,"task_history_unavailable","This task's reward history needs checking. No duplicate reward was created.");
        if (preferences.PendingResetEffectiveAt is { } effective && Utc(now)>=Utc(effective) && preferences.PendingDailyRewardResetTime is { } pending)
        {
            preferences.DailyRewardResetTime=pending; preferences.PendingDailyRewardResetTime=null; preferences.PendingResetEffectiveAt=null;
        }
        var zone=Zone(owner); var date=RewardDate(now,zone,preferences);
        var earned=await db.PointTransactions.Where(p=>p.UserId==owner.Id && (p.Reason==PointTransactionReason.TaskCompleted || p.Reason==PointTransactionReason.SectionTaskCompleted) && p.RewardDate==date).SumAsync(p=>(int?)p.Amount,ct) ?? 0;
        var onTime=task.FirstCompletionWasOnTime ?? Utc(task.CompletedAt ?? now)<=Utc(task.DueAt);
        var amount=Math.Min(onTime?20:10,Math.Max(0,200-earned));
        task.RewardProcessedAt=now; task.FirstCompletionWasOnTime ??= onTime;
        db.PointTransactions.Add(new PointTransaction { UserId=owner.Id,Reason=PointTransactionReason.TaskCompleted,ReferenceId=task.Id,Amount=amount,RewardDate=date,CreatedAt=now });
        var activityDate=LocalDate(now,zone);
        if (!await db.StreakActivities.AnyAsync(s=>s.UserId==owner.Id && s.ActivityDate==activityDate,ct))
        {
            await PersonalStreaks.BeforeProductiveDate(db,preferences,owner.Id,zone,now,ct);
            db.StreakActivities.Add(new StreakActivity { UserId=owner.Id,ActivityDate=activityDate,CreatedAt=now });
        }
        return amount;
    }
    public async Task<StudentTaskWorkspace> Save(AccountProfile owner, int? id, StudentTaskInput input, CancellationToken ct)
    {
        var prepared=Prepare(input,owner);
        var notice=await unit.RunAsync(owner.Email,async token=> {
            var preferences=await LockPreferences(owner.Id,token); var now=Now();
            var task=id is { } existing ? await LockTask(existing,owner.Id,token) : new TaskItem { UserId=owner.Id,CreatedAt=now,OriginalDueAt=prepared.DueAt,OriginalDueWeekStart=Monday(prepared.LocalDueDate) };
            if (task.DeletedAt is not null) throw Missing();
            var duplicate=id is null && await db.Tasks.AnyAsync(t=>t.UserId==owner.Id && t.Title==prepared.Title && t.SubjectCode==prepared.Code && t.SubjectName==prepared.Name && t.DueAt==prepared.DueAt,token);
            task.Title=prepared.Title;task.Description=prepared.Description;task.SubjectCode=prepared.Code;task.SubjectName=prepared.Name;
            task.DueAt=prepared.DueAt;task.DueTimeIsDefault=prepared.DefaultTime;task.Priority=prepared.Priority;
            if(id is null){db.Tasks.Add(task);await db.SaveChangesAsync(token);} // ID required by the ledger; still inside the same transaction.
            var points=0;
            if(prepared.Status==TaskItemStatus.Completed) points=await Complete(task,owner,preferences,now,token);
            else {task.Status=prepared.Status;task.CompletedAt=null;}
            return duplicate ? "Task saved. A similar task already exists; both remain available." : points>0 ? $"Task saved. +{points} points for its first completion." : "Task saved.";
        },ct);
        return await Read(owner,ct,notice);
    }
    public async Task<StudentTaskWorkspace> SetCompleted(AccountProfile owner,int id,bool completed,CancellationToken ct)
    {
        var notice=await unit.RunAsync(owner.Email,async token=> {
            var preferences=await LockPreferences(owner.Id,token);var task=await LockTask(id,owner.Id,token);
            if(task.DeletedAt is not null)throw Missing();
            if(completed){var first=task.RewardProcessedAt is null;var points=await Complete(task,owner,preferences,Now(),token);
                return first ? points>0?$"Completed. +{points} points.":"Completed. Daily task points limit reached; first completion recorded." : "Completed. This task's first-completion reward was already recorded.";}
            task.Status=TaskItemStatus.Pending;task.CompletedAt=null;
            return "Marked as pending. Earned points and first-completion history are preserved.";
        },ct);
        return await Read(owner,ct,notice);
    }
    public async Task<StudentTaskWorkspace> Delete(AccountProfile owner,int id,CancellationToken ct)
    {
        await unit.RunAsync(owner.Email,async token=> {
            await LockPreferences(owner.Id,token);var task=await LockTask(id,owner.Id,token);
            if(task.DeletedAt is null){var now=Now();var today=LocalDate(now,Zone(owner));task.DeletedAt=now;
                task.DeletedCountsAsUnfinished=task.Status!=TaskItemStatus.Completed && Monday(today)==task.OriginalDueWeekStart && today.DayOfWeek is DayOfWeek.Friday or DayOfWeek.Saturday or DayOfWeek.Sunday;}
            return true;
        },ct);
        return await Read(owner,ct,"Task removed from your list. Its history is preserved.");
    }
}
