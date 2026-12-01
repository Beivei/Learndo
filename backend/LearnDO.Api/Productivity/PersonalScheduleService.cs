using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

public sealed record PersonalSubjectFields(string? Code, string? Name, string? Professor);
public sealed record PersonalMeetingFields(string ClientRowId, int DayOfWeek, string? StartTime, string? EndTime, string? Room);
public sealed record ScheduleOperationInput(string OperationId, string Kind, int? SubjectId, int? MeetingId,
    int? ExpectedSubjectVersion, int? ExpectedMeetingVersion, PersonalSubjectFields? Subject,
    PersonalMeetingFields[]? Meetings, string? AcceptedConflicts = null, string? ReviewToken = null, StudentClassInput[]? CorMeetings = null);
public sealed record ScheduleCommittedResult(string OperationId, string Kind, int? SubjectId, int[] MeetingIds,
    Dictionary<string, int> CreatedMeetings, int Added, int Skipped, DateTime CommittedAt);
public sealed record ScheduleReceiptStatus(string OperationId, string State, ScheduleCommittedResult? Result);
public sealed record PersonalSubjectView(int Id, string Code, string Name, string? Professor, int Version,
    PersonalMeetingView[] Meetings);
public sealed record PersonalMeetingView(string Id, int Version, int DayOfWeek, string StartTime, string EndTime, string? Room, string Source);

