#if LEARNDO_ISOLATED_PREPARATION
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json.Serialization;
using LearnDO.Api.Authentication;
using Microsoft.Extensions.Configuration;

namespace LearnDO.Api.Development;

// Explicit orange phone mode. The existing LearnDOIsolated loopback path is unchanged.
public static class DiscoveryTestStartup
{
    public const string EnvironmentName = "DiscoveryTest";
    public const string Host = "learndo-study-test.local";
    public const string ListenUrl = "https://0.0.0.0:7444";
    public const string ServerId = "a9684fa46c6a40968eaa56afd1bb5943";
    public const string PrivateRoot = @"C:\LearnDO-Study\Local Test TLS";
    public const string DbVariable = "LEARNDO_TEST_DB_CONNECTION";
    public const string KeyVariable = "LEARNDO_TEST_CODE_KEY";
    public const string PfxVariable = "LEARNDO_TEST_PFX_PATH";
    public const string PasswordVariable = "LEARNDO_TEST_PFX_PASSWORD";
    private static readonly HashSet<string> PublicKeys = new(StringComparer.OrdinalIgnoreCase) {
        "AllowedHosts", "LearnDOTest:Environment", "LearnDOTest:Database", "LearnDOTest:UserId",
        "LearnDOTest:Server", "LearnDOTest:Port", "LearnDOTest:ListenUrl", "LearnDOTest:Host",
        "LearnDOTest:ServerId", "LearnDOTest:ActivationApproved", "LearnDOTest:DiscoveryEnabled",
        "LearnDOTest:ProductionDiscoveryEnabled", "LearnDOTest:TlsRootSha256", "StudentAuthentication:Enabled",
        "StudentAuthentication:ActivationPoliciesConfirmed", "StudentAuthentication:AllowIsolatedTestHttp",
        "StudentAuthentication:CodeKeyId", "StudentEmail:Gmail:Enabled"
    };
    private static readonly HashSet<string> RuntimeKeys = new(StringComparer.OrdinalIgnoreCase) {
        "DOTNET_ROOT", "DOTNET_ROOT_X64", "DOTNET_ROOT_X86", "DOTNET_ROOT_ARM64",
        "DOTNET_CLI_TELEMETRY_OPTOUT", "DOTNET_NOLOGO", "DOTNET_SKIP_FIRST_TIME_EXPERIENCE"
    };
    internal static void Require(bool condition,string code) { if(!condition) throw new DiscoveryTestStartupException(code); }
    private static string? Get(IReadOnlyDictionary<string,string?> env,string name) => env.FirstOrDefault(x=>x.Key.Equals(name,StringComparison.OrdinalIgnoreCase)).Value;

    public static void ValidateProcessInputs(string[] args,IReadOnlyDictionary<string,string?> env)
    {
        Require(args.Length==0,"arguments_not_permitted");
        Require(Get(env,"ASPNETCORE_ENVIRONMENT")==EnvironmentName && Get(env,"DOTNET_ENVIRONMENT")==EnvironmentName,"environment_mismatch");
        foreach(var pair in env) {
            if(pair.Key.Equals("ASPNETCORE_ENVIRONMENT",StringComparison.OrdinalIgnoreCase)
                ||pair.Key.Equals("DOTNET_ENVIRONMENT",StringComparison.OrdinalIgnoreCase)
                ||new[]{DbVariable,KeyVariable,PfxVariable,PasswordVariable}.Contains(pair.Key,StringComparer.OrdinalIgnoreCase)
                ||RuntimeKeys.Contains(pair.Key)) continue;
            if(pair.Key.Equals("ASPNETCORE_URLS",StringComparison.OrdinalIgnoreCase)) { Require(pair.Value==ListenUrl,"binding_mismatch");continue; }
            var key=pair.Key.Replace("__",":",StringComparison.Ordinal);
            Require(!new[]{"ConnectionStrings","CUSTOMCONNSTR_","MYSQLCONNSTR_","SQLCONNSTR_","SQLAZURECONNSTR_",
                "StudentAuthentication","StudentEmail","Kestrel","LearnDOTest","LearnDOIsolation","SyntheticMetadata","ASPNETCORE_","DOTNET_","LEARNDO_"}
                .Any(p=>key.StartsWith(p,StringComparison.OrdinalIgnoreCase)),"ambient_configuration_not_permitted");
        }
    }

