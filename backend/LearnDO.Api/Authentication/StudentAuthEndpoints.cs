using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Features;

namespace LearnDO.Api.Authentication;

public static class StudentAuthEndpoints
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow, MaxDepth = 16
    };
    public static bool TransportAllowed(HttpContext context, StudentAuthOptions options)
    {
        var ip = context.Connection.RemoteIpAddress;
        if (ip?.IsIPv4MappedToIPv6 == true) ip = ip.MapToIPv4();
        return context.Request.IsHttps || options.AllowIsolatedTestHttp && ip is not null && IPAddress.IsLoopback(ip);
    }
    public static void NoStore(HttpResponse response)
    { response.Headers.CacheControl = "no-store"; response.Headers.Pragma = "no-cache"; }
    public static IEndpointRouteBuilder MapStudentAuthentication(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/api/auth");
        group.MapPost("/register", Handler<RegisterRequest>(
            async (s,r,t) => Results.Accepted(value: await s.RegisterAsync(r,t))))
            .RequireRateLimiting("student-code");
        group.MapPost("/register/verify", Handler<VerifyCodeRequest>(
            async (s,r,t) => Results.Ok(await s.VerifyRegistrationAsync(r,t))))
            .RequireRateLimiting("student-code");
        group.MapPost("/register/resend", Handler<ResendCodeRequest>(
            async (s,r,t) => Results.Ok(await s.ResendRegistrationAsync(r,t))))
            .RequireRateLimiting("student-code");
        group.MapPost("/login", Handler<LoginRequest>(
            async (s,r,t) => Results.Ok(await s.LoginAsync(r,t))))
            .RequireRateLimiting("student-login");
        group.MapPost("/password/forgot", Handler<EmailRequest>(
            async (s,r,t) => Results.Accepted(value: await s.ForgotPasswordAsync(r,t))))
            .RequireRateLimiting("student-code");
        group.MapPost("/password/resend", Handler<ResendCodeRequest>(
            async (s,r,t) => Results.Ok(await s.ResendRecoveryAsync(r,t))))
            .RequireRateLimiting("student-code");
        group.MapPost("/password/verify", Handler<VerifyCodeRequest>(
            async (s,r,t) => Results.Ok(await s.VerifyRecoveryAsync(r,t))))
            .RequireRateLimiting("student-code");
        group.MapPost("/password/reset-verified", Handler<VerifiedResetPasswordRequest>(
            async (s,r,t) => { await s.ResetVerifiedAsync(r,t); return Results.Ok(new VerifiedResetResponse()); }))
            .RequireRateLimiting("student-code");
        group.MapGet("/me", (HttpContext c) => {
            NoStore(c.Response);
            return c.Items[StudentSessionHandler.AccountItem] is AuthenticatedAccount account
                ? Results.Ok(account.User) : Results.Unauthorized();
        }).RequireAuthorization(StudentSessionHandler.SchemeName);
        group.MapPost("/logout", (Func<HttpContext,Task<IResult>>)(async c => {
            NoStore(c.Response);
            try {
                await c.RequestServices.GetRequiredService<StudentAuthService>()
                    .LogoutAsync(StudentSessionHandler.Bearer(c),c.RequestAborted);
                return Results.NoContent();
            }
            catch { return Results.Json(new { code = "authentication_unavailable", message = "Logout could not be confirmed. Please try again." }, statusCode: 503); }
        })).RequireAuthorization(StudentSessionHandler.SchemeName);
        return routes;
    }
    private static Delegate Handler<T>(Func<StudentAuthService,T,CancellationToken,Task<IResult>> action) where T : class =>
        new Func<HttpContext,Task<IResult>>(context => Post(context,action));
    private static async Task<IResult> Post<T>(HttpContext context, Func<StudentAuthService,T,CancellationToken,Task<IResult>> action)
        where T : class
    {
        NoStore(context.Response);
        var options = context.RequestServices.GetRequiredService<StudentAuthOptions>();
        if (!options.Enabled) return Error(503,"authentication_unavailable","Authentication has not been activated.");
        if (!TransportAllowed(context, options)) return Error(400,"https_required","Use a trusted HTTPS connection.");
        if (!context.Request.HasJsonContentType()) return Error(415,"json_required","Send the request as JSON.");
        var feature = context.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (feature is { IsReadOnly: false }) feature.MaxRequestBodySize = 16_384;
        try
        {
            var request = await context.Request.ReadFromJsonAsync<T>(Json,context.RequestAborted);
            if (request is null) return Error(400,"invalid_request","Enter the required information.");
            return await action(context.RequestServices.GetRequiredService<StudentAuthService>(),request,context.RequestAborted);
        }
        catch (AuthApiException e)
        {
            if (e.RetryAfterSeconds is int seconds) context.Response.Headers.RetryAfter = seconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return Error(e.Status,e.Code,e.Message);
        }
        catch (PasswordPolicyException e) { return Error(e.Failure == PasswordFailure.ScreeningUnavailable ? 503 : 400,"password_rejected",e.Message); }
        catch (JsonException) { return Error(400,"invalid_request","The request fields or JSON are invalid."); }
        catch (BadHttpRequestException) { return Error(400,"invalid_request","The request is invalid or too large."); }
        catch (ArgumentException) { return Error(400,"invalid_request","The request contains invalid text."); }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        { return Results.StatusCode(499); }
        catch { return Error(503,"authentication_unavailable","The action could not be completed. Please try again."); }
    }
    private static IResult Error(int status,string code,string message) => Results.Json(new { code,message },statusCode:status);
}

