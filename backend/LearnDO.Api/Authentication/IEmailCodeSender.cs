using System.Text.Json.Serialization;

namespace LearnDO.Api.Authentication;

public sealed class EmailCodeDelivery
{
    [JsonIgnore] public string Recipient { get; }
    public EmailCodePurpose Purpose { get; }
    [JsonIgnore] public SensitiveValue Code { get; }
    public EmailCodeDelivery(string recipient, EmailCodePurpose purpose, SensitiveValue code)
    { Recipient = recipient; Purpose = purpose; Code = code; }
    public override string ToString() => "EmailCodeDelivery [REDACTED]";
}
public interface IEmailCodeSender
{
    bool IsConfigured { get; }
    Task SendAsync(EmailCodeDelivery message, CancellationToken cancellationToken);
}
// No fake sender or code-disclosure endpoint is shipped in the API.
// Stage 4 supplies real delivery; Stage 3 tests inject their own sender.
public sealed class UnavailableEmailCodeSender : IEmailCodeSender
{
    public bool IsConfigured => false;
    public Task SendAsync(EmailCodeDelivery message, CancellationToken cancellationToken) =>
        throw AuthApiException.Unavailable();
}

