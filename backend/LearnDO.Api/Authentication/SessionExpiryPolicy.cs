namespace LearnDO.Api.Authentication;

// Pure clock policy. No persisted session, renewal, revocation or route guard.
public sealed class SessionExpiryPolicy
{
    private readonly TimeSpan idle, absolute;
    private readonly TimeProvider time;

    public SessionExpiryPolicy(SessionExpiryOptions options, TimeProvider time)
    {
        ArgumentNullException.ThrowIfNull(options); ArgumentNullException.ThrowIfNull(time);
        options.Validate(); idle = options.IdleTimeout!.Value; absolute = options.AbsoluteLifetime!.Value; this.time = time;
    }

    public SessionWindow Window(DateTimeOffset createdAt, DateTimeOffset lastSeenAt)
    {
        if (lastSeenAt < createdAt)
        {
            // Invalid persisted state gets an empty, expired window, never access.
            var createdUtc = createdAt.ToUniversalTime();
            return new SessionWindow(createdUtc, createdUtc);
        }
        var absoluteEnd = createdAt.ToUniversalTime() + absolute;
        var idleEnd = lastSeenAt.ToUniversalTime() + idle;
        return new SessionWindow(idleEnd < absoluteEnd ? idleEnd : absoluteEnd, absoluteEnd);
    }

    public bool IsActive(DateTimeOffset createdAt, DateTimeOffset lastSeenAt, bool revoked)
    {
        var window = Window(createdAt, lastSeenAt); var now = time.GetUtcNow();
        return !revoked && now >= createdAt && now >= lastSeenAt && now < window.IdleExpiresAt && now < window.AbsoluteExpiresAt;
    }
}
