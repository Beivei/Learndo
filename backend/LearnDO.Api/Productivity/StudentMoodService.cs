using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

public sealed record MoodInput(string Choice);
public sealed record StressStartInput(bool Surprise = false);
public sealed record StudentMoodWorkspace(DateOnly LocalDate, string? Choice, bool Dismissed, DateTime ServerNow,
    DateTime? StressBreakStartedAt, DateTime? StressAvailableAt, int CooldownSeconds, string? Notice, string? StressObjectCode = null);

public sealed class StudentMoodService(AppDbContext db, AuthIdentityTransaction unit, TimeProvider clock)
{
    DateTime Now() { var t = clock.GetUtcNow().UtcDateTime; return new(t.Ticks - t.Ticks % 10, DateTimeKind.Utc); }
    static DateTime U(DateTime value) => RewardPeriods.Utc(value);
    static DateOnly Day(AccountProfile owner, DateTime now) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now, RewardPeriods.Zone(owner.TimeZoneId)));
    public async Task<StudentMoodWorkspace> Read(AccountProfile owner, CancellationToken ct, string? notice = null)
    {
        var now = Now(); var day = Day(owner, now);
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var today = await db.DailyStudyMoods.AsNoTracking().SingleOrDefaultAsync(m => m.UserId == owner.Id && m.LocalDate == day, ct);
        var active = await db.DailyStudyMoods.AsNoTracking().Where(m => m.UserId == owner.Id && m.StressBreakStartedAt != null).OrderByDescending(m => m.StressBreakStartedAt).Select(m => new {m.StressBreakStartedAt,m.StressObjectCode}).FirstOrDefaultAsync(ct);
        var last = await db.DailyStudyMoods.Where(m => m.UserId == owner.Id).MaxAsync(m => m.LastStressBreakCompletedAt, ct);
        var available = last is { } time ? U(time).AddMinutes(30) : (DateTime?)null;
        await transaction.CommitAsync(ct);
        return new(day, today?.Choice?.ToString().ToLowerInvariant(), today?.DismissedAt is not null, now,
            active?.StressBreakStartedAt is { } start ? U(start) : null, available, available is { } when ? (int)Math.Max(0, Math.Ceiling((when - now).TotalSeconds)) : 0, notice,
            active is null ? null : StressCatalogPolicy.Fallback(active.StressObjectCode));
    }
    public async Task<StudentMoodWorkspace> Act(AccountProfile owner, string action, string? choice, CancellationToken ct, bool surprise = false)
    {
        var message = await unit.RunAsync(owner.Email, async token =>
        {
            var now = Now(); var day = Day(owner, now);
            var row = await db.DailyStudyMoods.SingleOrDefaultAsync(m => m.UserId == owner.Id && m.LocalDate == day, token);
            if (action is "check-in" or "dismiss" or "reopen")
            {
                if (row is null) { row = new DailyStudyMood { UserId = owner.Id, LocalDate = day }; db.DailyStudyMoods.Add(row); }
                if (action == "dismiss") { row.DismissedAt = now; return "Hidden for today. You can reopen Study Mood whenever you like."; }
                if (action == "reopen") { row.DismissedAt = null; return "Study Mood reopened."; }
                var selected = choice switch { "focused" => DailyMoodChoice.Focused, "tired" => DailyMoodChoice.Tired, "stressed" => DailyMoodChoice.Stressed,
                    "unmotivated" => DailyMoodChoice.Unmotivated, _ => throw new AuthApiException(400, "invalid_mood", "Choose one of the four Study Moods.") };
                if (row.Choice is not null) return "Your check-in is already saved for today.";
                row.Choice = selected; row.CheckedInAt = now; row.DismissedAt = null; return "Saved for today. Choose what feels helpful for you.";
            }
            var active = await db.DailyStudyMoods.Where(m => m.UserId == owner.Id && m.StressBreakStartedAt != null).OrderByDescending(m => m.StressBreakStartedAt).FirstOrDefaultAsync(token);
            if (action == "stress-cancel") { if (active is not null) active.StressBreakStartedAt = null; return "Break closed. Continue whenever you feel ready."; }
            if (action == "stress-start")
            {
                if (active is not null) return "Your gentle break is ready to continue.";
                var last = await db.DailyStudyMoods.Where(m => m.UserId == owner.Id).MaxAsync(m => m.LastStressBreakCompletedAt, token);
                if (last is { } completed && now < U(completed).AddMinutes(30)) throw new AuthApiException(409, "stress_cooldown", "Your next Stress Break will be available after the 30-minute rest period.");
                if (row?.Choice != DailyMoodChoice.Stressed) throw new AuthApiException(409, "mood_required", "Choose Stressed in today’s optional Study Mood first.");
                var preferences=await db.UserPreferences.AsNoTracking().SingleOrDefaultAsync(p=>p.UserId==owner.Id,token);
                var owned=await db.UserInventory.Where(i=>i.UserId==owner.Id&&i.ShopItem.ItemType==ShopItemType.StressObject).Select(i=>new{i.ShopItemId,i.ShopItem.Code,i.ShopItem.IsActive}).ToArrayAsync(token);
                var eligible=owned.Where(i=>i.IsActive&&StressCatalogPolicy.Active(i.Code)).ToArray();
                var choices=StressCatalogPolicy.Eligible(eligible.Select(i=>i.Code));
                row.StressObjectCode=surprise?choices[System.Security.Cryptography.RandomNumberGenerator.GetInt32(choices.Length)]
                    :eligible.FirstOrDefault(i=>i.ShopItemId==preferences?.EquippedStressObjectId)?.Code??StressCatalogPolicy.Default;
                row.StressBreakStartedAt = now; return "Tap gently for 15 seconds, or leave whenever you like. There is no score.";
            }
            if (action == "stress-complete")
            {
                if (active is null) return "No active round to finish. Your saved cooldown stays unchanged.";
                if ((now - U(active.StressBreakStartedAt!.Value)).TotalSeconds < 15) throw new AuthApiException(409, "stress_too_early", "The gentle 15-second break is still running. You may exit at any time.");
                active.StressBreakStartedAt = null; active.LastStressBreakCompletedAt = now;
                return "Break complete. Take your time. The next round is available in 30 minutes.";
            }
            throw new AuthApiException(400, "invalid_mood_action", "Choose a valid Study Mood action.");
        }, ct);
        return await Read(owner, ct, message);
    }
}