public sealed partial class StudentScheduleService
{
    static AuthApiException Changed() => new(409, "schedule_changed", "Your schedule changed. Refresh and review before saving.");
    static AuthApiException OperationInvalid() => new(400, "invalid_schedule_operation", "Review your schedule changes before saving.");
    static string OperationId(string value) => Guid.TryParseExact(value, "D", out var id) && id != Guid.Empty
        ? id.ToString("D") : throw OperationInvalid();
    static string RequestHash(ScheduleOperationInput input) => Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(input with { OperationId = OperationId(input.OperationId) })));
    static PersonalSubject NewSubject(int owner, Prepared p) => new() { UserId = owner, Code = p.Code, Name = p.Name, Professor = p.Professor };
    static void SubjectText(Class row, PersonalSubject subject) { row.CourseCode = subject.Code; row.CourseName = subject.Name; row.ProfessorName = subject.Professor; }

    public async Task<PersonalSubjectView[]> ReadSubjects(AccountProfile owner, CancellationToken ct)
    {
        var meetings = await db.Classes.AsNoTracking().Include(c => c.PersonalSubject).Where(c => c.UserId == owner.Id).OrderBy(c => c.Id).ToArrayAsync(ct);
        return meetings.GroupBy(c => c.PersonalSubjectId).Select(group => {
            var s = group.First().PersonalSubject;
            return new PersonalSubjectView(s.Id, s.Code, s.Name, s.Professor, s.Version, group.Select(c => new PersonalMeetingView(
                c.Id.ToString(CultureInfo.InvariantCulture), c.Version, (int)c.DayOfWeek, c.StartTime.ToString("HH:mm"), c.EndTime.ToString("HH:mm"), c.Room, c.Source == ClassSource.Cor ? "cor" : "manual")).ToArray());
        }).ToArray();
    }
    public async Task<ScheduleReceiptStatus> Receipt(AccountProfile owner, string operationId, CancellationToken ct)
    {
        var id = OperationId(operationId);
        var receipt = await db.ScheduleOperationReceipts.AsNoTracking().SingleOrDefaultAsync(r => r.UserId == owner.Id && r.OperationId == id, ct);
        // Absence is UNKNOWN: an earlier request may still be in flight. This GET never writes.
        return receipt is null ? new(id, "unknown", null) : new(id, "committed", receipt.ResultJson is null ? null : JsonSerializer.Deserialize<ScheduleCommittedResult>(receipt.ResultJson));
    }
    public async Task<ScheduleCommittedResult> Operate(AccountProfile owner, ScheduleOperationInput raw, CancellationToken ct)
    {
        if (raw is null || raw.OperationId is null || raw.Kind is null) throw OperationInvalid();
        var id = OperationId(raw.OperationId);
        // Canonical typed representation: route kind/targets and every submitted field participate.
        var input = raw with { OperationId = id }; var hash = RequestHash(input);
        return await unit.RunAsync(owner.Email, async token => {
            var previous = await db.ScheduleOperationReceipts.SingleOrDefaultAsync(r => r.UserId == owner.Id && r.OperationId == id, token);
            if (previous is not null) {
                if (previous.RequestHash != hash) throw new AuthApiException(409, "operation_mismatch", "This operation identifier was already used for different changes.");
                if (previous.ResultJson is null) throw new AuthApiException(409, "operation_result_retired", "This operation was already committed. Refresh your schedule; do not submit it again.");
                return JsonSerializer.Deserialize<ScheduleCommittedResult>(previous.ResultJson)!;
            }
            var all = await db.Classes.Include(c => c.PersonalSubject).Where(c => c.UserId == owner.Id).OrderBy(c => c.Id).ToListAsync(token);
            PersonalSubject? subject = null; Class? meeting = null;
            if (input.SubjectId is { } sid) {
                subject = await db.PersonalSubjects.SingleOrDefaultAsync(s => s.Id == sid && s.UserId == owner.Id, token) ?? throw Missing();
                if (input.ExpectedSubjectVersion != subject.Version) throw Changed();
            }
            if (input.MeetingId is { } mid) {
                meeting = all.SingleOrDefault(c => c.Id == mid) ?? throw Missing();
                if (subject is null || meeting.PersonalSubjectId != subject.Id || input.ExpectedMeetingVersion != meeting.Version) throw Changed();
            }
            var created = new List<(string Key, Class Row)>(); var affected = new List<int>(); var added = 0; var skipped = 0;
            if (input.Kind == "importCor") {
                if(input.SubjectId is not null || input.MeetingId is not null || input.Subject is not null || input.Meetings is not null) throw OperationInvalid();
                var plan=CorPlan(input.CorMeetings);var review=BuildCorReview(owner,plan,await Read(owner,token));
                if(input.ReviewToken!=review.ReviewToken)throw new CorReviewChangedException(review);
                foreach(var reviewed in review.Rows.Where(r=>!r.Duplicate)){
                    var p=plan[reviewed.Index];var row=new Class{UserId=owner.Id,PersonalSubject=NewSubject(owner.Id,p),CourseCode=p.Code,CourseName=p.Name,ProfessorName=p.Professor,DayOfWeek=p.Day,StartTime=p.Start,EndTime=p.End,Room=p.Room,Source=ClassSource.Cor,CreatedAt=clock.GetUtcNow().UtcDateTime};
                    db.Classes.Add(row);created.Add((reviewed.Index.ToString(CultureInfo.InvariantCulture),row));added++;
                }
                skipped=review.Duplicates;
            } else if (input.Kind is "createSubject" or "addMeeting" or "editMeeting") {
                if (input.Kind == "createSubject" && (input.SubjectId is not null || input.MeetingId is not null) || input.Kind != "createSubject" && subject is null) throw OperationInvalid();
                if (input.Kind == "editMeeting" && meeting is null || input.Kind != "editMeeting" && input.MeetingId is not null) throw OperationInvalid();
                var fields = input.Kind == "createSubject" ? input.Subject ?? throw OperationInvalid() : new(subject!.Code, subject.Name, subject.Professor);
                var rows = input.Meetings ?? throw OperationInvalid();
                if (rows.Length is < 1 or > 60 || input.Kind is "editMeeting" or "addMeeting" && rows.Length != 1 || rows.Any(r => r is null || !Guid.TryParseExact(r.ClientRowId,"D",out var rowId) || rowId==Guid.Empty) || rows.Select(r => r.ClientRowId).Distinct(StringComparer.Ordinal).Count() != rows.Length) throw OperationInvalid();
                var plan = rows.Select(r => Prepare(new(fields.Code, fields.Name, fields.Professor, r.DayOfWeek, r.StartTime, r.EndTime, r.Room))).ToArray();
                var candidates = all.Where(c => c.Id != meeting?.Id).Select(View).ToList(); var conflicts = new List<StudentClassView>();
                for (var i = 0; i < plan.Length; i++) {
                    var p = plan[i]; conflicts.AddRange(candidates.Where(c => c.DayOfWeek == (int)p.Day && string.CompareOrdinal(c.StartTime, p.End.ToString("HH:mm")) < 0 && string.CompareOrdinal(c.EndTime, p.Start.ToString("HH:mm")) > 0));
                    candidates.Add(CorView(p, i));
                }
                var overlap = conflicts.DistinctBy(c => c.Id).ToArray();
                var ack = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new { owner.Id, input.Kind, input.SubjectId, input.MeetingId, plan, existing = all.Select(c => new { c.Id, c.Version, c.DayOfWeek, c.StartTime, c.EndTime, c.Room }).ToArray() })));
                if (overlap.Length > 0 && input.AcceptedConflicts != ack) throw new ClassOverlapException(overlap, ack);
                subject ??= NewSubject(owner.Id, plan[0]);
                if (input.Kind == "createSubject") db.PersonalSubjects.Add(subject); else subject.Version = checked(subject.Version + 1);
                for (var i = 0; i < plan.Length; i++) {
                    var p = plan[i]; var row = meeting ?? new Class { UserId = owner.Id, PersonalSubject = subject, Source = ClassSource.Manual, CreatedAt = clock.GetUtcNow().UtcDateTime };
                    SubjectText(row, subject); row.DayOfWeek = p.Day; row.StartTime = p.Start; row.EndTime = p.End; row.Room = p.Room;
                    if (meeting is null) { db.Classes.Add(row); created.Add((rows[i].ClientRowId, row)); added++; } else { row.Version = checked(row.Version + 1); affected.Add(row.Id); }
                }
            } else if (input.Kind == "editSubject") {
                if (subject is null || meeting is not null || input.Subject is null || input.Meetings is not null) throw OperationInvalid();
                subject.Code = Text(input.Subject.Code, 20, true); subject.Name = Text(input.Subject.Name, 150, true); subject.Professor = Text(input.Subject.Professor, 100) is { Length: > 0 } professor ? professor : null;
                subject.Version = checked(subject.Version + 1);
                foreach (var row in all.Where(c => c.PersonalSubjectId == subject.Id)) { SubjectText(row, subject); row.Version = checked(row.Version + 1); affected.Add(row.Id); }
            } else if (input.Kind is "deleteMeeting" or "deleteSubject") {
                if (subject is null || input.Kind == "deleteMeeting" && meeting is null || input.Kind == "deleteSubject" && meeting is not null) throw OperationInvalid();
                var rows = all.Where(c => c.PersonalSubjectId == subject.Id && (meeting is null || c.Id == meeting.Id)).ToArray();
                affected.AddRange(rows.Select(c => c.Id)); db.Classes.RemoveRange(rows);
                if (all.Count(c => c.PersonalSubjectId == subject.Id) == rows.Length) db.PersonalSubjects.Remove(subject); else subject.Version = checked(subject.Version + 1);
            } else throw OperationInvalid();
            await db.SaveChangesAsync(token); // Assign IDs, still inside the same transaction.
            var now = clock.GetUtcNow().UtcDateTime;
            var result = new ScheduleCommittedResult(id, input.Kind, subject?.Id, affected.Concat(created.Select(c => c.Row.Id)).ToArray(), created.ToDictionary(x => x.Key, x => x.Row.Id), added, skipped, now);
            var json = JsonSerializer.Serialize(result); if (json.Length > 16000) throw OperationInvalid();
            db.ScheduleOperationReceipts.Add(new() { UserId = owner.Id, OperationId = id, RequestHash = hash, Kind = input.Kind, CommittedAt = now, ResultJson = json });
            // Opportunistic bounded cleanup: retain full results at least30 days; never delete keys/hashes.
            var cutoff = now.AddDays(-30);
            var expired = await db.ScheduleOperationReceipts.Where(r => r.UserId == owner.Id && r.ResultJson != null && r.CommittedAt < cutoff).OrderBy(r => r.CommittedAt).Take(100).ToArrayAsync(token);
            foreach (var row in expired) row.ResultJson = null;
            return result;
        }, ct); // No post-commit workspace read: a confirmed receipt is not erased by refresh failure.
    }
}
