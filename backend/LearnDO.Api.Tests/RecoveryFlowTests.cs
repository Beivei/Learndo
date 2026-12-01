using System.Net;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Tests.Stage3;
using Microsoft.EntityFrameworkCore;
using Xunit;
namespace LearnDO.Api.Tests;
// Guarded integration suite, excluded from the offline runner. Uses explicit opt-in
// synthetic host/fixture ledger; it must never run on production or recovery data.
[Trait("Database","Required")]
public sealed partial class RecoveryFlowTests
{
    private static object Code(string email,CodeReceipt r,string code)=>new{email,requestToken=r.RequestToken,generation=r.Generation,code};
    private static object Reset(string email,CodeReceipt r,string ticket,string password=AuthTestHost.NewPassword)=>
        new{email,requestToken=r.RequestToken,generation=r.Generation,recoveryToken=ticket,newPassword=password,confirmNewPassword=password};
    private static async Task<RecoveryGrantReceipt> Verify(AuthTestHost h,string email,CodeReceipt r)
    {
        using var response=await h.Post("/api/auth/password/verify",Code(email,r,h.Mail.Last(email,EmailCodePurpose.PasswordRecovery).Code.Reveal()));
        Assert.Equal(HttpStatusCode.OK,response.StatusCode);return (await response.Content.ReadFromJsonAsync<RecoveryGrantReceipt>())!;
    }
    [Fact] public async Task Verification_does_not_consume_reset_attempts_or_change_expiry_and_success_revokes_only_owner()
    {
        await using var h=await AuthTestHost.Start();var a=h.NewEmail();var b=h.NewEmail();await h.Register(a);await h.Register(b);var sa=await h.Login(a);var sb=await h.Login(b);var r=await h.Forgot(a);var ticket=await Verify(h,a,r);
        await using(var db=h.Database()){var row=await db.PasswordResetTokens.SingleAsync(x=>x.User.Email==a,TestContext.Current.CancellationToken);Assert.Null(row.UsedAt);Assert.Equal(0,row.FailedAttempts);Assert.Equal(row.CreatedAt.AddMinutes(10),row.ExpiresAt);}
        using(var reset=await h.Post("/api/auth/password/reset-verified",Reset(a,r,ticket.RecoveryToken)))Assert.Equal(HttpStatusCode.OK,reset.StatusCode);
        using(var replay=await h.Post("/api/auth/password/reset-verified",Reset(a,r,ticket.RecoveryToken)))Assert.Equal(HttpStatusCode.BadRequest,replay.StatusCode);
        using(var me=await h.Me(sa.Token))Assert.Equal(HttpStatusCode.Unauthorized,me.StatusCode);using(var me=await h.Me(sb.Token))Assert.Equal(HttpStatusCode.OK,me.StatusCode);await h.Login(a,AuthTestHost.NewPassword);
        var logs=string.Join("\n",h.Logs.Messages);Assert.DoesNotContain(ticket.RecoveryToken,logs);Assert.DoesNotContain(AuthTestHost.NewPassword,logs);
    }
    [Fact] public async Task Concurrent_verified_reset_consumes_once()
    {
        await using var h=await AuthTestHost.Start();var email=h.NewEmail();await h.Register(email);var r=await h.Forgot(email);var a=await Verify(h,email,r);var b=await Verify(h,email,r);
        var replies=await Task.WhenAll(h.Post("/api/auth/password/reset-verified",Reset(email,r,a.RecoveryToken)),h.Post("/api/auth/password/reset-verified",Reset(email,r,b.RecoveryToken)));
        try{Assert.Equal(1,replies.Count(x=>x.StatusCode==HttpStatusCode.OK));Assert.Equal(1,replies.Count(x=>x.StatusCode==HttpStatusCode.BadRequest));}finally{foreach(var reply in replies)reply.Dispose();}
    }
    [Fact] public async Task Wrong_code_verification_shares_the_persisted_attempt_budget()
    {
        await using var h=await AuthTestHost.Start();var email=h.NewEmail();await h.Register(email);var r=await h.Forgot(email);var code=h.Mail.Last(email,EmailCodePurpose.PasswordRecovery).Code.Reveal();var wrong=code=="000000"?"000001":"000000";
        for(int i=0;i<5;i++){using var reply=await h.Post("/api/auth/password/verify",Code(email,r,wrong));Assert.Equal(HttpStatusCode.BadRequest,reply.StatusCode);}
        await h.Restart();using var locked=await h.Post("/api/auth/password/verify",Code(email,r,code));Assert.Equal(HttpStatusCode.BadRequest,locked.StatusCode);
        await using var db=h.Database();Assert.Equal(5,(await db.PasswordResetTokens.SingleAsync(x=>x.User.Email==email,TestContext.Current.CancellationToken)).FailedAttempts);
    }
    [Fact] public async Task Resend_and_restart_invalidate_old_tickets_and_expiry_policy_failure_preserves_authorization()
    {
        await using var h=await AuthTestHost.Start();var email=h.NewEmail();await h.Register(email);var r=await h.Forgot(email);var ticket=await Verify(h,email,r);
        using(var bad=await h.Post("/api/auth/password/reset-verified",Reset(email,r,ticket.RecoveryToken,"short")))Assert.Equal(HttpStatusCode.BadRequest,bad.StatusCode);
        h.Clock.Advance(TimeSpan.FromSeconds(61));using(var resend=await h.Post("/api/auth/password/resend",new{email,requestToken=r.RequestToken,generation=r.Generation}))Assert.Equal(HttpStatusCode.OK,resend.StatusCode);
        using(var old=await h.Post("/api/auth/password/reset-verified",Reset(email,r,ticket.RecoveryToken)))Assert.Equal(HttpStatusCode.BadRequest,old.StatusCode);
        h.Clock.Advance(TimeSpan.FromSeconds(61));var next=await h.Forgot(email);var nextTicket=await Verify(h,email,next);h.Clock.Set(nextTicket.ExpiresAt);
        using(var expired=await h.Post("/api/auth/password/reset-verified",Reset(email,next,nextTicket.RecoveryToken)))Assert.Equal(HttpStatusCode.BadRequest,expired.StatusCode);
        await using var db=h.Database();Assert.All(await db.PasswordResetTokens.Where(x=>x.User.Email==email).ToListAsync(TestContext.Current.CancellationToken),x=>Assert.Null(x.UsedAt));
    }
    [Fact] public async Task Crossed_owner_unknown_receipt_and_client_verified_flag_fail_closed()
    {
        await using var h=await AuthTestHost.Start();var a=h.NewEmail();var b=h.NewEmail();await h.Register(a);await h.Register(b);var r=await h.Forgot(a);var t=await Verify(h,a,r);
        using(var wrong=await h.Post("/api/auth/password/reset-verified",Reset(b,r,t.RecoveryToken)))Assert.Equal(HttpStatusCode.BadRequest,wrong.StatusCode);
        using(var forged=await h.Post("/api/auth/password/reset-verified",new{email=a,verified=true,newPassword=AuthTestHost.NewPassword}))Assert.Equal(HttpStatusCode.BadRequest,forged.StatusCode);
        using var unknown=await h.Post("/api/auth/password/verify",Code(h.NewEmail(),r,"000000"));Assert.Equal(HttpStatusCode.BadRequest,unknown.StatusCode);
    }

