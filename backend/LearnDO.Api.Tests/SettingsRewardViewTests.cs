using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Xunit;

namespace LearnDO.Api.Tests;

public sealed class SettingsRewardViewTests
{
    private static readonly DateTime Boundary = new(2026, 11, 23, 22, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void MissingPreferencesUseTheBackendDefault()
    {
        Assert.Equal(new RewardResetView("00:00:00", null, null), RewardPeriods.Describe(null, Boundary));
    }

    [Theory]
    [InlineData(-1, "04:30:00", true)]
    [InlineData(0, "06:15:00", false)]
    [InlineData(1, "06:15:00", false)]
    public void ReadShowsTheEffectiveTimeWithoutMutatingPreferences(int seconds, string current, bool pending)
    {
        var prefs = new UserPreferences { DailyRewardResetTime = new(4, 30), PendingDailyRewardResetTime = new(6, 15),
            PendingResetEffectiveAt = DateTime.SpecifyKind(Boundary, DateTimeKind.Unspecified) };
        var result = RewardPeriods.Describe(prefs, Boundary.AddSeconds(seconds));
        Assert.Equal(current, result.CurrentTime);
        Assert.Equal(pending ? "06:15:00" : null, result.PendingTime);
        Assert.Equal(pending ? Boundary : (DateTime?)null, result.EffectiveAt);
        Assert.Equal(new TimeOnly(4,30), prefs.DailyRewardResetTime);
        Assert.Equal(new TimeOnly(6,15), prefs.PendingDailyRewardResetTime);
        Assert.NotNull(prefs.PendingResetEffectiveAt);
    }
}
