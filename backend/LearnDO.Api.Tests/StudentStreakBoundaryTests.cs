using System.Net;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

public sealed class StudentStreakBoundaryTests
{
    static CancellationToken CT => TestContext.Current.CancellationToken;
    static async Task<LoginResponse> Account(AuthTestHost h) { var email=h.NewEmail();await h.Register(email);return await h.Login(email); }
    static async Task<StudentProfileWorkspace> Profile(AuthTestHost h,string token) {
        using var q=new HttpRequestMessage(HttpMethod.Get,"/api/profile");q.Headers.Authorization=new("Bearer",token);
        using var r=await h.Client.SendAsync(q,CT);Assert.Equal(HttpStatusCode.OK,r.StatusCode);
        return (await r.Content.ReadFromJsonAsync<StudentProfileWorkspace>(CT))!;
    }
    static async Task<StudentTaskWorkspace> CompleteNew(AuthTestHost h,string token,string title) {
        using var r=await h.Post("/api/tasks",new {title,description="",subjectCode="",subjectName="",dueDate="2026-12-31",dueTime=(string?)null,priority="normal",status="completed"},token);
        Assert.Equal(HttpStatusCode.OK,r.StatusCode);return (await r.Content.ReadFromJsonAsync<StudentTaskWorkspace>(CT))!;
    }
    static Task<HttpResponseMessage> Restore(AuthTestHost h,string token,string date)=>h.Post("/api/profile/restore",new{date},token);

    [Fact]
    public async Task Midnight_changes_streak_day_without_resetting_reward_allowance_and_rechecking_old_work_adds_no_day() {
        await using var h=await AuthTestHost.Start();h.Clock.Set(new(2026,11,7,15,59,59,TimeSpan.Zero));var a=await Account(h);
        await using(var d=h.Database()){var p=await d.UserPreferences.SingleAsync(p=>p.UserId==a.User.Id,CT);p.DailyRewardResetTime=new(4,0);await d.SaveChangesAsync(CT);}
        var first=await CompleteNew(h,a.Token,"Before local midnight");var id=Assert.Single(first.Tasks).Id;
        h.Clock.Advance(TimeSpan.FromSeconds(1));
        await Task.WhenAll(CompleteNew(h,a.Token,"After local midnight A"),CompleteNew(h,a.Token,"After local midnight B"));
        var profile=await Profile(h,a.Token);Assert.Equal(2,profile.Streak.Current);Assert.Equal(2,profile.Streak.Longest);
        await using(var d=h.Database()){
            Assert.Equal(new[]{new DateOnly(2026,11,7),new DateOnly(2026,11,8)},await d.StreakActivities.Where(x=>x.UserId==a.User.Id).OrderBy(x=>x.ActivityDate).Select(x=>x.ActivityDate).ToArrayAsync(CT));
            Assert.All(await d.PointTransactions.Where(x=>x.UserId==a.User.Id).ToArrayAsync(CT),x=>Assert.Equal(new DateOnly(2026,11,7),x.RewardDate));
        }
        h.Clock.Advance(TimeSpan.FromDays(3));a=await h.Login(a.User.Email);await h.Restart();
        using(var r=await h.Post($"/api/tasks/{id}/completion",new{completed=false},a.Token))Assert.Equal(HttpStatusCode.OK,r.StatusCode);
        using(var r=await h.Post($"/api/tasks/{id}/completion",new{completed=true},a.Token))Assert.Equal(HttpStatusCode.OK,r.StatusCode);
        var reopened=await Profile(h,a.Token);Assert.Equal(0,reopened.Streak.Current);Assert.Equal(2,reopened.Streak.Longest);
        await using var final=h.Database();Assert.Equal(2,await final.StreakActivities.CountAsync(x=>x.UserId==a.User.Id,CT));
        Assert.Equal(60,await final.PointTransactions.Where(x=>x.UserId==a.User.Id).SumAsync(x=>x.Amount,CT));
    }

    [Fact]
    public async Task Real_profile_keeps_longest_history_after_a_westward_account_zone_change() {
        await using var h=await AuthTestHost.Start();h.Clock.Set(new(2026,11,7,1,0,0,TimeSpan.Zero));var a=await Account(h);
        await using(var d=h.Database()){for(int n=1;n<=7;n++)d.StreakActivities.Add(new(){UserId=a.User.Id,ActivityDate=new(2026,11,n),CreatedAt=h.Clock.GetUtcNow().UtcDateTime.AddDays(n-7)});await d.SaveChangesAsync(CT);}
        Assert.Equal(7,(await Profile(h,a.Token)).Streak.Longest);
        await using(var d=h.Database()){(await d.Users.SingleAsync(u=>u.Id==a.User.Id,CT)).TimeZoneId="America/Los_Angeles";await d.SaveChangesAsync(CT);}
        a=await h.Login(a.User.Email);var west=await Profile(h,a.Token);
        Assert.Equal(new DateOnly(2026,11,6),west.LocalDate);Assert.Equal(6,west.Streak.Current);Assert.Equal(7,west.Streak.Longest);
        await using var final=h.Database();Assert.Equal(7,await final.StreakActivities.CountAsync(x=>x.UserId==a.User.Id,CT));
    }

