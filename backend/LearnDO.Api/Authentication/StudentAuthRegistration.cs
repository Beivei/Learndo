using System.Security.Cryptography;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.DependencyInjection.Extensions;
using MySqlConnector;

namespace LearnDO.Api.Authentication;

public static class StudentAuthRegistration
{
    public static IServiceCollection AddStudentAuthentication(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        var options = new StudentAuthOptions();
        configuration.GetSection("StudentAuthentication").Bind(options);
        var isolated = false;
        if (environment.IsEnvironment("Testing"))
        {
            var value = configuration.GetConnectionString("DefaultConnection");
            if (!string.IsNullOrEmpty(value))
            {
                var connection = new MySqlConnectionStringBuilder(value);
                isolated = connection.Database.StartsWith("learndo_auth", StringComparison.Ordinal)
                    && connection.Database != "learndo" && connection.Server is "localhost" or "127.0.0.1" or "::1";
            }
        }
        options.Validate(isolated);
        services.AddSingleton(options);
        services.TryAddSingleton<TimeProvider>(TimeProvider.System);
        var mail = new GmailSmtpOptions();
        configuration.GetSection(GmailSmtpOptions.SectionName).Bind(mail);
        mail.Validate();
        services.AddSingleton(mail);
        services.TryAddSingleton<ICodeMailTransport,MailKitGmailTransport>();
        services.TryAddSingleton<IEmailCodeSender>(sp => mail.Enabled
            ? new GmailSmtpCodeSender(mail,sp.GetRequiredService<ICodeMailTransport>(),sp.GetRequiredService<ILogger<GmailSmtpCodeSender>>())
            : new UnavailableEmailCodeSender());
        services.TryAddSingleton<ICompromisedPasswordChecker>(_ => new PwnedPasswordChecker(
            new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(5) },ownsClient:true));
        services.AddSingleton(sp => new AuthPasswordPolicy(options.PasswordPolicy(), sp.GetRequiredService<ICompromisedPasswordChecker>()));
        services.AddSingleton(sp => new PasswordHashing(new PasswordHashingOptions(),sp.GetRequiredService<AuthPasswordPolicy>()));
        services.AddSingleton(sp => {
            var key = Convert.FromBase64String(options.CodeKeyBase64);
            try { return new EmailCodeProtector(new EmailCodeOptions { CurrentKeyId = options.CodeKeyId },
                new Dictionary<string,byte[]> { [options.CodeKeyId] = key },sp.GetRequiredService<TimeProvider>()); }
            finally { CryptographicOperations.ZeroMemory(key); }
        });
        services.AddSingleton(sp => new SessionExpiryPolicy(options.SessionPolicy(),sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton<LoginAttemptLimiter>();
        services.AddSingleton<DummyPasswordHash>();
        services.AddScoped<AuthIdentityTransaction>();
        services.AddScoped<StudentAuthService>();
#if LEARNDO_ISOLATED_PREPARATION
        if ((environment.IsEnvironment(LearnDO.Api.Development.IsolatedStartup.EnvironmentName) && !options.Enabled)
            || environment.IsEnvironment(LearnDO.Api.Development.DiscoveryTestStartup.EnvironmentName))
        {
            // Isolated bearer-only authentication needs no cookies, tickets or Data Protection keys.
            services.AddAuthenticationCore(o => o.DefaultScheme = StudentSessionHandler.SchemeName);
            services.AddWebEncoders();
            new AuthenticationBuilder(services)
                .AddScheme<AuthenticationSchemeOptions,StudentSessionHandler>(StudentSessionHandler.SchemeName,_ => { });
        }
        else
        {
#endif
        services.AddAuthentication(StudentSessionHandler.SchemeName)
            .AddScheme<AuthenticationSchemeOptions,StudentSessionHandler>(StudentSessionHandler.SchemeName,_ => { });
#if LEARNDO_ISOLATED_PREPARATION
        }
#endif
        services.AddAuthorization(o => o.AddPolicy(StudentSessionHandler.SchemeName,p => {
            p.AddAuthenticationSchemes(StudentSessionHandler.SchemeName); p.RequireAuthenticatedUser();
        }));
        services.AddRateLimiter(o => {
            o.RejectionStatusCode = 429;
            o.OnRejected = async (context, token) => {
                StudentAuthEndpoints.NoStore(context.HttpContext.Response);
                context.HttpContext.Response.Headers.RetryAfter = "60";
                await context.HttpContext.Response.WriteAsJsonAsync(new { code = "too_many_requests", message = "Too many requests. Please try again later." },token);
            };
            o.AddPolicy("student-login",context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",_ => Window(options.LoginRequestsPerMinute)));
            o.AddPolicy("student-code",context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",_ => Window(options.CodeRequestsPerMinute)));
            o.AddPolicy("group-code",context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",_ => Window(30)));
        });
        return services;
    }
    public static WebApplication UseStudentAuthentication(this WebApplication app)
    {
        app.UseRouting(); app.UseRateLimiter(); app.UseAuthentication(); app.UseAuthorization();
        return app;
    }
    private static FixedWindowRateLimiterOptions Window(int count) => new() {
        PermitLimit = count, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true
    };
}

