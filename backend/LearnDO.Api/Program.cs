using LearnDO.Api.Data;
using LearnDO.Api.Authentication;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;

#if LEARNDO_ISOLATED_PREPARATION
try
{
#else
#endif
#if LEARNDO_ISOLATED_PREPARATION
var builder = LearnDO.Api.Development.IsolatedStartup.CreateBuilder(args);
#else
var builder = WebApplication.CreateBuilder(args);
#endif

// Get the database connection string from User Secrets.
var connectionString = builder.Configuration
    .GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException(
        "Database connection string was not found.");

// Register the MySQL database connection.
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseMySql(
        connectionString,
        new MySqlServerVersion(new Version(8, 0, 46))
    )
);

// Add API controllers and OpenAPI.
builder.Services.AddControllers();
builder.Services.AddOpenApi();
builder.Services.AddStudentAuthentication(builder.Configuration, builder.Environment);
builder.Services.AddScoped<StudentTaskService>();
builder.Services.AddScoped<StudentScheduleService>();
builder.Services.AddScoped<StudentShopService>();
builder.Services.AddScoped<StudentProfileService>();
builder.Services.AddScoped<StudentFocusService>();
builder.Services.AddScoped<StudentMoodService>();
builder.Services.AddScoped<CustomGroupService>();

#if LEARNDO_ISOLATED_PREPARATION
LearnDO.Api.Development.IsolatedServiceSafety.Validate(builder.Services, builder.Configuration, builder.Environment);
#else
#endif
var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseStudentAuthentication();

app.MapControllers();
app.MapTransportHealth();
app.MapStudentAuthentication();
app.MapStudentTasks();
app.MapStudentFeatures();

app.Run();
#if LEARNDO_ISOLATED_PREPARATION
return 0;
}
catch (LearnDO.Api.Development.IsolatedStartupException refusal)
{
    return LearnDO.Api.Development.IsolatedStartupRefusal.Report(Console.Error, refusal);
}
catch (LearnDO.Api.Development.DiscoveryTestStartupException refusal)
{
    return LearnDO.Api.Development.IsolatedStartupRefusal.Report(Console.Error, refusal);
}
#else
#endif
