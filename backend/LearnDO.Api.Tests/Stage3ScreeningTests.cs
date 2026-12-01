using System.Net;
using System.Security.Cryptography;
using System.Text;
using LearnDO.Api.Authentication;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

public sealed class Stage3ScreeningTests
{
    private sealed class Handler(Func<HttpRequestMessage,CancellationToken,Task<HttpResponseMessage>> action) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token)=>action(request,token);
    }
    private const string Candidate="A synthetic long passphrase for screening";
    [Fact]
    public async Task Range_request_sends_only_five_hash_characters_and_requests_padding()
    {
        var hash=Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(Candidate)));
        using var client=new HttpClient(new Handler((request,_)=>{
            Assert.Equal("https",request.RequestUri!.Scheme);
            Assert.Equal("api.pwnedpasswords.com",request.RequestUri.Host);
            Assert.Equal("/range/"+hash[..5],request.RequestUri.AbsolutePath);
            Assert.Equal("true",request.Headers.GetValues("Add-Padding").Single());
            Assert.True(!request.ToString().Contains(Candidate),"Password sent to range service.");
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(hash[5..]+":5\r\n")});
        }));
        using var checker=new PwnedPasswordChecker(client);
        Assert.Equal(PasswordScreeningStatus.CommonOrCompromised,await checker.CheckAsync(Candidate,TestContext.Current.CancellationToken));
    }
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Nonmatching_hashes_and_zero_count_padding_are_not_breaches(bool padding)
    {
        var hash=Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(Candidate)));
        var suffix=padding?hash[5..]:new string(hash[5]=='A'?'B':'A',35);
        using var client=new HttpClient(new Handler((_,_)=>Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){
            Content=new StringContent(suffix+(padding?":0":":12")+"\r\n")
        })));
        using var checker=new PwnedPasswordChecker(client);
        Assert.Equal(PasswordScreeningStatus.NotFound,await checker.CheckAsync(Candidate,TestContext.Current.CancellationToken));
    }
    [Theory]
    [InlineData("")]
    [InlineData("malformed")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:invalid")]
    public async Task Missing_or_malformed_responses_fail_closed(string body)
    {
        using var client=new HttpClient(new Handler((_,_)=>Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(body)})));
        using var checker=new PwnedPasswordChecker(client);
        Assert.Equal(PasswordScreeningStatus.Unavailable,await checker.CheckAsync(Candidate,TestContext.Current.CancellationToken));
    }
    [Fact]
    public async Task Service_failure_does_not_accept_a_new_password()
    {
        using var client=new HttpClient(new Handler((_,_)=>Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable))));
        using var checker=new PwnedPasswordChecker(client);
        var policy=new AuthPasswordPolicy(new PasswordPolicyOptions {MaximumCodePoints=128,Normalization=PasswordNormalizationMode.UnicodeNfc},checker);
        var error=await Assert.ThrowsAsync<PasswordPolicyException>(async()=>await policy.PrepareNewAsync(Candidate,TestContext.Current.CancellationToken));
        Assert.Equal(PasswordFailure.ScreeningUnavailable,error.Failure);
    }
    [Fact]
    public async Task Transport_exception_does_not_leak_its_candidate_or_claim_success()
    {
        using var client=new HttpClient(new Handler((_,_)=>throw new InvalidOperationException(Candidate)));
        using var checker=new PwnedPasswordChecker(client);
        Assert.Equal(PasswordScreeningStatus.Unavailable,await checker.CheckAsync(Candidate,TestContext.Current.CancellationToken));
    }
}

