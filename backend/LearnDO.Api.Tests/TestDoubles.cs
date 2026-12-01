using LearnDO.Api.Authentication;
using Xunit;

[assembly: Xunit.v3.Parallelization(Mode = Xunit.Sdk.ParallelMode.None)]

namespace LearnDO.Api.Tests;

internal sealed class ManualTimeProvider(DateTimeOffset now) : TimeProvider
{
    public override DateTimeOffset GetUtcNow() => now;
    public void Set(DateTimeOffset value) => now = value;
    public void Advance(TimeSpan value) => now += value;
}

internal sealed class ScreeningDouble(PasswordScreeningStatus result = PasswordScreeningStatus.NotFound) : ICompromisedPasswordChecker
{
    public string? LastCandidate { get; private set; }
    public Exception? Failure { get; init; }
    public ValueTask<PasswordScreeningStatus> CheckAsync(string candidate, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested(); LastCandidate = candidate;
        if (Failure is not null) throw Failure;
        return ValueTask.FromResult(result);
    }
}

internal sealed class CancellingScreeningDouble(CancellationTokenSource source) : ICompromisedPasswordChecker
{
    public ValueTask<PasswordScreeningStatus> CheckAsync(string candidate, CancellationToken cancellationToken)
    {
        source.Cancel();
        throw new OperationCanceledException("synthetic-cancellation-input", new InvalidOperationException("synthetic-inner-input"), cancellationToken);
    }
}

internal static class Fixtures
{
    public const string Password = "synthetic passphrase for isolated tests";
    public static readonly DateTimeOffset Now = new(2026, 11, 2, 0, 0, 0, TimeSpan.Zero);

    // Explicit test-only policy choices, not selected project/runtime defaults.
    public static AuthPasswordPolicy Policy(PasswordNormalizationMode mode = PasswordNormalizationMode.PreserveExact,
        int maximum = 128, ICompromisedPasswordChecker? checker = null)
        => new(new PasswordPolicyOptions { MaximumCodePoints = maximum, Normalization = mode }, checker ?? new ScreeningDouble());

    public static PasswordHashing Hashing(AuthPasswordPolicy? policy = null)
        => new(new PasswordHashingOptions(), policy ?? Policy());

    public static Dictionary<string, byte[]> Keys() => new()
    {
        ["unit-a"] = Enumerable.Range(0, 32).Select(i => (byte)i).ToArray(),
        ["unit-b"] = Enumerable.Range(32, 32).Select(i => (byte)i).ToArray()
    };

    public static EmailCodeBinding Binding(EmailCodePurpose purpose = EmailCodePurpose.RegistrationVerification,
        string recipient = "opaque-recipient-A", string challenge = "challenge-A", int generation = 1)
        => new(purpose, recipient, challenge, generation);

    public static EmailCodeState Open => new(0, false, false);
}
