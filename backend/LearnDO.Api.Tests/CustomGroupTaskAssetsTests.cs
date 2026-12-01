using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Productivity;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

public sealed class CustomGroupTaskAssetsTests
{
    static CancellationToken CT => TestContext.Current.CancellationToken;
    static readonly byte[] Png = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZioAAAAASUVORK5CYII=");

    static async Task<LoginResponse> Account(AuthTestHost host)
    {
        var email = host.NewEmail();
        await host.Register(email);
        return await host.Login(email);
    }

    static async Task<HttpResponseMessage> Send(AuthTestHost host, LoginResponse actor, string path, string method = "GET",
        object? body = null, bool current = true, Guid? operationId = null)
    {
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", actor.Token);
        request.Headers.Add("X-LearnDO-Linked-Tasks", "1");
        if (current) request.Headers.Add("X-LearnDO-Optional-Group-Deadlines", "1");
        if (operationId is { } operation) request.Headers.Add("X-LearnDO-Operation-Id", operation.ToString());
        if (body is not null) request.Content = JsonContent.Create(body);
        return await host.Client.SendAsync(request, CT);
    }

    static async Task<T> Json<T>(Task<HttpResponseMessage> pending)
    {
        using var response = await pending;
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>(CT))!;
    }

    static async Task VerifyStatus(HttpStatusCode expected, Task<HttpResponseMessage> pending)
    {
        using var response = await pending;
        Assert.Equal(expected, response.StatusCode);
    }

    const string Root = "/api/custom-groups";
    static Task<CustomGroupView> Create(AuthTestHost host, LoginResponse actor) =>
        Json<CustomGroupView>(Send(host, actor, Root, "POST", new GroupNameInput("Example project")));
    static Task<CustomGroupView> Join(AuthTestHost host, LoginResponse actor, CustomGroupView group) =>
        Json<CustomGroupView>(Send(host, actor, Root + "/join", "POST", new GroupJoinInput(group.JoinCode)));
    static CustomTaskInput TaskInput(LoginResponse assignee, DateTime? due) =>
        new("Assigned work", null, due, false, "normal", [assignee.User.Id]);

    [Fact]
    public async Task Create_without_deadline_clear_existing_deadline_and_project_to_new_clients_only()
    {
        await using var host = await AuthTestHost.Start();
        var owner = await Account(host);
        var group = await Create(host, owner);
        var path = Root + "/" + group.Id + "/tasks";
        var dated = new DateTime(2026, 11, 9, 13, 25, 0, DateTimeKind.Utc);
        var current = await Json<CustomGroupView>(Send(host, owner, path, "POST", TaskInput(owner, dated)));
        var first = Assert.Single(current.Tasks);
        Assert.Equal(dated, first.DueAt);
        Assert.False(first.DueTimeIsDefault);
        current = await Json<CustomGroupView>(Send(host, owner, path, "POST", TaskInput(owner, null) with { Title = "Without a deadline" }));
        var undated = current.Tasks.Last();
        Assert.Null(undated.DueAt);
        Assert.Equal(first.Id, current.Tasks.First().Id);
        var modern = await Json<StudentTaskWorkspace>(Send(host, owner, "/api/tasks"));
        var modernUndated = modern.Tasks.Single(t => t.Id == "custom:" + undated.Id);
        Assert.Null(modernUndated.DueAt);
        Assert.Null(modernUndated.OriginalDueAt);
        Assert.Null(modernUndated.OriginalDueWeekStart);
        Assert.Single((await Json<StudentTaskWorkspace>(Send(host, owner, "/api/tasks", current: false))).Tasks);
        Assert.Single((await Json<CustomGroupView>(Send(host, owner, Root + "/" + group.Id, current: false))).Tasks);
        current = await Json<CustomGroupView>(Send(host, owner, path + "/" + first.Id, "PUT", TaskInput(owner, null) with { Version = first.Version }));
        Assert.All(current.Tasks, task => Assert.Null(task.DueAt));
        modern = await Json<StudentTaskWorkspace>(Send(host, owner, "/api/tasks"));
        var linked = modern.Tasks.First();
        var finished = await Json<StudentTaskWorkspace>(Send(host, owner, $"/api/tasks/custom/{group.Id}/{linked.Id[7..]}/completion", "POST",
            new CustomCompletionInput(linked.SharedSource!.AssignmentId, true)));
        Assert.Equal("completed", finished.Tasks.Single(t => t.Id == linked.Id).Status);
        Assert.Equal(0, finished.PointsBalance);
        await VerifyStatus(HttpStatusCode.BadRequest, Send(host, owner, path, "POST", TaskInput(owner,null) with { DueTimeIsDefault = true }));
    }

    [Fact]
    public async Task Attachment_upload_has_receipt_and_content_survives_leave_and_removal_without_leaking()
    {
        await using var host = await AuthTestHost.Start();
        var owner = await Account(host); var uploader = await Account(host); var outsider = await Account(host);
        var group = await Create(host, owner);
        await Join(host,uploader,group);
        var root = Root + "/" + group.Id;
        var task = Assert.Single((await Json<CustomGroupView>(Send(host, owner, root + "/tasks", "POST", TaskInput(owner,null)))).Tasks);
        var address = root + "/tasks/" + task.Id + "/attachments";
        var op = Guid.NewGuid();
        var payload = new GroupAttachmentsInput([
            new("link","School","https://example.invalid/group",null,null),
            new("media",null,null,"diagram.png",Png),
            new("file",null,null,"notes.pdf","%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n"u8.ToArray())
        ]);
        await VerifyStatus(HttpStatusCode.NotFound, Send(host, outsider, address,"POST",payload,operationId:Guid.NewGuid()));
        var saved = await Json<CustomGroupView>(Send(host, uploader, address,"POST",payload,operationId:op));
        var metadata = Assert.Single(saved.Tasks).Attachments!;
        Assert.Equal(3, metadata.Length);
        await VerifyStatus(HttpStatusCode.Conflict, Send(host,uploader,address,"POST",payload,operationId:op));
        var checkedStatus = await Json<System.Text.Json.JsonElement>(Send(host,uploader,Root+"/operations/"+op));
        Assert.Equal("committed",checkedStatus.GetProperty("status").GetString());
        foreach(var attachment in metadata)
        {
            var item = address + "/" + attachment.Id;
            await VerifyStatus(HttpStatusCode.NotFound, Send(host, outsider,item));
            using var read = await Send(host,owner,item);
            Assert.Equal(HttpStatusCode.OK,read.StatusCode);
            Assert.True(read.Headers.CacheControl?.NoStore);
            var body=(await read.Content.ReadFromJsonAsync<GroupAttachmentContent>(CT))!;
            Assert.Equal(attachment,body.Attachment);
            Assert.Equal(attachment.ByteCount,body.Content?.Length ?? 0);
            if (attachment.Kind=="media") Assert.Equal(Png,body.Content);
        }
        await VerifyStatus(HttpStatusCode.OK, Send(host,uploader,root+"/leave","POST"));
        var media = address + "/" + metadata.Single(a=>a.Kind=="media").Id;
        await VerifyStatus(HttpStatusCode.NotFound, Send(host,uploader,media));
        await Join(host,uploader,group);
        await VerifyStatus(HttpStatusCode.OK, Send(host,owner,root+"/remove","POST",new GroupMemberInput(uploader.User.Id)));
        await VerifyStatus(HttpStatusCode.NotFound, Send(host,uploader,media));
        Assert.Equal(Png,(await Json<GroupAttachmentContent>(Send(host,owner,media))).Content);
        await VerifyStatus(HttpStatusCode.OK, Send(host,owner,root,"DELETE"));
        await VerifyStatus(HttpStatusCode.NotFound, Send(host,owner,media));
    }

    [Fact]
    public async Task Invalid_or_oversized_batch_is_atomic_and_task_quota_is_enforced()
    {
        await using var host = await AuthTestHost.Start();
        var owner = await Account(host);
        var group = await Create(host,owner);
        var root = Root + "/" + group.Id;
        var task = Assert.Single((await Json<CustomGroupView>(Send(host,owner,root+"/tasks","POST",TaskInput(owner,null)))).Tasks);
        var address = root + "/tasks/" + task.Id + "/attachments";
        var safe = new GroupAttachmentInput("link",null,"https://example.invalid/",null,null);
        var imageSpoof = new GroupAttachmentInput("media",null,null,"image.png","not a PNG"u8.ToArray());
        var large = new GroupAttachmentInput("media",null,null,"large.png",new byte[CustomGroupAttachmentPolicy.FileLimit+1]);
        foreach (var bad in new[] { imageSpoof, large, safe with { Url = "http://example.invalid" },
            safe with { Url = "https://test-user:fixture-only@example.invalid/" }, imageSpoof with { Content=Png, FileName="../image.png" } })
            await VerifyStatus(HttpStatusCode.BadRequest, Send(host,owner,address,"POST",new GroupAttachmentsInput([safe,bad]),operationId:Guid.NewGuid()));
        Assert.Empty(Assert.Single((await Json<CustomGroupView>(Send(host,owner,root))).Tasks).Attachments!);
        var batch = new GroupAttachmentsInput(Enumerable.Repeat(safe,4).ToArray());
        for(var i=0;i<5;i++) await VerifyStatus(HttpStatusCode.OK, Send(host,owner,address,"POST",batch,operationId:Guid.NewGuid()));
        await VerifyStatus(HttpStatusCode.Conflict, Send(host,owner,address,"POST",batch,operationId:Guid.NewGuid()));
        Assert.Equal(20, Assert.Single((await Json<CustomGroupView>(Send(host,owner,root))).Tasks).Attachments!.Length);
    }
}