    [Fact] public async Task Correct_verification_keeps_four_failures_and_a_fifth_wrong_verification_invalidates_existing_tickets()
    {
        await using var h=await AuthTestHost.Start();var email=h.NewEmail();await h.Register(email);var r=await h.Forgot(email);var code=h.Mail.Last(email,EmailCodePurpose.PasswordRecovery).Code.Reveal();var wrong=code=="000000"?"000001":"000000";
        for(int i=0;i<4;i++){using var bad=await h.Post("/api/auth/password/verify",Code(email,r,wrong));Assert.Equal(HttpStatusCode.BadRequest,bad.StatusCode);}
        var t=await Verify(h,email,r);
        await using(var db=h.Database())Assert.Equal(4,(await db.PasswordResetTokens.SingleAsync(x=>x.User.Email==email,TestContext.Current.CancellationToken)).FailedAttempts);
        using(var bad=await h.Post("/api/auth/password/verify",Code(email,r,wrong)))Assert.Equal(HttpStatusCode.BadRequest,bad.StatusCode);
        using var rejected=await h.Post("/api/auth/password/reset-verified",Reset(email,r,t.RecoveryToken));Assert.Equal(HttpStatusCode.BadRequest,rejected.StatusCode);
    }
    private sealed class AdvancingScreening(AuthTestClock clock,TimeSpan delay):ICompromisedPasswordChecker
    {
        public ValueTask<PasswordScreeningStatus> CheckAsync(string value,CancellationToken token){token.ThrowIfCancellationRequested();clock.Advance(delay);return ValueTask.FromResult(PasswordScreeningStatus.NotFound);}
    }
    [Fact] public async Task Expiry_during_password_screening_cannot_commit_a_password_or_revoke_sessions()
    {
        var ct=TestContext.Current.CancellationToken;
        await using var h=await AuthTestHost.Start();var email=h.NewEmail();var account=await h.Register(email);var session=await h.Login(email);
        var key=System.Security.Cryptography.SHA256.HashData("synthetic deadline test only"u8);
        var options=new StudentAuthOptions{CodeKeyId="deadline-test",CodeKeyBase64=Convert.ToBase64String(key)};
        using var codes=new EmailCodeProtector(new EmailCodeOptions{CurrentKeyId=options.CodeKeyId},new Dictionary<string,byte[]>{{options.CodeKeyId,key}},h.Clock);
        using var grants=new RecoveryGrantProtector(options.CodeKeyId,key,h.Clock);using var limiter=new LoginAttemptLimiter(options);
        var credential=SessionTokenProtector.Generate();var stamp=AuthUtc.CodeNow(h.Clock);
        await using var db=h.Database();var original=(await db.Users.AsNoTracking().SingleAsync(x=>x.Id==account.Id,ct)).PasswordHash;
        var row=new LearnDO.Api.Models.PasswordResetToken{UserId=account.Id,Purpose=EmailCodePurpose.PasswordRecovery,RequestTokenHash=credential.ExportVerifier(),Generation=1,CodeKeyId=options.CodeKeyId,CreatedAt=stamp,ExpiresAt=stamp.AddMinutes(10),CodeHash="temporary"};
        db.PasswordResetTokens.Add(row);await db.SaveChangesAsync(ct);
        var binding=new EmailCodeBinding(EmailCodePurpose.PasswordRecovery,email,"recovery:"+row.Id+":"+Convert.ToHexString(row.RequestTokenHash),1);var issued=codes.Issue(binding);
        row.CodeHash=Convert.ToBase64String(issued.Proof.ExportVerifier());await db.SaveChangesAsync(ct);
        var grant=grants.Issue(new(account.Id,row.Id,email,row.RequestTokenHash,1,AuthUtc.Read(row.CreatedAt),AuthUtc.Read(row.ExpiresAt)));
        var passwords=new PasswordHashing(new PasswordHashingOptions(),new AuthPasswordPolicy(options.PasswordPolicy(),new AdvancingScreening(h.Clock,TimeSpan.FromMinutes(5))));
        var service=new StudentAuthService(db,new AuthIdentityTransaction(db,Microsoft.Extensions.Logging.Abstractions.NullLogger<AuthIdentityTransaction>.Instance),options,passwords,codes,new SessionExpiryPolicy(options.SessionPolicy(),h.Clock),h.Clock,h.Mail,limiter,new DummyPasswordHash());
        var refusal=await Assert.ThrowsAsync<AuthApiException>(async()=>{
            await service.ResetVerifiedAsync(new(){Email=email,RequestToken=credential.Token.Reveal(),Generation=1,RecoveryToken=grant.Token.Reveal(),NewPassword=AuthTestHost.NewPassword,ConfirmNewPassword=AuthTestHost.NewPassword},ct);
        });
        Assert.Equal("recovery_expired",refusal.Code);
        await using var check=h.Database();Assert.Equal(original,(await check.Users.SingleAsync(x=>x.Id==account.Id,ct)).PasswordHash);Assert.Null((await check.PasswordResetTokens.SingleAsync(x=>x.Id==row.Id,ct)).UsedAt);Assert.Null((await check.UserSessions.SingleAsync(x=>x.UserId==account.Id,ct)).RevokedAt);
    }
}
