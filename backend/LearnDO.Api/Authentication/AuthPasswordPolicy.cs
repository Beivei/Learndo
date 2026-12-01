using System.Buffers;
using System.Text;

namespace LearnDO.Api.Authentication;

public enum PasswordScreeningStatus { NotFound, CommonOrCompromised, Unavailable }

// No production/no-op implementation is supplied in Stage 1.
public interface ICompromisedPasswordChecker
{
    ValueTask<PasswordScreeningStatus> CheckAsync(string candidate, CancellationToken cancellationToken);
}

public enum PasswordFailure { InvalidUnicode, TooShort, TooLong, CommonOrCompromised, ScreeningUnavailable }

public sealed class PasswordPolicyException : Exception
{
    public PasswordFailure Failure { get; }
    public PasswordPolicyException(PasswordFailure failure) : base(failure switch
    {
        PasswordFailure.InvalidUnicode => "The password contains invalid Unicode.",
        PasswordFailure.TooShort => "Use at least 15 Unicode characters.",
        PasswordFailure.TooLong => "The password exceeds the explicitly configured maximum.",
        PasswordFailure.CommonOrCompromised => "Choose a password that is not common or known to be compromised.",
        _ => "Password screening is unavailable. A new password has not been accepted."
    }) => Failure = failure;
}

public sealed class AuthPasswordPolicy
{
    private readonly PasswordPolicyOptions options;
    private readonly ICompromisedPasswordChecker checker;

    public AuthPasswordPolicy(PasswordPolicyOptions options, ICompromisedPasswordChecker checker)
    {
        ArgumentNullException.ThrowIfNull(options); ArgumentNullException.ThrowIfNull(checker);
        options.Validate(); this.options = options; this.checker = checker;
    }

    public static int CountCodePoints(string value)
    {
        ArgumentNullException.ThrowIfNull(value);
        var remaining = value.AsSpan(); var count = 0;
        while (!remaining.IsEmpty)
        {
            if (Rune.DecodeFromUtf16(remaining, out _, out var consumed) != OperationStatus.Done)
                throw new PasswordPolicyException(PasswordFailure.InvalidUnicode);
            count++; remaining = remaining[consumed..];
        }
        return count;
    }

    public string PrepareForVerification(string password)
    {
        CountCodePoints(password); // Validate UTF-16 before Normalize can replace/reject it.
        var prepared = options.Normalization == PasswordNormalizationMode.UnicodeNfc
            ? password.Normalize(NormalizationForm.FormC) : password;
        if (CountCodePoints(prepared) > options.MaximumCodePoints!.Value)
            throw new PasswordPolicyException(PasswordFailure.TooLong);
        return prepared;
    }

    public async ValueTask<string> PrepareNewAsync(string password, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var prepared = PrepareForVerification(password);
        if (CountCodePoints(prepared) < PasswordPolicyOptions.MinimumCodePoints)
            throw new PasswordPolicyException(PasswordFailure.TooShort);
        PasswordScreeningStatus status;
        try { status = await checker.CheckAsync(prepared, cancellationToken); }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // Preserve cooperative cancellation without an untrusted message/inner exception.
            throw new OperationCanceledException(cancellationToken);
        }
        catch (Exception)
        {
            // An untrusted checker exception can contain its input. Do not attach it.
            throw new PasswordPolicyException(PasswordFailure.ScreeningUnavailable);
        }
        cancellationToken.ThrowIfCancellationRequested();
        if (status == PasswordScreeningStatus.CommonOrCompromised)
            throw new PasswordPolicyException(PasswordFailure.CommonOrCompromised);
        if (status != PasswordScreeningStatus.NotFound)
            throw new PasswordPolicyException(PasswordFailure.ScreeningUnavailable);
        return prepared;
    }
}
