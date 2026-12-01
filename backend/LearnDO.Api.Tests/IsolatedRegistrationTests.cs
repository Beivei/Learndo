using System.Runtime.CompilerServices;
using System.Text;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Development;
using LearnDO.Api.Productivity;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace LearnDO.Api.Tests;

public sealed class IsolatedRegistrationTests
{
    private static string Root([CallerFilePath] string file = "") =>
        Path.GetFullPath(Path.Combine(Path.GetDirectoryName(file)!, "..", ".."));

    private static WebApplicationBuilder RegisteredBuilder()
    {
        var publicConfig = new ConfigurationBuilder().SetBasePath(Path.Combine(Root(), "backend/LearnDO.Api"))
            .AddJsonFile("appsettings.LearnDOIsolated.json", optional: false, reloadOnChange: false).Build();
        // In-memory synthetic fixture only; the actual public file remains activation-off.
        publicConfig["LearnDOIsolation:ActivationApproved"] = "true";
        var environment = new Dictionary<string,string?> {
            ["ASPNETCORE_ENVIRONMENT"] = IsolatedStartup.EnvironmentName,
            ["DOTNET_ENVIRONMENT"] = IsolatedStartup.EnvironmentName,
            [IsolatedStartup.ConnectionVariable] = "Server=127.0.0.1;Port=3306;Database=" + IsolatedStartup.DatabaseName
                + ";User ID=" + IsolatedStartup.DatabaseLogin + ";Password=SYNTHETIC_NOT_A_REAL_PASSWORD;SslMode=Required"
        };
        var plan = IsolatedStartup.Prepare([], environment, publicConfig,
            _ => new ConfigurationBuilder().Build());
        var builder = IsolatedStartup.CreateBuilder(plan, AppContext.BaseDirectory);
        builder.Services.AddDbContext<AppDbContext>(o => o.UseMySql(
            builder.Configuration.GetConnectionString("DefaultConnection"), new MySqlServerVersion(new Version(8,0,46))));
        builder.Services.AddControllers();
        // Register the same framework services without generating test-assembly XML interceptors.
        var addOpenApi = typeof(OpenApiServiceCollectionExtensions).GetMethod("AddOpenApi",
            [typeof(IServiceCollection), typeof(string)])!;
        addOpenApi.Invoke(null, [builder.Services, "v1"]);
        builder.Services.AddStudentAuthentication(builder.Configuration, builder.Environment);
        builder.Services.AddScoped<StudentTaskService>();
        builder.Services.AddScoped<StudentScheduleService>();
        builder.Services.AddScoped<StudentShopService>();
        builder.Services.AddScoped<StudentProfileService>();
        builder.Services.AddScoped<StudentFocusService>();
        builder.Services.AddScoped<StudentMoodService>();
        builder.Services.AddScoped<CustomGroupService>();
        return builder; // No Build/Start/Run; no credential store, DB client or key provider resolved.
    }

