using System.Globalization;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

public sealed record StudentFocusView(string Id, string Status, int ActiveSeconds, int RemainingSeconds, int PlannedMinutes,
    DateTime StartedAt, DateTime LastStateChangedAt, DateTime? LastResumedAt, DateTime? EndedAt, DateTime ExpiresAt, DateTime? ExpiredNoticeSeenAt);
public sealed record StudentFocusWorkspace(StudentFocusView? Session, StudentFocusView[] ExpiredNotices,
    DateTime ServerNow, int PointsBalance, int FocusPointsThisPeriod, string? Notice);

public sealed class StudentFocusService(AppDbContext db, AuthIdentityTransaction unit, TimeProvider clock)
{
    const int DefaultMinutes = 25;
    static int RequiredSeconds(FocusSession s) => s.PlannedMinutes * 60;
    DateTime Now() { var t = clock.GetUtcNow().UtcDateTime; return new(t.Ticks - t.Ticks % 10, DateTimeKind.Utc); }
    static DateTime U(DateTime value) => RewardPeriods.Utc(value);
    static bool Active(FocusSession s) => s.Status is FocusSessionStatus.Running or FocusSessionStatus.Paused;
    static int Seconds(FocusSession s, DateTime now) => Math.Clamp(s.ActiveSeconds + (s.Status == FocusSessionStatus.Running && s.LastResumedAt is { } resumed
        ? (int)Math.Min(RequiredSeconds(s), Math.Max(0, (U(now) - U(resumed)).TotalSeconds)) : 0), 0, RequiredSeconds(s));
    static DateTime Expiry(FocusSession s)
    {
        // Keep the existing two-hour window for paused sessions and extend running
        // sessions only by the remaining study time beyond the original 25 minutes.
        var extension = s.LastResumedAt.HasValue ? Math.Max(0, RequiredSeconds(s) - s.ActiveSeconds - DefaultMinutes * 60) : 0;
        return U(s.LastStateChangedAt).AddHours(2).AddSeconds(extension);
    }
    static void Expire(FocusSession s, DateTime now)
    {
        var deadline = Expiry(s);
        if (!Active(s) || now < deadline) return;
        s.ActiveSeconds = Seconds(s, deadline); s.LastResumedAt = null; s.EndedAt = deadline; s.Status = FocusSessionStatus.Expired;
    }
    static StudentFocusView View(FocusSession s, DateTime now) => new(s.Id.ToString(CultureInfo.InvariantCulture), s.Status.ToString().ToLowerInvariant(),
        Seconds(s, now), RequiredSeconds(s) - Seconds(s, now), s.PlannedMinutes, U(s.StartedAt), U(s.LastStateChangedAt), s.LastResumedAt is { } r ? U(r) : null,
        s.EndedAt is { } e ? U(e) : null, s.Status == FocusSessionStatus.Expired ? U(s.EndedAt!.Value) : Expiry(s), s.ExpiredNoticeSeenAt is { } n ? U(n) : null);
    async Task<UserPreferences> Preferences(int owner, CancellationToken ct)
    {
        var p = (await db.UserPreferences.FromSqlInterpolated($"SELECT * FROM UserPreferences WHERE UserId={owner} FOR UPDATE").ToListAsync(ct)).SingleOrDefault();
        if (p is null) { p = new UserPreferences { UserId = owner }; db.UserPreferences.Add(p); } return p;
    }
    async Task<FocusSession[]> Reconcile(int owner, DateTime now, CancellationToken ct)
    {
        var sessions = await db.FocusSessions.Where(s => s.UserId == owner && (s.Status == FocusSessionStatus.Running || s.Status == FocusSessionStatus.Paused)).ToArrayAsync(ct);
        foreach (var s in sessions) Expire(s, now); return sessions;
    }
    public async Task<StudentFocusWorkspace> Read(AccountProfile owner, CancellationToken ct, string? notice = null)
    {
        await unit.RunAsync(owner.Email, async token => { await Reconcile(owner.Id, Now(), token); return true; }, ct);
        var now = Now();
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var latest = await db.FocusSessions.AsNoTracking().Where(s => s.UserId == owner.Id).OrderByDescending(s => s.Id).FirstOrDefaultAsync(ct);
        var expired = await db.FocusSessions.AsNoTracking().Where(s => s.UserId == owner.Id && s.Status == FocusSessionStatus.Expired && s.ExpiredNoticeSeenAt == null).OrderBy(s => s.Id).Take(10).ToArrayAsync(ct);
        var p = await db.UserPreferences.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == owner.Id, ct);
        var date = RewardPeriods.Date(now, RewardPeriods.Zone(owner.TimeZoneId), p);
        var balance = await db.PointTransactions.Where(t => t.UserId == owner.Id).SumAsync(t => (int?)t.Amount, ct) ?? 0;
        var earned = await db.PointTransactions.Where(t => t.UserId == owner.Id && t.Reason == PointTransactionReason.FocusCompleted && t.RewardDate == date).SumAsync(t => (int?)t.Amount, ct) ?? 0;
        await transaction.CommitAsync(ct);
        return new(latest is null ? null : View(latest, now), expired.Select(s => View(s, now)).ToArray(), now, balance, earned, notice);
    }
    public async Task<StudentFocusWorkspace> Start(AccountProfile owner, CancellationToken ct, int plannedMinutes = DefaultMinutes)
    {
        if (plannedMinutes is < 15 or > 300)
            throw new AuthApiException(400, "invalid_focus_duration", "Choose a duration from 15 to 300 minutes.");
        await unit.RunAsync(owner.Email, async token =>
        {
            var now = Now(); var sessions = await Reconcile(owner.Id, now, token);
            if (sessions.Any(Active)) throw new AuthApiException(409, "focus_exists", "You already have a Focus session. Resume it or reset it.");
            db.FocusSessions.Add(new FocusSession { UserId = owner.Id, PlannedMinutes = plannedMinutes, StartedAt = now, LastResumedAt = now, LastStateChangedAt = now }); return true;
        }, ct);
        return await Read(owner, ct, $"Your {plannedMinutes}-minute Focus session has started.");
    }
    public async Task<StudentFocusWorkspace> Act(AccountProfile owner, int id, string action, CancellationToken ct)
    {
        var notice = await unit.RunAsync(owner.Email, async token =>
        {
            // Same order as Tasks/Shop: identity then preference, then activity record.
            var p = await Preferences(owner.Id, token);
            var s = (await db.FocusSessions.FromSqlInterpolated($"SELECT * FROM FocusSessions WHERE Id={id} AND UserId={owner.Id} FOR UPDATE").ToListAsync(token)).SingleOrDefault()
                ?? throw new AuthApiException(404, "focus_unavailable", "This Focus session is not available.");
            var now = Now(); Expire(s, now);
            if (action == "dismiss-expiry")
            {
                if (s.Status != FocusSessionStatus.Expired) throw new AuthApiException(409, "focus_changed", "Refresh your Focus session.");
                s.ExpiredNoticeSeenAt ??= now; return "Notice dismissed. You can start fresh whenever you are ready.";
            }
            if (s.Status == FocusSessionStatus.Expired) return "Your unfinished Focus session expired. No points were awarded. You can start fresh.";
            if (action == "complete" && s.Status == FocusSessionStatus.Completed) return "This Focus session was already completed. No duplicate reward was granted.";
            if (!Active(s)) throw new AuthApiException(409, "focus_changed", "This session has finished. Refresh before starting another.");
            if (action == "pause")
            {
                if (s.Status == FocusSessionStatus.Paused) return "Focus is already paused.";
                s.ActiveSeconds = Seconds(s, now); s.LastResumedAt = null; s.Status = FocusSessionStatus.Paused; s.LastStateChangedAt = now; return "Paused. Paused time does not count.";
            }
            if (action == "resume")
            {
                if (s.Status == FocusSessionStatus.Running) return "Focus is already running.";
                s.LastResumedAt = now; s.LastStateChangedAt = now; s.Status = FocusSessionStatus.Running; return "Focus resumed.";
            }
            if (action == "reset")
            {
                s.ActiveSeconds = Seconds(s, now); s.LastResumedAt = null; s.Status = FocusSessionStatus.Cancelled; s.EndedAt = now; return "Session reset. No points were awarded.";
            }
            if (action != "complete") throw new AuthApiException(400, "invalid_focus_action", "Choose a valid Focus action.");
            if (Seconds(s, now) < RequiredSeconds(s)) throw new AuthApiException(409, "focus_too_early", "Complete the planned active Focus time first.");
            if (s.RewardProcessedAt is not null || await db.PointTransactions.AnyAsync(t => t.UserId == owner.Id && t.Reason == PointTransactionReason.FocusCompleted && t.ReferenceId == id, token))
                throw new AuthApiException(409, "focus_history_unavailable", "Your session history needs checking. No duplicate reward was granted.");
            RewardPeriods.ApplyPending(p, now); var zone = RewardPeriods.Zone(owner.TimeZoneId); var date = RewardPeriods.Date(now, zone, p);
            var rewarded = await db.PointTransactions.CountAsync(t => t.UserId == owner.Id && t.Reason == PointTransactionReason.FocusCompleted && t.RewardDate == date && t.Amount > 0, token);
            var points = rewarded < 3 ? 10 : 0;
            s.ActiveSeconds = RequiredSeconds(s); s.LastResumedAt = null; s.Status = FocusSessionStatus.Completed; s.EndedAt = now; s.RewardProcessedAt = now;
            db.PointTransactions.Add(new PointTransaction { UserId = owner.Id, Amount = points, Reason = PointTransactionReason.FocusCompleted, ReferenceId = id, RewardDate = date, CreatedAt = now });
            var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now, zone));
            if (!await db.StreakActivities.AnyAsync(a => a.UserId == owner.Id && a.ActivityDate == day, token)) {
                await PersonalStreaks.BeforeProductiveDate(db,p,owner.Id,zone,now,token);
                db.StreakActivities.Add(new StreakActivity { UserId = owner.Id, ActivityDate = day, CreatedAt = now });
            }
            return points > 0 ? "Focus complete. +10 points. A short break is ready when you are." : "Focus complete. Daily Focus points limit reached; your productive day is still recorded.";
        }, ct);
        return await Read(owner, ct, notice);
    }
}
