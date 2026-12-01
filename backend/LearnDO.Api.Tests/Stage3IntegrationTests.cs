using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

public sealed class Stage3IntegrationTests
{
    private static VerifyCodeRequest Verify(string email,CodeReceipt receipt,string code)=>new() {
        Email=email,RequestToken=receipt.RequestToken,Generation=receipt.Generation,Code=code
    };
    private static async Task<HttpResponseMessage> VerifyAndReset(AuthTestHost host,string email,CodeReceipt receipt,string code,
        string confirmPassword=AuthTestHost.NewPassword)
    {
        var response=await host.Post("/api/auth/password/verify",Verify(email,receipt,code));
        if (!response.IsSuccessStatusCode) return response;
        using (response)
        {
            var grant=(await response.Content.ReadFromJsonAsync<RecoveryGrantReceipt>(TestContext.Current.CancellationToken))!;
            return await host.Post("/api/auth/password/reset-verified",new VerifiedResetPasswordRequest {
                Email=email,RequestToken=receipt.RequestToken,Generation=receipt.Generation,RecoveryToken=grant.RecoveryToken,
                NewPassword=AuthTestHost.NewPassword,ConfirmNewPassword=confirmPassword
            });
        }
    }
    private static string Wrong(string code)=>(code[0]=='0'?'1':'0')+code[1..];

