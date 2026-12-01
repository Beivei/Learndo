using LearnDO.Api.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class HealthController : ControllerBase
{
    private readonly AppDbContext _db;

    public HealthController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet("db")]
    public async Task<IActionResult> CheckDatabase()
    {
        var canConnect = await _db.Database.CanConnectAsync();

        if (!canConnect)
        {
            return StatusCode(503, new { status = "Database NOT reachable" });
        }

        return Ok(new { status = "Database connection OK" });
    }
}