using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

public sealed class StudentTaskTests
{
    static CancellationToken CT => TestContext.Current.CancellationToken;
    static object Input(string title="Prepare report",string date="2026-11-06",string? time=null,string priority="normal",string status="pending") =>
        new {title,description="My assignment",subjectCode="OOP",subjectName="Programming",dueDate=date,dueTime=time,priority,status};
    static async Task<HttpResponseMessage> Send(AuthTestHost host,HttpMethod method,string path,string? token,object? body=null)
    {
        using var request=new HttpRequestMessage(method,path);
        if(token is not null)request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);
        if(body is not null)request.Content=JsonContent.Create(body);
        return await host.Client.SendAsync(request,CT);
    }
    static async Task<StudentTaskWorkspace> Ok(AuthTestHost host,HttpMethod method,string path,string token,object? body=null)
    {
        using var response=await Send(host,method,path,token,body);
        Assert.Equal(HttpStatusCode.OK,response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<StudentTaskWorkspace>(CT))!;
    }
    static async Task<LoginResponse> Account(AuthTestHost host)
    {var email=host.NewEmail();await host.Register(email);return await host.Login(email);}
    static Task<StudentTaskWorkspace> Create(AuthTestHost host,string token,object? input=null) => Ok(host,HttpMethod.Post,"/api/tasks",token,input??Input());
    static Task<StudentTaskWorkspace> Complete(AuthTestHost host,string token,string id,bool completed=true) => Ok(host,HttpMethod.Post,"/api/tasks/"+id+"/completion",token,new {completed});

    [Fact]
    public async Task Crud_preserves_original_due_history_rewards_and_soft_deletion()
    {
        await using var host=await AuthTestHost.Start();var login=await Account(host);
        var created=await Create(host,login.Token);var task=Assert.Single(created.Tasks);
        Assert.Equal(new DateTime(2026,11,6,15,59,0,DateTimeKind.Utc),task.DueAt);
        Assert.True(task.DueTimeIsDefault);Assert.Equal(new DateOnly(2026,11,2),task.OriginalDueWeekStart);
        var edited=await Ok(host,HttpMethod.Put,"/api/tasks/"+task.Id,login.Token,Input("Updated report","2026-11-13","10:00","high","inProgress"));
        var after=Assert.Single(edited.Tasks);Assert.Equal("high",after.Priority);Assert.Equal("inProgress",after.Status);
        Assert.Equal(task.OriginalDueAt,after.OriginalDueAt);Assert.Equal(task.OriginalDueWeekStart,after.OriginalDueWeekStart);
        var complete=await Complete(host,login.Token,task.Id);Assert.Equal(20,complete.PointsBalance);
        await Complete(host,login.Token,task.Id,false);
        await using(var db=host.Database()){
            var stored=await db.Tasks.SingleAsync(t=>t.UserId==login.User.Id,CT);
            Assert.Null(stored.CompletedAt);Assert.NotNull(stored.RewardProcessedAt);Assert.True(stored.FirstCompletionWasOnTime);
        }
        host.Clock.Advance(TimeSpan.FromHours(17));var again=await Complete(host,login.Token,task.Id);
        Assert.Equal(20,again.PointsBalance);Assert.Equal(0,again.TaskPointsThisPeriod);
        var removed=await Ok(host,HttpMethod.Delete,"/api/tasks/"+task.Id,login.Token);
        Assert.Empty(removed.Tasks);Assert.Equal(20,removed.PointsBalance);
        await using(var db=host.Database()){
            var stored=await db.Tasks.SingleAsync(t=>t.UserId==login.User.Id,CT);Assert.NotNull(stored.DeletedAt);Assert.NotNull(stored.RewardProcessedAt);
            Assert.Single(await db.PointTransactions.Where(p=>p.UserId==login.User.Id).ToListAsync(CT));
            Assert.Single(await db.StreakActivities.Where(p=>p.UserId==login.User.Id).ToListAsync(CT));
        }
    }
    [Fact]
    public async Task Other_account_cannot_read_edit_complete_or_delete_a_guessed_task()
    {
        await using var host=await AuthTestHost.Start();var a=await Account(host);var b=await Account(host);
        var id=Assert.Single((await Create(host,a.Token)).Tasks).Id;
        Assert.Empty((await Ok(host,HttpMethod.Get,"/api/tasks",b.Token)).Tasks);
        foreach(var operation in new[]{(HttpMethod.Put,"/api/tasks/"+id,Input()),(HttpMethod.Post,"/api/tasks/"+id+"/completion",(object)new {completed=true}),(HttpMethod.Delete,"/api/tasks/"+id,(object?)null)}){
            using var response=await Send(host,operation.Item1,operation.Item2,b.Token,operation.Item3);Assert.Equal(HttpStatusCode.NotFound,response.StatusCode);
        }
        Assert.Equal("pending",Assert.Single((await Ok(host,HttpMethod.Get,"/api/tasks",a.Token)).Tasks).Status);
    }
    [Theory]
    [InlineData("title")][InlineData("long-title")][InlineData("description")][InlineData("subject")]
    [InlineData("date")][InlineData("time")][InlineData("priority")][InlineData("status")]
    public async Task Invalid_task_input_is_rejected_without_inserting_tasks(string failure)
    {
        await using var host=await AuthTestHost.Start();var login=await Account(host);
        var body=new {title=failure=="title"?" ":failure=="long-title"?new string('x',151):"Valid task",
            description=failure=="description"?new string('x',1001):"",subjectCode=failure=="subject"?new string('x',21):"",
            dueDate=failure=="date"?"2026-02-30":"2026-11-06",dueTime=failure=="time"?"25:00":null,
            priority=failure=="priority"?"urgent":"normal",status=failure=="status"?"invented":"pending"};
        using var response=await Send(host,HttpMethod.Post,"/api/tasks",login.Token,body);Assert.Equal(HttpStatusCode.BadRequest,response.StatusCode);
        await using var db=host.Database();Assert.False(await db.Tasks.AnyAsync(t=>t.UserId==login.User.Id,CT));
    }
    [Fact]
    public async Task Owner_fields_from_the_phone_do_not_choose_a_different_owner()
    {
        await using var host=await AuthTestHost.Start();var a=await Account(host);var b=await Account(host);
        var result=await Create(host,a.Token,new{title="Own task",dueDate="2026-11-06",userId=b.User.Id});
        Assert.Single(result.Tasks);Assert.Empty((await Ok(host,HttpMethod.Get,"/api/tasks",b.Token)).Tasks);
        await using var db=host.Database();Assert.Equal(a.User.Id,(await db.Tasks.SingleAsync(t=>t.Title=="Own task"&&t.UserId==a.User.Id,CT)).UserId);
    }
    [Fact]
    public async Task Concurrent_completions_pay_once_and_record_one_productive_day()
    {
        await using var host=await AuthTestHost.Start();var login=await Account(host);var id=Assert.Single((await Create(host,login.Token)).Tasks).Id;
        var replies=await Task.WhenAll(Enumerable.Range(0,4).Select(_=>Complete(host,login.Token,id)));
        Assert.All(replies,r=>Assert.Equal(20,r.PointsBalance));
        await using var db=host.Database();Assert.Equal(1,await db.PointTransactions.CountAsync(p=>p.UserId==login.User.Id,CT));
        Assert.Equal(1,await db.StreakActivities.CountAsync(p=>p.UserId==login.User.Id,CT));
    }
    [Theory]
    [InlineData("normal",195,5)][InlineData("high",200,0)]
    public async Task Cap_allows_partial_or_zero_reward_and_zero_cannot_be_farmed(string priority,int initial,int expected)
    {
        await using var host=await AuthTestHost.Start();var login=await Account(host);
        await using(var db=host.Database()){
            db.PointTransactions.Add(new PointTransaction{UserId=login.User.Id,Reason=PointTransactionReason.TaskCompleted,ReferenceId=-777,Amount=initial,RewardDate=new DateOnly(2026,11,4)});await db.SaveChangesAsync(CT);
        }
        var id=Assert.Single((await Create(host,login.Token,Input(priority:priority))).Tasks).Id;
        var result=await Complete(host,login.Token,id);Assert.Equal(initial+expected,result.PointsBalance);Assert.Equal(200,result.TaskPointsThisPeriod);
        await Complete(host,login.Token,id,false);host.Clock.Advance(TimeSpan.FromHours(17));await Complete(host,login.Token,id);
        await using(var db=host.Database()){
            Assert.Equal(expected,(await db.PointTransactions.SingleAsync(p=>p.UserId==login.User.Id&&p.ReferenceId==int.Parse(id),CT)).Amount);
            Assert.Equal(1,await db.StreakActivities.CountAsync(p=>p.UserId==login.User.Id,CT));
            Assert.NotNull((await db.Tasks.SingleAsync(t=>t.UserId==login.User.Id,CT)).RewardProcessedAt);
        }
    }
    [Theory]
    [InlineData("normal")][InlineData("high")]
    public async Task Late_first_completion_pays_ten_and_qualifies_for_streak(string priority)
    {
        await using var host=await AuthTestHost.Start();var login=await Account(host);
        var id=Assert.Single((await Create(host,login.Token,Input(date:"2026-11-03",priority:priority,status:"completed"))).Tasks).Id;
        var list=await Ok(host,HttpMethod.Get,"/api/tasks",login.Token);Assert.Equal(10,list.PointsBalance);
        await using var db=host.Database();Assert.False((await db.Tasks.SingleAsync(t=>t.UserId==login.User.Id,CT)).FirstCompletionWasOnTime);
        Assert.Equal(1,await db.StreakActivities.CountAsync(s=>s.UserId==login.User.Id,CT));
    }
    [Theory]
    [InlineData(0,20)][InlineData(1,10)]
    public async Task Due_time_boundary_uses_server_time(int secondsLate,int expected)
    {
        await using var host=await AuthTestHost.Start();var login=await Account(host);
        host.Clock.Set(new DateTimeOffset(2026,11,4,4,0,secondsLate,TimeSpan.Zero));
        var list=await Create(host,login.Token,Input(date:"2026-11-04",time:"12:00",status:"completed"));Assert.Equal(expected,list.PointsBalance);
    }
    [Fact]
    public async Task Pending_reset_keeps_one_allowance_until_the_new_boundary()
    {
        await using var host=await AuthTestHost.Start();var login=await Account(host);
        host.Clock.Set(new DateTimeOffset(2026,11,4,15,0,0,TimeSpan.Zero)); // Manila Nov4 23:00.
        await using(var db=host.Database()){
            var fixturePreferences=await db.UserPreferences.SingleAsync(p=>p.UserId==login.User.Id,CT);
            fixturePreferences.DailyRewardResetTime=TimeOnly.MinValue;fixturePreferences.PendingDailyRewardResetTime=new TimeOnly(6,0);fixturePreferences.PendingResetEffectiveAt=new DateTime(2026,11,4,22,0,0,DateTimeKind.Utc);
            db.PointTransactions.Add(new PointTransaction{UserId=login.User.Id,Reason=PointTransactionReason.TaskCompleted,ReferenceId=-777,Amount=200,RewardDate=new DateOnly(2026,11,4)});await db.SaveChangesAsync(CT);
        }
        host.Clock.Advance(TimeSpan.FromHours(2)); // Nov5 01:00, old boundary passed, new one still ahead.
        var list=await Create(host,login.Token,Input(status:"completed"));Assert.Equal(200,list.PointsBalance);Assert.Equal(new DateOnly(2026,11,4),list.RewardDate);
        host.Clock.Advance(TimeSpan.FromHours(5));list=await Create(host,login.Token,Input("New allowance",status:"completed"));
        Assert.Equal(220,list.PointsBalance);Assert.Equal(new DateOnly(2026,11,5),list.RewardDate);Assert.Equal(20,list.TaskPointsThisPeriod);
        await using var verify=host.Database();var preferences=await verify.UserPreferences.SingleAsync(p=>p.UserId==login.User.Id,CT);
        Assert.Equal(new TimeOnly(6,0),preferences.DailyRewardResetTime);Assert.Null(preferences.PendingResetEffectiveAt);
        Assert.Equal(1,await verify.StreakActivities.CountAsync(s=>s.UserId==login.User.Id,CT));
    }
    [Fact]
    public async Task Deleted_tasks_are_absent_from_dashboard_source_and_late_week_flag_is_retained()
    {
        await using var host=await AuthTestHost.Start();host.Clock.Set(new DateTimeOffset(2026,11,6,4,0,0,TimeSpan.Zero));var login=await Account(host);
        var id=Assert.Single((await Create(host,login.Token)).Tasks).Id;
        var list=await Ok(host,HttpMethod.Delete,"/api/tasks/"+id,login.Token);Assert.Empty(list.Tasks);
        await using var db=host.Database();Assert.True((await db.Tasks.SingleAsync(t=>t.UserId==login.User.Id,CT)).DeletedCountsAsUnfinished);
        using var edit=await Send(host,HttpMethod.Put,"/api/tasks/"+id,login.Token,Input());Assert.Equal(HttpStatusCode.NotFound,edit.StatusCode);
    }
    [Fact]
    public async Task Duplicate_warning_does_not_block_a_legitimate_new_task()
    {
        await using var host=await AuthTestHost.Start();var login=await Account(host);
        await Create(host,login.Token);var list=await Create(host,login.Token);Assert.Equal(2,list.Tasks.Length);Assert.Contains("similar",list.Notice!);
    }
    [Fact]
    public async Task Missing_or_expired_session_cannot_read_or_write_tasks()
    {
        await using var host=await AuthTestHost.Start();using(var anon=await Send(host,HttpMethod.Get,"/api/tasks",null))Assert.Equal(HttpStatusCode.Unauthorized,anon.StatusCode);
        var login=await Account(host);host.Clock.Advance(TimeSpan.FromHours(25));
        using var expired=await Send(host,HttpMethod.Post,"/api/tasks",login.Token,Input());Assert.Equal(HttpStatusCode.Unauthorized,expired.StatusCode);
        await using var db=host.Database();Assert.False(await db.Tasks.AnyAsync(t=>t.UserId==login.User.Id,CT));
    }
}
