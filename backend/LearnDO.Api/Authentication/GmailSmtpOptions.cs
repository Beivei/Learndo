using System.Text.Json.Serialization;

namespace LearnDO.Api.Authentication;

// Backend-only configuration. Never put this section in mobile/public settings.
public sealed class GmailSmtpOptions
{
    public const string SectionName = "StudentEmail:Gmail";
    public bool Enabled { get; set; }
    [JsonIgnore] public string SenderAddress { get; set; } = string.Empty;
    [JsonIgnore] public string AppPassword { get; set; } = string.Empty;
    public int TimeoutSeconds { get; set; } = 20;

    public void Validate()
    {
        if (TimeoutSeconds is < 5 or > 60)
            throw new InvalidOperationException("The SMTP timeout must be between 5 and 60 seconds.");
        if (!Enabled) return;
        try { _ = AuthInput.Email(SenderAddress); }
        catch { throw InvalidConfiguration(); }
        if (AppPassword.Length != 16 || !AppPassword.All(char.IsAsciiLetterOrDigit))
            throw InvalidConfiguration();
    }
    private static InvalidOperationException InvalidConfiguration() =>
        new("Gmail SMTP configuration is incomplete or invalid. Use local secret entry; do not log credential values.");
    public override string ToString() => "GmailSmtpOptions [REDACTED]";
}
