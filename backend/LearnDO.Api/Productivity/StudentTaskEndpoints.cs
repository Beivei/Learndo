using LearnDO.Api.Authentication;

namespace LearnDO.Api.Productivity;

public static class StudentTaskEndpoints
{
    public static void MapStudentTasks(this WebApplication app)
    {
        var group=app.MapGroup("/api/tasks").RequireAuthorization(StudentSessionHandler.SchemeName);
        group.MapGet("",(HttpContext context,StudentTaskService service,CancellationToken token)=>Run(context,owner=>service.Read(owner,token)));
        group.MapPost("",(HttpContext context,StudentTaskInput input,StudentTaskService service,CancellationToken token)=>Run(context,owner=>service.Save(owner,null,input,token)));
        group.MapPut("/{id:int}",(int id,HttpContext context,StudentTaskInput input,StudentTaskService service,CancellationToken token)=>Run(context,owner=>service.Save(owner,id,input,token)));
        group.MapPost("/{id:int}/completion",(int id,HttpContext context,CompletionInput input,StudentTaskService service,CancellationToken token)=>Run(context,owner=>service.SetCompleted(owner,id,input.Completed,token)));
        group.MapDelete("/{id:int}",(int id,HttpContext context,StudentTaskService service,CancellationToken token)=>Run(context,owner=>service.Delete(owner,id,token)));
    }
    internal static StudentTaskWorkspace Project(HttpContext context, StudentTaskWorkspace workspace)
    {
        var linked = context.Request.Headers["X-LearnDO-Linked-Tasks"] == "1";
        var undated = context.Request.Headers["X-LearnDO-Optional-Group-Deadlines"] == "1";
        return workspace with { Tasks = workspace.Tasks.Where(t => (linked || t.SharedSource is null) && (undated || t.DueAt is not null)).ToArray() };
    }

    static async Task<IResult> Run(HttpContext context,Func<AccountProfile,Task<StudentTaskWorkspace>> action)
    {
        context.Response.Headers.CacheControl="no-store";
        if(context.Items[StudentSessionHandler.AccountItem] is not AuthenticatedAccount account)return Results.Unauthorized();
        try{
            var result=await action(account.User);
            result=Project(context,result);
            return Results.Ok(result);
        }
        catch(AuthApiException error){return Results.Json(new {code=error.Code,message=error.Message},statusCode:error.Status);}
        catch(OperationCanceledException)when(context.RequestAborted.IsCancellationRequested){return Results.StatusCode(499);}
        catch{ return Results.Json(new {code="tasks_unavailable",message="Tasks could not be confirmed. Reconnect and refresh before trying again."},statusCode:503); }
    }
}
