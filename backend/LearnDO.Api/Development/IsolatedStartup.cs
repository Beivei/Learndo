#if LEARNDO_ISOLATED_PREPARATION
using System.Collections;
using System.Data.Common;
using LearnDO.Api.Authentication;
using Microsoft.Extensions.Configuration;
using MySqlConnector;

namespace LearnDO.Api.Development;

// No database client is created here. Inputs must pass before Program registers EF.
public static class IsolatedStartup
{
    public const string EnvironmentName = "LearnDOIsolated";
    public const string SecretsId = "learndo-ver062-isolated-20261113";
    public const string DatabaseName = "learndo_auth_study";
    public const string DatabaseLogin = "ld_auth_study";
    public const string ListenUrl = "http://127.0.0.1:17445";
    public const string ConnectionVariable = "LEARNDO_ISOLATED_DB_CONNECTION";
    private static readonly HashSet<string> AllowedPublicKeys = new(StringComparer.OrdinalIgnoreCase) {
        "AllowedHosts", "LearnDOIsolation:Environment", "LearnDOIsolation:Database",
        "LearnDOIsolation:UserId", "LearnDOIsolation:Server", "LearnDOIsolation:Port",
        "LearnDOIsolation:ListenUrl", "LearnDOIsolation:ActivationApproved",
        "LearnDOIsolation:ProductionDiscoveryEnabled", "StudentAuthentication:Enabled",
        "StudentAuthentication:ActivationPoliciesConfirmed", "StudentAuthentication:AllowIsolatedTestHttp",
        "StudentEmail:Gmail:Enabled"
    };
    private static readonly HashSet<string> RuntimeEnvironmentKeys = new(StringComparer.OrdinalIgnoreCase) {
        "DOTNET_ROOT", "DOTNET_ROOT_X64", "DOTNET_ROOT_X86", "DOTNET_ROOT_ARM64",
        "DOTNET_CLI_TELEMETRY_OPTOUT", "DOTNET_NOLOGO", "DOTNET_SKIP_FIRST_TIME_EXPERIENCE"
    };

    public static IReadOnlyDictionary<string,string?> ReadProcessEnvironment() =>
        Environment.GetEnvironmentVariables().Cast<DictionaryEntry>().ToDictionary(
            p => (string)p.Key, p => p.Value?.ToString(), StringComparer.OrdinalIgnoreCase);

