using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using LearnDO.Api.Authentication;
using LearnDO.Api.Tests.Stage3;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Xunit;

namespace LearnDO.Api.Tests.Stage4;

public sealed class Stage4HttpsTests
{
    // Ephemeral test-only CA. No OS/phone certificate store is modified.
    private sealed class TlsHost : IAsyncDisposable
    {
        private readonly RSA rootKey, serverKey;
        private readonly WebApplication app;
        public X509Certificate2 Root { get; }
        private readonly X509Certificate2 leaf;
        public Uri Address { get; }
        public CaptureLogs Logs { get; }
        private TlsHost(WebApplication app,X509Certificate2 root,X509Certificate2 leaf,Uri address,RSA rootKey,RSA serverKey,CaptureLogs logs)
        { this.app=app;Root=root;this.leaf=leaf;Address=address;this.rootKey=rootKey;this.serverKey=serverKey;Logs=logs; }
        public static async Task<TlsHost> Start()
        {
            var rootKey=RSA.Create(2048); var serverKey=RSA.Create(2048);
            var now=DateTimeOffset.UtcNow;
            var ca = new CertificateRequest("CN=LearnDO ephemeral test CA",rootKey,HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1);
            ca.CertificateExtensions.Add(new X509BasicConstraintsExtension(true,false,0,true));
            ca.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.KeyCertSign,true));
            using var rootWithKey=ca.CreateSelfSigned(now.AddMinutes(-5),now.AddHours(1));
            var root=X509CertificateLoader.LoadCertificate(rootWithKey.Export(X509ContentType.Cert));
            var request=new CertificateRequest("CN=localhost",serverKey,HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1);
            request.CertificateExtensions.Add(new X509BasicConstraintsExtension(false,false,0,true));
            request.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature|X509KeyUsageFlags.KeyEncipherment,true));
            request.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(new OidCollection {new("1.3.6.1.5.5.7.3.1")},true));
            var san=new SubjectAlternativeNameBuilder();san.AddDnsName("localhost");san.AddIpAddress(IPAddress.Loopback);
            request.CertificateExtensions.Add(san.Build());
            using var signed=request.Create(rootWithKey,now.AddMinutes(-5),now.AddMinutes(30),RandomNumberGenerator.GetBytes(16));
            using var ephemeralLeaf=signed.CopyWithPrivateKey(serverKey);
            // Windows Schannel cannot use this ephemeral RSA key directly.
            // Import a temporary named key; disposal removes it. No certificate
            // is installed in an OS or phone trust store.
            var pfx=ephemeralLeaf.Export(X509ContentType.Pfx);
            X509Certificate2 leaf;
            try {leaf=X509CertificateLoader.LoadPkcs12(pfx,null,X509KeyStorageFlags.DefaultKeySet);}
            finally {CryptographicOperations.ZeroMemory(pfx);}
            var builder=WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName="Testing" });
            var logs=new CaptureLogs();builder.Logging.ClearProviders();builder.Logging.AddProvider(logs)
                .AddFilter("Microsoft.AspNetCore.Server.Kestrel",LogLevel.Debug);
            builder.WebHost.ConfigureKestrel(k=>k.Listen(IPAddress.Loopback,0,l=>l.UseHttps(leaf)));
            var app=builder.Build(); app.MapTransportHealth();
            await app.StartAsync(TestContext.Current.CancellationToken);
            var url=app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single();
            return new(app,root,leaf,new Uri(url),rootKey,serverKey,logs);
        }
        public HttpClient Client(bool trustRoot=true,bool wrongName=false)
        {
            var handler=new SocketsHttpHandler {UseProxy=false,AllowAutoRedirect=false};
            if(trustRoot){
                var policy=new X509ChainPolicy {TrustMode=X509ChainTrustMode.CustomRootTrust,
                    RevocationMode=X509RevocationMode.NoCheck,VerificationFlags=X509VerificationFlags.NoFlag};
                // This ephemeral test CA has no CRL. Production SMTP keeps its default revocation validation.
                policy.CustomTrustStore.Add(Root);handler.SslOptions.CertificateChainPolicy=policy;
            }
            if(wrongName)handler.ConnectCallback=async (_,token)=>{
                var socket=new Socket(SocketType.Stream,ProtocolType.Tcp);
                try {await socket.ConnectAsync(IPAddress.Loopback,Address.Port,token);return new NetworkStream(socket,true);}
                catch {socket.Dispose();throw;}
            };
            return new HttpClient(handler){BaseAddress=wrongName?new Uri($"https://wrong-name.example.invalid:{Address.Port}"):Address};
        }
        public async ValueTask DisposeAsync()
        {await app.StopAsync();await app.DisposeAsync();leaf.Dispose();Root.Dispose();rootKey.Dispose();serverKey.Dispose();}
    }
    [Fact]
    public async Task Trusted_https_health_works_without_database_or_authentication_services()
    {
        await using var host=await TlsHost.Start(); using var client=host.Client();
        using var response=await ReadHealth();
        async Task<HttpResponseMessage> ReadHealth()
        {
            try {return await client.GetAsync("/api/health",TestContext.Current.CancellationToken);}
            catch(Exception error){throw new InvalidOperationException("Ephemeral test TLS failed. Server diagnostics: "+string.Join('\n',host.Logs.Messages),error);}
        }
        Assert.Equal(HttpStatusCode.OK,response.StatusCode);
        Assert.Equal("{\"status\":\"ok\"}",await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        Assert.Equal("no-store",response.Headers.CacheControl!.ToString());
        Assert.False(response.Headers.Contains("Set-Cookie"));
    }
    [Fact]
    public async Task An_untrusted_certificate_is_rejected_instead_of_bypassed()
    {
        await using var host=await TlsHost.Start(); using var client=host.Client(trustRoot:false);
        using var control=host.Client();
        using var valid=await control.GetAsync("/api/health",TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK,valid.StatusCode);
        await Assert.ThrowsAsync<HttpRequestException>(()=>client.GetAsync("/api/health",TestContext.Current.CancellationToken));
    }
    [Fact]
    public async Task Trusted_ca_does_not_allow_the_wrong_server_name()
    {
        await using var host=await TlsHost.Start();using var client=host.Client(wrongName:true);
        using var control=host.Client();
        using var valid=await control.GetAsync("/api/health",TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK,valid.StatusCode);
        await Assert.ThrowsAsync<HttpRequestException>(()=>client.GetAsync("/api/health",TestContext.Current.CancellationToken));
    }
}
