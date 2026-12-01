using MimeKit;

namespace LearnDO.Api.Authentication;

public interface ICodeMailTransport
{
    Task SendAsync(MimeMessage message, CancellationToken cancellationToken);
}

// Formatting is separate from the transport so tests never need real credentials.
public sealed class GmailSmtpCodeSender : IEmailCodeSender
{
    private readonly GmailSmtpOptions options;
    private readonly ICodeMailTransport transport;
    private readonly ILogger<GmailSmtpCodeSender> logger;
    public GmailSmtpCodeSender(GmailSmtpOptions options, ICodeMailTransport transport,
        ILogger<GmailSmtpCodeSender> logger)
    { options.Validate(); this.options = options; this.transport = transport; this.logger = logger; }
    public bool IsConfigured => options.Enabled;

    public async Task SendAsync(EmailCodeDelivery delivery, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!IsConfigured) throw AuthApiException.Unavailable();
        try
        {
            // The authentication service passes the stored recovery address.
            // This validation does not change dots, plus tags or account identity.
            _ = AuthInput.Email(delivery.Recipient);
            var code = delivery.Code.Reveal();
            if (code.Length != 6 || code.Any(c => c is < '0' or > '9'))
                throw new InvalidOperationException("Invalid email-code format.");
            var (subject, description) = delivery.Purpose switch {
                EmailCodePurpose.RegistrationVerification => ("LearnDO — verify your email", "finish registering your LearnDO account"),
                EmailCodePurpose.ExistingAccountVerification => ("LearnDO — confirm your email", "confirm ownership of your LearnDO email address"),
                EmailCodePurpose.PasswordRecovery => ("LearnDO — reset your password", "reset your LearnDO password"),
                _ => throw new InvalidOperationException("Unsupported email-code purpose.")
            };
            using var message = new MimeMessage();
            message.From.Add(new MailboxAddress("LearnDO", options.SenderAddress));
            message.To.Add(new MailboxAddress(string.Empty, delivery.Recipient));
            message.Subject = subject;
            message.Body = new TextPart("plain") {
                Text = $"Use this code to {description}:\n\n{code}\n\n"
                    + "This code expires 10 minutes after it was issued and can be used only once. "
                    + "Requesting another code replaces the previous code.\n\n"
                    + "Do not share this code. LearnDO will never ask you to send it in chat. "
                    + "If you did not request it, you can ignore this email."
            };
            await transport.SendAsync(message, cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        { throw new OperationCanceledException(cancellationToken); }
        catch
        {
            // No exception object, address, SMTP reply, credential or code is logged.
            logger.LogWarning(new EventId(4001, "EmailDeliveryUnavailable"),
                "Authentication email delivery could not be confirmed.");
            throw AuthApiException.Unavailable();
        }
    }
}
