using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Xunit;
namespace LearnDO.Api.Tests.Stage3;
public sealed class CustomGroupTests
{
    static CancellationToken CT=>TestContext.Current.CancellationToken;
    static async Task<LoginResponse> Account(AuthTestHost h){var e=h.NewEmail();await h.Register(e);return await h.Login(e);}
    static async Task<HttpResponseMessage> Send(AuthTestHost h,string token,string path,string method="POST",object? data=null){using var q=new HttpRequestMessage(new HttpMethod(method),"/api/custom-groups"+path);q.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);if(data!=null)q.Content=JsonContent.Create(data);return await h.Client.SendAsync(q,CT);}
    static async Task<CustomGroupView> Ok(AuthTestHost h,string token,string path,string method="POST",object? data=null){using var r=await Send(h,token,path,method,data);Assert.Equal(HttpStatusCode.OK,r.StatusCode);return(await r.Content.ReadFromJsonAsync<CustomGroupView>(CT))!;}
    static Task<CustomGroupView> Create(AuthTestHost h,string token)=>Ok(h,token,"",data:new GroupNameInput("Fixture project"));
    static Task<CustomGroupView> Join(AuthTestHost h,string token,string code)=>Ok(h,token,"/join",data:new GroupJoinInput(code));
    static CustomTaskInput Input(params int[] users)=>new("Shared fixture","Real instructions",new DateTime(2026,11,8,12,0,0,DateTimeKind.Utc),false,"high",users);
    [Fact] public async Task Multiple_groups_join_immediately_idempotently_and_members_see_only_owned_group()
    {
        await using var h=await AuthTestHost.Start();var a=await Account(h);var b=await Account(h);var c=await Account(h);var g=await Create(h,a.Token);await Create(h,a.Token);
        var joined=await Join(h,b.Token,g.JoinCode);Assert.Equal(2,joined.Members.Length);Assert.Equal(2,(await Join(h,b.Token,g.JoinCode)).Members.Length);
        using(var r=await Send(h,c.Token,"/"+g.Id,"GET"))Assert.Equal(HttpStatusCode.NotFound,r.StatusCode);
        using var list=await Send(h,c.Token,"","GET");Assert.Empty((await list.Content.ReadFromJsonAsync<CustomGroupSummary[]>(CT))!);
    }
    [Fact] public async Task Every_member_can_create_and_contributions_are_independent_with_zero_personal_points()
    {
        await using var h=await AuthTestHost.Start();var a=await Account(h);var b=await Account(h);var g=await Create(h,a.Token);await Join(h,b.Token,g.JoinCode);
        g=await Ok(h,b.Token,$"/{g.Id}/tasks",data:Input(a.User.Id,b.User.Id));var t=Assert.Single(g.Tasks);
        g=await Ok(h,a.Token,$"/{g.Id}/tasks/{t.Id}/completion",data:new CustomCompletionInput(t.Assignees.Single(x=>x.UserId==a.User.Id).AssignmentId,true));
        Assert.False(g.Tasks.Single().IsComplete);Assert.Null(g.Tasks.Single().Assignees.Single(x=>x.UserId==b.User.Id).CompletedAt);
        g=await Ok(h,b.Token,$"/{g.Id}/tasks/{t.Id}/completion",data:new CustomCompletionInput(t.Assignees.Single(x=>x.UserId==b.User.Id).AssignmentId,true));Assert.True(g.Tasks.Single().IsComplete);
        await using var db=h.Database();var ids=new[]{a.User.Id,b.User.Id};Assert.False(await db.Tasks.AnyAsync(t=>Enumerable.Contains(ids,t.UserId),CT));Assert.False(await db.PointTransactions.AnyAsync(t=>Enumerable.Contains(ids,t.UserId),CT));Assert.False(await db.StreakActivities.AnyAsync(t=>Enumerable.Contains(ids,t.UserId),CT));
    }
    [Fact] public async Task Assignees_see_linked_tasks_and_personal_completion_updates_the_same_contribution()
    {
        await using var h=await AuthTestHost.Start();var a=await Account(h);var b=await Account(h);var g=await Create(h,a.Token);await Join(h,b.Token,g.JoinCode);g=await Ok(h,a.Token,$"/{g.Id}/tasks",data:Input(b.User.Id));var t=g.Tasks.Single();
        using var q=new HttpRequestMessage(HttpMethod.Get,"/api/tasks");q.Headers.Authorization=new("Bearer",b.Token);q.Headers.Add("X-LearnDO-Linked-Tasks","1");using var r=await h.Client.SendAsync(q,CT);Assert.Equal(HttpStatusCode.OK,r.StatusCode);var linked=(await r.Content.ReadFromJsonAsync<StudentTaskWorkspace>(CT))!.Tasks.Single();Assert.Equal("custom:"+t.Id,linked.Id);Assert.Equal(g.Id,linked.SharedSource!.GroupId);
        using var cq=new HttpRequestMessage(HttpMethod.Post,$"/api/tasks/custom/{g.Id}/{t.Id}/completion"){Content=JsonContent.Create(new CustomCompletionInput(linked.SharedSource.AssignmentId,true))};cq.Headers.Authorization=new("Bearer",b.Token);
        using var cr=await h.Client.SendAsync(cq,CT);Assert.Equal(HttpStatusCode.OK,cr.StatusCode);Assert.Equal(0,(await cr.Content.ReadFromJsonAsync<StudentTaskWorkspace>(CT))!.PointsBalance);
        Assert.True((await Ok(h,a.Token,"/"+g.Id,"GET")).Tasks.Single().IsComplete);
    }
    [Fact] public async Task Only_creator_or_owner_edits_and_stale_versions_cannot_overwrite_or_delete()
    {
        await using var h=await AuthTestHost.Start();var a=await Account(h);var b=await Account(h);var c=await Account(h);var g=await Create(h,a.Token);await Join(h,b.Token,g.JoinCode);await Join(h,c.Token,g.JoinCode);g=await Ok(h,b.Token,$"/{g.Id}/tasks",data:Input(b.User.Id));var t=g.Tasks.Single();
        using(var r=await Send(h,c.Token,$"/{g.Id}/tasks/{t.Id}","PUT",Input(b.User.Id) with{Version=t.Version}))Assert.Equal(HttpStatusCode.Forbidden,r.StatusCode);
        g=await Ok(h,a.Token,$"/{g.Id}/tasks/{t.Id}","PUT",Input(a.User.Id,b.User.Id) with{Version=t.Version});Assert.Equal(2,g.Tasks.Single().Version);
        using(var r=await Send(h,b.Token,$"/{g.Id}/tasks/{t.Id}/delete",data:new CustomTaskVersion(t.Version)))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
        using(var r=await Send(h,b.Token,$"/{g.Id}/tasks/{t.Id}","PUT",Input(b.User.Id) with{Version=t.Version}))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
    }
    [Fact] public async Task Cannot_assign_nonmember_or_complete_another_students_contribution()
    {
        await using var h=await AuthTestHost.Start();var a=await Account(h);var b=await Account(h);var g=await Create(h,a.Token);
        using(var r=await Send(h,a.Token,$"/{g.Id}/tasks",data:Input(b.User.Id)))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
        await Join(h,b.Token,g.JoinCode);g=await Ok(h,a.Token,$"/{g.Id}/tasks",data:Input(a.User.Id));var t=g.Tasks.Single();
        using(var r=await Send(h,b.Token,$"/{g.Id}/tasks/{t.Id}/completion",data:new CustomCompletionInput(t.Assignees[0].AssignmentId,true)))Assert.Equal(HttpStatusCode.NotFound,r.StatusCode);
    }
    [Fact] public async Task Leaving_removes_only_active_assignments_and_preserves_remaining_shared_and_private_tasks()
    {
        await using var h=await AuthTestHost.Start();var a=await Account(h);var b=await Account(h);var g=await Create(h,a.Token);await Join(h,b.Token,g.JoinCode);g=await Ok(h,a.Token,$"/{g.Id}/tasks",data:Input(a.User.Id,b.User.Id));var task=g.Tasks.Single();
        await using(var db=h.Database()){db.Tasks.Add(new TaskItem{UserId=b.User.Id,Title="Private",DueAt=DateTime.UtcNow,OriginalDueAt=DateTime.UtcNow});await db.SaveChangesAsync(CT);}
        using(var r=await Send(h,b.Token,$"/{g.Id}/leave"))Assert.Equal(HttpStatusCode.OK,r.StatusCode);
        g=await Ok(h,a.Token,"/"+g.Id,"GET");Assert.Single(g.Tasks);Assert.Single(g.Tasks[0].Assignees);Assert.Equal(a.User.Id,g.Tasks[0].Assignees[0].UserId);
        using(var r=await Send(h,b.Token,"/"+g.Id,"GET"))Assert.Equal(HttpStatusCode.NotFound,r.StatusCode);
        await using var after=h.Database();Assert.Single(await after.Tasks.Where(t=>t.UserId==b.User.Id).ToArrayAsync(CT));
    }
    [Fact] public async Task Leave_allows_rejoin_but_removal_blocks_it_and_preserves_credited_work()
    {
        await using var h=await AuthTestHost.Start();
        var owner=await Account(h); var member=await Account(h); var outsider=await Account(h);
        var group=await Create(h,owner.Token);
        var path="/"+group.Id;
        await Join(h,member.Token,group.JoinCode);
        group=await Ok(h,owner.Token,path+"/tasks",data:Input(member.User.Id));
        var completed=Assert.Single(group.Tasks);
        await Ok(h,member.Token,path+$"/tasks/{completed.Id}/completion",data:new CustomCompletionInput(completed.Assignees[0].AssignmentId,true));
        await Ok(h,owner.Token,path+"/tasks",data:Input(member.User.Id));
        using(var leave=await Send(h,member.Token,path+"/leave")) Assert.Equal(HttpStatusCode.OK,leave.StatusCode);
        var left=await Ok(h,owner.Token,path,"GET");
        Assert.Single(left.Members);
        Assert.NotNull(Assert.Single(left.Tasks.Single(t=>t.Id==completed.Id).Assignees).CompletedAt);
        Assert.Empty(left.Tasks.Single(t=>t.Id!=completed.Id).Assignees);
        await Join(h,member.Token,group.JoinCode);
        using(var forbidden=await Send(h,member.Token,path+"/remove",data:new GroupMemberInput(owner.User.Id)))
            Assert.Equal(HttpStatusCode.Forbidden,forbidden.StatusCode);
        var removed=await Ok(h,owner.Token,path+"/remove",data:new GroupMemberInput(member.User.Id));
        Assert.Single(removed.Members);
        Assert.NotNull(Assert.Single(removed.Tasks.Single(t=>t.Id==completed.Id).Assignees).CompletedAt);
        using var rejoin=await Send(h,member.Token,"/join",data:new GroupJoinInput(group.JoinCode));
        using var invalid=await Send(h,outsider.Token,"/join",data:new GroupJoinInput("not a code"));
        Assert.Equal(HttpStatusCode.NotFound,rejoin.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,invalid.StatusCode);
        Assert.Equal(await invalid.Content.ReadAsStringAsync(CT),await rejoin.Content.ReadAsStringAsync(CT));
        using var read=await Send(h,member.Token,path,"GET");
        using var complete=await Send(h,member.Token,path+$"/tasks/{completed.Id}/completion",data:new CustomCompletionInput(completed.Assignees[0].AssignmentId,false));
        Assert.Equal(HttpStatusCode.NotFound,read.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,complete.StatusCode);
    }

    [Fact] public async Task Owner_edits_without_rotating_code_and_soft_deletes_group_with_members()
    {
        await using var h=await AuthTestHost.Start(); var owner=await Account(h); var member=await Account(h);
        var group=await Create(h,owner.Token); var path="/"+group.Id;
        await Join(h,member.Token,group.JoinCode);
        await Ok(h,owner.Token,path+"/tasks",data:Input(member.User.Id));
        using(var leave=await Send(h,owner.Token,path+"/leave")) Assert.Equal(HttpStatusCode.Conflict,leave.StatusCode);
        using(var edit=await Send(h,member.Token,path,"PUT",new GroupNameInput("Denied"))) Assert.Equal(HttpStatusCode.Forbidden,edit.StatusCode);
        using(var deleted=await Send(h,member.Token,path,"DELETE")) Assert.Equal(HttpStatusCode.Forbidden,deleted.StatusCode);
        var edited=await Ok(h,owner.Token,path,"PUT",new GroupNameInput("Updated","Description"));
        Assert.Equal("Updated",edited.Name); Assert.Equal("Description",edited.Description); Assert.Equal(group.JoinCode,edited.JoinCode);
        using(var transfer=await Send(h,owner.Token,path+"/transfer",data:new GroupMemberInput(member.User.Id))) Assert.Equal(HttpStatusCode.NotFound,transfer.StatusCode);
        using(var regenerate=await Send(h,owner.Token,path+"/regenerate")) Assert.Equal(HttpStatusCode.NotFound,regenerate.StatusCode);
        using(var delete=await Send(h,owner.Token,path,"DELETE")) Assert.Equal(HttpStatusCode.OK,delete.StatusCode);
        using(var read=await Send(h,member.Token,path,"GET")) Assert.Equal(HttpStatusCode.NotFound,read.StatusCode);
        using(var join=await Send(h,member.Token,"/join",data:new GroupJoinInput(group.JoinCode))) Assert.Equal(HttpStatusCode.NotFound,join.StatusCode);
        await using var db=h.Database();
        Assert.NotNull((await db.CustomGroups.SingleAsync(g=>g.Id==group.Id,CT)).DeletedAt);
        Assert.Equal(2,await db.CustomGroupMembers.CountAsync(m=>m.CustomGroupId==group.Id,CT));
        Assert.Single(await db.CustomGroupTasks.Where(t=>t.CustomGroupId==group.Id).ToArrayAsync(CT));
    }

    [Fact] public async Task Operation_receipt_is_atomic_actor_scoped_and_does_not_replay_a_create()
    {
        await using var h=await AuthTestHost.Start(); var owner=await Account(h); var other=await Account(h); var id=Guid.NewGuid();
        async Task<HttpResponseMessage> CreateWithId()
        {
            using var request=new HttpRequestMessage(HttpMethod.Post,"/api/custom-groups"){Content=JsonContent.Create(new GroupNameInput("One project"))};
            request.Headers.Authorization=new("Bearer",owner.Token);
            request.Headers.Add("X-LearnDO-Operation-Id",id.ToString());
            return await h.Client.SendAsync(request,CT);
        }
        using var create=await CreateWithId(); Assert.Equal(HttpStatusCode.OK,create.StatusCode);
        var group=(await create.Content.ReadFromJsonAsync<CustomGroupView>(CT))!;
        using var duplicate=await CreateWithId(); Assert.Equal(HttpStatusCode.Conflict,duplicate.StatusCode);
        using var mine=await Send(h,owner.Token,"/operations/"+id,"GET");
        using var mineJson=System.Text.Json.JsonDocument.Parse(await mine.Content.ReadAsStringAsync(CT));
        Assert.Equal(group.Id,mineJson.RootElement.GetProperty("groupId").GetInt32());
        using var theirs=await Send(h,other.Token,"/operations/"+id,"GET");
        using var theirsJson=System.Text.Json.JsonDocument.Parse(await theirs.Content.ReadAsStringAsync(CT));
        Assert.Equal("unknown",theirsJson.RootElement.GetProperty("status").GetString());
        using var delete=await Send(h,owner.Token,"/"+group.Id,"DELETE"); Assert.Equal(HttpStatusCode.OK,delete.StatusCode);
        using var lost=await Send(h,owner.Token,"/operations/"+id,"GET");
        using var lostJson=System.Text.Json.JsonDocument.Parse(await lost.Content.ReadAsStringAsync(CT));
        Assert.Equal("committed",lostJson.RootElement.GetProperty("status").GetString());
        Assert.Equal(System.Text.Json.JsonValueKind.Null,lostJson.RootElement.GetProperty("groupId").ValueKind);
        await using var db=h.Database(); Assert.Equal(1,await db.CustomGroups.CountAsync(g=>g.OwnerUserId==owner.User.Id,CT));
    }
}
