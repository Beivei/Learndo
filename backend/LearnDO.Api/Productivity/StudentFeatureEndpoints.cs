using LearnDO.Api.Authentication;

namespace LearnDO.Api.Productivity;

public static class StudentFeatureEndpoints
{
    public static void MapStudentFeatures(this WebApplication app)
    {
        var profile=app.MapGroup("/api/profile").RequireAuthorization(StudentSessionHandler.SchemeName);
        profile.MapPut("/images/{slot}", (string slot, ProfileImageInput input, HttpContext c,
            LearnDO.Api.Data.AppDbContext db, AuthIdentityTransaction unit, StudentShopService shop, CancellationToken ct) =>
            Run(c, async owner => {
                await ProfileImages.Save(db, unit, owner, slot, input, ct);
                return await shop.Read(owner, ct, IncludeShopImages(c));
            })).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(320_000));
        profile.MapGet("",(HttpContext c,StudentProfileService s,CancellationToken ct)=>Run(c,o=>s.Read(o,ct)));
        profile.MapPost("/badges/{id:int}/claim",(int id,HttpContext c,StudentProfileService s,CancellationToken ct)=>Run(c,o=>s.Claim(o,id,ct)));
        profile.MapPost("/badge",(EquipBadgeInput i,HttpContext c,StudentProfileService s,CancellationToken ct)=>Run(c,o=>s.EquipBadge(o,i.BadgeId,ct)));
        profile.MapPost("/restore",(RestoreStreakInput i,HttpContext c,StudentProfileService s,CancellationToken ct)=>Run(c,o=>s.Restore(o,i.Date,ct)));
        var custom=app.MapGroup("/api/custom-groups").RequireAuthorization(StudentSessionHandler.SchemeName);
        custom.MapGet("/operations/{op:guid}",(Guid op,HttpContext c,CustomGroupService s,CancellationToken ct)=>Run(c,o=>s.Status(o,op,ct)));
        custom.MapGet("",(HttpContext c,CustomGroupService s,CancellationToken ct)=>Run(c,o=>s.List(o,ct)));
        custom.MapPost("",(HttpContext c,GroupNameInput i,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,o=>s.Create(o,i,ct,op)));
        custom.MapPost("/join",(HttpContext c,GroupJoinInput i,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,o=>s.Join(o,i.Code,ct,op))).RequireRateLimiting("group-code");
        custom.MapGet("/{id:int}",(int id,HttpContext c,CustomGroupService s,CancellationToken ct)=>Run(c,o=>s.Read(o,id,ct)));
        custom.MapPut("/{id:int}",(int id,HttpContext c,GroupNameInput i,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,o=>s.Settings(o,id,i,ct,op)));
        custom.MapPost("/{id:int}/leave",(int id,HttpContext c,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,async o=>{await s.Leave(o,id,null,ct,op);return await s.List(o,ct);}));
        custom.MapPost("/{id:int}/remove",(int id,HttpContext c,GroupMemberInput i,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,async o=>{await s.Leave(o,id,i.UserId,ct,op);return await s.Read(o,id,ct);}));
        custom.MapDelete("/{id:int}",(int id,HttpContext c,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,async o=>{await s.Delete(o,id,ct,op);return await s.List(o,ct);}));
        custom.MapPost("/{id:int}/tasks",(int id,HttpContext c,CustomTaskInput i,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,o=>s.SaveTask(o,id,null,i,ct,op)));
        custom.MapPut("/{id:int}/tasks/{task:int}",(int id,int task,HttpContext c,CustomTaskInput i,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,o=>s.SaveTask(o,id,task,i,ct,op)));
        custom.MapPost("/{id:int}/tasks/{task:int}/delete",(int id,int task,HttpContext c,CustomTaskVersion i,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,async o=>{await s.RemoveTask(o,id,task,i.Version,ct,op);return await s.Read(o,id,ct);}));
        custom.MapPost("/{id:int}/tasks/{task:int}/completion",(int id,int task,HttpContext c,CustomCompletionInput i,CustomGroupService s,[Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op,CancellationToken ct)=>Run(c,async o=>{await s.Complete(o,id,task,i,ct,op);return await s.Read(o,id,ct);}));
        custom.MapPost("/{id:int}/tasks/{task:int}/attachments",
            (int id, int task, GroupAttachmentsInput input, HttpContext c, CustomGroupService s,
             [Microsoft.AspNetCore.Mvc.FromHeader(Name = "X-LearnDO-Operation-Id")] Guid? op, CancellationToken ct) =>
                Run(c, o => s.AddAttachments(o, id, task, input, ct, op)))
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(CustomGroupAttachmentPolicy.RequestLimit));
        custom.MapGet("/{id:int}/tasks/{task:int}/attachments/{attachment:int}",
            (int id, int task, int attachment, HttpContext c, CustomGroupService s, CancellationToken ct) =>
                Run(c, o => s.ReadAttachment(o, id, task, attachment, ct)));
        app.MapPost("/api/tasks/custom/{id:int}/{task:int}/completion",(int id,int task,HttpContext c,CustomCompletionInput i,CustomGroupService s,StudentTaskService tasks,CancellationToken ct)=>Run(c,async o=>{await s.Complete(o,id,task,i,ct);return await tasks.Read(o,ct,"Your contribution was saved. Custom Group tasks award no personal points.");})).RequireAuthorization(StudentSessionHandler.SchemeName);
        var mood = app.MapGroup("/api/study-mood").RequireAuthorization(StudentSessionHandler.SchemeName);
        mood.MapGet("", (HttpContext c, StudentMoodService s, CancellationToken ct) => Run(c, o => s.Read(o, ct)));
        mood.MapPost("/check-in", (HttpContext c, MoodInput input, StudentMoodService s, CancellationToken ct) => Run(c, o => s.Act(o, "check-in", input.Choice, ct)));
        mood.MapPost("/stress-start-reviewed", (HttpContext c, StressStartInput input, StudentMoodService s, CancellationToken ct) => Run(c, o => s.Act(o, "stress-start", null, ct, input.Surprise)));
        foreach (var action in new[] { "dismiss", "reopen", "stress-cancel", "stress-complete" })
            mood.MapPost("/" + action, (HttpContext c, StudentMoodService s, CancellationToken ct) => Run(c, o => s.Act(o, action, null, ct)));
        var focus = app.MapGroup("/api/focus").RequireAuthorization(StudentSessionHandler.SchemeName);
        focus.MapGet("", (HttpContext c, StudentFocusService s, CancellationToken ct) => Run(c, o => s.Read(o, ct)));
        focus.MapPost("/start", (HttpContext c, StudentFocusService s, CancellationToken ct) => Run(c, o => s.Start(o, ct)));
        focus.MapPost("/start/{minutes:int}", (int minutes, HttpContext c, StudentFocusService s, CancellationToken ct) =>
            Run(c, o => s.Start(o, ct, minutes)));
        focus.MapPost("/{id:int}/{action}", (int id, string action, HttpContext c, StudentFocusService s, CancellationToken ct) => Run(c, o => s.Act(o, id, action, ct)));
        var schedule = app.MapGroup("/api/schedule").RequireAuthorization(StudentSessionHandler.SchemeName);
        schedule.MapGet("", (HttpContext c, StudentScheduleService s, CancellationToken ct) => Run(c, o => s.Read(o, ct)));
        schedule.MapPost("/cor/review", (HttpContext c, CorReviewInput input, StudentScheduleService s, CancellationToken ct) => Run(c, o => s.ReviewCor(o, input, ct)));
        schedule.MapPost("/subjects/{id:int}/meetings", (int id, HttpContext c, ScheduleOperationInput input, StudentScheduleService s, CancellationToken ct) => Run(c, o => { if(input.Kind != "addMeeting" || input.SubjectId != id) throw new AuthApiException(400,"invalid_schedule_operation","Check the subject and operation."); return s.Operate(o,input,ct); }));
        schedule.MapGet("/subjects", (HttpContext c, StudentScheduleService s, CancellationToken ct) => Run(c, o => s.ReadSubjects(o, ct)));
        schedule.MapGet("/operations/{id:guid}", (Guid id, HttpContext c, StudentScheduleService s, CancellationToken ct) => Run(c, o => s.Receipt(o, id.ToString("D"), ct)));
        schedule.MapPost("/operations", (HttpContext c, ScheduleOperationInput input, StudentScheduleService s, CancellationToken ct) => Run(c, o => s.Operate(o, input, ct)));
        // Explicit route for adding to a verified existing subject (same operation receipt policy).
        var shop = app.MapGroup("/api/shop").RequireAuthorization(StudentSessionHandler.SchemeName);
        shop.MapGet("", (HttpContext c, StudentShopService s, CancellationToken ct) => Run(c, o => s.Read(o, ct, IncludeShopImages(c))));
        shop.MapPost("/items/{id:int}/purchase-reviewed", (int id, ReviewedPurchaseInput i, HttpContext c, StudentShopService s, CancellationToken ct) => Run(c, o => s.Purchase(o, id, ct, i.ExpectedPrice, IncludeShopImages(c))));
        shop.MapPost("/equip", (HttpContext c, EquipShopInput input, StudentShopService s, CancellationToken ct) => Run(c, o => s.Equip(o, input, ct, IncludeShopImages(c))));
        shop.MapPost("/sound-effects", (HttpContext c, SoundPreferenceInput input, StudentShopService s, CancellationToken ct) => Run(c, o => s.SoundPreference(o, input.Enabled, ct, IncludeShopImages(c))));
    }
    static bool IncludeShopImages(HttpContext c) => c.Request.Headers["X-LearnDO-Profile-Images"] == "1"
        && c.Request.Headers["X-LearnDO-Expanded-Shop"] == "1" && c.Request.Headers["X-LearnDO-Stress-Catalog"] == "2";
    internal static async Task<IResult> Run<T>(HttpContext context, Func<AccountProfile, Task<T>> action)
    {
        context.Response.Headers.CacheControl = "no-store";
        if (context.Items[StudentSessionHandler.AccountItem] is not AuthenticatedAccount account) return Results.Unauthorized();
        try {
            var value=await action(account.User);
            if (value is GroupAttachmentContent) {
                context.Response.Headers.CacheControl = "private, no-store";
                context.Response.Headers["X-Content-Type-Options"] = "nosniff";
            }
            if (context.Request.Headers["X-LearnDO-Profile-Images"] == "1" && value is StudentProfileWorkspace profile) {
                context.Response.Headers.CacheControl = "private, no-store";
                var images = await ProfileImages.Read(context.RequestServices.GetRequiredService<LearnDO.Api.Data.AppDbContext>(),
                    account.User.Id, context.RequestAborted);
                return Results.Ok(profile with { Images = images });
            }
            if (value is StudentShopWorkspace { Images: not null }) context.Response.Headers.CacheControl = "private, no-store";
            // The preserved four-tab APK still uses numeric private-record IDs.
            // Projection capability is not authorization; services enforce ownership.
            if(value is StudentTaskWorkspace tasks)return Results.Ok(StudentTaskEndpoints.Project(context,tasks));
            if(value is CustomGroupView group && context.Request.Headers["X-LearnDO-Optional-Group-Deadlines"] != "1")
                return Results.Ok(group with { Tasks = group.Tasks.Where(t => t.DueAt is not null).ToArray() });
            if(value is StudentShopWorkspace shop&&context.Request.Headers["X-LearnDO-Expanded-Shop"]!="1")return Results.Ok(shop with{Items=shop.Items.Where(i=>i.Kind is "theme" or "sound").ToArray()});
            return Results.Ok(value);
        }
        catch (CorReviewChangedException changed) { return Results.Json(new { code = "cor_review_changed", message = "Your schedule changed. Review again before saving.", review = changed.Review }, statusCode: 409); }
        catch (ClassOverlapException overlap) { return Results.Json(new { code = "class_overlap", message = "Review these overlapping meetings before saving.",
            conflicts = overlap.Conflicts, reviewToken = overlap.ReviewToken }, statusCode: 409); }
        catch (AuthApiException error) { return Results.Json(new { code = error.Code, message = error.Message }, statusCode: error.Status); }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested) { return Results.StatusCode(499); }
        catch (Exception error)
        {
            context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("StudentFeatures")
                .LogWarning("A student feature request failed ({ExceptionType}); no private request values were logged.", error.GetType().Name);
            return Results.Json(new { code = "feature_unavailable", message = "Reconnect and refresh before trying again." }, statusCode: 503);
        }
    }
}
