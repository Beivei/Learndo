namespace LearnDO.Api.Models;

// Where a class came from: typed in by the student, or read from a scanned COR.
public enum ClassSource
{
    Manual = 0,
    Cor = 1
}

// One class in a student's weekly schedule.
// Example: OOPRGR, Object Oriented Programming, Prof. Dorin, Tuesday 4:30-6:00 PM, BLDG 2 413.
public class Class
{
    public int Id { get; set; }
    public int PersonalSubjectId { get; set; }
    public PersonalSubject PersonalSubject { get; set; } = null!;
    public int Version { get; set; } = 1;

    // Which student owns this class. This always comes from the login token, never from the app.
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    // Example: OOPRGR
    public string CourseCode { get; set; } = string.Empty;

    // Example: Object Oriented Programming
    public string CourseName { get; set; } = string.Empty;

    // Optional. Not every COR shows the professor.
    public string? ProfessorName { get; set; }

    // Which day the class happens. Sunday = 0, Monday = 1, ... Saturday = 6.
    // The app offers Monday to Saturday only. The server will reject Sunday later.
    public DayOfWeek DayOfWeek { get; set; }

    // Only the time of day (no date).
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }

    // One free-text field, because room formats vary (for example "BLDG 2 413" or "HPSB 1004").
    public string? Room { get; set; }

    // Manual or Cor (scanned).
    public ClassSource Source { get; set; } = ClassSource.Manual;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}