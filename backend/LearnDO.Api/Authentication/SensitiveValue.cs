namespace LearnDO.Api.Authentication;

// Explicit disclosure is required at a future storage/transport boundary.
// No public value property: ordinary JSON serialization cannot reveal the secret.
public sealed class SensitiveValue
{
    private readonly string value;

    public SensitiveValue(string value)
    {
        ArgumentNullException.ThrowIfNull(value);
        this.value = value;
    }

    public string Reveal() => value;
    public override string ToString() => "[REDACTED]";
}
