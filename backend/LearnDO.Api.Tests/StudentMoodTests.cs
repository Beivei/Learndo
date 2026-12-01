using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Xunit;
namespace LearnDO.Api.Tests.Stage3;
public sealed class StudentMoodTests
{
    static CancellationToken CT => TestContext.Current.CancellationToken;
    static async Task<LoginResponse> Account(AuthTestHost h) { var e = h.NewEmail(); await h.Register(e); return await h.Login(e); }
    static async Task<HttpResponseMessage> Send(AuthTestHost h, string? token, string action = "", string? choice = null)
    {
        using var q = new HttpRequestMessage(action == "" ? HttpMethod.Get : HttpMethod.Post, "/api/study-mood" + (action == "" ? "" : "/" + action));
        if (token is not null) q.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (action == "stress-start")
        {
            q.RequestUri = new Uri("/api/study-mood/stress-start-reviewed", UriKind.Relative);
            q.Content = JsonContent.Create(new { surprise = false });
        }
        else if (choice is not null) q.Content = JsonContent.Create(new { choice });
        return await h.Client.SendAsync(q, CT);
    }
    static async Task<StudentMoodWorkspace> Ok(AuthTestHost h, string token, string action = "", string? choice = null)
    {
        using var r = await Send(h, token, action, choice); Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return (await r.Content.ReadFromJsonAsync<StudentMoodWorkspace>(CT))!;
    }
    [Fact] public async Task Daily_checkin_is_optional_account_owned_idempotent_and_never_rewards()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var b = await Account(h);
        Assert.Null((await Ok(h, a.Token)).Choice);
        Assert.Equal("focused", (await Ok(h, a.Token, "check-in", "focused")).Choice);
        Assert.Equal("focused", (await Ok(h, a.Token, "check-in", "stressed")).Choice);
        await h.Restart(); Assert.Equal("focused", (await Ok(h, a.Token)).Choice); Assert.Null((await Ok(h, b.Token)).Choice);
        await using var db = h.Database(); Assert.Single(await db.DailyStudyMoods.Where(x => x.UserId == a.User.Id).ToArrayAsync(CT));
        Assert.False(await db.PointTransactions.AnyAsync(x => x.UserId == a.User.Id, CT)); Assert.False(await db.StreakActivities.AnyAsync(x => x.UserId == a.User.Id, CT));
    }
    [Fact] public async Task Dismiss_and_reopen_keep_choice_and_next_local_date_is_new()
    {
        await using var h = await AuthTestHost.Start(); h.Clock.Set(new DateTimeOffset(2026, 11, 5, 15, 59, 0, TimeSpan.Zero)); var a = await Account(h);
        Assert.True((await Ok(h, a.Token, "dismiss")).Dismissed); Assert.False((await Ok(h, a.Token, "reopen")).Dismissed);
        await Ok(h, a.Token, "check-in", "tired"); var hidden = await Ok(h, a.Token, "dismiss"); Assert.Equal("tired", hidden.Choice);
        h.Clock.Advance(TimeSpan.FromMinutes(2)); var next = await Ok(h, a.Token); Assert.Equal(new DateOnly(2026, 11, 6), next.LocalDate); Assert.False(next.Dismissed); Assert.Null(next.Choice);
    }
    [Fact] public async Task Coffee_cup_requires_stressed_and_fifteen_seconds_and_cooldown_survives_restart()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        using (var r = await Send(h, a.Token, "stress-start")) Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
        await Ok(h, a.Token, "check-in", "stressed"); var start = await Ok(h, a.Token, "stress-start"); Assert.NotNull(start.StressBreakStartedAt);
        h.Clock.Advance(TimeSpan.FromSeconds(14)); using (var r = await Send(h, a.Token, "stress-complete")) Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
        h.Clock.Advance(TimeSpan.FromSeconds(1)); var done = await Ok(h, a.Token, "stress-complete"); Assert.Null(done.StressBreakStartedAt); Assert.Equal(1800, done.CooldownSeconds);
        await h.Restart(); Assert.Equal(done.StressAvailableAt, (await Ok(h, a.Token)).StressAvailableAt);
        h.Clock.Advance(TimeSpan.FromSeconds(30)); Assert.Equal(done.StressAvailableAt, (await Ok(h, a.Token, "stress-complete")).StressAvailableAt);
        using (var r = await Send(h, a.Token, "stress-start")) Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
        h.Clock.Advance(TimeSpan.FromSeconds(1770)); Assert.NotNull((await Ok(h, a.Token, "stress-start")).StressBreakStartedAt);
        await using var db = h.Database(); Assert.False(await db.PointTransactions.AnyAsync(x => x.UserId == a.User.Id, CT));
    }
    [Fact] public async Task Cooldown_spans_midnight_and_skipping_never_starts_a_cooldown()
    {
        await using var h = await AuthTestHost.Start(); h.Clock.Set(new DateTimeOffset(2026, 11, 5, 15, 59, 40, TimeSpan.Zero)); var a = await Account(h);
        await Ok(h, a.Token, "check-in", "stressed"); await Ok(h, a.Token, "stress-start"); Assert.Equal(0, (await Ok(h, a.Token, "stress-cancel")).CooldownSeconds);
        await Ok(h, a.Token, "stress-start"); h.Clock.Advance(TimeSpan.FromSeconds(15)); var done = await Ok(h, a.Token, "stress-complete");
        h.Clock.Advance(TimeSpan.FromSeconds(10)); var next = await Ok(h, a.Token); Assert.Equal(new DateOnly(2026, 11, 6), next.LocalDate); Assert.Null(next.Choice); Assert.Equal(done.StressAvailableAt, next.StressAvailableAt);
        await Ok(h, a.Token, "check-in", "stressed"); using var r = await Send(h, a.Token, "stress-start"); Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
    }
    [Fact] public async Task Concurrent_completion_and_start_have_one_round_and_one_cooldown()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); await Ok(h, a.Token, "check-in", "stressed");
        var starts = await Task.WhenAll(Ok(h, a.Token, "stress-start"), Ok(h, a.Token, "stress-start")); Assert.Equal(starts[0].StressBreakStartedAt, starts[1].StressBreakStartedAt);
        h.Clock.Advance(TimeSpan.FromSeconds(15)); var ends = await Task.WhenAll(Ok(h, a.Token, "stress-complete"), Ok(h, a.Token, "stress-complete")); Assert.Equal(ends[0].StressAvailableAt, ends[1].StressAvailableAt);
    }
    [Fact] public async Task Invalid_choice_and_unauthenticated_calls_cannot_create_rows()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        using (var r = await Send(h, a.Token, "check-in", "diagnosis")) Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        using (var r = await Send(h, null)) Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        await using var db = h.Database(); Assert.False(await db.DailyStudyMoods.AnyAsync(x => x.UserId == a.User.Id, CT));
    }
}
