using System.Security.Cryptography;
using System.Text.Json;
using LearnDO.Api.Authentication;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

public sealed class Stage3PolicyTests
{
    [Theory]
    [InlineData("2026-11-03T23:59:59")]
    [InlineData("2026-11-04T00:00:00")]
    [InlineData("2026-03-08T02:30:00")]
    public void Stored_unspecified_values_are_marked_utc_without_shifting_clock_fields(string timestamp)
    {
        var value=DateTime.SpecifyKind(DateTime.Parse(timestamp,System.Globalization.CultureInfo.InvariantCulture),DateTimeKind.Unspecified);
        var read=AuthUtc.Read(value);
        Assert.Equal(TimeSpan.Zero,read.Offset);
        Assert.Equal(value.Ticks,read.UtcTicks);
    }
    [Fact]
    public void Local_kind_is_refused_instead_of_accidentally_converted()
    { Assert.Throws<InvalidOperationException>(()=>AuthUtc.Read(DateTime.SpecifyKind(new DateTime(2026,11,3),DateTimeKind.Local))); }
    [Fact]
    public void Provisional_policies_cannot_activate_real_authentication_silently()
    {
        var options=new StudentAuthOptions {Enabled=true,CodeKeyBase64=Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))};
        Assert.Throws<InvalidOperationException>(()=>options.Validate(false));
        options.ActivationPoliciesConfirmed=true;
        options.Validate(false);
        options.AllowIsolatedTestHttp=true;
        Assert.Throws<InvalidOperationException>(()=>options.Validate(false));
        options.Validate(true);
    }
    [Theory]
    [InlineData("Study.Member+Notes@EXAMPLE.COM","study.member+notes@example.com")]
    [InlineData("Study.Member+Group@EXAMPLE.ORG","study.member+group@example.org")]
    public void Email_identity_is_case_consistent_without_removing_dots_or_plus_tags(string input,string expected)
    {Assert.Equal(expected,AuthInput.Email(input));}
    [Theory]
    [InlineData(" user@example.com")]
    [InlineData("user@example.com ")]
    [InlineData("josé@example.com")]
    [InlineData("Student <user@example.com>")]
    [InlineData("user@\nexample.com")]
    public void Ambiguous_email_inputs_are_rejected_without_changing_database_collation(string input)
    {Assert.Throws<AuthApiException>(()=>AuthInput.Email(input));}
    [Fact]
    public void Full_name_limit_matches_mysql_unicode_character_count()
    {
        var accepted=string.Concat(Enumerable.Repeat("😀",150));
        Assert.Equal(accepted,AuthInput.Name(accepted));
        Assert.Throws<AuthApiException>(()=>AuthInput.Name(accepted+"a"));
    }
    [Fact]
    public void Lookup_digest_uses_the_existing_canonical_token_format_and_fixed_time_verifier()
    {
        var token=SessionTokenProtector.Generate();
        Assert.True(SessionTokenProtector.TryGetVerifier(token.Token.Reveal(),out var hash));
        Assert.Equal(token.ExportVerifier(),hash);
        Assert.True(SessionTokenProtector.Verify(token.Token.Reveal(),hash));
        Assert.False(SessionTokenProtector.TryGetVerifier(token.Token.Reveal()+"=",out _));
        Assert.False(SessionTokenProtector.TryGetVerifier("ld1_"+new string('!',43),out _));
    }
    [Fact]
    public void Secret_bearing_objects_do_not_disclose_values_in_diagnostics()
    {
        const string secret="synthetic-not-a-real-credential";
        var delivery=new EmailCodeDelivery("fixture@example.invalid",EmailCodePurpose.PasswordRecovery,new SensitiveValue(secret));
        var options=new StudentAuthOptions {CodeKeyBase64=secret};
        Assert.True(!JsonSerializer.Serialize(delivery).Contains(secret),"Email code serialized.");
        Assert.True(!JsonSerializer.Serialize(options).Contains(secret),"Code key serialized.");
        Assert.True(!new CodeReceipt(secret,1).ToString().Contains(secret),"Receipt diagnostic leaked.");
        Assert.True(!new LoginRequest {Password=secret}.ToString().Contains(secret),"Request diagnostic leaked.");
    }
    [Fact]
    public void Api_ships_no_fake_email_sender_implementation()
    {
        var concrete=typeof(IEmailCodeSender).Assembly.GetTypes()
            .Where(t=>typeof(IEmailCodeSender).IsAssignableFrom(t)&&!t.IsAbstract&&!t.IsInterface).ToArray();
        // Stage 4 adds real Gmail delivery; no test/fake sender ships in the API.
        Assert.Equal(new[]{typeof(GmailSmtpCodeSender),typeof(UnavailableEmailCodeSender)}.OrderBy(t=>t.FullName),
            concrete.OrderBy(t=>t.FullName));
        Assert.False(new UnavailableEmailCodeSender().IsConfigured);
    }
}

