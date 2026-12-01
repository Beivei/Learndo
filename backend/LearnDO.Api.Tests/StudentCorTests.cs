using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

public sealed class StudentCorTests
{
    static CancellationToken CT => TestContext.Current.CancellationToken;
    static StudentClassInput Meeting(string code = "TEST", int day = 1, string start = "08:00", string end = "09:00") => new(code, "Synthetic subject", null, day, start, end, "Synthetic room");
    static async Task<LoginResponse> Account(AuthTestHost h) { var email = h.NewEmail(); await h.Register(email); return await h.Login(email); }
    static async Task<HttpResponseMessage> Send(AuthTestHost h, string path, string? token, object body)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/schedule/" + path) { Content = JsonContent.Create(body) };
        request.Headers.Add("X-LearnDO-Linked-Schedule", "1");
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await h.Client.SendAsync(request, CT);
    }
    static ScheduleOperationInput ImportRequest(StudentClassInput[] plan, string token) =>
        new(Guid.NewGuid().ToString("D"), "importCor", null, null, null, null, null, null, ReviewToken: token, CorMeetings: plan);
    static ScheduleOperationInput Create(StudentClassInput m) =>
        new(Guid.NewGuid().ToString("D"), "createSubject", null, null, null, null,
            new(m.CourseCode, m.CourseName, m.ProfessorName), [new(Guid.NewGuid().ToString("D"), m.DayOfWeek, m.StartTime, m.EndTime, m.Room)]);
    static async Task<StudentScheduleWorkspace> Read(AuthTestHost h, string token)
    {
        using var q = new HttpRequestMessage(HttpMethod.Get, "/api/schedule");
        q.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var result = await h.Client.SendAsync(q, CT);
        Assert.Equal(HttpStatusCode.OK, result.StatusCode);
        return (await result.Content.ReadFromJsonAsync<StudentScheduleWorkspace>(CT))!;
    }
    static async Task<CorReview> Review(AuthTestHost h, string token, StudentClassInput[] plan)
    {
        using var r = await Send(h, "cor/review", token, new CorReviewInput(plan)); Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return (await r.Content.ReadFromJsonAsync<CorReview>(CT))!;
    }
    static async Task<ScheduleCommittedResult> Import(AuthTestHost h, string token, StudentClassInput[] plan, CorReview review)
    {
        using var r = await Send(h, "operations", token, ImportRequest(plan, review.ReviewToken)); Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return (await r.Content.ReadFromJsonAsync<ScheduleCommittedResult>(CT))!;
    }
    [Fact]
    public async Task Review_never_writes_and_import_is_owned_additive_and_marks_cor_without_touching_tasks_or_rewards()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var b = await Account(h);
        using var manual = await Send(h, "operations", a.Token, Create(Meeting("MANUAL"))); Assert.Equal(HttpStatusCode.OK, manual.StatusCode);
        StudentClassInput[] plan = [Meeting("NEW", 3), Meeting("NEW", 5)];
        var review = await Review(h, a.Token, plan); Assert.Equal(2, review.NewMeetings);
        await using var db = h.Database(); Assert.Single(await db.Classes.Where(c => c.UserId == a.User.Id).ToArrayAsync(CT));
        var saved = await Import(h, a.Token, plan, review); Assert.Equal(2, saved.Added); Assert.Equal(3, (await Read(h, a.Token)).Classes.Length);
        Assert.Equal(2, (await Read(h, a.Token)).Classes.Count(c => c.Source == "cor")); Assert.Contains((await Read(h, a.Token)).Classes, c => c.CourseCode == "MANUAL" && c.Source == "manual");
        Assert.False(await db.Classes.AnyAsync(c => c.UserId == b.User.Id, CT));
        Assert.False(await db.PointTransactions.AnyAsync(c => c.UserId == a.User.Id, CT)); Assert.False(await db.Tasks.AnyAsync(c => c.UserId == a.User.Id, CT));
    }
    [Fact]
    public async Task Duplicates_ignore_code_case_and_whitespace_keep_original_text_and_skip_duplicates_within_batch()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        using var original = await Send(h, "operations", a.Token, Create(Meeting("Test")));
        StudentClassInput[] plan = [Meeting(" test ") with { CourseName = "Must not replace" }, Meeting("NEW", 2), Meeting(" N E W ", 2)];
        var review = await Review(h, a.Token, plan); Assert.Equal(2, review.Duplicates); Assert.Equal(1, review.NewMeetings);
        var saved = await Import(h, a.Token, plan, review); Assert.Equal(1, saved.Added); Assert.Equal(2, saved.Skipped);
        Assert.Equal("Synthetic subject", (await Read(h, a.Token)).Classes.Single(c => c.CourseCode == "Test").CourseName);
    }
    [Fact]
    public async Task Overlaps_are_explicit_but_adjacent_meetings_are_allowed_and_originals_survive()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        using var existing = await Send(h, "operations", a.Token, Create(Meeting("OLD")));
        StudentClassInput[] plan = [Meeting("ADJ", start: "09:00", end: "10:00"), Meeting("OVER", start: "08:30", end: "09:30")];
        var review = await Review(h, a.Token, plan); Assert.Empty(review.Rows[0].Conflicts); Assert.Equal(2, review.Rows[1].Conflicts.Length);
        var saved = await Import(h, a.Token, plan, review); Assert.Equal(3, (await Read(h, a.Token)).Classes.Length);
    }
    [Fact]
    public async Task Changed_plan_and_changed_schedule_refuse_entire_import_until_reviewed_again()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        StudentClassInput[] plan = [Meeting()]; var review = await Review(h, a.Token, plan);
        using var changed = await Send(h, "operations", a.Token, ImportRequest([Meeting("OTHER")], review.ReviewToken)); Assert.Equal(HttpStatusCode.Conflict, changed.StatusCode);
        using var manual = await Send(h, "operations", a.Token, Create(Meeting("MANUAL", 2)));
        using var stale = await Send(h, "operations", a.Token, ImportRequest(plan, review.ReviewToken)); Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        await using var db = h.Database(); Assert.Single(await db.Classes.Where(c => c.UserId == a.User.Id).ToArrayAsync(CT));
        await Import(h, a.Token, plan, await Review(h, a.Token, plan));
    }
    [Fact]
    public async Task Concurrent_import_and_network_retry_never_create_duplicate_meetings()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        StudentClassInput[] plan = [Meeting(), Meeting("OTHER", 2)]; var review = await Review(h, a.Token, plan);
        var results = await Task.WhenAll(Send(h, "operations", a.Token, ImportRequest(plan, review.ReviewToken)), Send(h, "operations", a.Token, ImportRequest(plan, review.ReviewToken)));
        try { Assert.Single(results, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(results, r => r.StatusCode == HttpStatusCode.Conflict); }
        finally { foreach (var r in results) r.Dispose(); }
        var fresh = await Review(h, a.Token, plan); Assert.Equal(2, fresh.Duplicates);
        var retry = await Import(h, a.Token, plan, fresh); Assert.Equal(0, retry.Added); Assert.Equal(2, (await Read(h, a.Token)).Classes.Length);
    }
    [Fact]
    public async Task Review_is_bound_to_owner_and_cannot_be_used_by_another_account()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var b = await Account(h);
        StudentClassInput[] plan = [Meeting()]; var review = await Review(h, a.Token, plan);
        using var forbidden = await Send(h, "operations", b.Token, ImportRequest(plan, review.ReviewToken));
        Assert.Equal(HttpStatusCode.Conflict, forbidden.StatusCode);
        await using var db = h.Database(); Assert.False(await db.Classes.AnyAsync(c => c.UserId == a.User.Id || c.UserId == b.User.Id, CT));
    }
    [Theory]
    [InlineData("cor/review")][InlineData("operations")]
    public async Task Cor_routes_require_authentication(string path)
    {
        await using var h = await AuthTestHost.Start(); using var r = await Send(h, path, null, new { meetings = new[] { Meeting() } });
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }
    [Theory]
    [InlineData(0)][InlineData(61)]
    public async Task Empty_and_oversized_batches_are_rejected(int count)
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        using var r = await Send(h, "cor/review", a.Token, new CorReviewInput(Enumerable.Repeat(Meeting(), count).ToArray())); Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }
    [Fact]
    public async Task One_invalid_row_rejects_whole_plan_without_partial_save()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h);
        using var r = await Send(h, "operations", a.Token, ImportRequest([Meeting(), Meeting(day: 0)], "invalid")); Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        await using var db = h.Database(); Assert.False(await db.Classes.AnyAsync(c => c.UserId == a.User.Id, CT));
    }
}
