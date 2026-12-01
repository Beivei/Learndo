using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace LearnDO.Api.Authentication;

public sealed class StudentSessionHandler(IOptionsMonitor<AuthenticationSchemeOptions> schemes,
    ILoggerFactory logger, UrlEncoder encoder, StudentAuthOptions options)
    : AuthenticationHandler<AuthenticationSchemeOptions>(schemes, logger, encoder)
{
    public const string SchemeName = "StudentSession";
    public const string AccountItem = "LearnDO.AuthenticatedAccount";
    public static string? Bearer(HttpContext context)
    {
        var values = context.Request.Headers.Authorization;
        if (values.Count != 1) return null;
        var header = values[0];
        return header is not null && header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
            ? header[7..] : null;
    }
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!options.Enabled || !Request.Headers.ContainsKey("Authorization")) return AuthenticateResult.NoResult();
        if (!StudentAuthEndpoints.TransportAllowed(Context, options)) return AuthenticateResult.Fail("HTTPS is required.");
        try
        {
            var service = Context.RequestServices.GetRequiredService<StudentAuthService>();
            var account = await service.AuthenticateAsync(Bearer(Context), Context.RequestAborted);
            if (account is null) return AuthenticateResult.Fail("Invalid student session.");
            Context.Items[AccountItem] = account;
            var identity = new ClaimsIdentity(new[] {
                new Claim(ClaimTypes.NameIdentifier, account.User.Id.ToString(System.Globalization.CultureInfo.InvariantCulture))
            }, SchemeName);
            return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
        }
        catch (OperationCanceledException) when (Context.RequestAborted.IsCancellationRequested)
        { return AuthenticateResult.Fail("Request cancelled."); }
        catch
        {
            Context.Items["LearnDO.AuthenticationUnavailable"] = true;
            return AuthenticateResult.Fail("Authentication is temporarily unavailable.");
        }
    }
    protected override async Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        StudentAuthEndpoints.NoStore(Response);
        if (!options.Enabled || Context.Items.ContainsKey("LearnDO.AuthenticationUnavailable"))
        {
            Response.StatusCode = 503;
            await Response.WriteAsJsonAsync(new { code = "authentication_unavailable", message = "Authentication is not available right now." });
        }
        else if (!StudentAuthEndpoints.TransportAllowed(Context, options))
        {
            Response.StatusCode = 400;
            await Response.WriteAsJsonAsync(new { code = "https_required", message = "Use a trusted HTTPS connection." });
        }
        else
        {
            Response.StatusCode = 401; Response.Headers.WWWAuthenticate = "Bearer";
            await Response.WriteAsJsonAsync(new { code = "invalid_session", message = "Sign in to continue." });
        }
    }
}

