using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Xunit;
namespace LearnDO.Api.Tests.Stage3;
public sealed class StudentProfileTests
{
    static CancellationToken CT=>TestContext.Current.CancellationToken;
    static async Task<LoginResponse> Account(AuthTestHost h){var e=h.NewEmail();await h.Register(e);return await h.Login(e);}
    static async Task<HttpResponseMessage> Send(AuthTestHost h,string? token,string path="",object? body=null,string method="POST"){
        using var q=new HttpRequestMessage(new HttpMethod(method),"/api/profile"+path);if(token is not null)q.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);if(body is not null)q.Content=JsonContent.Create(body);return await h.Client.SendAsync(q,CT);
    }
    static async Task<StudentProfileWorkspace> Ok(AuthTestHost h,string t,string path="",object? body=null,string method="POST"){
        using var r=await Send(h,t,path,body,method);Assert.Equal(HttpStatusCode.OK,r.StatusCode);return(await r.Content.ReadFromJsonAsync<StudentProfileWorkspace>(CT))!;
    }
    static Task<StudentProfileWorkspace> Read(AuthTestHost h,string t)=>Ok(h,t,method:"GET");
    static async Task Tasks(AuthTestHost h,int user,int count,int onTime){
        await using var d=h.Database();var now=h.Clock.GetUtcNow().UtcDateTime;for(var n=0;n<count;n++)d.Tasks.Add(new(){UserId=user,Title="Isolated badge fixture",DueAt=now.AddDays(1),OriginalDueAt=now.AddDays(1),OriginalDueWeekStart=new(2026,11,2),CreatedAt=now.AddDays(-1),RewardProcessedAt=now,FirstCompletionWasOnTime=n<onTime,Status=n%2==0?TaskItemStatus.Completed:TaskItemStatus.Pending,CompletedAt=n%2==0?now:null,DeletedAt=n==0?now:null});await d.SaveChangesAsync(CT);
    }
    [Fact] public async Task Profile_is_authenticated_and_defaults_do_not_fabricate_rewards_claims_or_identity(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);using(var denied=await Send(h,null,method:"GET"))Assert.Equal(HttpStatusCode.Unauthorized,denied.StatusCode);
        var p=await Read(h,a.Token);Assert.Equal(a.User.FullName,p.Name);Assert.Equal(0,p.Streak.Current);Assert.Equal(0,p.Streak.Longest);Assert.Equal(3,p.Streak.RestoresRemaining);Assert.Equal(21,p.Badges.Length);Assert.Single(p.Badges,b=>b.Equipped);Assert.Equal("badge_learner",p.Appearance.BadgeCode);
        await using var d=h.Database();Assert.False(await d.UserBadgeClaims.AnyAsync(x=>x.UserId==a.User.Id,CT));Assert.False(await d.PointTransactions.AnyAsync(x=>x.UserId==a.User.Id,CT));
    }
    [Fact] public async Task Private_first_completions_survive_undo_delete_and_count_for_free_manual_permanent_badges(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);await Tasks(h,a.User.Id,10,7);
        var p=await Read(h,a.Token);var task=p.Badges.Single(b=>b.Category=="Task"&&b.RequiredCount==10);Assert.Equal(10,task.Progress);Assert.True(task.CanClaim);Assert.False(task.Claimed);Assert.Equal(7,p.Badges.First(b=>b.Category=="OnTimeTask").Progress);
        await Task.WhenAll(Ok(h,a.Token,$"/badges/{task.Id}/claim"),Ok(h,a.Token,$"/badges/{task.Id}/claim"));await Ok(h,a.Token,"/badge",new{badgeId=task.Id});
        await using var db=h.Database();Assert.Single(await db.UserBadgeClaims.Where(c=>c.UserId==a.User.Id).ToArrayAsync(CT));Assert.False(await db.PointTransactions.AnyAsync(t=>t.UserId==a.User.Id,CT));
        var again=await Read(h,a.Token);Assert.True(again.Badges.Single(b=>b.Id==task.Id).Equipped);Assert.Equal(0,again.Streak.Current);
    }
    [Fact] public async Task Forged_owner_or_unearned_claim_cannot_use_another_students_progress(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);var b=await Account(h);await Tasks(h,a.User.Id,10,10);var badge=(await Read(h,a.Token)).Badges.Single(x=>x.Category=="Task"&&x.RequiredCount==10);
        using(var r=await Send(h,b.Token,$"/badges/{badge.Id}/claim",new{userId=a.User.Id,progress=999}))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
        using(var r=await Send(h,b.Token,"/badge",new{badgeId=badge.Id,userId=a.User.Id}))Assert.Equal(HttpStatusCode.Forbidden,r.StatusCode);
        await using var db=h.Database();db.PointTransactions.Add(new(){UserId=b.User.Id,Reason=PointTransactionReason.SectionTaskCompleted,ReferenceId=99103,Amount=20,RewardDate=new(2026,11,4),CreatedAt=h.Clock.GetUtcNow().UtcDateTime});await db.SaveChangesAsync(CT);Assert.All((await Read(h,b.Token)).Badges.Where(x=>x.Category is "Task" or "OnTimeTask"),x=>Assert.Equal(0,x.Progress));
    }
    [Fact] public async Task Streak_claim_locks_on_a_gap_restore_reactivates_without_reclaim_or_auto_equipment(){
        await using var h=await AuthTestHost.Start();h.Clock.Set(new(2026,11,7,12,0,0,TimeSpan.Zero));var a=await Account(h);
        await using(var db=h.Database()){for(var n=1;n<=7;n++)db.StreakActivities.Add(new(){UserId=a.User.Id,ActivityDate=new(2026,11,n),CreatedAt=h.Clock.GetUtcNow().UtcDateTime});await db.SaveChangesAsync(CT);}
        var badge=(await Read(h,a.Token)).Badges.Single(b=>b.Category=="Streak"&&b.RequiredCount==7);await Ok(h,a.Token,$"/badges/{badge.Id}/claim");await Ok(h,a.Token,"/badge",new{badgeId=badge.Id});
        h.Clock.Advance(TimeSpan.FromDays(2));a=await h.Login(a.User.Email);var broken=await Read(h,a.Token);Assert.Equal(0,broken.Streak.Current);Assert.Equal(7,broken.Streak.Longest);Assert.True(broken.Badges.Single(b=>b.Id==badge.Id).Claimed);Assert.False(broken.Badges.Single(b=>b.Id==badge.Id).Eligible);Assert.Equal("badge_learner",broken.Appearance.BadgeCode);
        var restored=await Ok(h,a.Token,"/restore",new{date="2026-11-08"});Assert.Equal(8,restored.Streak.Current);Assert.Equal(2,restored.Streak.RestoresRemaining);Assert.True(restored.Badges.Single(b=>b.Id==badge.Id).Eligible);Assert.False(restored.Badges.Single(b=>b.Id==badge.Id).Equipped);
        var retry=await Ok(h,a.Token,"/restore",new{date="2026-11-08"});Assert.Equal(2,retry.Streak.RestoresRemaining);await using var d=h.Database();Assert.Single(await d.UserBadgeClaims.Where(c=>c.UserId==a.User.Id).ToArrayAsync(CT));Assert.False(await d.PointTransactions.AnyAsync(t=>t.UserId==a.User.Id,CT));Assert.Equal(7,await d.StreakActivities.CountAsync(t=>t.UserId==a.User.Id,CT));
    }
    [Fact] public async Task Direct_restore_after_gap_does_not_reequip_without_a_prior_profile_read(){
        await using var h=await AuthTestHost.Start();h.Clock.Set(new(2026,11,7,12,0,0,TimeSpan.Zero));var a=await Account(h);
        await using(var db=h.Database()){for(var n=1;n<=7;n++)db.StreakActivities.Add(new(){UserId=a.User.Id,ActivityDate=new(2026,11,n),CreatedAt=h.Clock.GetUtcNow().UtcDateTime});await db.SaveChangesAsync(CT);}
        var badge=(await Read(h,a.Token)).Badges.Single(b=>b.Category=="Streak"&&b.RequiredCount==7);await Ok(h,a.Token,$"/badges/{badge.Id}/claim");await Ok(h,a.Token,"/badge",new{badgeId=badge.Id});
        h.Clock.Advance(TimeSpan.FromDays(2));a=await h.Login(a.User.Email);
        // No GET /profile during the gap: a stale/manual API request must still preserve manual equipment.
        var restored=await Ok(h,a.Token,"/restore",new{date="2026-11-08"});
        Assert.True(restored.Badges.Single(b=>b.Id==badge.Id).Eligible);Assert.False(restored.Badges.Single(b=>b.Id==badge.Id).Equipped);
        await using var d=h.Database();Assert.Null((await d.UserPreferences.SingleAsync(p=>p.UserId==a.User.Id,CT)).EquippedBadgeId);
    }
    [Fact] public async Task First_productive_day_after_gap_clears_old_badge_before_a_new_chain_can_regain_eligibility(){
        await using var h=await AuthTestHost.Start();h.Clock.Set(new(2026,11,7,12,0,0,TimeSpan.Zero));var a=await Account(h);
        await using(var db=h.Database()){for(var n=1;n<=7;n++)db.StreakActivities.Add(new(){UserId=a.User.Id,ActivityDate=new(2026,11,n),CreatedAt=h.Clock.GetUtcNow().UtcDateTime});await db.SaveChangesAsync(CT);}
        var badge=(await Read(h,a.Token)).Badges.Single(b=>b.Category=="Streak"&&b.RequiredCount==7);await Ok(h,a.Token,$"/badges/{badge.Id}/claim");await Ok(h,a.Token,"/badge",new{badgeId=badge.Id});
        h.Clock.Advance(TimeSpan.FromDays(2));a=await h.Login(a.User.Email);
        using(var request=new HttpRequestMessage(HttpMethod.Post,"/api/tasks")){request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",a.Token);request.Content=JsonContent.Create(new{title="Isolated first completion",description="",subjectCode="",subjectName="",dueDate="2026-11-10",dueTime=(string?)null,priority="normal",status="completed"});using var response=await h.Client.SendAsync(request,CT);Assert.Equal(HttpStatusCode.OK,response.StatusCode);}
        await using(var db=h.Database()){Assert.Null((await db.UserPreferences.SingleAsync(p=>p.UserId==a.User.Id,CT)).EquippedBadgeId);for(var n=10;n<=15;n++)db.StreakActivities.Add(new(){UserId=a.User.Id,ActivityDate=new(2026,11,n),CreatedAt=h.Clock.GetUtcNow().UtcDateTime});await db.SaveChangesAsync(CT);}
        h.Clock.Set(new(2026,11,15,12,0,0,TimeSpan.Zero));a=await h.Login(a.User.Email);var p=await Read(h,a.Token);Assert.True(p.Badges.Single(b=>b.Id==badge.Id).Eligible);Assert.False(p.Badges.Single(b=>b.Id==badge.Id).Equipped);
        await using var d=h.Database();Assert.Equal(20,await d.PointTransactions.Where(t=>t.UserId==a.User.Id).SumAsync(t=>t.Amount,CT));
    }
    [Fact] public async Task Concurrent_restores_enforce_three_per_month_without_activity_or_point_creation(){
        await using var h=await AuthTestHost.Start();h.Clock.Set(new(2026,11,5,12,0,0,TimeSpan.Zero));var a=await Account(h);
        await using(var db=h.Database()){foreach(var day in new[]{1,2})db.StreakRestorations.Add(new(){UserId=a.User.Id,RestoredDate=new(2026,11,day),RestoreMonth=new(2026,11,1),RestoredAt=h.Clock.GetUtcNow().UtcDateTime.AddDays(-1)});await db.SaveChangesAsync(CT);}
        var results=await Task.WhenAll(Send(h,a.Token,"/restore",new{date="2026-11-03"}),Send(h,a.Token,"/restore",new{date="2026-11-04"}));try{Assert.Single(results,r=>r.StatusCode==HttpStatusCode.OK);Assert.Single(results,r=>r.StatusCode==HttpStatusCode.Conflict);}finally{foreach(var r in results)r.Dispose();}
        Assert.Equal(0,(await Read(h,a.Token)).Streak.RestoresRemaining);await using var d=h.Database();Assert.Equal(3,await d.StreakRestorations.CountAsync(x=>x.UserId==a.User.Id,CT));Assert.False(await d.PointTransactions.AnyAsync(x=>x.UserId==a.User.Id,CT));Assert.False(await d.StreakActivities.AnyAsync(x=>x.UserId==a.User.Id,CT));
    }
    [Fact] public async Task Restore_boundary_and_month_reset_are_server_owned(){
        await using var h=await AuthTestHost.Start();h.Clock.Set(new(2026,11,5,16,0,0,TimeSpan.Zero));var a=await Account(h);
        using(var r=await Send(h,a.Token,"/restore",new{date="2026-11-03",restoreMonth="2099-01-01"}))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
        using(var r=await Send(h,a.Token,"/restore",new{date="2026-11-06"}))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
        var restored=await Ok(h,a.Token,"/restore",new{date="2026-11-05",restoreMonth="2099-01-01"});Assert.Equal(new DateOnly(2026,11,1),restored.Streak.RestoreMonth);
        h.Clock.Set(new(2026,12,1,12,0,0,TimeSpan.Zero));a=await h.Login(a.User.Email);Assert.Equal(3,(await Read(h,a.Token)).Streak.RestoresRemaining);
    }
    [Fact] public async Task Focus_and_weekly_badges_use_valid_history_and_positive_weekly_bonuses_only(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);var now=h.Clock.GetUtcNow().UtcDateTime;
        await using(var db=h.Database()){for(var n=0;n<10;n++)db.FocusSessions.Add(new(){UserId=a.User.Id,PlannedMinutes=25,ActiveSeconds=1500,Status=FocusSessionStatus.Completed,StartedAt=now.AddMinutes(-25),EndedAt=now,LastStateChangedAt=now,RewardProcessedAt=now});db.FocusSessions.Add(new(){UserId=a.User.Id,PlannedMinutes=25,ActiveSeconds=100,Status=FocusSessionStatus.Cancelled,StartedAt=now.AddMinutes(-25),EndedAt=now,LastStateChangedAt=now});
            foreach(var (reason,id,points) in new[]{(PointTransactionReason.WeeklyBonus,20261019,10),(PointTransactionReason.WeeklyBonus,20261026,0),(PointTransactionReason.GroupBonus,20261102,10)})db.PointTransactions.Add(new(){UserId=a.User.Id,Reason=reason,ReferenceId=id,Amount=points,RewardDate=new(2026,11,4),CreatedAt=now});await db.SaveChangesAsync(CT);}
        var p=await Read(h,a.Token);Assert.True(p.Badges.Single(b=>b.Category=="Focus"&&b.RequiredCount==10).CanClaim);Assert.All(p.Badges.Where(b=>b.Category=="WeeklyBonus"),b=>Assert.Equal(1,b.Progress));Assert.DoesNotContain(p.Badges,b=>!b.IsDefault&&b.Claimed);
    }
}