    [Fact]
    public void Complete_isolated_registration_has_no_key_ring_services_or_warmup()
    {
        var builder = RegisteredBuilder();
        IsolatedServiceSafety.Validate(builder.Services, builder.Configuration, builder.Environment);
        Assert.DoesNotContain(builder.Services, d => d.ServiceType == typeof(IDataProtectionProvider));
        Assert.DoesNotContain(builder.Services, d =>
            d.ImplementationType?.FullName?.Contains("DataProtectionHostedService", StringComparison.Ordinal) == true);
        Assert.Contains(builder.Services, d => d.ServiceType == typeof(StudentSessionHandler));
        var program = File.ReadAllText(Path.Combine(Root(), "backend/LearnDO.Api/Program.cs"));
        Assert.True(program.IndexOf("IsolatedServiceSafety.Validate", StringComparison.Ordinal)
            < program.IndexOf("builder.Build()", StringComparison.Ordinal));
        Assert.True(program.IndexOf("AddScoped<CustomGroupService>()", StringComparison.Ordinal)
            < program.IndexOf("IsolatedServiceSafety.Validate", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Disabled_scheme_authenticates_nobody_and_challenges_with_503_without_a_host_or_database()
    {
        var builder = RegisteredBuilder();
        IsolatedServiceSafety.Validate(builder.Services, builder.Configuration, builder.Environment);
        // Use ONLY the already inspected authentication registrations, not a host provider.
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddStudentAuthentication(builder.Configuration, builder.Environment);
        IsolatedServiceSafety.Validate(services, builder.Configuration, builder.Environment);
        using var provider = services.BuildServiceProvider();
        var schemes = provider.GetRequiredService<IAuthenticationSchemeProvider>();
        var scheme = await schemes.GetDefaultAuthenticateSchemeAsync();
        Assert.NotNull(scheme);
        Assert.Equal(StudentSessionHandler.SchemeName, scheme.Name);
        Assert.Equal(typeof(StudentSessionHandler), scheme.HandlerType);
        var handler = provider.GetRequiredService<StudentSessionHandler>();
        var context = new DefaultHttpContext { RequestServices = provider };
        context.Request.Headers.Authorization = "Bearer SYNTHETIC_NOT_A_SESSION";
        context.Response.Body = new MemoryStream();
        await handler.InitializeAsync(scheme, context);
        Assert.True((await handler.AuthenticateAsync()).None);
        await handler.ChallengeAsync(new AuthenticationProperties());
        Assert.Equal(503, context.Response.StatusCode);
        Assert.Contains("authentication_unavailable", Encoding.UTF8.GetString(((MemoryStream)context.Response.Body).ToArray()));
        // StudentAuthService is never resolved: its missing DbContext would fail this test if requested.
    }

    [Fact]
    public void Accidental_full_auth_registration_is_refused_before_service_resolution()
    {
        var builder = RegisteredBuilder();
        builder.Services.AddAuthentication();
        Assert.Equal("key_ring_registration_not_permitted", Assert.Throws<IsolatedStartupException>(() =>
            IsolatedServiceSafety.Validate(builder.Services, builder.Configuration, builder.Environment)).Code);
    }

    [Fact]
    public void Keyed_data_protection_factory_is_refused_without_being_invoked()
    {
        var builder = RegisteredBuilder();
        var calls = 0;
        builder.Services.AddKeyedSingleton<IDataProtectionProvider>("SYNTHETIC_KEY", (_, _) => {
            calls++; throw new Exception("SYNTHETIC_FACTORY_MUST_NOT_RUN");
        });
        Assert.Equal("key_ring_registration_not_permitted", Assert.Throws<IsolatedStartupException>(() =>
            IsolatedServiceSafety.Validate(builder.Services, builder.Configuration, builder.Environment)).Code);
        Assert.Equal(0, calls);
    }

    [Fact]
    public void Opaque_hosted_factory_is_refused_without_being_invoked()
    {
        var builder = RegisteredBuilder();
        var calls = 0;
        builder.Services.AddSingleton<IHostedService>(_ => { calls++; throw new Exception("SYNTHETIC_FACTORY_MUST_NOT_RUN"); });
        Assert.Equal("unreviewed_hosted_service", Assert.Throws<IsolatedStartupException>(() =>
            IsolatedServiceSafety.Validate(builder.Services, builder.Configuration, builder.Environment)).Code);
        Assert.Equal(0, calls);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("true")]
    [InlineData("invalid")]
    public void Guard_never_assumes_missing_or_enabled_authentication_is_safe(string? value)
    {
        var builder = RegisteredBuilder();
        builder.Configuration["StudentAuthentication:Enabled"] = value;
        Assert.Equal("service_safety_configuration_mismatch", Assert.Throws<IsolatedStartupException>(() =>
            IsolatedServiceSafety.Validate(builder.Services, builder.Configuration, builder.Environment)).Code);
    }

    [Fact]
    public void Production_environment_retains_original_full_auth_registration_without_resolving_it()
    {
        var builder = RegisteredBuilder();
        builder.Environment.EnvironmentName = Environments.Production;
        var services = new ServiceCollection();
        services.AddStudentAuthentication(builder.Configuration, builder.Environment);
        Assert.Contains(services, d => d.ServiceType == typeof(IDataProtectionProvider));
        Assert.Contains(services, d => d.ImplementationType?.Name == "DataProtectionHostedService");
        Assert.Equal("service_safety_configuration_mismatch", Assert.Throws<IsolatedStartupException>(() =>
            IsolatedServiceSafety.Validate(services, builder.Configuration, builder.Environment)).Code);
        // Descriptors only: never instantiate the production Data Protection provider.
    }

    [Fact]
    public void Production_auth_source_outside_isolated_preprocessor_blocks_is_unchanged()
    {
        var relative = "backend/LearnDO.Api/Authentication/StudentAuthRegistration.cs";
        var original = File.ReadAllText(Path.Combine(Root(), "backend/LearnDO.Api.Tests/Fixtures/production-auth-registration.baseline.cs.txt")).Replace("\r\n", "\n");
        var current = File.ReadAllText(Path.Combine(Root(), relative)).Replace("\r\n", "\n");
        var production = System.Text.RegularExpressions.Regex.Replace(current,
            "#if LEARNDO_ISOLATED_PREPARATION\\n.*?#endif\\n", "",
            System.Text.RegularExpressions.RegexOptions.Singleline);
        Assert.Equal(original, production);
    }

    [Theory]
    [InlineData("activation_pending", "activation_pending")]
    [InlineData("SYNTHETIC_PRIVATE_VALUE\nStack trace: do not print", "configuration_rejected")]
    public void Expected_refusals_emit_one_sanitized_line_and_exit_78(string code, string safeReason)
    {
        using var output = new StringWriter();
        Assert.Equal(78, IsolatedStartupRefusal.Report(output, new IsolatedStartupException(code)));
        Assert.Equal($"Isolated startup refused ({safeReason}). Exit code 78.{Environment.NewLine}", output.ToString());
        Assert.DoesNotContain("SYNTHETIC_PRIVATE_VALUE", output.ToString());
    }
}
