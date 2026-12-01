namespace LearnDO.Api.Authentication;

public enum PasswordNormalizationMode
{
    Unspecified,
    PreserveExact,
    UnicodeNfc
}

public sealed class PasswordPolicyOptions
{
    public const int MinimumCodePoints = 15;

    // These deliberately have no project/runtime defaults pending approval.
    public int? MaximumCodePoints { get; init; }
    public PasswordNormalizationMode Normalization { get; init; }

    public void Validate()
    {
        if (MaximumCodePoints is null or < 64)
            throw new ArgumentException("Select an explicitly reviewed maximum of at least 64 code points.", nameof(MaximumCodePoints));
        if (Normalization is not (PasswordNormalizationMode.PreserveExact or PasswordNormalizationMode.UnicodeNfc))
            throw new ArgumentException("A password normalization policy must be explicitly selected.", nameof(Normalization));
    }
}

public sealed class PasswordHashingOptions
{
    public const int MinimumIterations = 220_000;
    public int IterationCount { get; init; } = MinimumIterations;

    public void Validate()
    {
        if (IterationCount < MinimumIterations)
            throw new ArgumentOutOfRangeException(nameof(IterationCount), "PBKDF2 requires at least 220,000 iterations.");
    }
}

public sealed class EmailCodeOptions
{
    public string CurrentKeyId { get; init; } = string.Empty;
    public int Digits { get; init; } = 6;
    public TimeSpan Lifetime { get; init; } = TimeSpan.FromMinutes(10);
    public TimeSpan ResendCooldown { get; init; } = TimeSpan.FromSeconds(60);
    public int MaximumFailedAttempts { get; init; } = 5;

    public void Validate()
    {
        if (!IsValidKeyId(CurrentKeyId))
            throw new ArgumentException("Supply a non-secret key identifier using 1–32 ASCII letters, digits, dots, underscores or hyphens.", nameof(CurrentKeyId));
        if (Digits != 6 || Lifetime != TimeSpan.FromMinutes(10)
            || ResendCooldown != TimeSpan.FromSeconds(60) || MaximumFailedAttempts != 5)
            throw new ArgumentException("Code limits must match the approved six-digit, ten-minute, five-attempt, sixty-second policy.");
    }

    internal static bool IsValidKeyId(string? value) => value is { Length: > 0 and <= 32 }
        && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '_' or '-');
}

public sealed class SessionExpiryOptions
{
    // Session durations are intentionally not approved/configured by Stage 1.
    public TimeSpan? IdleTimeout { get; init; }
    public TimeSpan? AbsoluteLifetime { get; init; }

    public void Validate()
    {
        if (IdleTimeout is null || AbsoluteLifetime is null
            || IdleTimeout <= TimeSpan.Zero || AbsoluteLifetime <= TimeSpan.Zero
            || IdleTimeout > AbsoluteLifetime)
            throw new ArgumentException("Explicit positive session durations are required, with idle timeout no longer than absolute lifetime.");
    }
}