    public static void ValidatePublicConfiguration(IConfiguration c)
    {
        foreach(var item in c.AsEnumerable().Where(x=>x.Value is not null)) Require(PublicKeys.Contains(item.Key),"unknown_public_setting");
        foreach(var (key,value) in new Dictionary<string,string> {
            ["AllowedHosts"]=Host,["LearnDOTest:Environment"]=EnvironmentName,["LearnDOTest:Database"]=IsolatedStartup.DatabaseName,
            ["LearnDOTest:UserId"]=IsolatedStartup.DatabaseLogin,["LearnDOTest:Server"]="127.0.0.1",["LearnDOTest:Port"]="3306",
            ["LearnDOTest:ListenUrl"]=ListenUrl,["LearnDOTest:Host"]=Host,["LearnDOTest:ServerId"]=ServerId,
            ["StudentAuthentication:CodeKeyId"]="discovery-only-v1" }) Require(c[key]==value,"public_identity_mismatch");
        foreach(var key in new[]{"StudentEmail:Gmail:Enabled","StudentAuthentication:AllowIsolatedTestHttp","LearnDOTest:ProductionDiscoveryEnabled"})
            Require(bool.TryParse(c[key],out var flag)&&!flag,"prohibited_feature");
        Require(bool.TryParse(c["LearnDOTest:ActivationApproved"],out var activated),"activation_setting_invalid");
        foreach(var key in new[]{"StudentAuthentication:Enabled","StudentAuthentication:ActivationPoliciesConfirmed","LearnDOTest:DiscoveryEnabled"})
            Require(bool.TryParse(c[key],out var flag)&&flag==activated,"activation_flags_inconsistent");
        Require(activated,"activation_pending"); // Before private input, certificate or database callbacks.
        var fp=c["LearnDOTest:TlsRootSha256"];
        Require(fp is {Length:64} && fp.All(ch=>char.IsAsciiHexDigit(ch)) && fp==fp.ToUpperInvariant()
            && fp!="F4BC71FCA2CD2F3158CE1D6A87FFE534C32CF3B5BE9BBB44F8F4A24C34A348F2"
            && fp!="626082D4A9A69D8EDBF45C08CFAADB56FBB6D24E44B2C7C8836DF1C0B776E710","test_ca_not_provisioned");
    }

    // Injectable boundary: tests pass only synthetic values and pure verification callbacks.
    public static ValidatedDiscoveryTest Prepare(string[] args,IReadOnlyDictionary<string,string?> env,IConfiguration c,
        Func<TestPrivateInputs> readPrivate,Action<TestPrivateInputs,string> verifyCertificate,Action<SensitiveValue> verifyDatabase)
    {
        ValidateProcessInputs(args,env);ValidatePublicConfiguration(c);
        TestPrivateInputs input;
        try { input=readPrivate(); } catch { throw new DiscoveryTestStartupException("test_private_input_unavailable"); }
        SensitiveValue connection;
        try { connection=IsolatedStartup.ValidateConnection(input.Connection.Reveal()); }
        catch { throw new DiscoveryTestStartupException("restricted_connection_rejected"); }
        byte[] key;
        try { key=Convert.FromBase64String(input.CodeKey.Reveal()); }
        catch { throw new DiscoveryTestStartupException("test_code_key_invalid"); }
        try { Require(key.Length>=32,"test_code_key_invalid"); } finally { CryptographicOperations.ZeroMemory(key); }
        string full;
        try { full=Path.GetFullPath(input.PfxPath); } catch { throw new DiscoveryTestStartupException("test_pfx_path_invalid"); }
        Require(Path.IsPathFullyQualified(input.PfxPath)&&full.StartsWith(PrivateRoot+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)
            &&Path.GetExtension(full).Equals(".pfx",StringComparison.OrdinalIgnoreCase)&&!string.IsNullOrEmpty(input.PfxPassword.Reveal()),"test_pfx_path_invalid");
        try { verifyCertificate(input,c["LearnDOTest:TlsRootSha256"]!); }
        catch { throw new DiscoveryTestStartupException("test_certificate_rejected"); }
        try { verifyDatabase(connection); }
        catch { throw new DiscoveryTestStartupException("restricted_database_rejected"); }
        var values=c.AsEnumerable().Where(x=>x.Value is not null).ToDictionary(x=>x.Key,x=>x.Value,StringComparer.OrdinalIgnoreCase);
        values["ConnectionStrings:DefaultConnection"]=connection.Reveal();
        values["StudentAuthentication:CodeKeyBase64"]=input.CodeKey.Reveal();
        return new(values,full,input.PfxPassword);
    }

