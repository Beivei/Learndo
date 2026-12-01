using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using MySqlConnector;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

internal sealed class AuthTestClock : TimeProvider
{
    private long ticks = new DateTimeOffset(2026,11,3,23,59,59,TimeSpan.Zero).AddTicks(9_999_990).Ticks;
    public override DateTimeOffset GetUtcNow() => new(Interlocked.Read(ref ticks),TimeSpan.Zero);
    public void Advance(TimeSpan amount) => Interlocked.Add(ref ticks,amount.Ticks);
    public void Set(DateTimeOffset time) => Interlocked.Exchange(ref ticks,time.UtcTicks);
}
internal sealed class TestMail : IEmailCodeSender
{
    private readonly ConcurrentQueue<EmailCodeDelivery> sent = new();
    public bool IsConfigured => true;
    public bool Fail { get; set; }
    public Task SendAsync(EmailCodeDelivery message,CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (Fail) throw new InvalidOperationException("Test sender failure; input must not be echoed: "+message.Code.Reveal());
        sent.Enqueue(message);return Task.CompletedTask;
    }
    public EmailCodeDelivery Last(string email,EmailCodePurpose purpose) =>
        sent.Last(m=>string.Equals(m.Recipient,email,StringComparison.OrdinalIgnoreCase)&&m.Purpose==purpose);
    public int Count(string email) => sent.Count(m=>string.Equals(m.Recipient,email,StringComparison.OrdinalIgnoreCase));
}
internal sealed class TestScreening : ICompromisedPasswordChecker
{
    public PasswordScreeningStatus Status { get; set; } = PasswordScreeningStatus.NotFound;
    public int Calls;
    public ValueTask<PasswordScreeningStatus> CheckAsync(string candidate,CancellationToken token)
    { Interlocked.Increment(ref Calls);token.ThrowIfCancellationRequested();return ValueTask.FromResult(Status); }
}
internal sealed class CaptureLogs : ILoggerProvider
{
    public ConcurrentQueue<string> Messages { get; } = new();
    public ILogger CreateLogger(string categoryName)=>new Entry(Messages);
    public void Dispose() { }
    private sealed class Entry(ConcurrentQueue<string> messages) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state)where TState:notnull=>null;
        public bool IsEnabled(LogLevel logLevel)=>true;
        public void Log<TState>(LogLevel logLevel,EventId eventId,TState state,Exception? exception,Func<TState,Exception?,string> formatter)
        { messages.Enqueue(formatter(state,exception)); }
    }
}
internal sealed class AuthTestHost : IAsyncDisposable
{
    public const string Password = "Learning safely with a long passphrase 42!";
    public const string NewPassword = "Another private long study passphrase 73!";
    private readonly string connection;
    private readonly string prefix = "ld_s3_"+Guid.NewGuid().ToString("N")+"_";
    private readonly HashSet<string> ownedEmails = new(StringComparer.OrdinalIgnoreCase);
    private readonly byte[] key = RandomNumberGenerator.GetBytes(32);
    private readonly Dictionary<string,string?> overrides;
    private readonly bool unavailableMail;
    private int number;
    private static readonly object LedgerGate = new();
    private WebApplication app = null!;
    public HttpClient Client { get; private set; } = null!;
    public AuthTestClock Clock { get; } = new();
    public TestMail Mail { get; } = new();
    public TestScreening Screening { get; } = new();
    public CaptureLogs Logs { get; } = new();
    private AuthTestHost(string connection,Dictionary<string,string?>? overrides,bool unavailableMail)
    {this.connection=connection;this.overrides=overrides??new();this.unavailableMail=unavailableMail;}
    public static async Task<AuthTestHost> Start(Dictionary<string,string?>? overrides=null,bool unavailableMail=false)
    {
        var value=Environment.GetEnvironmentVariable("LEARNDO_AUTH_TEST_CONNECTION");
        Assert.SkipUnless(!string.IsNullOrEmpty(value),"Isolated MySQL integration opt-in is absent; no default/live connection is used.");
        var expected=Environment.GetEnvironmentVariable("LEARNDO_AUTH_TEST_DATABASE");
        var ledger=Environment.GetEnvironmentVariable("LEARNDO_AUTH_TEST_LEDGER");
        Assert.True(!string.IsNullOrEmpty(ledger)&&Path.IsPathFullyQualified(ledger)
            &&Path.GetFileName(ledger)=="test-fixtures.jsonl"&&Directory.Exists(Path.GetDirectoryName(ledger)),
            "A separate fixture-ownership ledger is required before database writes.");
        var b=new MySqlConnectionStringBuilder(value);
        Assert.True(!string.IsNullOrEmpty(expected)&&expected!="learndo"&&expected.StartsWith("learndo_auth",StringComparison.Ordinal)
            && b.Database==expected && b.Server is "localhost" or "127.0.0.1" && (b.Port==3306 || b.Port==13387 && b.Server=="127.0.0.1" && b.Database=="learndo_auth_retirement" && b.UserID=="ld_auth_retirement" && !b.Pooling && !b.AllowLoadLocalInfile)
            && b.UserID.StartsWith("ld_auth",StringComparison.Ordinal),"Refused a non-isolated integration connection.");
        var host=new AuthTestHost(value!,overrides,unavailableMail);
        try {await host.StartServer();return host;}
        catch {await host.DisposeAsync();throw;}
    }
    private async Task StartServer()
    {
        var builder=WebApplication.CreateBuilder(new WebApplicationOptions {
            EnvironmentName="Testing",ContentRootPath=AppContext.BaseDirectory,
            ApplicationName=typeof(StudentAuthRegistration).Assembly.FullName
        });
        builder.WebHost.UseKestrel().UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();builder.Logging.AddProvider(Logs);
        var config=new Dictionary<string,string?> {
            ["ConnectionStrings:DefaultConnection"]=connection,
            ["StudentAuthentication:Enabled"]="true",["StudentAuthentication:ActivationPoliciesConfirmed"]="true",
            ["StudentAuthentication:AllowIsolatedTestHttp"]="true",["StudentAuthentication:CodeKeyId"]="test-v1",
            ["StudentAuthentication:CodeKeyBase64"]=Convert.ToBase64String(key),
            ["StudentAuthentication:CodeRequestsPerMinute"]="10000",["StudentAuthentication:LoginRequestsPerMinute"]="10000",
            ["StudentAuthentication:LoginAttemptsPerEmailPerMinute"]="1000"
        };
        foreach(var item in overrides)config[item.Key]=item.Value;
        builder.Configuration.AddInMemoryCollection(config);
        builder.Services.AddDbContext<AppDbContext>(o=>o.UseMySql(connection,new MySqlServerVersion(new Version(8,0,46))));
        builder.Services.AddSingleton<TimeProvider>(Clock);
        if(!unavailableMail)builder.Services.AddSingleton<IEmailCodeSender>(Mail);
        builder.Services.AddSingleton<ICompromisedPasswordChecker>(Screening);
        builder.Services.AddStudentAuthentication(builder.Configuration,builder.Environment);
        builder.Services.AddScoped<StudentTaskService>();
        builder.Services.AddScoped<StudentScheduleService>();
        builder.Services.AddScoped<StudentShopService>();
        builder.Services.AddScoped<StudentProfileService>();
        builder.Services.AddScoped<StudentFocusService>();
        builder.Services.AddScoped<StudentMoodService>();
        builder.Services.AddScoped<CustomGroupService>();
        app=builder.Build();app.UseStudentAuthentication();app.MapStudentAuthentication();
        app.MapStudentTasks();
        app.MapStudentFeatures();
        await app.StartAsync();
        var address=app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single();
        Client=new HttpClient {BaseAddress=new Uri(address),Timeout=TimeSpan.FromSeconds(30)};
    }
    public async Task Restart()
    {
        Client.Dispose();await app.StopAsync();await app.DisposeAsync();
        await StartServer();
    }
    public string NewEmail()
    {
        var email=prefix+Interlocked.Increment(ref number)+"@example.invalid";
        lock(LedgerGate)File.AppendAllText(Environment.GetEnvironmentVariable("LEARNDO_AUTH_TEST_LEDGER")!,
            System.Text.Json.JsonSerializer.Serialize(new {FixturePrefix=prefix,Email=email,RecordedUtc=DateTimeOffset.UtcNow})+"\n");
        ownedEmails.Add(email);return email;
    }
    public AppDbContext Database()=>new(new DbContextOptionsBuilder<AppDbContext>()
        .UseMySql(connection,new MySqlServerVersion(new Version(8,0,46))).Options);
    public async Task<HttpResponseMessage> Post(string path,object body,string? bearer=null)
    {
        using var request=new HttpRequestMessage(HttpMethod.Post,path){Content=JsonContent.Create(body)};
        if(bearer is not null)request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",bearer);
        return await Client.SendAsync(request);
    }
    public async Task<HttpResponseMessage> Me(string? bearer,string suffix="")
    {
        using var request=new HttpRequestMessage(HttpMethod.Get,"/api/auth/me"+suffix);
        if(bearer is not null)request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",bearer);
        return await Client.SendAsync(request);
    }
    public async Task<CodeReceipt> RequestRegistration(string email,string password=Password,string name="Test Student")
    {
        using var response=await Post("/api/auth/register",new {email,password,fullName=name});
        Assert.Equal(System.Net.HttpStatusCode.Accepted,response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<CodeReceipt>())!;
    }
    public async Task<AccountProfile> Register(string email,string password=Password)
    {
        var receipt=await RequestRegistration(email,password);
        using var verify=await Post("/api/auth/register/verify",new {
            email,requestToken=receipt.RequestToken,generation=receipt.Generation,
            code=Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal()
        });
        Assert.Equal(System.Net.HttpStatusCode.OK,verify.StatusCode);
        return (await verify.Content.ReadFromJsonAsync<AccountProfile>())!;
    }
    public async Task<LoginResponse> Login(string email,string password=Password)
    {
        using var response=await Post("/api/auth/login",new {email,password});
        Assert.Equal(System.Net.HttpStatusCode.OK,response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<LoginResponse>())!;
    }
    public async Task<CodeReceipt> Forgot(string email)
    {
        using var response=await Post("/api/auth/password/forgot",new {email});
        Assert.Equal(System.Net.HttpStatusCode.Accepted,response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<CodeReceipt>())!;
    }
    public async Task<User> DirectUser(string email,bool confirmed)
    {
        using var scope=app.Services.CreateScope();
        var hash=await scope.ServiceProvider.GetRequiredService<PasswordHashing>().HashNewAsync(new User(),Password);
        await using var db=Database();
        var user=new User {Email=email,FullName="Isolated Fixture",PasswordHash=hash.Reveal(),
            CreatedAt=AuthUtc.Now(Clock),EmailConfirmedAt=confirmed?AuthUtc.Now(Clock):null};
        db.Users.Add(user);await db.SaveChangesAsync();return user;
    }
    public async ValueTask DisposeAsync()
    {
        if(Client is not null)Client.Dispose();
        if(app is not null){await app.StopAsync();await app.DisposeAsync();}
        if(ownedEmails.Count>0){
            await using var db=Database();
            var emails=ownedEmails.ToArray();
            Assert.True(emails.All(e=>e.StartsWith(prefix,StringComparison.Ordinal)&&e.EndsWith("@example.invalid",StringComparison.Ordinal)),
                "Cleanup refused any email not created by this fixture.");
            var ids=await db.Users.Where(u=>Enumerable.Contains(emails,u.Email)).Select(u=>u.Id).ToArrayAsync();
            // Delete only precisely owned users (their auth children cascade) and
            // precisely owned pending rows. No table reset, broad LIKE or TRUNCATE.
            await db.CustomGroups.Where(g=>Enumerable.Contains(ids,g.OwnerUserId)).ExecuteDeleteAsync();
            await db.Users.Where(u=>Enumerable.Contains(ids,u.Id)).ExecuteDeleteAsync();
            await db.PendingRegistrations.Where(p=>Enumerable.Contains(emails,p.Email)).ExecuteDeleteAsync();
            Assert.False(await db.Users.AnyAsync(u=>Enumerable.Contains(ids,u.Id)));
            Assert.False(await db.PendingRegistrations.AnyAsync(p=>Enumerable.Contains(emails,p.Email)));
            Assert.False(await db.UserSessions.AnyAsync(s=>Enumerable.Contains(ids,s.UserId)));
            Assert.False(await db.PasswordResetTokens.AnyAsync(p=>Enumerable.Contains(ids,p.UserId)));
        }
        CryptographicOperations.ZeroMemory(key);
    }
}

