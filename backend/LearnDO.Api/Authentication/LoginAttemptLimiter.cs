using System.Threading.RateLimiting;

namespace LearnDO.Api.Authentication;

public sealed class LoginAttemptLimiter : IDisposable
{
    private readonly PartitionedRateLimiter<string> limiter;
    public LoginAttemptLimiter(StudentAuthOptions options) => limiter = PartitionedRateLimiter.Create<string, string>(email =>
        RateLimitPartition.GetFixedWindowLimiter(email, _ => new FixedWindowRateLimiterOptions {
            PermitLimit = options.LoginAttemptsPerEmailPerMinute, Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0, AutoReplenishment = true
        }));
    public void Check(string canonicalEmail)
    {
        using var lease = limiter.AttemptAcquire(canonicalEmail);
        if (!lease.IsAcquired)
            throw new AuthApiException(429, "too_many_attempts", "Too many sign-in attempts. Please try again later.", retryAfterSeconds: 60);
    }
    public void Dispose() => limiter.Dispose();
}

