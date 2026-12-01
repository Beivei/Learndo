using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

namespace LearnDO.Api.Authentication;

public sealed class MailKitGmailTransport(GmailSmtpOptions options, ILogger<MailKitGmailTransport> logger) : ICodeMailTransport
{
    public const string Host = "smtp.gmail.com";
    public const int Port = 587;
    public const SecureSocketOptions Security = SecureSocketOptions.StartTls;

    public async Task SendAsync(MimeMessage message, CancellationToken cancellationToken)
    {
        options.Validate();
        if (!options.Enabled) throw AuthApiException.Unavailable();
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(TimeSpan.FromSeconds(options.TimeoutSeconds));
        using var client = new SmtpClient { Timeout = checked(options.TimeoutSeconds * 1000) };
        // MailKit's default certificate/hostname/revocation validation is retained.
        // No protocol logger: SMTP traffic includes credentials and codes.
        var stage = "connect";
        try
        {
            // StartTls is mandatory; StartTlsWhenAvailable/Auto are not used.
            await client.ConnectAsync(Host, Port, Security, deadline.Token);
            if (!client.IsSecure) throw new InvalidOperationException("SMTP TLS was not established.");
            stage = "authenticate";
            client.AuthenticationMechanisms.Remove("XOAUTH2");
            await client.AuthenticateAsync(options.SenderAddress, options.AppPassword, deadline.Token);
            stage = "send";
            await client.SendAsync(message, deadline.Token);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        { throw new OperationCanceledException(cancellationToken); }
        catch
        {
            logger.LogWarning(new EventId(4002, "SmtpStageFailed"),
                "Authentication SMTP operation failed at stage {Stage}. Details are withheld.", stage);
            throw AuthApiException.Unavailable();
        }
        // A QUIT/connection-close failure cannot undo SMTP acceptance. Throwing
        // here could encourage duplicate sends. Inbox arrival is still unproven.
        try { await client.DisconnectAsync(true, deadline.Token); }
        catch { logger.LogDebug("SMTP accepted the message but connection close was incomplete."); }
    }
}
