using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;
public sealed class StudentFocusTests
{
    static CancellationToken CT => TestContext.Current.CancellationToken;
    static async Task<LoginResponse> Account(AuthTestHost h) { var email = h.NewEmail(); await h.Register(email); return await h.Login(email); }
    static async Task<HttpResponseMessage> Send(AuthTestHost h, string path, string? token, string method = "POST", object? body = null)
    {
        using var q = new HttpRequestMessage(new HttpMethod(method), "/api/focus" + path);
        if (token is not null) q.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null) q.Content = JsonContent.Create(body);
        return await h.Client.SendAsync(q, CT);
    }
    static async Task<StudentFocusWorkspace> Ok(AuthTestHost h, string path, string token, string method = "POST")
    {
        using var response = await Send(h, path, token, method); Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<StudentFocusWorkspace>(CT))!;
    }
    static async Task<StudentFocusView> Start(AuthTestHost h, string token) => (await Ok(h, "/start", token)).Session!;
    [Fact]
    public async Task Pause_resume_restore_count_only_running_time_and_complete_once()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var s = await Start(h, a.Token);
        h.Clock.Advance(TimeSpan.FromMinutes(10)); var paused = (await Ok(h, "/" + s.Id + "/pause", a.Token)).Session!;
        Assert.Equal(600, paused.ActiveSeconds); Assert.Equal(900, paused.RemainingSeconds);
        h.Clock.Advance(TimeSpan.FromMinutes(90)); await h.Restart(); var restored = (await Ok(h, "", a.Token, "GET")).Session!;
        Assert.Equal("paused", restored.Status); Assert.Equal(900, restored.RemainingSeconds);
        await Ok(h, "/" + s.Id + "/resume", a.Token); h.Clock.Advance(TimeSpan.FromMinutes(15));
        var done = await Ok(h, "/" + s.Id + "/complete", a.Token); Assert.Equal("completed", done.Session!.Status); Assert.Equal(10, done.PointsBalance);
        Assert.Equal(10, (await Ok(h, "/" + s.Id + "/complete", a.Token)).PointsBalance);
        await using var db = h.Database(); var stored = await db.FocusSessions.SingleAsync(f => f.UserId == a.User.Id, CT);
        Assert.Equal(1500, stored.ActiveSeconds); Assert.NotNull(stored.RewardProcessedAt);
        Assert.Single(await db.PointTransactions.Where(t => t.UserId == a.User.Id).ToArrayAsync(CT)); Assert.Single(await db.StreakActivities.Where(t => t.UserId == a.User.Id).ToArrayAsync(CT));
    }
    [Fact]
    public async Task Long_session_survives_two_hours_and_rewards_once_after_the_planned_time()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        using var invalid = await Send(h, "/start/301", a.Token);
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        var s = (await Ok(h, "/start/300", a.Token)).Session!;
        Assert.Equal(300, s.PlannedMinutes); Assert.Equal(18000, s.RemainingSeconds);
        h.Clock.Advance(TimeSpan.FromHours(3));
        var paused = (await Ok(h, "/" + s.Id + "/pause", a.Token)).Session!;
        Assert.Equal(7200, paused.RemainingSeconds);
        h.Clock.Advance(TimeSpan.FromMinutes(30));
        await Ok(h, "/" + s.Id + "/resume", a.Token);
        h.Clock.Advance(TimeSpan.FromSeconds(7199));
        using var early = await Send(h, "/" + s.Id + "/complete", a.Token);
        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        h.Clock.Advance(TimeSpan.FromSeconds(1));
        var done = await Ok(h, "/" + s.Id + "/complete", a.Token);
        Assert.Equal(18000, done.Session!.ActiveSeconds); Assert.Equal(10, done.PointsBalance);
        Assert.Equal(10, (await Ok(h, "/" + s.Id + "/complete", a.Token)).PointsBalance);
    }

    [Fact]
    public async Task Early_or_forged_completion_cannot_reward_and_reset_cancels()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        using var start = await Send(h, "/start", a.Token, body: new { userId = 9999, activeSeconds = 1500, plannedMinutes = 0 }); Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        var s = (await start.Content.ReadFromJsonAsync<StudentFocusWorkspace>(CT))!.Session!;
        h.Clock.Advance(TimeSpan.FromSeconds(1499)); using var early = await Send(h, "/" + s.Id + "/complete", a.Token, body: new { activeSeconds = 1500, minutes = 25 });
        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        var reset = await Ok(h, "/" + s.Id + "/reset", a.Token); Assert.Equal("cancelled", reset.Session!.Status); Assert.Equal(0, reset.PointsBalance);
        using var retry = await Send(h, "/" + s.Id + "/complete", a.Token); Assert.Equal(HttpStatusCode.Conflict, retry.StatusCode);
        await using var db = h.Database(); Assert.False(await db.PointTransactions.AnyAsync(t => t.UserId == a.User.Id, CT)); Assert.False(await db.StreakActivities.AnyAsync(t => t.UserId == a.User.Id, CT));
    }
    [Fact]
    public async Task Running_session_survives_restart_and_completes_at_exact_boundary()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var s = await Start(h, a.Token);
        h.Clock.Advance(TimeSpan.FromMinutes(25)); await h.Restart(); var state = await Ok(h, "", a.Token, "GET");
        Assert.Equal("running", state.Session!.Status); Assert.Equal(0, state.Session.RemainingSeconds); Assert.Equal(0, state.PointsBalance);
        Assert.Equal(10, (await Ok(h, "/" + s.Id + "/complete", a.Token)).PointsBalance);
    }
    [Fact]
    public async Task Expiry_is_anchored_to_state_change_and_notice_requires_explicit_dismissal()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var s = await Start(h, a.Token);
        h.Clock.Advance(TimeSpan.FromHours(2)); var expired = await Ok(h, "", a.Token, "GET");
        Assert.Equal("expired", expired.Session!.Status); Assert.Equal(s.ExpiresAt, expired.Session.EndedAt); Assert.Single(expired.ExpiredNotices);
        Assert.Single((await Ok(h, "", a.Token, "GET")).ExpiredNotices); Assert.Equal(0, (await Ok(h, "/" + s.Id + "/complete", a.Token)).PointsBalance);
        await Start(h, a.Token); Assert.Single((await Ok(h, "", a.Token, "GET")).ExpiredNotices);
        var dismissed = await Ok(h, "/" + s.Id + "/dismiss-expiry", a.Token); Assert.Empty(dismissed.ExpiredNotices); Assert.Equal("running", dismissed.Session!.Status);
        await using var db = h.Database(); Assert.False(await db.PointTransactions.AnyAsync(t => t.UserId == a.User.Id, CT)); Assert.False(await db.StreakActivities.AnyAsync(t => t.UserId == a.User.Id, CT));
    }
    [Fact]
    public async Task Paused_session_expires_from_last_pause_and_duplicate_reads_do_not_extend_it()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var s = await Start(h, a.Token);
        h.Clock.Advance(TimeSpan.FromMinutes(10)); var p = (await Ok(h, "/" + s.Id + "/pause", a.Token)).Session!;
        h.Clock.Advance(TimeSpan.FromHours(1)); Assert.Equal(p.LastStateChangedAt, (await Ok(h, "/" + s.Id + "/pause", a.Token)).Session!.LastStateChangedAt);
        h.Clock.Advance(TimeSpan.FromHours(1)); var result = await Ok(h, "", a.Token, "GET"); Assert.Equal("expired", result.Session!.Status); Assert.Equal(p.ExpiresAt, result.Session.EndedAt); Assert.Equal(600, result.Session.ActiveSeconds);
    }
    [Fact]
    public async Task Focus_cap_pays_three_positive_rewards_and_records_zero_and_streak_after_cap()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        for (var i = 0; i < 4; i++) { var s = await Start(h, a.Token); h.Clock.Advance(TimeSpan.FromMinutes(25)); var r = await Ok(h, "/" + s.Id + "/complete", a.Token); Assert.Equal(Math.Min(30, (i + 1) * 10), r.PointsBalance); }
        await using var db = h.Database(); var rows = await db.PointTransactions.Where(t => t.UserId == a.User.Id).ToArrayAsync(CT); Assert.Equal(4, rows.Length); Assert.Equal(3, rows.Count(t => t.Amount > 0)); Assert.Contains(rows, t => t.Amount == 0); Assert.Single(await db.StreakActivities.Where(s => s.UserId == a.User.Id).ToArrayAsync(CT));
    }
    [Fact]
    public async Task Completion_uses_current_local_day_and_separate_task_cap()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); h.Clock.Set(new DateTimeOffset(2026, 11, 4, 15, 40, 0, TimeSpan.Zero));
        await using (var db = h.Database()) { db.PointTransactions.Add(new PointTransaction { UserId = a.User.Id, Reason = PointTransactionReason.TaskCompleted, Amount = 200, ReferenceId = 77777, RewardDate = new DateOnly(2026, 11, 5) }); await db.SaveChangesAsync(CT); }
        var s = await Start(h, a.Token); h.Clock.Advance(TimeSpan.FromMinutes(25)); Assert.Equal(210, (await Ok(h, "/" + s.Id + "/complete", a.Token)).PointsBalance);
        await using var after = h.Database(); Assert.Equal(new DateOnly(2026, 11, 5), (await after.StreakActivities.SingleAsync(s => s.UserId == a.User.Id, CT)).ActivityDate);
        Assert.Equal(new DateOnly(2026, 11, 5), (await after.PointTransactions.SingleAsync(t => t.UserId == a.User.Id && t.Reason == PointTransactionReason.FocusCompleted, CT)).RewardDate);
    }
    [Fact]
    public async Task Other_account_cannot_change_or_dismiss_a_guessed_focus_session()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var b = await Account(h); var s = await Start(h, a.Token);
        Assert.Null((await Ok(h, "", b.Token, "GET")).Session);
        foreach (var action in new[] { "pause", "resume", "complete", "reset", "dismiss-expiry" }) { using var r = await Send(h, "/" + s.Id + "/" + action, b.Token); Assert.Equal(HttpStatusCode.NotFound, r.StatusCode); }
        Assert.Equal("running", (await Ok(h, "", a.Token, "GET")).Session!.Status);
    }
    [Fact]
    public async Task Concurrent_starts_create_one_active_session_and_never_silently_cancel()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        var responses = await Task.WhenAll(Send(h, "/start", a.Token), Send(h, "/start", a.Token));
        try { Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict); } finally { foreach (var r in responses) r.Dispose(); }
        await using var db = h.Database(); Assert.Single(await db.FocusSessions.Where(s => s.UserId == a.User.Id).ToArrayAsync(CT));
    }
    [Fact]
    public async Task Concurrent_completions_award_once()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var s = await Start(h, a.Token); h.Clock.Advance(TimeSpan.FromMinutes(25));
        var results = await Task.WhenAll(Ok(h, "/" + s.Id + "/complete", a.Token), Ok(h, "/" + s.Id + "/complete", a.Token)); Assert.All(results, r => Assert.Equal(10, r.PointsBalance));
        await using var db = h.Database(); Assert.Single(await db.PointTransactions.Where(p => p.UserId == a.User.Id).ToArrayAsync(CT));
    }
    [Fact]
    public async Task Anonymous_and_expired_sessions_are_denied()
    {
        await using var h = await AuthTestHost.Start(); using var no = await Send(h, "/start", null); Assert.Equal(HttpStatusCode.Unauthorized, no.StatusCode);
        var a = await Account(h); h.Clock.Advance(TimeSpan.FromDays(8)); using var expired = await Send(h, "/start", a.Token); Assert.Equal(HttpStatusCode.Unauthorized, expired.StatusCode);
    }
}
