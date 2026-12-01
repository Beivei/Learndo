using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json;
using LearnDO.Api.Development;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace LearnDO.Api.Tests;

public sealed class IsolatedStartupTests
{
    private const string Canary="SYNTHETIC_ONLY_NEVER_REAL_CREDENTIAL";
    private const string Valid="Server=127.0.0.1;Port=3306;Database=learndo_auth_study;User ID=ld_auth_study;Password="+Canary+";SslMode=Required";
    private static Dictionary<string,string?> Env() => new(StringComparer.OrdinalIgnoreCase) {
        ["ASPNETCORE_ENVIRONMENT"]=IsolatedStartup.EnvironmentName,
        ["DOTNET_ENVIRONMENT"]=IsolatedStartup.EnvironmentName,
        ["ASPNETCORE_URLS"]=IsolatedStartup.ListenUrl
    };
    private static Dictionary<string,string?> Public(bool activation=true) => new(StringComparer.OrdinalIgnoreCase) {
        ["AllowedHosts"]="localhost;127.0.0.1",["LearnDOIsolation:Environment"]=IsolatedStartup.EnvironmentName,
        ["LearnDOIsolation:Database"]=IsolatedStartup.DatabaseName,["LearnDOIsolation:UserId"]=IsolatedStartup.DatabaseLogin,
        ["LearnDOIsolation:Server"]="127.0.0.1",["LearnDOIsolation:Port"]="3306",["LearnDOIsolation:ListenUrl"]=IsolatedStartup.ListenUrl,
        ["LearnDOIsolation:ActivationApproved"]=activation.ToString(),["LearnDOIsolation:ProductionDiscoveryEnabled"]="false",
        ["StudentAuthentication:Enabled"]="false",["StudentAuthentication:ActivationPoliciesConfirmed"]="false",
        ["StudentAuthentication:AllowIsolatedTestHttp"]="false",["StudentEmail:Gmail:Enabled"]="false"
    };
    private static IConfigurationRoot Config(IEnumerable<KeyValuePair<string,string?>> values) => new ConfigurationBuilder().AddInMemoryCollection(values).Build();
    private static IConfigurationRoot Secrets(string? connection=Valid) => Config(new Dictionary<string,string?> { ["ConnectionStrings:DefaultConnection"]=connection });
    private static ValidatedIsolation Prepare(Dictionary<string,string?>? env=null,Dictionary<string,string?>? config=null,Func<string,IConfiguration>? loader=null,string[]? args=null) =>
        IsolatedStartup.Prepare(args??[],env??Env(),Config(config??Public()),loader??(_=>Secrets()));