    public static void ValidateProcessInputs(string[] args, IReadOnlyDictionary<string,string?> environment)
    {
        if (args.Length != 0) throw Refuse("arguments_not_permitted");
        if (Get(environment,"ASPNETCORE_ENVIRONMENT") != EnvironmentName
            || Get(environment,"DOTNET_ENVIRONMENT") != EnvironmentName) throw Refuse("environment_mismatch");
        foreach (var pair in environment) {
            var key = pair.Key;
            if (key.Equals("ASPNETCORE_ENVIRONMENT",StringComparison.OrdinalIgnoreCase)
                || key.Equals("DOTNET_ENVIRONMENT",StringComparison.OrdinalIgnoreCase)
                || key.Equals(ConnectionVariable,StringComparison.OrdinalIgnoreCase)
                || RuntimeEnvironmentKeys.Contains(key)) continue;
            if (key.Equals("ASPNETCORE_URLS",StringComparison.OrdinalIgnoreCase)) {
                if (pair.Value != ListenUrl) throw Refuse("binding_mismatch");
                continue;
            }
            var normalized = key.Replace("__",":",StringComparison.Ordinal);
            if (new[] { "ConnectionStrings", "CUSTOMCONNSTR_", "MYSQLCONNSTR_", "SQLCONNSTR_",
                "SQLAZURECONNSTR_", "StudentAuthentication", "StudentEmail", "Kestrel",
                "ASPNETCORE_", "DOTNET_", "LEARNDO_", "LearnDOTestDiagnostics", "SyntheticMetadata" }
                .Any(prefix => normalized.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)))
                throw Refuse("ambient_configuration_not_permitted");
        }
    }

    public static bool ValidatePublicConfiguration(IConfiguration configuration)
    {
        foreach (var entry in configuration.AsEnumerable().Where(p => p.Value is not null))
            if (!AllowedPublicKeys.Contains(entry.Key)) throw Refuse("public_setting_not_permitted");
        Require(configuration,"AllowedHosts","localhost;127.0.0.1");
        Require(configuration,"LearnDOIsolation:Environment",EnvironmentName);
        Require(configuration,"LearnDOIsolation:Database",DatabaseName);
        Require(configuration,"LearnDOIsolation:UserId",DatabaseLogin);
        Require(configuration,"LearnDOIsolation:Server","127.0.0.1");
        Require(configuration,"LearnDOIsolation:Port","3306");
        Require(configuration,"LearnDOIsolation:ListenUrl",ListenUrl);
        foreach (var key in new[] { "StudentAuthentication:Enabled", "StudentAuthentication:ActivationPoliciesConfirmed",
            "StudentAuthentication:AllowIsolatedTestHttp", "StudentEmail:Gmail:Enabled",
            "LearnDOIsolation:ProductionDiscoveryEnabled" })
            if (!bool.TryParse(configuration[key],out var enabled) || enabled) throw Refuse("feature_activation_not_permitted");
        if (!bool.TryParse(configuration["LearnDOIsolation:ActivationApproved"],out var approved))
            throw Refuse("activation_setting_missing");
        return approved;
    }

    // Tests inject only synthetic configuration. The production secret ID is never selected.
    public static ValidatedIsolation Prepare(string[] args, IReadOnlyDictionary<string,string?> environment,
        IConfiguration publicConfiguration, Func<string,IConfiguration> loadDedicatedSecrets)
    {
        ValidateProcessInputs(args,environment);
        if (!ValidatePublicConfiguration(publicConfiguration)) throw Refuse("activation_pending");
        IConfiguration secretConfiguration;
        try { secretConfiguration = loadDedicatedSecrets(SecretsId); }
        catch { throw Refuse("dedicated_secrets_unavailable"); }
        try {
            foreach (var entry in secretConfiguration.AsEnumerable().Where(p => p.Value is not null))
                if (!entry.Key.Equals("ConnectionStrings:DefaultConnection",StringComparison.OrdinalIgnoreCase))
                    throw Refuse("secret_setting_not_permitted");
            var stored = secretConfiguration.GetConnectionString("DefaultConnection");
            var bridged = Get(environment,ConnectionVariable);
            if (!string.IsNullOrEmpty(stored) && !string.IsNullOrEmpty(bridged)) throw Refuse("ambiguous_connection_sources");
            var raw = !string.IsNullOrEmpty(bridged) ? bridged : stored;
            if (string.IsNullOrWhiteSpace(raw)) throw Refuse("isolated_connection_missing");
            var connection = ValidateConnection(raw);
            var values = publicConfiguration.AsEnumerable().Where(p => p.Value is not null)
                .ToDictionary(p => p.Key,p => p.Value,StringComparer.OrdinalIgnoreCase);
            values["ConnectionStrings:DefaultConnection"] = connection.Reveal();
            return new ValidatedIsolation(values,connection);
        } finally { (secretConfiguration as IDisposable)?.Dispose(); }
    }

    public static SensitiveValue ValidateConnection(string raw)
    {
        MySqlConnectionStringBuilder parsed;
        try { parsed = new MySqlConnectionStringBuilder(raw); }
        catch { throw Refuse("connection_format_invalid"); }
        if (parsed.Database != DatabaseName || parsed.UserID != DatabaseLogin
            || parsed.Server is not ("localhost" or "127.0.0.1") || parsed.Port != 3306
            || parsed.ConnectionProtocol != MySqlConnectionProtocol.Sockets || string.IsNullOrEmpty(parsed.Password)
            || parsed.AllowLoadLocalInfile) throw Refuse("connection_identity_mismatch");
        // File-based credential/key options require a future separately reviewed arrangement.
        var supplied = new DbConnectionStringBuilder { ConnectionString = raw };
        foreach (string key in supplied.Keys) {
            var option = key.Replace(" ","",StringComparison.Ordinal).Replace("_","",StringComparison.Ordinal).ToLowerInvariant();
            if (option.Contains("certificate",StringComparison.Ordinal) || option is "sslkey" or "sslcert")
                throw Refuse("connection_key_file_not_permitted");
        }
        parsed.Pooling = false;
        parsed.PersistSecurityInfo = false;
        parsed.ConnectionTimeout = 5;
        return new SensitiveValue(parsed.ConnectionString);
    }

    public static WebApplicationBuilder CreateBuilder(string[] args)
    {
        var environment = ReadProcessEnvironment();
        if (Get(environment,"ASPNETCORE_ENVIRONMENT") == DiscoveryTestStartup.EnvironmentName
            || Get(environment,"DOTNET_ENVIRONMENT") == DiscoveryTestStartup.EnvironmentName)
            return DiscoveryTestStartup.CreateBuilder(args,environment);
        ValidateProcessInputs(args,environment); // Before JSON, secret providers or host creation.
        IConfigurationRoot publicConfiguration;
        try { publicConfiguration = new ConfigurationBuilder().SetBasePath(AppContext.BaseDirectory)
            .AddJsonFile("appsettings.LearnDOIsolated.json",optional:false,reloadOnChange:false).Build(); }
        catch { throw Refuse("public_configuration_unavailable"); }
        try {
            var validated = Prepare(args,environment,publicConfiguration,id =>
                new ConfigurationBuilder().AddUserSecrets(id,reloadOnChange:false).Build());
            return CreateBuilder(validated,AppContext.BaseDirectory);
        } finally { (publicConfiguration as IDisposable)?.Dispose(); }
    }

    // Creating a builder does not start Kestrel. No ambient env/CLI/secret providers are added.
    public static WebApplicationBuilder CreateBuilder(ValidatedIsolation validated, string contentRoot)
    {
        var builder = WebApplication.CreateEmptyBuilder(new WebApplicationOptions {
            Args = [], EnvironmentName = EnvironmentName, ContentRootPath = contentRoot,
            ApplicationName = typeof(IsolatedStartup).Assembly.GetName().Name
        });
        builder.Configuration.Sources.Clear();
        builder.Configuration.AddInMemoryCollection(validated.ConfigurationValues);
        builder.WebHost.UseKestrel().UseUrls(ListenUrl);
        builder.Logging.AddConsole();
        return builder;
    }

    private static string? Get(IReadOnlyDictionary<string,string?> values,string name) =>
        values.FirstOrDefault(p => p.Key.Equals(name,StringComparison.OrdinalIgnoreCase)).Value;
    private static void Require(IConfiguration configuration,string key,string expected)
    { if (configuration[key] != expected) throw Refuse("public_identity_mismatch"); }
    private static IsolatedStartupException Refuse(string code) => new(code);
}

public sealed class ValidatedIsolation
{
    internal IReadOnlyDictionary<string,string?> ConfigurationValues { get; }
    public SensitiveValue ConnectionString { get; }
    internal ValidatedIsolation(IReadOnlyDictionary<string,string?> values,SensitiveValue connection)
    { ConfigurationValues=values; ConnectionString=connection; }
    public override string ToString() => "Validated isolated configuration [REDACTED]";
}

public sealed class IsolatedStartupException(string code)
    : InvalidOperationException("Isolated startup refused ("+code+"). No database connection was opened.")
{
    public string Code { get; } = code;
}
#endif
