using System.Runtime.CompilerServices;
using System.Text.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Development;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Xunit;
namespace LearnDO.Api.Tests;

public sealed class DiscoveryTestStartupTests
{
    [Fact] public void Public_only_root_uses_actual_loader_and_requires_exact_fingerprint()
    {
        using var key=System.Security.Cryptography.RSA.Create(2048);
        var request=new System.Security.Cryptography.X509Certificates.CertificateRequest("CN=Synthetic public-root regression",key,System.Security.Cryptography.HashAlgorithmName.SHA256,System.Security.Cryptography.RSASignaturePadding.Pkcs1);
        using var cert=request.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-1),DateTimeOffset.UtcNow.AddDays(1));
        var path=Path.Combine(Path.GetTempPath(),"learndo-public-root-"+Guid.NewGuid().ToString("N")+".pem");
        try {
            File.WriteAllText(path,cert.ExportCertificatePem());
            using var loaded=DiscoveryTestStartup.ReadPublicRoot(path,cert.GetCertHashString(System.Security.Cryptography.HashAlgorithmName.SHA256));
            Assert.False(loaded.HasPrivateKey);Assert.Equal(cert.RawData,loaded.RawData);
            Assert.Equal("test_root_mismatch",Assert.Throws<DiscoveryTestStartupException>(()=>DiscoveryTestStartup.ReadPublicRoot(path,new string('0',64))).Code);
        }finally {File.Delete(path);}
    }

    private const string Canary="SYNTHETIC_ONLY_NEVER_REAL_SECRET";
    private static Dictionary<string,string?> Env()=>new(){["ASPNETCORE_ENVIRONMENT"]="DiscoveryTest",["DOTNET_ENVIRONMENT"]="DiscoveryTest"};
    private static string Root([CallerFilePath]string file="")=>Path.GetFullPath(Path.Combine(Path.GetDirectoryName(file)!,"../.."));
    private static IConfigurationRoot Config(bool enabled=true){
        var c=new ConfigurationBuilder().AddJsonFile(Path.Combine(Root(),"backend/LearnDO.Api/appsettings.DiscoveryTest.json")).Build();
        if(enabled){foreach(var key in new[]{"LearnDOTest:ActivationApproved","StudentAuthentication:Enabled","StudentAuthentication:ActivationPoliciesConfirmed","LearnDOTest:DiscoveryEnabled"})c[key]="true";c["LearnDOTest:TlsRootSha256"]=new string('A',64);}
        return c;
    }
    private static TestPrivateInputs Private(string? connection=null)=>new(new(connection??"Server=127.0.0.1;Port=3306;Database=learndo_auth_study;User ID=ld_auth_study;Password="+Canary),new(Convert.ToBase64String(new byte[32])),DiscoveryTestStartup.PrivateRoot+"\\synthetic-never-opened.pfx",new(Canary));
    private static ValidatedDiscoveryTest Prepare(IConfiguration c,IReadOnlyDictionary<string,string?>? env=null,string[]? args=null,Func<TestPrivateInputs>? secrets=null,Action<TestPrivateInputs,string>? certificate=null,Action<SensitiveValue>? database=null)=>
        DiscoveryTestStartup.Prepare(args??[],env??Env(),c,secrets??(()=>Private()),certificate??((_,_)=>{}),database??(_=>{}));

    [Fact] public void Checked_in_activation_refuses_before_any_private_certificate_or_database_access(){
        var calls=0;var ex=Assert.Throws<DiscoveryTestStartupException>(()=>Prepare(Config(false),secrets:()=>{calls++;return Private();},certificate:(_,_)=>calls++,database:_=>calls++));
        Assert.Equal("activation_pending",ex.Code);Assert.Equal(0,calls);
    }
    [Fact] public void Synthetic_prepare_orders_gates_and_redacts_all_private_values(){
        var sequence=new List<string>();
        var plan=Prepare(Config(),secrets:()=>{sequence.Add("private");return Private();},certificate:(_,_)=>sequence.Add("certificate"),database:_=>sequence.Add("database"));
        Assert.Equal(new[]{"private","certificate","database"},sequence);
        Assert.DoesNotContain(Canary,plan.ToString()+JsonSerializer.Serialize(plan)+JsonSerializer.Serialize(Private())+Private());
    }
    [Theory]
    [InlineData("ConnectionStrings__DefaultConnection")][InlineData("ConnectionStrings:DefaultConnection")]
    [InlineData("MYSQLCONNSTR_DefaultConnection")][InlineData("CUSTOMCONNSTR_DefaultConnection")]
    [InlineData("SQLCONNSTR_DefaultConnection")][InlineData("SQLAZURECONNSTR_DefaultConnection")]
    [InlineData("StudentEmail__Gmail__Enabled")][InlineData("StudentAuthentication__Enabled")]
    [InlineData("Kestrel__Endpoints__Http__Url")][InlineData("DOTNET_STARTUP_HOOKS")]
    [InlineData("LEARNDO_PRODUCTION_CONNECTION")][InlineData("LEARNDO_ISOLATED_DB_CONNECTION")]
    public void Ambient_overrides_are_refused_before_private_read(string key){
        var e=Env();e[key]="PRODUCTION_LOOKING_SYNTHETIC";var count=0;
        Assert.Throws<DiscoveryTestStartupException>(()=>Prepare(Config(),e,secrets:()=>{count++;return Private();}));Assert.Equal(0,count);
    }
    [Theory][InlineData("--environment=Production")][InlineData("--urls=http://0.0.0.0:7444")][InlineData("--ConnectionStrings:DefaultConnection=SYNTHETIC")]
    public void Command_line_overrides_are_refused(string arg){var calls=0;Assert.Throws<DiscoveryTestStartupException>(()=>Prepare(Config(),args:[arg],secrets:()=>{calls++;return Private();}));Assert.Equal(0,calls);}
    [Theory][InlineData("Production","DiscoveryTest")][InlineData("DiscoveryTest","Production")][InlineData("LearnDOIsolated","LearnDOIsolated")][InlineData("discoverytest","DiscoveryTest")]
    public void Mixed_or_wrong_environments_are_refused(string aspnet,string dotnet){var e=Env();e["ASPNETCORE_ENVIRONMENT"]=aspnet;e["DOTNET_ENVIRONMENT"]=dotnet;Assert.Throws<DiscoveryTestStartupException>(()=>Prepare(Config(),e));}
    [Theory]
    [InlineData("StudentEmail:Gmail:Enabled","true")][InlineData("StudentAuthentication:AllowIsolatedTestHttp","true")]
    [InlineData("LearnDOTest:ProductionDiscoveryEnabled","true")][InlineData("ConnectionStrings:DefaultConnection","PRODUCTION_LOOKING")]
    [InlineData("StudentAuthentication:CodeKeyBase64","SHOULD_NOT_BE_PUBLIC")][InlineData("LearnDOTest:Database","learndo")]
    [InlineData("LearnDOTest:Database","ldrecoveryver06120261116")][InlineData("LearnDOTest:UserId","root")]
    [InlineData("LearnDOTest:ListenUrl","http://0.0.0.0:7444")][InlineData("LearnDOTest:Host","learndo-study.local")]
    [InlineData("LearnDOTest:TlsRootSha256","")]
    [InlineData("LearnDOTest:TlsRootSha256","F4BC71FCA2CD2F3158CE1D6A87FFE534C32CF3B5BE9BBB44F8F4A24C34A348F2")]
    [InlineData("LearnDOTest:TlsRootSha256","626082D4A9A69D8EDBF45C08CFAADB56FBB6D24E44B2C7C8836DF1C0B776E710")]
    public void Unsafe_public_settings_are_refused_before_private_read(string key,string value){var c=Config();c[key]=value;var n=0;Assert.Throws<DiscoveryTestStartupException>(()=>Prepare(c,secrets:()=>{n++;return Private();}));Assert.Equal(0,n);}
    [Theory][InlineData("learndo")][InlineData("ldrecoveryver06120261116")][InlineData("learndo_auth_study_other")]
    public void Wrong_private_database_is_rejected_before_certificate_or_database_callback(string db){var n=0;Assert.Throws<DiscoveryTestStartupException>(()=>Prepare(Config(),secrets:()=>Private("Server=127.0.0.1;Database="+db+";User ID=ld_auth_study;Password="+Canary),certificate:(_,_)=>n++,database:_=>n++));Assert.Equal(0,n);}
    [Fact] public void Certificate_refusal_prevents_database_callback_and_suppresses_raw_error(){var n=0;var e=Assert.Throws<DiscoveryTestStartupException>(()=>Prepare(Config(),certificate:(_,_)=>throw new Exception(Canary),database:_=>n++));Assert.Equal(0,n);Assert.DoesNotContain(Canary,e.ToString());}
    [Fact] public void Database_refusal_is_sanitized(){var e=Assert.Throws<DiscoveryTestStartupException>(()=>Prepare(Config(),database:_=>throw new Exception(Canary)));Assert.DoesNotContain(Canary,e.ToString());}
    [Theory][InlineData("C:\\LearnDO-Study\\Outside Test TLS\\server.pfx")][InlineData("relative.pfx")][InlineData("C:\\LearnDO-Study\\Local Test TLS\\..\\production.pfx")]
    public void Pfx_outside_test_directory_is_refused(string path){var p=Private() with{PfxPath=path};var calls=0;Assert.Throws<DiscoveryTestStartupException>(()=>Prepare(Config(),secrets:()=>p,certificate:(_,_)=>calls++));Assert.Equal(0,calls);}
    [Fact] public void Exact_current_permission_policy_accepts_only_the_literal_four_privilege_rows(){
        var rows=DiscoveryTestDatabasePolicy.ExpectedGrants;
        Assert.True(DiscoveryTestDatabasePolicy.GrantsMatch(rows));Assert.True(DiscoveryTestDatabasePolicy.GrantsMatch(rows.Reverse()));
        foreach(var bad in new[]{rows.Take(1),rows.Concat(rows.Take(1)),rows.Select(x=>x.Replace("\\_","_")),rows.Select(x=>x.Replace("SELECT, INSERT, UPDATE, DELETE","ALL PRIVILEGES")),rows.Select(x=>x+" WITH GRANT OPTION"),rows.Select(x=>x.Replace("`localhost`","`%`")),rows.Select(x=>x.Replace("`ld_auth_study`","`root`")),rows.Append("GRANT `role`@`%` TO `ld_auth_study`@`localhost`")})Assert.False(DiscoveryTestDatabasePolicy.GrantsMatch(bad));
    }
    [Fact] public void Runtime_identity_policy_rejects_production_recovery_and_wrong_server_or_roles(){
        bool Match(string db="learndo_auth_study",string account="ld_auth_study@localhost",string uuid=DiscoveryTestDatabasePolicy.ServerUuid,string roles="NONE")=>DiscoveryTestDatabasePolicy.IdentityMatches(db,account,uuid,Environment.MachineName,"3306",roles,"","0","0","1");
        Assert.True(Match());Assert.False(Match(db:"learndo"));Assert.False(Match(db:"ldrecoveryver06120261116"));Assert.False(Match(account:"root@localhost"));Assert.False(Match(uuid:"other"));Assert.False(Match(roles:"`extra_role`@`%`"));
    }
    [Fact] public void Orange_bearer_registration_needs_no_data_protection_or_host(){
        var c=Config();c["StudentAuthentication:CodeKeyBase64"]=Convert.ToBase64String(new byte[32]);
        var services=new ServiceCollection();services.AddLogging();services.AddStudentAuthentication(c,new TestEnvironment());
        IsolatedServiceSafety.Validate(services,c,new TestEnvironment());
        Assert.DoesNotContain(services,x=>x.ServiceType==typeof(IDataProtectionProvider));
        Assert.Contains(services,x=>x.ServiceType==typeof(StudentSessionHandler));
        c["StudentEmail:Gmail:Enabled"]="true";Assert.Throws<DiscoveryTestStartupException>(()=>IsolatedServiceSafety.Validate(services,c,new TestEnvironment()));
    }
    private sealed class TestEnvironment:IHostEnvironment {
        public string EnvironmentName{get;set;}="DiscoveryTest";public string ApplicationName{get;set;}="Synthetic";
        public string ContentRootPath{get;set;}="";public IFileProvider ContentRootFileProvider{get;set;}=new NullFileProvider();
    }
}
