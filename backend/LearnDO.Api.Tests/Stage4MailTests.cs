using System.Text.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Tests.Stage3;
using MailKit.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using MimeKit;
using Xunit;

namespace LearnDO.Api.Tests.Stage4;

public sealed class Stage4MailTests
{
    private static GmailSmtpOptions Configured() => new() {
        Enabled = true, SenderAddress = "fixture@example.invalid", AppPassword = "SyntheticApp0001"
    };
    private sealed class CaptureTransport : ICodeMailTransport
    {
        public int Calls;
        public string Subject = "", Body = "", From = "", To = "";
        public Exception? Failure;
        public Task SendAsync(MimeMessage message, CancellationToken token)
        {
            token.ThrowIfCancellationRequested(); Calls++;
            if (Failure is not null) throw Failure;
            Subject = Assert.IsType<string>(message.Subject); Body = Assert.IsType<string>(message.TextBody);
            From = message.From.Mailboxes.Single().Address;
            To = message.To.Mailboxes.Single().Address;
            Assert.Single(message.To); Assert.Empty(message.Cc); Assert.Empty(message.Bcc);
            Assert.IsType<TextPart>(message.Body);
            return Task.CompletedTask;
        }
    }
    private static (GmailSmtpCodeSender Sender,CaptureTransport Transport,CaptureLogs Logs) Sender(GmailSmtpOptions? options = null)
    {
        var transport = new CaptureTransport(); var logs = new CaptureLogs();
        var factory = LoggerFactory.Create(b => b.AddProvider(logs));
        return (new GmailSmtpCodeSender(options ?? Configured(), transport,
            factory.CreateLogger<GmailSmtpCodeSender>()),transport,logs);
    }
    [Theory]
    [InlineData(EmailCodePurpose.RegistrationVerification,"verify your email","finish registering")]
    [InlineData(EmailCodePurpose.ExistingAccountVerification,"confirm your email","confirm ownership")]
    [InlineData(EmailCodePurpose.PasswordRecovery,"reset your password","reset your LearnDO password")]
    public async Task Every_supported_purpose_sends_one_plain_text_message_with_a_leading_zero_code(
        EmailCodePurpose purpose,string subject,string body)
    {
        var (sender,transport,_) = Sender();
        await sender.SendAsync(new("student.name+study@example.invalid",purpose,new SensitiveValue("012345")),TestContext.Current.CancellationToken);
        Assert.True(sender.IsConfigured); Assert.Equal(1,transport.Calls);
        Assert.Contains(subject,transport.Subject); Assert.Contains(body,transport.Body);
        Assert.Contains("\n\n012345\n\n",transport.Body.Replace("\r\n","\n",StringComparison.Ordinal));
        Assert.Contains("10 minutes after it was issued",transport.Body);
        Assert.Contains("only once",transport.Body);
        Assert.Equal("fixture@example.invalid",transport.From);
        Assert.Equal("student.name+study@example.invalid",transport.To);
    }
    [Theory]
    [InlineData("")]
    [InlineData("12345")]
    [InlineData("1234567")]
    [InlineData("12345x")]
    [InlineData("１２３４５６")]
    public async Task Invalid_codes_are_not_sent_or_echoed(string code)
    {
        var (sender,transport,_) = Sender();
        var error = await Assert.ThrowsAsync<AuthApiException>(() => sender.SendAsync(
            new("student@example.invalid",EmailCodePurpose.PasswordRecovery,new SensitiveValue(code)),TestContext.Current.CancellationToken));
        Assert.Equal(503,error.Status); Assert.Equal(0,transport.Calls); Assert.Null(error.InnerException);
    }
    [Theory]
    [InlineData("student@example.invalid\r\nBcc: other@example.invalid")]
    [InlineData("Student <student@example.invalid>")]
    public async Task Recipient_header_injection_or_display_names_never_reach_transport(string recipient)
    {
        var (sender,transport,_) = Sender();
        await Assert.ThrowsAsync<AuthApiException>(() => sender.SendAsync(
            new(recipient,EmailCodePurpose.PasswordRecovery,new SensitiveValue("123456")),TestContext.Current.CancellationToken));
        Assert.Equal(0,transport.Calls);
    }
    [Fact]
    public async Task Delivery_errors_do_not_leak_smtp_replies_addresses_or_codes()
    {
        var (sender,transport,logs) = Sender();
        const string privateDetail = "private-code-or-credential";
        transport.Failure = new InvalidOperationException(privateDetail+" student@example.invalid 123456");
        var error = await Assert.ThrowsAsync<AuthApiException>(() => sender.SendAsync(
            new("student@example.invalid",EmailCodePurpose.PasswordRecovery,new SensitiveValue("123456")),TestContext.Current.CancellationToken));
        Assert.Equal(503,error.Status); Assert.Null(error.InnerException);
        Assert.DoesNotContain(privateDetail,error.ToString());
        var recorded = string.Join('\n',logs.Messages);
        Assert.Contains("could not be confirmed",recorded);
        Assert.DoesNotContain(privateDetail,recorded); Assert.DoesNotContain("student@example.invalid",recorded);
        Assert.DoesNotContain("123456",recorded); Assert.Equal(1,transport.Calls);
    }
    [Fact]
    public async Task Cancellation_before_send_never_calls_transport()
    {
        var (sender,transport,_) = Sender();
        using var cancel = new CancellationTokenSource(); await cancel.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => sender.SendAsync(
            new("student@example.invalid",EmailCodePurpose.PasswordRecovery,new SensitiveValue("123456")),cancel.Token));
        Assert.Equal(0,transport.Calls);
    }
    [Fact]
    public async Task Disabled_sender_is_unavailable_and_does_not_pretend_mail_was_sent()
    {
        var (sender,transport,_) = Sender(new GmailSmtpOptions());
        Assert.False(sender.IsConfigured);
        await Assert.ThrowsAsync<AuthApiException>(() => sender.SendAsync(
            new("student@example.invalid",EmailCodePurpose.PasswordRecovery,new SensitiveValue("123456")),TestContext.Current.CancellationToken));
        Assert.Equal(0,transport.Calls);
    }
    [Theory]
    [InlineData("", "SyntheticApp0001")]
    [InlineData("fixture@example.invalid", "")]
    [InlineData("fixture@example.invalid", "too short")]
    [InlineData("fixture@example.invalid", "abcd efgh ijkl mnop")]
    public void Enabled_configuration_must_be_complete_and_validation_does_not_echo_it(string address,string password)
    {
        var options = new GmailSmtpOptions { Enabled=true,SenderAddress=address,AppPassword=password };
        var error = Assert.Throws<InvalidOperationException>(options.Validate);
        Assert.DoesNotContain("SyntheticApp0001",error.ToString());
        Assert.DoesNotContain("fixture@example.invalid",error.ToString());
    }
    [Fact]
    public void Options_diagnostics_exclude_credentials_and_sender_address()
    {
        var options = Configured(); options.Validate();
        var text = options+JsonSerializer.Serialize(options);
        Assert.DoesNotContain(options.AppPassword,text); Assert.DoesNotContain(options.SenderAddress,text);
    }
    [Fact]
    public void Gmail_transport_requires_starttls_on_the_correct_smtp_endpoint()
    {
        Assert.Equal("smtp.gmail.com",MailKitGmailTransport.Host);
        Assert.Equal(587,MailKitGmailTransport.Port);
        Assert.Equal(SecureSocketOptions.StartTls,MailKitGmailTransport.Security);
    }
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Dependency_registration_selects_real_or_unavailable_sender_without_sending(bool enabled)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName="Testing" });
        builder.Configuration.Sources.Clear();
        builder.Configuration.AddInMemoryCollection(new Dictionary<string,string?> {
            [GmailSmtpOptions.SectionName+":Enabled"] = enabled.ToString(),
            [GmailSmtpOptions.SectionName+":SenderAddress"] = "fixture@example.invalid",
            [GmailSmtpOptions.SectionName+":AppPassword"] = "SyntheticApp0001"
        });
        var transport = new CaptureTransport(); builder.Services.AddSingleton<ICodeMailTransport>(transport);
        builder.Services.AddStudentAuthentication(builder.Configuration,builder.Environment);
        await using var app = builder.Build();
        var sender = app.Services.GetRequiredService<IEmailCodeSender>();
        Assert.Equal(enabled,sender.IsConfigured);
        if(enabled)Assert.IsType<GmailSmtpCodeSender>(sender); else Assert.IsType<UnavailableEmailCodeSender>(sender);
        Assert.Equal(0,transport.Calls);
    }
}
