using System.Net.Mail;

namespace LearnDO.Api.Authentication;

public static class AuthInput
{
    public static string Email(string? value)
    {
        // ASCII SMTP addresses for this milestone; no accent folding, Gmail rewriting
        // or silent whitespace removal. The existing DB uniqueness is preserved.
        if (string.IsNullOrEmpty(value) || value.Length > 255 || value != value.Trim()
            || value.Any(c => !char.IsAscii(c) || char.IsControl(c) || char.IsWhiteSpace(c))
            || !MailAddress.TryCreate(value, out var address) || address.DisplayName.Length != 0
            || address.Address != value || value.Count(c => c == '@') != 1)
            throw new AuthApiException(400, "invalid_email", "Enter an email address using ASCII characters with no surrounding spaces.");
        return value.ToLowerInvariant();
    }
    public static string Name(string? value)
    {
        var name = value?.Trim() ?? string.Empty;
        if (name.Length == 0 || AuthPasswordPolicy.CountCodePoints(name) > 150 || name.Any(char.IsControl))
            throw new AuthApiException(400, "invalid_name", "Enter a name of 1 to 150 characters.");
        return name;
    }
    public static bool SameIdentity(string stored, string canonical) =>
        string.Equals(stored, canonical, StringComparison.OrdinalIgnoreCase);
}

