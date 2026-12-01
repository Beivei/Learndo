using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;

namespace LearnDO.Api.Productivity;

// Only reviewed meeting fields reach this API. Images and raw OCR stay on the device.
public sealed record CorReviewInput(StudentClassInput[]? Meetings);
public sealed record CorReviewRow(int Index, bool Duplicate, StudentClassView[] Conflicts, string? DuplicateReason = null);
public sealed record CorReview(string ReviewToken, CorReviewRow[] Rows, int NewMeetings, int Duplicates);
public sealed class CorReviewChangedException(CorReview review) : Exception
{
    public CorReview Review { get; } = review;
}

public sealed partial class StudentScheduleService
{
    static Prepared[] CorPlan(StudentClassInput[]? meetings)
    {
        if (meetings is null || meetings.Length is < 1 or > 60 || meetings.Any(x => x is null))
            throw new AuthApiException(400, "invalid_cor", "Review between 1 and 60 valid meetings.");
        return meetings.Select(Prepare).ToArray();
    }
    static string CorKey(string code, int day, string start, string end) =>
        Regex.Replace(code.Trim(), @"\s+", "").ToUpperInvariant() + "|" + day + "|" + start + "|" + end;
    static StudentClassView CorView(Prepared p, int i) => new("draft:" + i, p.Code, p.Name, p.Professor, (int)p.Day,
        p.Start.ToString("HH:mm", CultureInfo.InvariantCulture), p.End.ToString("HH:mm", CultureInfo.InvariantCulture), p.Room, "cor", DateTime.UnixEpoch);
    static CorReview BuildCorReview(AccountProfile owner, Prepared[] plan, StudentScheduleWorkspace workspace)
    {
        var existing = workspace.Classes.OrderBy(x => x.Id, StringComparer.Ordinal).ToArray();
        var seen = existing.Select(c => CorKey(c.CourseCode, c.DayOfWeek, c.StartTime, c.EndTime)).ToHashSet(StringComparer.Ordinal);
        var existingKeys = new HashSet<string>(seen, StringComparer.Ordinal);
        var accepted = new List<StudentClassView>(); var rows = new List<CorReviewRow>();
        for (var i = 0; i < plan.Length; i++)
        {
            var candidate = CorView(plan[i], i);
            var duplicate = !seen.Add(CorKey(candidate.CourseCode, candidate.DayOfWeek, candidate.StartTime, candidate.EndTime));
            var conflicts = duplicate ? [] : existing.Concat(accepted).Where(c => c.DayOfWeek == candidate.DayOfWeek
                && string.CompareOrdinal(c.StartTime, candidate.EndTime) < 0 && string.CompareOrdinal(c.EndTime, candidate.StartTime) > 0).ToArray();
            rows.Add(new(i, duplicate, conflicts, duplicate ? (existingKeys.Contains(CorKey(candidate.CourseCode,candidate.DayOfWeek,candidate.StartTime,candidate.EndTime)) ? "already_saved" : "repeated_in_import") : null));
            if (!duplicate) accepted.Add(candidate);
        }
        var hash = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new { owner.Id, plan, existing })));
        return new(hash, rows.ToArray(), accepted.Count, rows.Count(r => r.Duplicate));
    }
    public async Task<CorReview> ReviewCor(AccountProfile owner, CorReviewInput input, CancellationToken ct)
    {
        var plan = CorPlan(input.Meetings);
        return await unit.RunAsync(owner.Email, async token => BuildCorReview(owner, plan, await Read(owner, token)), ct);
    }
}
