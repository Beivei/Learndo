namespace LearnDO.Api.Authentication;

// Only authentication's stored-UTC DATETIME values use this boundary helper.
// Never reinterpret unrelated Schedule/Tasks fields or change a global connector option.
public static class AuthUtc
{
    public static DateTimeOffset Read(DateTime value) => value.Kind switch {
        DateTimeKind.Utc => new DateTimeOffset(value),
        DateTimeKind.Unspecified => new DateTimeOffset(DateTime.SpecifyKind(value, DateTimeKind.Utc)),
        _ => throw new InvalidOperationException("An authentication timestamp unexpectedly has Local kind.")
    };
    public static DateTime Now(TimeProvider clock)
    {
        var value = clock.GetUtcNow().UtcDateTime;
        return new DateTime(value.Ticks - value.Ticks % 10, DateTimeKind.Utc);
    }
    public static DateTime CodeNow(TimeProvider clock) =>
        DateTimeOffset.FromUnixTimeSeconds(clock.GetUtcNow().ToUnixTimeSeconds()).UtcDateTime;
}

