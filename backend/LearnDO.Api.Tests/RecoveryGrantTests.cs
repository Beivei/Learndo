using System.Security.Cryptography;
using LearnDO.Api.Authentication;
using Xunit;
namespace LearnDO.Api.Tests;
public sealed class RecoveryGrantTests
{
    private sealed class Clock : TimeProvider { public DateTimeOffset Now=new(2026,11,17,0,0,0,TimeSpan.Zero); public override DateTimeOffset GetUtcNow()=>Now; }
    private static readonly byte[] Key=Enumerable.Range(1,32).Select(i=>(byte)i).ToArray();
    private static RecoveryGrantBinding Binding(Clock c)=>new(7,11,"synthetic@example.invalid",SHA256.HashData("receipt"u8),2,c.Now,c.Now.AddMinutes(10));
    private static RecoveryGrantState Active=>new(false,false,0);
    [Fact] public void Ticket_is_reset_only_and_contains_no_email_or_raw_code()
    {
        var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);var b=Binding(c);var t=p.Issue(b);
        Assert.StartsWith("ldr1_",t.Token.Reveal());Assert.False(SessionTokenProtector.TryGetVerifier(t.Token.Reveal(),out _));
        Assert.Equal(RecoveryGrantResult.Valid,p.Verify(t.Token.Reveal(),b,Active));
        Assert.DoesNotContain(b.Email,t.Token.Reveal());Assert.DoesNotContain(t.Token.Reveal(),t.ToString());
        Assert.DoesNotContain(b.Email,b.ToString());Assert.DoesNotContain(t.Token.Reveal(),new RecoveryGrantReceipt(t.Token.Reveal(),c.Now,t.ExpiresAt).ToString());
        Assert.Equal("AuthRequest [REDACTED]",new VerifiedResetPasswordRequest{RecoveryToken=t.Token.Reveal(),NewPassword="SYNTHETIC_PRIVATE"}.ToString());
    }
    [Theory][InlineData(0)][InlineData(4)][InlineData(100)][InlineData(255)]
    public void Every_binding_component_is_authenticated(int choice)
    {
        var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);var b=Binding(c);var t=p.Issue(b).Token.Reveal();
        var changed=choice switch{0=>b with{UserId=8},4=>b with{ChallengeId=12},100=>b with{Generation=3},_=>b with{Email="other@example.invalid"}};
        Assert.Equal(RecoveryGrantResult.Invalid,p.Verify(t,changed,Active));
    }
    [Fact] public void Receipt_purpose_and_both_timestamp_bindings_are_checked()
    {
        var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);var b=Binding(c);var t=p.Issue(b).Token.Reveal();
        foreach(var other in new[]{b with{ReceiptHash=new byte[32]},b with{Purpose=EmailCodePurpose.RegistrationVerification},b with{IssuedAt=b.IssuedAt.AddSeconds(-1),ExpiresAt=b.ExpiresAt.AddSeconds(-1)}})
            Assert.Equal(RecoveryGrantResult.Invalid,p.Verify(t,other,Active));
    }
    [Fact] public void Correct_ticket_is_valid_one_tick_before_and_expired_at_exact_deadline()
    {
        var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);var b=Binding(c);var t=p.Issue(b);
        Assert.Equal(c.Now.AddMinutes(5),t.ExpiresAt);c.Now=t.ExpiresAt.AddTicks(-1);Assert.Equal(RecoveryGrantResult.Valid,p.Verify(t.Token.Reveal(),b,Active));
        c.Now=t.ExpiresAt;Assert.Equal(RecoveryGrantResult.Expired,p.Verify(t.Token.Reveal(),b,Active));
    }
    [Fact] public void Verification_near_code_expiry_never_extends_original_challenge()
    {
        var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);var b=Binding(c);c.Now=c.Now.AddMinutes(9).AddTicks(123);
        var t=p.Issue(b);Assert.Equal(b.ExpiresAt,t.ExpiresAt);Assert.Equal(0,t.ServerNow.UtcTicks%TimeSpan.TicksPerSecond);
        c.Now=b.ExpiresAt;Assert.Equal(RecoveryGrantResult.Expired,p.Verify(t.Token.Reveal(),b,Active));Assert.Throws<ArgumentException>(()=>p.Issue(b));
    }
    [Fact] public void Independent_tickets_cannot_survive_a_shared_consumed_or_invalidated_row()
    {
        var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);var b=Binding(c);var a=p.Issue(b).Token.Reveal();var z=p.Issue(b).Token.Reveal();Assert.NotEqual(a,z);
        foreach(var t in new[]{a,z})foreach(var state in new[]{new RecoveryGrantState(true,false,0),new(false,true,0),new(false,false,5),new(false,false,-1)})Assert.Equal(RecoveryGrantResult.Invalid,p.Verify(t,b,state));
        Assert.Equal(RecoveryGrantResult.Valid,p.Verify(a,b,new(false,false,4)));
    }
    [Fact] public void Every_payload_or_mac_byte_tamper_is_rejected()
    {
        var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);var b=Binding(c);var t=p.Issue(b).Token.Reveal();var suffix=t[5..];var bytes=Convert.FromBase64String(suffix.Replace('-','+').Replace('_','/')+new string('=',(4-suffix.Length%4)%4));
        for(int i=0;i<bytes.Length;i++){var copy=bytes.ToArray();copy[i]^=1;var bad="ldr1_"+Convert.ToBase64String(copy).TrimEnd('=').Replace('+','-').Replace('/','_');Assert.Equal(RecoveryGrantResult.Invalid,p.Verify(bad,b,Active));}
    }
    [Theory][InlineData(null)][InlineData("")][InlineData("ld1_fake")][InlineData("ldr2_fake")][InlineData("ldr1_=")]
    public void Malformed_or_other_purpose_tokens_fail_closed(string? token)
    {var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);Assert.Equal(RecoveryGrantResult.Invalid,p.Verify(token,Binding(c),Active));}
    [Fact] public void Wrong_key_key_id_future_time_and_noncanonical_encoding_are_refused()
    {
        var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);using var wrong=new RecoveryGrantProtector("test-v1",new byte[32],c);using var id=new RecoveryGrantProtector("test-v2",Key,c);var b=Binding(c);var t=p.Issue(b).Token.Reveal();
        Assert.Equal(RecoveryGrantResult.Invalid,wrong.Verify(t,b,Active));Assert.Equal(RecoveryGrantResult.Invalid,id.Verify(t,b,Active));
        foreach(var bad in new[]{t+"="," "+t,t+"\n",t[..^1]})Assert.Equal(RecoveryGrantResult.Invalid,p.Verify(bad,b,Active));
        c.Now=c.Now.AddSeconds(-1);Assert.Equal(RecoveryGrantResult.Invalid,p.Verify(t,b,Active));
    }
    [Fact] public void An_expired_tampered_ticket_does_not_receive_an_authenticated_expiry_result()
    {
        var c=new Clock();using var p=new RecoveryGrantProtector("test-v1",Key,c);var b=Binding(c);var t=p.Issue(b).Token.Reveal();c.Now=c.Now.AddMinutes(6);
        Assert.Equal(RecoveryGrantResult.Invalid,p.Verify(t,b with{UserId=8},Active));
    }
    [Fact] public void Invalid_key_and_noncanonical_mysql_timestamps_are_refused_and_disposal_is_final()
    {
        var c=new Clock();Assert.Throws<ArgumentException>(()=>new RecoveryGrantProtector("test",new byte[31],c));
        var p=new RecoveryGrantProtector("test-v1",Key,c);var b=Binding(c);Assert.Throws<ArgumentException>(()=>p.Issue(b with{IssuedAt=b.IssuedAt.AddTicks(1)}));
        p.Dispose();Assert.Throws<ObjectDisposedException>(()=>p.Issue(b));
    }
}