    [Fact]
    public async Task Restore_cutoff_is_exact_and_profile_and_action_agree() {
        await using var h=await AuthTestHost.Start();h.Clock.Set(new DateTimeOffset(2026,11,5,16,0,0,TimeSpan.Zero).AddTicks(-10));
        var a=await Account(h);var b=await Account(h);Assert.Contains(new DateOnly(2026,11,3),(await Profile(h,a.Token)).Streak.RestorableDates);
        using(var r=await Restore(h,a.Token,"2026-11-03"))Assert.Equal(HttpStatusCode.OK,r.StatusCode);
        h.Clock.Advance(TimeSpan.FromTicks(10));Assert.DoesNotContain(new DateOnly(2026,11,3),(await Profile(h,b.Token)).Streak.RestorableDates);
        using(var r=await Restore(h,b.Token,"2026-11-03"))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
        await using var d=h.Database();Assert.False(await d.StreakRestorations.AnyAsync(x=>x.UserId==b.User.Id,CT));Assert.False(await d.PointTransactions.AnyAsync(x=>x.UserId==a.User.Id||x.UserId==b.User.Id,CT));
    }

    [Fact]
    public async Task New_month_starts_with_three_without_rollover_and_a_previous_month_day_uses_the_current_quota() {
        await using var h=await AuthTestHost.Start();h.Clock.Set(new(2026,11,30,12,0,0,TimeSpan.Zero));var a=await Account(h);
        using(var r=await Restore(h,a.Token,"2026-11-29"))Assert.Equal(HttpStatusCode.OK,r.StatusCode);
        Assert.Equal(2,(await Profile(h,a.Token)).Streak.RestoresRemaining);
        h.Clock.Set(new(2026,11,30,16,0,0,TimeSpan.Zero));var december=await Profile(h,a.Token);Assert.Equal(3,december.Streak.RestoresRemaining);
        Assert.Equal(new DateOnly(2026,12,1),december.Streak.RestoreMonth);
        using(var r=await Restore(h,a.Token,"2026-11-30"))Assert.Equal(HttpStatusCode.OK,r.StatusCode);
        Assert.Equal(2,(await Profile(h,a.Token)).Streak.RestoresRemaining);
        await using var d=h.Database();var rows=await d.StreakRestorations.Where(x=>x.UserId==a.User.Id).OrderBy(x=>x.RestoredDate).ToArrayAsync(CT);
        Assert.Equal(new DateOnly(2026,11,1),rows[0].RestoreMonth);Assert.Equal(new DateOnly(2026,12,1),rows[1].RestoreMonth);
        Assert.False(await d.PointTransactions.AnyAsync(x=>x.UserId==a.User.Id,CT));Assert.False(await d.StreakActivities.AnyAsync(x=>x.UserId==a.User.Id,CT));
    }

    [Fact]
    public async Task Duplicate_concurrent_restores_consume_one_slot_and_current_future_and_productive_days_are_refused() {
        await using var h=await AuthTestHost.Start();h.Clock.Set(new(2026,11,5,8,0,0,TimeSpan.Zero));var a=await Account(h);
        await CompleteNew(h,a.Token,"Actual productive day");
        foreach(var date in new[]{"2026-11-05","2026-11-06"}){using var r=await Restore(h,a.Token,date);Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);}
        var responses=await Task.WhenAll(Restore(h,a.Token,"2026-11-04"),Restore(h,a.Token,"2026-11-04"));
        try{Assert.All(responses,r=>Assert.Equal(HttpStatusCode.OK,r.StatusCode));}finally{foreach(var r in responses)r.Dispose();}
        h.Clock.Advance(TimeSpan.FromDays(1));a=await h.Login(a.User.Email);
        using(var r=await Restore(h,a.Token,"2026-11-05"))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
        var p=await Profile(h,a.Token);Assert.Equal(2,p.Streak.RestoresRemaining);Assert.Equal(2,p.Streak.Current);
        await using var d=h.Database();Assert.Single(await d.StreakRestorations.Where(x=>x.UserId==a.User.Id).ToArrayAsync(CT));Assert.Single(await d.StreakActivities.Where(x=>x.UserId==a.User.Id).ToArrayAsync(CT));
        Assert.Equal(20,await d.PointTransactions.Where(x=>x.UserId==a.User.Id).SumAsync(x=>x.Amount,CT));
    }
}
