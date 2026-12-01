using LearnDO.Api.Productivity;
using Xunit;
namespace LearnDO.Api.Tests;
public sealed class PersonalStreakTests
{
    [Fact] public void Today_has_grace_and_old_longest_does_not_reset(){
        DateOnly[] days=[new(2026,11,1),new(2026,11,2),new(2026,11,3)];Assert.Equal((3,3),PersonalStreaks.Count(days,[],new(2026,11,4)));Assert.Equal((0,3),PersonalStreaks.Count(days,[],new(2026,11,5)));
    }
    [Fact] public void Restores_bridge_once_and_future_dates_do_not_inflate_stats(){
        DateOnly[] days=[new(2026,11,1),new(2026,11,2),new(2026,11,4),new(2030,1,1)];Assert.Equal((4,4),PersonalStreaks.Count(days,[new(2026,11,3),new(2026,11,3)],new(2026,11,4)));
    }
    [Fact] public void Restore_uses_elapsed_utc_hours_from_the_local_day_end(){
        var zone=TimeZoneInfo.FindSystemTimeZoneById("America/New_York");var missed=new DateOnly(2026,3,8);var end=PersonalStreaks.EndOfDay(missed,zone);Assert.Equal(new DateTime(2026,3,9,4,0,0,DateTimeKind.Utc),end);
        Assert.True(PersonalStreaks.WithinRestoreWindow(missed,new(2026,3,10),end.AddHours(48).AddTicks(-1),zone));Assert.False(PersonalStreaks.WithinRestoreWindow(missed,new(2026,3,11),end.AddHours(48),zone));
        Assert.False(PersonalStreaks.WithinRestoreWindow(new(2026,3,10),new(2026,3,10),end,zone));
    }
    [Fact] public void Fall_back_date_end_has_the_correct_standard_time_offset(){
        var zone=TimeZoneInfo.FindSystemTimeZoneById("America/New_York");Assert.Equal(new DateTime(2026,11,2,5,0,0,DateTimeKind.Utc),PersonalStreaks.EndOfDay(new(2026,11,1),zone));
    }

    [Fact] public void Moving_west_does_not_shorten_the_highest_streak_already_recorded(){
        var recorded=Enumerable.Range(1,7).Select(n=>new DateOnly(2026,11,n)).ToArray();
        var now=new DateTime(2026,11,7,1,0,0,DateTimeKind.Utc);
        var east=DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now,TimeZoneInfo.FindSystemTimeZoneById("Asia/Manila")));
        var west=DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now,TimeZoneInfo.FindSystemTimeZoneById("America/Los_Angeles")));
        Assert.Equal((7,7),PersonalStreaks.Count(recorded,[],east));
        Assert.Equal((6,7),PersonalStreaks.Count(recorded,[],west));
    }

    [Fact] public void Late_restore_can_improve_historical_longest_without_restarting_a_broken_current_streak(){
        DateOnly[] days=[new(2026,10,29),new(2026,10,30),new(2026,11,1),new(2026,11,2)];
        Assert.Equal((0,2),PersonalStreaks.Count(days,[],new(2026,11,5)));
        Assert.Equal((0,5),PersonalStreaks.Count(days,[new(2026,10,31)],new(2026,11,5)));
    }

    [Theory]
    [InlineData("Asia/Manila",2026,11,7,15,59,59,7)]
    [InlineData("Asia/Manila",2026,11,7,16,0,0,8)]
    [InlineData("America/New_York",2026,11,8,4,59,59,7)]
    [InlineData("America/New_York",2026,11,8,5,0,0,8)]
    public void Productive_dates_use_local_midnight_instead_of_the_reward_cap_reset(string id,int year,int month,int day,int hour,int minute,int second,int expectedDay){
        var zone=TimeZoneInfo.FindSystemTimeZoneById(id);var now=new DateTime(year,month,day,hour,minute,second,DateTimeKind.Utc);
        var local=DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now,zone));
        Assert.Equal(new DateOnly(2026,11,expectedDay),local);
        if(hour==16||hour==5)Assert.Equal(local.AddDays(-1),RewardPeriods.Date(now,zone,new(){DailyRewardResetTime=new TimeOnly(4,0)}));
    }

    [Fact] public void Midnight_DST_gap_uses_the_first_real_instant_of_the_next_local_date(){
        var zone=TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");
        Assert.Equal(new DateTime(2018,11,4,3,0,0,DateTimeKind.Utc),PersonalStreaks.EndOfDay(new(2018,11,3),zone));
    }

    [Fact] public void Two_missing_days_break_current_and_both_must_be_bridged(){
        DateOnly[] days=[new(2026,11,1),new(2026,11,2),new(2026,11,5)];
        Assert.Equal((1,2),PersonalStreaks.Count(days,[],new(2026,11,5)));
        Assert.Equal((2,2),PersonalStreaks.Count(days,[new(2026,11,4)],new(2026,11,5)));
        Assert.Equal((5,5),PersonalStreaks.Count(days,[new(2026,11,3),new(2026,11,4)],new(2026,11,5)));
    }
}