    [Fact]
    public async Task Register_verify_login_me_and_logout_are_real_http_and_mysql_operations()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();
        var profile=await host.Register(email);
        var login=await host.Login(email);
        Assert.Equal(profile.Id,login.User.Id);
        using(var me=await host.Me(login.Token)){
            Assert.Equal(HttpStatusCode.OK,me.StatusCode);
            Assert.Equal("no-store",me.Headers.CacheControl!.ToString());
            var own=(await me.Content.ReadFromJsonAsync<AccountProfile>(TestContext.Current.CancellationToken))!;
            Assert.Equal(profile.Id,own.Id);Assert.Equal(email,own.Email);
        }
        using(var logout=await host.Post("/api/auth/logout",new{},login.Token))
            Assert.Equal(HttpStatusCode.NoContent,logout.StatusCode);
        using(var me=await host.Me(login.Token))Assert.Equal(HttpStatusCode.Unauthorized,me.StatusCode);
        await using var db=host.Database();
        Assert.NotNull((await db.UserSessions.SingleAsync(s=>s.UserId==profile.Id,TestContext.Current.CancellationToken)).RevokedAt);
    }
    [Fact]
    public async Task Pending_registration_is_not_a_user_and_database_stores_no_raw_password_code_or_receipt()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();var receipt=await host.RequestRegistration(email);
        var code=host.Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal();
        await using var db=host.Database();
        Assert.False(await db.Users.AnyAsync(u=>u.Email==email,TestContext.Current.CancellationToken));
        var pending=await db.PendingRegistrations.SingleAsync(p=>p.Email==email,TestContext.Current.CancellationToken);
        Assert.True(pending.PasswordHash!=AuthTestHost.Password,"Raw password persisted.");
        Assert.Equal(32,pending.CodeMac.Length);Assert.Equal(32,pending.RequestTokenHash.Length);
        Assert.True(SessionTokenProtector.Verify(receipt.RequestToken,pending.RequestTokenHash));
        Assert.True(!Convert.ToHexString(pending.CodeMac).Contains(code),"Raw code persisted.");
        using var login=await host.Post("/api/auth/login",new{email,password=AuthTestHost.Password});
        Assert.Equal(HttpStatusCode.Unauthorized,login.StatusCode);
    }
    [Fact]
    public async Task Concurrent_verification_has_one_winner_and_a_consumed_code_cannot_be_reused()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();var receipt=await host.RequestRegistration(email);
        var request=Verify(email,receipt,host.Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal());
        var replies=await Task.WhenAll(host.Post("/api/auth/register/verify",request),host.Post("/api/auth/register/verify",request));
        try{
            Assert.Equal(1,replies.Count(r=>r.StatusCode==HttpStatusCode.OK));
            Assert.Equal(1,replies.Count(r=>r.StatusCode==HttpStatusCode.BadRequest));
        }finally{foreach(var reply in replies)reply.Dispose();}
        using var reuse=await host.Post("/api/auth/register/verify",request);
        Assert.Equal(HttpStatusCode.BadRequest,reuse.StatusCode);
        await using var db=host.Database();
        Assert.Equal(1,await db.Users.CountAsync(u=>u.Email==email,TestContext.Current.CancellationToken));
        var pending=await db.PendingRegistrations.SingleAsync(p=>p.Email==email,TestContext.Current.CancellationToken);
        Assert.NotNull(pending.ConsumedAt);Assert.Null(pending.PasswordHash);
    }
    [Fact]
    public async Task Resend_has_persisted_sixty_second_boundary_and_only_latest_generation_works()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();var receipt=await host.RequestRegistration(email);
        var oldCode=host.Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal();
        using(var cold=await host.Post("/api/auth/register/resend",new ResendCodeRequest {
            Email=email,RequestToken=receipt.RequestToken,Generation=receipt.Generation
        }))Assert.Equal(HttpStatusCode.TooManyRequests,cold.StatusCode);
        await host.Restart();
        using(var stillCold=await host.Post("/api/auth/register/resend",new ResendCodeRequest {
            Email=email,RequestToken=receipt.RequestToken,Generation=receipt.Generation
        }))Assert.Equal(HttpStatusCode.TooManyRequests,stillCold.StatusCode);
        await using(var db=host.Database()){
            var issued=(await db.PendingRegistrations.SingleAsync(p=>p.Email==email,TestContext.Current.CancellationToken)).IssuedAt;
            host.Clock.Set(AuthUtc.Read(issued).AddSeconds(60));
        }
        using var resend=await host.Post("/api/auth/register/resend",new ResendCodeRequest {
            Email=email,RequestToken=receipt.RequestToken,Generation=receipt.Generation
        });
        Assert.Equal(HttpStatusCode.OK,resend.StatusCode);
        var next=(await resend.Content.ReadFromJsonAsync<CodeReceipt>(TestContext.Current.CancellationToken))!;
        Assert.Equal(2,next.Generation);
        using(var stale=await host.Post("/api/auth/register/verify",Verify(email,receipt,oldCode)))
            Assert.Equal(HttpStatusCode.BadRequest,stale.StatusCode);
        using(var good=await host.Post("/api/auth/register/verify",Verify(email,next,
            host.Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal())))
            Assert.Equal(HttpStatusCode.OK,good.StatusCode);
    }
    [Fact]
    public async Task Five_wrong_attempts_survive_restart_and_refuse_a_later_correct_code()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();var receipt=await host.RequestRegistration(email);
        var code=host.Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal();
        for(var i=0;i<5;i++){using var bad=await host.Post("/api/auth/register/verify",Verify(email,receipt,Wrong(code)));Assert.Equal(HttpStatusCode.BadRequest,bad.StatusCode);}
        await host.Restart();
        using var goodTooLate=await host.Post("/api/auth/register/verify",Verify(email,receipt,code));
        Assert.Equal(HttpStatusCode.BadRequest,goodTooLate.StatusCode);
        await using var db=host.Database();
        Assert.Equal(5,(await db.PendingRegistrations.SingleAsync(p=>p.Email==email,TestContext.Current.CancellationToken)).FailedAttempts);
        Assert.False(await db.Users.AnyAsync(u=>u.Email==email,TestContext.Current.CancellationToken));
    }
    [Fact]
    public async Task Actual_datetime_round_trip_crosses_midnight_and_expires_at_exact_ten_minutes()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();var receipt=await host.RequestRegistration(email);
        var code=host.Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal();
        await using(var db=host.Database()){
            var p=await db.PendingRegistrations.SingleAsync(p=>p.Email==email,TestContext.Current.CancellationToken);
            Assert.Equal(DateTimeKind.Unspecified,p.IssuedAt.Kind);
            Assert.Equal(0,p.IssuedAt.Ticks%TimeSpan.TicksPerSecond);
            Assert.Equal(TimeSpan.FromMinutes(10),p.ExpiresAt-p.IssuedAt);
            Assert.NotEqual(p.IssuedAt.Date,p.ExpiresAt.Date);
            host.Clock.Set(AuthUtc.Read(p.ExpiresAt));
        }
        using(var expired=await host.Post("/api/auth/register/verify",Verify(email,receipt,code)))
            Assert.Equal(HttpStatusCode.BadRequest,expired.StatusCode);
        using var resend=await host.Post("/api/auth/register/resend",new ResendCodeRequest {
            Email=email,RequestToken=receipt.RequestToken,Generation=receipt.Generation
        });
        Assert.Equal(HttpStatusCode.OK,resend.StatusCode);
        var next=(await resend.Content.ReadFromJsonAsync<CodeReceipt>(TestContext.Current.CancellationToken))!;
        using var verified=await host.Post("/api/auth/register/verify",Verify(email,next,
            host.Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal()));
        Assert.Equal(HttpStatusCode.OK,verified.StatusCode);
    }
    [Fact]
    public async Task A_new_registration_attempt_cannot_be_confirmed_with_an_older_attempts_receipt()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();var first=await host.RequestRegistration(email);
        var firstCode=host.Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal();
        host.Clock.Advance(TimeSpan.FromSeconds(61));
        var second=await host.RequestRegistration(email,AuthTestHost.NewPassword,"Replacement Student");
        Assert.True(first.RequestToken!=second.RequestToken,"A new attempt reused the receipt.");
        using(var old=await host.Post("/api/auth/register/verify",Verify(email,first,firstCode)))
            Assert.Equal(HttpStatusCode.BadRequest,old.StatusCode);
        using(var good=await host.Post("/api/auth/register/verify",Verify(email,second,
            host.Mail.Last(email,EmailCodePurpose.RegistrationVerification).Code.Reveal())))
            Assert.Equal(HttpStatusCode.OK,good.StatusCode);
        using(var wrong=await host.Post("/api/auth/login",new{email,password=AuthTestHost.Password}))
            Assert.Equal(HttpStatusCode.Unauthorized,wrong.StatusCode);
        var login=await host.Login(email,AuthTestHost.NewPassword);
        Assert.Equal("Replacement Student",login.User.FullName);
    }
    [Fact]
    public async Task Unconfirmed_users_cannot_login_and_unknown_users_get_same_login_message()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();await host.DirectUser(email,false);
        using var unconfirmed=await host.Post("/api/auth/login",new{email,password=AuthTestHost.Password});
        using var unknown=await host.Post("/api/auth/login",new{email=host.NewEmail(),password=AuthTestHost.Password});
        Assert.Equal(HttpStatusCode.Unauthorized,unconfirmed.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,unknown.StatusCode);
        Assert.Equal(await unconfirmed.Content.ReadAsStringAsync(TestContext.Current.CancellationToken),await unknown.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
    }
    [Fact]
    public async Task Forgot_password_uses_same_response_shape_and_the_accounts_stored_address()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();await host.DirectUser(email.ToUpperInvariant(),true);
        var known=await host.Forgot(email);
        var missing=host.NewEmail();var unknown=await host.Forgot(missing);
        Assert.Equal(known.Message,unknown.Message);
        Assert.Equal(known.Generation,unknown.Generation);
        Assert.Equal(known.RequestToken.Length,unknown.RequestToken.Length);
        Assert.Equal(email.ToUpperInvariant(),host.Mail.Last(email,EmailCodePurpose.PasswordRecovery).Recipient);
        Assert.Equal(0,host.Mail.Count(missing));
    }
    [Fact]
    public async Task Reset_consumes_code_revokes_all_owners_sessions_and_preserves_another_accounts_session()
    {
        await using var host=await AuthTestHost.Start();
        var a=host.NewEmail();var b=host.NewEmail();
        await host.Register(a);await host.Register(b);
        var a1=await host.Login(a);var a2=await host.Login(a);var b1=await host.Login(b);
        var receipt=await host.Forgot(a);
        var code=host.Mail.Last(a,EmailCodePurpose.PasswordRecovery).Code.Reveal();
        using(var reset=await VerifyAndReset(host,a,receipt,code))Assert.Equal(HttpStatusCode.OK,reset.StatusCode);
        using(var reuse=await VerifyAndReset(host,a,receipt,code))Assert.Equal(HttpStatusCode.BadRequest,reuse.StatusCode);
        using(var me=await host.Me(a1.Token))Assert.Equal(HttpStatusCode.Unauthorized,me.StatusCode);
        using(var me=await host.Me(a2.Token))Assert.Equal(HttpStatusCode.Unauthorized,me.StatusCode);
        using(var me=await host.Me(b1.Token))Assert.Equal(HttpStatusCode.OK,me.StatusCode);
        using(var old=await host.Post("/api/auth/login",new{email=a,password=AuthTestHost.Password}))
            Assert.Equal(HttpStatusCode.Unauthorized,old.StatusCode);
        await host.Login(a,AuthTestHost.NewPassword);
    }
    [Fact]
    public async Task Concurrent_password_reset_consumes_the_challenge_once()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();await host.Register(email);
        var receipt=await host.Forgot(email);
        var code=host.Mail.Last(email,EmailCodePurpose.PasswordRecovery).Code.Reveal();
        var replies=await Task.WhenAll(VerifyAndReset(host,email,receipt,code),VerifyAndReset(host,email,receipt,code));
        try{Assert.Equal(1,replies.Count(r=>r.StatusCode==HttpStatusCode.OK));Assert.Equal(1,replies.Count(r=>r.StatusCode==HttpStatusCode.BadRequest));}
        finally{foreach(var reply in replies)reply.Dispose();}
    }
    [Fact]
    public async Task Recovery_attempt_limit_resend_and_original_attempt_binding_are_persisted()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();await host.Register(email);var receipt=await host.Forgot(email);
        var code=host.Mail.Last(email,EmailCodePurpose.PasswordRecovery).Code.Reveal();
        for(var i=0;i<5;i++){using var wrong=await VerifyAndReset(host,email,receipt,Wrong(code));Assert.Equal(HttpStatusCode.BadRequest,wrong.StatusCode);}
        await host.Restart();
        using(var locked=await VerifyAndReset(host,email,receipt,code))Assert.Equal(HttpStatusCode.BadRequest,locked.StatusCode);
        host.Clock.Advance(TimeSpan.FromSeconds(61));
        using var resend=await host.Post("/api/auth/password/resend",new ResendCodeRequest {Email=email,RequestToken=receipt.RequestToken,Generation=receipt.Generation});
        Assert.Equal(HttpStatusCode.OK,resend.StatusCode);
        var next=(await resend.Content.ReadFromJsonAsync<CodeReceipt>(TestContext.Current.CancellationToken))!;
        using(var stale=await VerifyAndReset(host,email,receipt,code))Assert.Equal(HttpStatusCode.BadRequest,stale.StatusCode);
        using(var good=await VerifyAndReset(host,email,next,host.Mail.Last(email,EmailCodePurpose.PasswordRecovery).Code.Reveal()))
            Assert.Equal(HttpStatusCode.OK,good.StatusCode);
    }
    [Fact]
    public async Task Wrong_account_receipts_cannot_confirm_or_reset_someone_else()
    {
        await using var host=await AuthTestHost.Start();
        var a=host.NewEmail();var b=host.NewEmail();
        var ar=await host.RequestRegistration(a);var br=await host.RequestRegistration(b);
        var ac=host.Mail.Last(a,EmailCodePurpose.RegistrationVerification).Code.Reveal();
        using(var crossed=await host.Post("/api/auth/register/verify",Verify(b,ar,ac)))Assert.Equal(HttpStatusCode.BadRequest,crossed.StatusCode);
        using(var av=await host.Post("/api/auth/register/verify",Verify(a,ar,ac)))Assert.Equal(HttpStatusCode.OK,av.StatusCode);
        using(var bv=await host.Post("/api/auth/register/verify",Verify(b,br,host.Mail.Last(b,EmailCodePurpose.RegistrationVerification).Code.Reveal())))Assert.Equal(HttpStatusCode.OK,bv.StatusCode);
        var recovery=await host.Forgot(a);
        using(var crossed=await VerifyAndReset(host,b,recovery,host.Mail.Last(a,EmailCodePurpose.PasswordRecovery).Code.Reveal()))
            Assert.Equal(HttpStatusCode.BadRequest,crossed.StatusCode);
        var login=await host.Login(a);
        using var me=await host.Me(login.Token,"?userId=999999");
        Assert.Equal(a,(await me.Content.ReadFromJsonAsync<AccountProfile>(TestContext.Current.CancellationToken))!.Email);
    }
    [Fact]
    public async Task Session_restoration_uses_persisted_hashes_after_server_restart()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();var profile=await host.Register(email);var login=await host.Login(email);
        await using(var db=host.Database()){
            var session=await db.UserSessions.SingleAsync(s=>s.UserId==profile.Id,TestContext.Current.CancellationToken);
            Assert.True(SessionTokenProtector.TryGetVerifier(login.Token,out var expected));
            Assert.Equal(expected,session.TokenHash);
            Assert.Equal(32,session.TokenHash.Length);
        }
        await host.Restart();
        using var me=await host.Me(login.Token);Assert.Equal(HttpStatusCode.OK,me.StatusCode);
    }
    [Fact]
    public async Task Idle_expiry_is_enforced_at_the_stored_deadline()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();await host.Register(email);var login=await host.Login(email);
        host.Clock.Set(login.IdleExpiresAt);
        using var me=await host.Me(login.Token);Assert.Equal(HttpStatusCode.Unauthorized,me.StatusCode);
    }
    [Fact]
    public async Task Touching_sessions_never_extends_the_original_absolute_deadline()
    {
        await using var host=await AuthTestHost.Start(new(){["StudentAuthentication:SessionAbsoluteLifetime"]="2.00:00:00"});
        var email=host.NewEmail();await host.Register(email);var login=await host.Login(email);
        for(var i=0;i<2;i++){host.Clock.Advance(TimeSpan.FromHours(18));using var me=await host.Me(login.Token);Assert.Equal(HttpStatusCode.OK,me.StatusCode);}
        await using(var db=host.Database()){
            var session=await db.UserSessions.SingleAsync(s=>s.UserId==login.User.Id,TestContext.Current.CancellationToken);
            Assert.Equal(login.AbsoluteExpiresAt,AuthUtc.Read(session.AbsoluteExpiresAt));
        }
        host.Clock.Set(login.AbsoluteExpiresAt);
        using var expired=await host.Me(login.Token);Assert.Equal(HttpStatusCode.Unauthorized,expired.StatusCode);
    }
    [Fact]
    public async Task Bad_tokens_and_anonymous_calls_never_get_account_data()
    {
        await using var host=await AuthTestHost.Start();
        using(var none=await host.Me(null))Assert.Equal(HttpStatusCode.Unauthorized,none.StatusCode);
        using(var malformed=await host.Me("not-a-token"))Assert.Equal(HttpStatusCode.Unauthorized,malformed.StatusCode);
        using(var unknown=await host.Me(SessionTokenProtector.Generate().Token.Reveal()))Assert.Equal(HttpStatusCode.Unauthorized,unknown.StatusCode);
    }
    [Fact]
    public async Task Email_delivery_failure_rolls_back_pending_changes_and_returns_no_secret()
    {
        await using var host=await AuthTestHost.Start();host.Mail.Fail=true;
        var email=host.NewEmail();
        using var failed=await host.Post("/api/auth/register",new{email,fullName="Test Student",password=AuthTestHost.Password});
        Assert.Equal(HttpStatusCode.ServiceUnavailable,failed.StatusCode);
        Assert.True(!(await failed.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).Contains(AuthTestHost.Password),"Password leaked in failure.");
        await using var db=host.Database();Assert.False(await db.PendingRegistrations.AnyAsync(p=>p.Email==email,TestContext.Current.CancellationToken));
    }
    [Fact]
    public async Task Unconfigured_delivery_never_claims_a_code_was_sent()
    {
        await using var host=await AuthTestHost.Start(unavailableMail:true);
        var email=host.NewEmail();
        using var failed=await host.Post("/api/auth/register",new{email,fullName="Test Student",password=AuthTestHost.Password});
        Assert.Equal(HttpStatusCode.ServiceUnavailable,failed.StatusCode);
        Assert.Equal(0,host.Screening.Calls);
        await using var db=host.Database();Assert.False(await db.PendingRegistrations.AnyAsync(p=>p.Email==email,TestContext.Current.CancellationToken));
    }
    [Fact]
    public async Task Disabled_live_default_returns_unavailable_without_creating_data()
    {
        await using var host=await AuthTestHost.Start(new(){["StudentAuthentication:Enabled"]="false"});
        var email=host.NewEmail();
        using(var failed=await host.Post("/api/auth/register",new{email,fullName="Test Student",password=AuthTestHost.Password}))
            Assert.Equal(HttpStatusCode.ServiceUnavailable,failed.StatusCode);
        using(var me=await host.Me(null))Assert.Equal(HttpStatusCode.ServiceUnavailable,me.StatusCode);
        await using var db=host.Database();Assert.False(await db.PendingRegistrations.AnyAsync(p=>p.Email==email,TestContext.Current.CancellationToken));
    }
    [Fact]
    public async Task Common_password_and_unavailable_screening_cannot_create_pending_attempts()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();host.Screening.Status=PasswordScreeningStatus.CommonOrCompromised;
        using(var bad=await host.Post("/api/auth/register",new{email,fullName="Test Student",password=AuthTestHost.Password}))
            Assert.Equal(HttpStatusCode.BadRequest,bad.StatusCode);
        host.Screening.Status=PasswordScreeningStatus.Unavailable;
        using(var unavailable=await host.Post("/api/auth/register",new{email,fullName="Test Student",password=AuthTestHost.Password}))
            Assert.Equal(HttpStatusCode.ServiceUnavailable,unavailable.StatusCode);
        await using var db=host.Database();Assert.False(await db.PendingRegistrations.AnyAsync(p=>p.Email==email,TestContext.Current.CancellationToken));
    }
    [Fact]
    public async Task Http_and_account_rate_limits_reject_excess_requests()
    {
        await using(var host=await AuthTestHost.Start(new(){["StudentAuthentication:CodeRequestsPerMinute"]="2"})){
            for(var i=0;i<2;i++){using var bad=await host.Post("/api/auth/register",new{});Assert.Equal(HttpStatusCode.BadRequest,bad.StatusCode);}
            using var limit=await host.Post("/api/auth/register",new{});
            Assert.Equal(HttpStatusCode.TooManyRequests,limit.StatusCode);Assert.NotNull(limit.Headers.RetryAfter);
        }
        await using(var host=await AuthTestHost.Start(new(){["StudentAuthentication:LoginAttemptsPerEmailPerMinute"]="2"})){
            var email=host.NewEmail();
            for(var i=0;i<2;i++){using var bad=await host.Post("/api/auth/login",new{email,password=AuthTestHost.Password});Assert.Equal(HttpStatusCode.Unauthorized,bad.StatusCode);}
            using var limit=await host.Post("/api/auth/login",new{email,password=AuthTestHost.Password});
            Assert.Equal(HttpStatusCode.TooManyRequests,limit.StatusCode);
        }
    }
    [Fact]
    public async Task Client_supplied_server_flags_are_rejected_and_sensitive_values_are_not_logged()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();
        using(var flags=await host.Post("/api/auth/register",new{email,fullName="Test",password=AuthTestHost.Password,emailConfirmedAt="2026-01-01"}))
            Assert.Equal(HttpStatusCode.BadRequest,flags.StatusCode);
        await host.Register(email);var login=await host.Login(email);
        var logs=string.Join("\n",host.Logs.Messages);
        Assert.True(!logs.Contains(AuthTestHost.Password),"Raw password logged.");
        Assert.True(!logs.Contains(login.Token),"Raw session credential logged.");
        using var me=await host.Me(login.Token);
        var body=await me.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.True(!body.Contains("password",StringComparison.OrdinalIgnoreCase)&&!body.Contains("tokenHash",StringComparison.OrdinalIgnoreCase),"Private auth state exposed by /me.");
    }
    [Fact]
    public async Task Password_confirmation_and_utc_recovery_expiry_are_enforced_without_consuming_a_good_code()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();await host.Register(email);var receipt=await host.Forgot(email);
        var code=host.Mail.Last(email,EmailCodePurpose.PasswordRecovery).Code.Reveal();
        using(var mismatch=await VerifyAndReset(host,email,receipt,code,"different"))Assert.Equal(HttpStatusCode.BadRequest,mismatch.StatusCode);
        await using(var db=host.Database()){
            var user=await db.Users.SingleAsync(u=>u.Email==email,TestContext.Current.CancellationToken);
            var challenge=await db.PasswordResetTokens.SingleAsync(p=>p.UserId==user.Id,TestContext.Current.CancellationToken);
            Assert.Equal(DateTimeKind.Unspecified,challenge.CreatedAt.Kind);
            Assert.Equal(0,challenge.CreatedAt.Ticks%TimeSpan.TicksPerSecond);
            host.Clock.Set(AuthUtc.Read(challenge.ExpiresAt));
        }
        using var expired=await VerifyAndReset(host,email,receipt,code);
        Assert.Equal(HttpStatusCode.BadRequest,expired.StatusCode);
        await host.Login(email);
    }
    [Fact]
    public async Task Unicode_normalization_is_consistent_in_registration_and_login()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();const string decomposed="Cafe\u0301 study passphrase with spaces";
        await host.Register(email,decomposed);
        await host.Login(email,decomposed.Normalize(System.Text.NormalizationForm.FormC));
    }

    [Fact]
    public async Task Concurrent_resends_issue_only_one_new_generation_and_one_message()
    {
        await using var host=await AuthTestHost.Start();
        var email=host.NewEmail();var receipt=await host.RequestRegistration(email);
        host.Clock.Advance(TimeSpan.FromSeconds(61));
        var request=new ResendCodeRequest {Email=email,RequestToken=receipt.RequestToken,Generation=receipt.Generation};
        var replies=await Task.WhenAll(host.Post("/api/auth/register/resend",request),host.Post("/api/auth/register/resend",request));
        try {
            Assert.Equal(1,replies.Count(r=>r.StatusCode==HttpStatusCode.OK));
            Assert.Equal(1,replies.Count(r=>r.StatusCode==HttpStatusCode.BadRequest));
        }finally{foreach(var response in replies)response.Dispose();}
        Assert.Equal(2,host.Mail.Count(email));
        await using var db=host.Database();
        Assert.Equal(2,(await db.PendingRegistrations.SingleAsync(p=>p.Email==email,TestContext.Current.CancellationToken)).Generation);
    }
    [Fact]
    public async Task Actual_application_entry_point_preserves_health_and_keeps_unactivated_auth_closed()
    {
        await using var guard=await AuthTestHost.Start();
        var info=new System.Diagnostics.ProcessStartInfo("dotnet") {
            UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,
            WorkingDirectory=AppContext.BaseDirectory
        };
        info.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory,"LearnDO.Api.dll"));
        info.Environment["ASPNETCORE_ENVIRONMENT"]="Production";
        info.Environment["DOTNET_ENVIRONMENT"]="Production";
        info.Environment["ASPNETCORE_URLS"]="http://127.0.0.1:0";
        info.Environment["ConnectionStrings__DefaultConnection"]=Environment.GetEnvironmentVariable("LEARNDO_AUTH_TEST_CONNECTION")!;
        info.Environment["StudentAuthentication__Enabled"]="false";
        var ready=new TaskCompletionSource<Uri>(TaskCreationOptions.RunContinuationsAsynchronously);
        using var process=new System.Diagnostics.Process {StartInfo=info};
        process.OutputDataReceived+=(_,e)=>{
            if(e.Data is not null){
                var match=System.Text.RegularExpressions.Regex.Match(e.Data,@"Now listening on: (http://127\.0\.0\.1:\d+)");
                if(match.Success)ready.TrySetResult(new Uri(match.Groups[1].Value));
            }
        };
        process.ErrorDataReceived+=(_,_)=>{};
        try {
            Assert.True(process.Start(),"The isolated application process did not start.");
            process.BeginOutputReadLine();process.BeginErrorReadLine();
            var address=await ready.Task.WaitAsync(TimeSpan.FromSeconds(15),TestContext.Current.CancellationToken);
            using var client=new HttpClient {BaseAddress=address};
            using var health=await client.GetAsync("/api/health/db",TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.OK,health.StatusCode);
            using var disabled=await client.PostAsJsonAsync("/api/auth/register",new{},TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.ServiceUnavailable,disabled.StatusCode);
        }
        finally {
            if(!process.HasExited)process.Kill(entireProcessTree:true);
            await process.WaitForExitAsync(CancellationToken.None);
        }
    }

}
