using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

// Real productive dates plus separately recorded restores; no mutable counter or invented activity.
public static class PersonalStreaks
{
    // The caller already holds this user's coordination/preference lock. No new lock is acquired here.
    // Clear a broken streak's equipment BEFORE activity/restore can make the badge eligible again.
    public static async Task BeforeProductiveDate(AppDbContext db, UserPreferences preferences, int userId, TimeZoneInfo zone, DateTime now, CancellationToken ct)
    {
        if (preferences.EquippedBadgeId is null) return;
        var required = await db.AchievementBadges.Where(b => b.Id == preferences.EquippedBadgeId && b.Category == BadgeCategory.Streak).Select(b => (int?)b.RequiredCount).SingleOrDefaultAsync(ct);
        if (required is null) return;
        var activities = await db.StreakActivities.Where(a => a.UserId == userId).Select(a => a.ActivityDate).ToArrayAsync(ct);
        var restores = await db.StreakRestorations.Where(r => r.UserId == userId).Select(r => r.RestoredDate).ToArrayAsync(ct);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(RewardPeriods.Utc(now), zone));
        if (Count(activities, restores, today).Current < required.Value) preferences.EquippedBadgeId = null;
    }

    public static (int Current, int Longest) Count(IEnumerable<DateOnly> activity, IEnumerable<DateOnly> restores, DateOnly today)
    {
        // These are retained server-recorded local dates. A westward time-zone change
        // can make an earned date appear to be tomorrow; it must not erase a past best.
        var days = activity.Concat(restores).Distinct().Order().ToArray();
        int longest=0, run=0; DateOnly? previous=null;
        foreach (var day in days) { run=previous is {} p && p.AddDays(1)==day?run+1:1; longest=Math.Max(longest,run); previous=day; }
        var set=days.Where(d=>d<=today).ToHashSet();var anchor=set.Contains(today)?today:today.AddDays(-1);int current=0;
        while(set.Contains(anchor)){current++;anchor=anchor.AddDays(-1);}
        return(current,longest);
    }
    public static DateTime EndOfDay(DateOnly day, TimeZoneInfo zone)
    {
        var local=day.AddDays(1).ToDateTime(TimeOnly.MinValue,DateTimeKind.Unspecified);
        // Some zones transition at midnight. Use the first real instant of the following local date.
        for(var minute=0;zone.IsInvalidTime(local)&&minute<1440;minute++)local=local.AddMinutes(1);
        if(zone.IsInvalidTime(local))throw new ArgumentException("Unavailable local date boundary.");
        if(zone.IsAmbiguousTime(local))return new DateTimeOffset(local,zone.GetAmbiguousTimeOffsets(local).Max()).UtcDateTime;
        return TimeZoneInfo.ConvertTimeToUtc(local,zone);
    }
    public static bool WithinRestoreWindow(DateOnly missed, DateOnly today, DateTime now, TimeZoneInfo zone) =>
        missed<today && now>=EndOfDay(missed,zone) && now<EndOfDay(missed,zone).AddHours(48);
}