    [Fact]
    public void Dedicated_custom_environment_explicitly_selects_only_its_secret_id()
    {
        string? selected=null;var calls=0;
        var plan=Prepare(loader:id=>{selected=id;calls++;return Secrets();});
        Assert.Equal(IsolatedStartup.SecretsId,selected);Assert.Equal(1,calls);
        Assert.DoesNotContain("learndo-study-local",selected!);
        Assert.Contains("Database="+IsolatedStartup.DatabaseName,plan.ConnectionString.Reveal(),StringComparison.OrdinalIgnoreCase);
    }
    [Fact]
    public void Approved_memory_bridge_reuses_a_connection_without_copying_it_to_a_store()
    {
        var env=Env();env[IsolatedStartup.ConnectionVariable]=Valid;
        var plan=Prepare(env,loader:_=>Config(new Dictionary<string,string?>()));
        Assert.Contains(Canary,plan.ConnectionString.Reveal());
        Assert.DoesNotContain(Canary,plan.ToString()+JsonSerializer.Serialize(plan));
    }
    [Fact]
    public void Missing_activation_stops_before_secret_loading_and_database_setup()
    {
        var secretCalls=0;var databaseBoundary=0;
        var error=Assert.Throws<IsolatedStartupException>(()=>{
            _=Prepare(config:Public(false),loader:_=>{secretCalls++;return Secrets();});databaseBoundary++;
        });
        Assert.Equal("activation_pending",error.Code);Assert.Equal(0,secretCalls);Assert.Equal(0,databaseBoundary);
    }
    [Theory]
    [InlineData(null,null)]
    [InlineData("Development","Development")]
    [InlineData("Production","Production")]
    [InlineData("LearnDOIsolated","Production")]
    [InlineData("Production","LearnDOIsolated")]
    [InlineData("learndoisolated","LearnDOIsolated")]
    [InlineData("Testing","Testing")]
    public void Wrong_environment_is_refused_before_loading_any_secrets(string? aspnet,string? dotnet)
    {
        var env=Env();env["ASPNETCORE_ENVIRONMENT"]=aspnet;env["DOTNET_ENVIRONMENT"]=dotnet;var calls=0;
        var error=Assert.Throws<IsolatedStartupException>(()=>Prepare(env,loader:_=>{calls++;return Secrets();}));
        Assert.Equal("environment_mismatch",error.Code);Assert.Equal(0,calls);
    }
    [Theory]
    [InlineData("--ConnectionStrings:DefaultConnection=PRODUCTION_LOOKING_SYNTHETIC")]
    [InlineData("--environment=Production")]
    [InlineData("--urls=https://0.0.0.0:7443")]
    [InlineData("--contentRoot=C:/LearnDO-Study")]
    [InlineData("--StudentAuthentication:Enabled=true")]
    [InlineData("--LearnDOIsolation:ActivationApproved=true")]
    public void All_command_line_configuration_is_refused_before_secret_loading(string argument)
    {
        var calls=0;Assert.Throws<IsolatedStartupException>(()=>Prepare(loader:_=>{calls++;return Secrets();},args:[argument]));Assert.Equal(0,calls);
    }
    [Theory]
    [InlineData("ConnectionStrings__DefaultConnection")]
    [InlineData("ConnectionStrings:DefaultConnection")]
    [InlineData("MYSQLCONNSTR_DefaultConnection")]
    [InlineData("CUSTOMCONNSTR_DefaultConnection")]
    [InlineData("SQLCONNSTR_DefaultConnection")]
    [InlineData("SQLAZURECONNSTR_DefaultConnection")]
    [InlineData("mysqlconnstr_defaultconnection")]
    [InlineData("ASPNETCORE_ConnectionStrings__DefaultConnection")]
    [InlineData("DOTNET_ConnectionStrings__DefaultConnection")]
    [InlineData("StudentAuthentication__Enabled")]
    [InlineData("StudentEmail:Gmail:Enabled")]
    [InlineData("Kestrel__Endpoints__Production__Url")]
    [InlineData("ASPNETCORE_Kestrel__Certificates__Default__Path")]
    [InlineData("ASPNETCORE_HOSTINGSTARTUPASSEMBLIES")]
    [InlineData("ASPNETCORE_CONTENTROOT")]
    [InlineData("DOTNET_USER_SECRETS_ID")]
    [InlineData("DOTNET_STARTUP_HOOKS")]
    [InlineData("LEARNDO_AUTH_TEST_CONNECTION")]
    [InlineData("SyntheticMetadata__Enabled")]
    public void Ambient_configuration_aliases_and_host_hooks_fail_before_any_database_boundary(string key)
    {
        var env=Env();env[key]=Canary;var secretCalls=0;var databaseBoundary=0;
        var error=Assert.Throws<IsolatedStartupException>(()=>{
            var plan=Prepare(env,loader:_=>{secretCalls++;return Secrets();});
            _=IsolatedStartup.CreateBuilder(plan,AppContext.BaseDirectory);databaseBoundary++;
        });
        Assert.Equal(0,secretCalls);Assert.Equal(0,databaseBoundary);
        Assert.DoesNotContain(Canary,error.ToString()+JsonSerializer.Serialize(error.Code));
        Assert.Null(error.InnerException);
    }
    [Theory]
    [InlineData("https://0.0.0.0:7443")]
    [InlineData("http://localhost:17445")]
    [InlineData("http://127.0.0.1:17445;http://0.0.0.0:7443")]
    public void Unexpected_bindings_are_rejected(string url)
    {var env=Env();env["ASPNETCORE_URLS"]=url;Assert.Throws<IsolatedStartupException>(()=>Prepare(env));}
    [Theory]
    [InlineData("LearnDOIsolation:Database","learndo")]
    [InlineData("LearnDOIsolation:UserId","root")]
    [InlineData("LearnDOIsolation:Server","remote.example.invalid")]
    [InlineData("LearnDOIsolation:Port","3307")]
    [InlineData("LearnDOIsolation:Environment","Production")]
    [InlineData("LearnDOIsolation:ListenUrl","http://0.0.0.0:7443")]
    [InlineData("AllowedHosts","*")]
    [InlineData("StudentAuthentication:Enabled","true")]
    [InlineData("StudentAuthentication:ActivationPoliciesConfirmed","true")]
    [InlineData("StudentAuthentication:AllowIsolatedTestHttp","true")]
    [InlineData("StudentEmail:Gmail:Enabled","true")]
    [InlineData("LearnDOIsolation:ProductionDiscoveryEnabled","true")]
    [InlineData("ConnectionStrings:DefaultConnection","SYNTHETIC_SECRET_IN_PUBLIC_FILE")]
    [InlineData("Kestrel:Endpoints:Production:Url","https://0.0.0.0:7443")]
    public void Public_configuration_cannot_change_identity_or_activate_features(string key,string value)
    {var config=Public();config[key]=value;var calls=0;Assert.Throws<IsolatedStartupException>(()=>Prepare(config:config,loader:_=>{calls++;return Secrets();}));Assert.Equal(0,calls);}
    [Theory]
    [InlineData("StudentAuthentication:Enabled")]
    [InlineData("StudentEmail:Gmail:Enabled")]
    [InlineData("LearnDOIsolation:ActivationApproved")]
    [InlineData("LearnDOIsolation:Database")]
    public void Missing_required_settings_fail_closed(string key)
    {var config=Public();config.Remove(key);Assert.Throws<IsolatedStartupException>(()=>Prepare(config:config));}
    [Fact]
    public void Secret_store_cannot_supply_feature_toggles_or_production_secret_selectors()
    {
        foreach(var key in new[]{"StudentAuthentication:Enabled","StudentEmail:Gmail:Enabled","UserSecretsId","Kestrel:Certificates:Default:Password"})
            Assert.Throws<IsolatedStartupException>(()=>Prepare(loader:_=>Config(new Dictionary<string,string?>{{key,Canary}})));
    }
    [Fact]
    public void Empty_or_ambiguous_connection_sources_are_refused()
    {
        Assert.Throws<IsolatedStartupException>(()=>Prepare(loader:_=>Secrets(null)));
        var env=Env();env[IsolatedStartup.ConnectionVariable]=Valid;
        var error=Assert.Throws<IsolatedStartupException>(()=>Prepare(env));Assert.Equal("ambiguous_connection_sources",error.Code);
    }
    [Fact]
    public void Secret_loader_failures_are_sanitized_without_inner_exceptions()
    {
        var error=Assert.Throws<IsolatedStartupException>(()=>Prepare(loader:_=>throw new InvalidOperationException(Canary)));
        Assert.Equal("dedicated_secrets_unavailable",error.Code);Assert.Null(error.InnerException);Assert.DoesNotContain(Canary,error.ToString());
    }
    public static TheoryData<string> UnsafeConnections => new() {
        Valid.Replace(IsolatedStartup.DatabaseName,"learndo",StringComparison.Ordinal),
        Valid.Replace(IsolatedStartup.DatabaseName,IsolatedStartup.DatabaseName+"_other",StringComparison.Ordinal),
        Valid.Replace(IsolatedStartup.DatabaseLogin,"root",StringComparison.Ordinal),
        Valid.Replace("127.0.0.1","remote.example.invalid",StringComparison.Ordinal),
        Valid.Replace("127.0.0.1","127.0.0.1,remote.example.invalid",StringComparison.Ordinal),
        Valid.Replace("Port=3306","Port=3307",StringComparison.Ordinal),
        Valid.Replace("Password="+Canary,"Password=",StringComparison.Ordinal),
        Valid+";ConnectionProtocol=Pipe", Valid+";CertificateFile=synthetic-not-opened.pfx",
        Valid+";AllowLoadLocalInfile=true", "not-a-connection-string-"+Canary
    };
    [Theory]
    [MemberData(nameof(UnsafeConnections))]
    public void Unsafe_connection_strings_are_refused_without_database_or_key_access(string connection)
    {
        var databaseBoundary=0;
        var error=Assert.Throws<IsolatedStartupException>(()=>{_=Prepare(loader:_=>Secrets(connection));databaseBoundary++;});
        Assert.Equal(0,databaseBoundary);Assert.DoesNotContain(Canary,error.ToString());Assert.Null(error.InnerException);
    }
    [Theory]
    [InlineData("localhost")]
    [InlineData("127.0.0.1")]
    public void Only_approved_local_identity_is_accepted_without_opening_a_connection(string server)
    {
        var plan=Prepare(loader:_=>Secrets(Valid.Replace("127.0.0.1",server,StringComparison.Ordinal)));
        var parsed=new MySqlConnector.MySqlConnectionStringBuilder(plan.ConnectionString.Reveal());
        Assert.Equal(IsolatedStartup.DatabaseName,parsed.Database);Assert.Equal(IsolatedStartup.DatabaseLogin,parsed.UserID);
        Assert.False(parsed.Pooling);Assert.False(parsed.PersistSecurityInfo);
    }
    [Fact]
    public void Empty_host_builder_has_no_ambient_environment_command_line_or_secret_providers()
    {
        var env=Env();env["UNRELATED_SETTING"]=Canary;
        var plan=Prepare(env);var builder=IsolatedStartup.CreateBuilder(plan,AppContext.BaseDirectory);
        Assert.Equal(IsolatedStartup.EnvironmentName,builder.Environment.EnvironmentName);
        Assert.Equal(IsolatedStartup.ListenUrl,builder.Configuration["urls"]);
        Assert.Null(builder.Configuration["UNRELATED_SETTING"]);
        Assert.All(((IConfigurationRoot)builder.Configuration).Providers,p=>Assert.Equal("MemoryConfigurationProvider",p.GetType().Name));
        Assert.False(builder.Configuration.GetValue<bool>("StudentAuthentication:Enabled"));
        Assert.False(builder.Configuration.GetValue<bool>("StudentEmail:Gmail:Enabled"));
        Assert.False(builder.Configuration.GetValue<bool>("LearnDOIsolation:ProductionDiscoveryEnabled"));
        // No Build/Start/Run, database client, real secrets, certificate, email or discovery process.
    }
    [Fact]
    public void This_assembly_is_explicitly_marked_as_isolated_only()
    {
        Assert.Contains(typeof(IsolatedStartup).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>(),
            a=>a.Key=="LearnDO.BuildScope"&&a.Value==IsolatedStartup.EnvironmentName);
    }
    [Fact]
    public void Nonisolated_program_branch_remains_identical_to_the_verified_preedit_source()
    {
        var root=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(ThisFile())!,"..",".."));
        var original=File.ReadAllText(Path.Combine(root,"backend/LearnDO.Api.Tests/Fixtures/production-program.baseline.cs.txt")).Replace("\r\n","\n");
        var current=File.ReadAllText(Path.Combine(root,"backend/LearnDO.Api/Program.cs")).Replace("\r\n","\n");
        var expanded=System.Text.RegularExpressions.Regex.Replace(current,
            "#if LEARNDO_ISOLATED_PREPARATION\\n.*?#else\\n(?<original>.*?)#endif\\n",m=>m.Groups["original"].Value,
            System.Text.RegularExpressions.RegexOptions.Singleline);
        Assert.Equal(original,expanded);
    }
    private static string ThisFile([CallerFilePath]string file="")=>file;
}
