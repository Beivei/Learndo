using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

public sealed record StudentClassInput(string? CourseCode, string? CourseName, string? ProfessorName,
    int DayOfWeek, string? StartTime, string? EndTime, string? Room, string? AcceptedConflicts = null);
public sealed record StudentClassView(string Id, string CourseCode, string CourseName, string? ProfessorName,
    int DayOfWeek, string StartTime, string EndTime, string? Room, string Source, DateTime CreatedAt, int? SectionId = null);
public sealed record StudentScheduleWorkspace(StudentClassView[] Classes, string TimeZone);
public sealed class ClassOverlapException(StudentClassView[] conflicts, string token) : Exception
{
    public StudentClassView[] Conflicts { get; } = conflicts;
    public string ReviewToken { get; } = token;
}

public sealed partial class StudentScheduleService(AppDbContext db, AuthIdentityTransaction unit, TimeProvider clock)
{
    static AuthApiException Invalid() => new(400, "invalid_class", "Check the class fields, weekday and times.");
    static AuthApiException Missing() => new(404, "class_unavailable", "This meeting is not available. Refresh your schedule.");
    static string Text(string? value, int limit, bool required = false)
    {
        var text = value?.Trim() ?? "";
        if ((required && text.Length == 0) || text.EnumerateRunes().Count() > limit) throw Invalid();
        return text;
    }
    sealed record Prepared(string Code, string Name, string? Professor, DayOfWeek Day, TimeOnly Start, TimeOnly End, string? Room);
    static Prepared Prepare(StudentClassInput input)
    {
        var code = Text(input.CourseCode, 20, true); var name = Text(input.CourseName, 150, true);
        var professor = Text(input.ProfessorName, 100); var room = Text(input.Room, 50);
        if (input.DayOfWeek is < 1 or > 6
            || !TimeOnly.TryParseExact(input.StartTime, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start)
            || !TimeOnly.TryParseExact(input.EndTime, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end)
            || end <= start) throw Invalid();
        return new(code, name, professor.Length == 0 ? null : professor, (DayOfWeek)input.DayOfWeek, start, end, room.Length == 0 ? null : room);
    }
    static StudentClassView View(Class c) => new(c.Id.ToString(CultureInfo.InvariantCulture), c.CourseCode, c.CourseName,
        c.ProfessorName, (int)c.DayOfWeek, c.StartTime.ToString("HH:mm", CultureInfo.InvariantCulture), c.EndTime.ToString("HH:mm", CultureInfo.InvariantCulture),
        c.Room, c.Source == ClassSource.Cor ? "cor" : "manual", DateTime.SpecifyKind(c.CreatedAt, DateTimeKind.Utc));
    public async Task<StudentScheduleWorkspace> Read(AccountProfile owner, CancellationToken ct)
    {
        var classes = await db.Classes.AsNoTracking().Where(c => c.UserId == owner.Id)
            .OrderBy(c => c.DayOfWeek).ThenBy(c => c.StartTime).ThenBy(c => c.Id).ToArrayAsync(ct);
        return new(classes.Select(View).ToArray(), owner.TimeZoneId);
    }
}
