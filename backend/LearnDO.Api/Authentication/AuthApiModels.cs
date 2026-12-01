namespace LearnDO.Api.Authentication;

public class EmailRequest
{
    public string Email { get; init; } = string.Empty;
    public override string ToString() => "AuthRequest [REDACTED]";
}
public sealed class RegisterRequest : EmailRequest
{
    public string FullName { get; init; } = string.Empty;
    public string Password { get; init; } = string.Empty;
}
public sealed class LoginRequest : EmailRequest
{
    public string Password { get; init; } = string.Empty;
}
public class ResendCodeRequest : EmailRequest
{
    public string RequestToken { get; init; } = string.Empty;
    public int Generation { get; init; }
}
public class VerifyCodeRequest : ResendCodeRequest
{
    public string Code { get; init; } = string.Empty;
}
public sealed record AccountProfile(int Id, string Email, string FullName, string TimeZoneId)
{
    public override string ToString() => "AccountProfile [REDACTED]";
}
public sealed record CodeReceipt(string RequestToken, int Generation, int ExpiresInSeconds = 600,
    string Message = "If this address is eligible, a code has been sent. Allow 60 seconds before requesting another.")
{
    public override string ToString() => "CodeReceipt [REDACTED]";
}
public sealed record LoginResponse(string Token, DateTimeOffset IdleExpiresAt,
    DateTimeOffset AbsoluteExpiresAt, AccountProfile User)
{
    public override string ToString() => "LoginResponse [REDACTED]";
}
public sealed record AuthenticatedAccount(AccountProfile User, int SessionId);
public sealed class AuthApiException : Exception
{
    public int Status { get; }
    public string Code { get; }
    public bool CommitState { get; }
    public int? RetryAfterSeconds { get; }
    public AuthApiException(int status, string code, string safeMessage, bool commitState = false, int? retryAfterSeconds = null)
        : base(safeMessage) { Status = status; Code = code; CommitState = commitState; RetryAfterSeconds = retryAfterSeconds; }
    public static AuthApiException InvalidCode(bool commit = false) =>
        new(400, "invalid_code", "The code or request is invalid, expired or already used.", commit);
    public static AuthApiException Unavailable() =>
        new(503, "authentication_unavailable", "Authentication is not available right now. No successful action is claimed.");
    public static AuthApiException InvalidLogin() =>
        new(401, "invalid_login", "The email or password is incorrect, or the email has not been confirmed.");
}


public sealed class VerifiedResetPasswordRequest : ResendCodeRequest
{
    public string RecoveryToken { get; init; } = string.Empty;
    public string NewPassword { get; init; } = string.Empty;
    public string ConfirmNewPassword { get; init; } = string.Empty;
}
public sealed record RecoveryGrantReceipt(string RecoveryToken,DateTimeOffset ServerNow,DateTimeOffset ExpiresAt)
{ public override string ToString() => "RecoveryGrantReceipt [REDACTED]"; }
public sealed record VerifiedResetResponse(string Result = "password_reset");