    public static WebApplicationBuilder CreateBuilder(string[] args,IReadOnlyDictionary<string,string?> environment)
    {
        ValidateProcessInputs(args,environment);
        IConfigurationRoot c;
        try { c=new ConfigurationBuilder().SetBasePath(AppContext.BaseDirectory).AddJsonFile("appsettings.DiscoveryTest.json",false,false).Build(); }
        catch { throw new DiscoveryTestStartupException("public_configuration_unavailable"); }
        X509Certificate2? certificate=null;
        try {
            var validated=Prepare(args,environment,c,
                ()=>new(new(Get(environment,DbVariable)??""),new(Get(environment,KeyVariable)??""),Get(environment,PfxVariable)??"",new(Get(environment,PasswordVariable)??"")),
                (input,fp)=>certificate=LoadCertificate(input,fp),DiscoveryTestDatabasePolicy.Verify);
            var builder=WebApplication.CreateEmptyBuilder(new WebApplicationOptions { Args=[],EnvironmentName=EnvironmentName,
                ContentRootPath=AppContext.BaseDirectory,ApplicationName=typeof(IsolatedStartup).Assembly.GetName().Name });
            builder.Configuration.Sources.Clear();builder.Configuration.AddInMemoryCollection(validated.Values);
            // The certificate is loaded ephemerally and owned for the host's lifetime.
            var owned=certificate!;
            builder.Services.AddSingleton<X509Certificate2>(_=>owned);
            builder.WebHost.UseKestrel(o=>o.Listen(System.Net.IPAddress.Any,7444,listen=>listen.UseHttps(o.ApplicationServices.GetRequiredService<X509Certificate2>())));
            builder.Logging.AddConsole();certificate=null;
            return builder;
        } finally { certificate?.Dispose();(c as IDisposable)?.Dispose(); }
    }

    // A public trust anchor contains no private key. CreateFromPemFile expects one.
    public static X509Certificate2 ReadPublicRoot(string path,string fingerprint)
    {
        var root=X509Certificate2.CreateFromPem(File.ReadAllText(path));
        try { Require(Convert.ToHexString(SHA256.HashData(root.RawData))==fingerprint,"test_root_mismatch");return root; }
        catch {root.Dispose();throw;}
    }

    private static X509Certificate2 LoadCertificate(TestPrivateInputs input,string fingerprint)
    {
        // No production key path, OS trust modification, key persistence or network chain lookup.
        for(var dir=new DirectoryInfo(Path.GetDirectoryName(input.PfxPath)!);dir is not null;dir=dir.Parent)
            Require((dir.Attributes&FileAttributes.ReparsePoint)==0,"test_pfx_link_not_permitted");
        Require((File.GetAttributes(input.PfxPath)&FileAttributes.ReparsePoint)==0,"test_pfx_link_not_permitted");
        using var root=ReadPublicRoot(Path.Combine(AppContext.BaseDirectory,"certificates","learndo-orange-root.pem"),fingerprint);
        var leaf=X509CertificateLoader.LoadPkcs12FromFile(input.PfxPath,input.PfxPassword.Reveal(),X509KeyStorageFlags.EphemeralKeySet);
        try {
            var names=leaf.Extensions.OfType<X509SubjectAlternativeNameExtension>().SelectMany(x=>x.EnumerateDnsNames()).ToArray();
            Require(leaf.HasPrivateKey && names.SequenceEqual(new[]{Host},StringComparer.Ordinal)
                &&leaf.Extensions.OfType<X509BasicConstraintsExtension>().All(x=>!x.CertificateAuthority),"test_leaf_identity_mismatch");
            Require(leaf.Extensions.OfType<X509EnhancedKeyUsageExtension>().Any(x=>x.EnhancedKeyUsages.Cast<Oid>().Any(o=>o.Value=="1.3.6.1.5.5.7.3.1")),"test_leaf_usage_mismatch");
            using var chain=new X509Chain();chain.ChainPolicy.TrustMode=X509ChainTrustMode.CustomRootTrust;
            chain.ChainPolicy.CustomTrustStore.Add(root);chain.ChainPolicy.RevocationMode=X509RevocationMode.NoCheck;
            chain.ChainPolicy.DisableCertificateDownloads=true;chain.ChainPolicy.VerificationFlags=X509VerificationFlags.NoFlag;
            Require(chain.Build(leaf),"test_chain_invalid");return leaf;
        } catch { leaf.Dispose();throw; }
    }
}

public sealed record TestPrivateInputs(
    [property:JsonIgnore] SensitiveValue Connection,[property:JsonIgnore] SensitiveValue CodeKey,
    [property:JsonIgnore] string PfxPath,[property:JsonIgnore] SensitiveValue PfxPassword)
{ public override string ToString()=>"Test private inputs [REDACTED]"; }
public sealed class ValidatedDiscoveryTest
{
    internal IReadOnlyDictionary<string,string?> Values {get;}
    [JsonIgnore] internal string PfxPath {get;}
    [JsonIgnore] internal SensitiveValue PfxPassword {get;}
    internal ValidatedDiscoveryTest(IReadOnlyDictionary<string,string?> values,string path,SensitiveValue password){Values=values;PfxPath=path;PfxPassword=password;}
    public override string ToString()=>"Validated orange configuration [REDACTED]";
}
public sealed class DiscoveryTestStartupException(string code):InvalidOperationException("Orange test startup refused ("+code+").") {public string Code {get;}=code;}
#endif
