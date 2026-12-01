using LearnDO.Api.Authentication;
using LearnDO.Api.Models;

namespace LearnDO.Api.Productivity;

// Tasks and Focus share the same existing reset/transition rules, but separate caps.
public static class RewardPeriods
{
    public static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);
    public static TimeZoneInfo Zone(string id)
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
        catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException) { throw AuthApiException.Unavailable(); }
    }
    public static DateOnly Date(DateTime now, TimeZoneInfo zone, UserPreferences? preferences)
    {
        var local = TimeZoneInfo.ConvertTimeFromUtc(Utc(now), zone);
        var reset = preferences?.DailyRewardResetTime ?? TimeOnly.MinValue;
        if (preferences is { PendingDailyRewardResetTime: { } pending, PendingResetEffectiveAt: { } effective })
        {
            if (Utc(now) >= Utc(effective)) reset = pending;
            else
            {
                var endLocal = TimeZoneInfo.ConvertTimeFromUtc(Utc(effective), zone);
                var oldEnd = DateOnly.FromDateTime(endLocal).ToDateTime(reset);
                if (oldEnd > endLocal) oldEnd = oldEnd.AddDays(-1);
                if (local >= oldEnd) return DateOnly.FromDateTime(oldEnd).AddDays(-1);
            }
        }
        var date = DateOnly.FromDateTime(local);
        return TimeOnly.FromDateTime(local) < reset ? date.AddDays(-1) : date;
    }
    public static RewardResetView Describe(UserPreferences? preferences, DateTime now)
    {
        // Work on a detached value. Reading Settings must never activate a pending change.
        var view = new UserPreferences {
            DailyRewardResetTime = preferences?.DailyRewardResetTime ?? TimeOnly.MinValue,
            PendingDailyRewardResetTime = preferences?.PendingDailyRewardResetTime,
            PendingResetEffectiveAt = preferences?.PendingResetEffectiveAt
        };
        ApplyPending(view, now);
        const string format = "HH:mm:ss";
        var culture = System.Globalization.CultureInfo.InvariantCulture;
        return new(view.DailyRewardResetTime.ToString(format, culture),
            view.PendingDailyRewardResetTime?.ToString(format, culture),
            view.PendingResetEffectiveAt is { } at ? Utc(at) : null);
    }
    public static void ApplyPending(UserPreferences p, DateTime now)
    {
        if (p.PendingResetEffectiveAt is { } effective && Utc(now) >= Utc(effective) && p.PendingDailyRewardResetTime is { } pending)
        { p.DailyRewardResetTime = pending; p.PendingDailyRewardResetTime = null; p.PendingResetEffectiveAt = null; }
    }
}
