using System.Globalization;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

public sealed record PersonalStreakView(int Current, int Longest, int RestoresRemaining, DateOnly RestoreMonth, DateOnly[] RestorableDates);
public sealed record PersonalBadgeView(int Id,string Code,string Name,string? Description,string Category,int RequiredCount,int Progress,
    bool IsDefault,bool Claimed,bool Eligible,bool CanClaim,bool Equipped);
public sealed record StudentProfileWorkspace(string Name,DateOnly LocalDate,DateTime ServerNow,StudentAppearance Appearance,
    PersonalStreakView Streak,PersonalBadgeView[] Badges,string? Notice=null, Dictionary<string, ProfileImageView>? Images=null);
public sealed record RestoreStreakInput(string Date);
public sealed record EquipBadgeInput(int? BadgeId);

public sealed class StudentProfileService(AppDbContext db,AuthIdentityTransaction unit,TimeProvider clock)
{
    DateTime Now()=>clock.GetUtcNow().UtcDateTime;
    static DateOnly Day(AccountProfile owner,DateTime now)=>DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now,RewardPeriods.Zone(owner.TimeZoneId)));
    async Task<UserPreferences> LockPreferences(int user,CancellationToken ct)
    {
        var p=(await db.UserPreferences.FromSqlInterpolated($"SELECT * FROM UserPreferences WHERE UserId={user} FOR UPDATE").ToListAsync(ct)).SingleOrDefault();
        if(p is null){p=new(){UserId=user};db.UserPreferences.Add(p);}return p;
    }
    async Task<(PersonalStreakView View,Dictionary<BadgeCategory,int> Progress)> Statistics(AccountProfile owner,DateTime now,CancellationToken ct)
    {
        var today=Day(owner,now);var month=new DateOnly(today.Year,today.Month,1);var zone=RewardPeriods.Zone(owner.TimeZoneId);
        var days=await db.StreakActivities.AsNoTracking().Where(a=>a.UserId==owner.Id).Select(a=>a.ActivityDate).ToArrayAsync(ct);
        var restores=await db.StreakRestorations.AsNoTracking().Where(r=>r.UserId==owner.Id).Select(r=>new{r.RestoredDate,r.RestoreMonth}).ToArrayAsync(ct);
        var streak=PersonalStreaks.Count(days,restores.Select(r=>r.RestoredDate),today);
        var remaining=Math.Max(0,3-restores.Count(r=>r.RestoreMonth==month));var recorded=days.Concat(restores.Select(r=>r.RestoredDate)).ToHashSet();
        var missing=Enumerable.Range(1,3).Select(n=>today.AddDays(-n)).Where(d=>!recorded.Contains(d)&&PersonalStreaks.WithinRestoreWindow(d,today,now,zone)).ToArray();
        // November5 user clarification: PRIVATE Tasks only, including soft-deleted/rechecked first completions.
        var tasks=await db.Tasks.AsNoTracking().Where(t=>t.UserId==owner.Id&&t.RewardProcessedAt!=null).Select(t=>t.FirstCompletionWasOnTime).ToArrayAsync(ct);
        var focus=await db.FocusSessions.CountAsync(f=>f.UserId==owner.Id&&f.Status==FocusSessionStatus.Completed&&f.PlannedMinutes==25
            &&f.ActiveSeconds>=1500&&f.RewardProcessedAt!=null&&f.EndedAt!=null,ct);
        var weekly=await db.PointTransactions.Where(p=>p.UserId==owner.Id&&p.Reason==PointTransactionReason.WeeklyBonus&&p.Amount>0).Select(p=>p.ReferenceId).Distinct().CountAsync(ct);
        return(new(streak.Current,streak.Longest,remaining,month,missing),new(){[BadgeCategory.Default]=0,[BadgeCategory.Streak]=streak.Current,
            [BadgeCategory.Task]=tasks.Length,[BadgeCategory.OnTimeTask]=tasks.Count(t=>t==true),[BadgeCategory.Focus]=focus,[BadgeCategory.WeeklyBonus]=weekly});
    }
    public async Task<StudentProfileWorkspace> Read(AccountProfile owner,CancellationToken ct,string? notice=null)=>
        await unit.RunAsync(owner.Email,async token=>{
            var preferences=await LockPreferences(owner.Id,token);var now=Now();var stats=await Statistics(owner,now,token);
            var claims=await db.UserBadgeClaims.AsNoTracking().Where(c=>c.UserId==owner.Id).Select(c=>c.AchievementBadgeId).ToArrayAsync(token);
            var catalog=await db.AchievementBadges.AsNoTracking().Where(b=>b.IsActive||b.IsDefault||Enumerable.Contains(claims,b.Id)).OrderBy(b=>b.Category).ThenBy(b=>b.SortOrder).ThenBy(b=>b.Id).ToArrayAsync(token);
            bool Claimed(AchievementBadge b)=>b.IsDefault||claims.Contains(b.Id);
            bool Eligible(AchievementBadge b)=>Enum.IsDefined(b.Category)&&(b.IsDefault||stats.Progress.GetValueOrDefault(b.Category)>=b.RequiredCount);
            var equipped=catalog.SingleOrDefault(b=>b.Id==preferences.EquippedBadgeId&&Claimed(b)&&(b.Category!=BadgeCategory.Streak||Eligible(b)));
            if(preferences.EquippedBadgeId is not null&&equipped is null)preferences.EquippedBadgeId=null;
            var appearance=(await StudentAppearanceReader.Read(db,[owner.Id],now,token))[owner.Id];
            var badges=catalog.Select(b=>new PersonalBadgeView(b.Id,b.Code,b.Name,b.Description,b.Category.ToString(),b.RequiredCount,
                stats.Progress.GetValueOrDefault(b.Category),b.IsDefault,Claimed(b),Eligible(b),b.IsActive&&!Claimed(b)&&Eligible(b),
                equipped?.Id==b.Id||equipped is null&&b.IsDefault)).ToArray();
            return new StudentProfileWorkspace(owner.FullName,Day(owner,now),now,appearance with{BadgeCode=equipped?.Code??"badge_learner"},stats.View,badges,notice);
        },ct);
    public async Task<StudentProfileWorkspace> Claim(AccountProfile owner,int badgeId,CancellationToken ct)
    {
        await unit.RunAsync(owner.Email,async token=>{
            await LockPreferences(owner.Id,token);var b=await db.AchievementBadges.SingleOrDefaultAsync(b=>b.Id==badgeId,token);
            if(b is null||!Enum.IsDefined(b.Category))throw new AuthApiException(404,"badge_unavailable","This badge isn't available.");
            if(b.IsDefault||await db.UserBadgeClaims.AnyAsync(c=>c.UserId==owner.Id&&c.AchievementBadgeId==badgeId,token))return true;
            var stats=await Statistics(owner,Now(),token);
            if(!b.IsActive||stats.Progress.GetValueOrDefault(b.Category)<b.RequiredCount)throw new AuthApiException(409,"badge_locked","You haven't reached this badge's milestone yet.");
            db.UserBadgeClaims.Add(new(){UserId=owner.Id,AchievementBadgeId=badgeId,ClaimedAt=Now()});return true;
        },ct);
        return await Read(owner,ct,"Badge claimed. You can equip it whenever it's available.");
    }
    public async Task<StudentProfileWorkspace> EquipBadge(AccountProfile owner,int? badgeId,CancellationToken ct)
    {
        await unit.RunAsync(owner.Email,async token=>{
            var p=await LockPreferences(owner.Id,token);
            if(badgeId is null){p.EquippedBadgeId=null;return true;}
            var b=await db.AchievementBadges.SingleOrDefaultAsync(b=>b.Id==badgeId,token);
            if(b is null||!Enum.IsDefined(b.Category))throw new AuthApiException(404,"badge_unavailable","This badge isn't available.");
            if(b.IsDefault){p.EquippedBadgeId=null;return true;}
            if(!await db.UserBadgeClaims.AnyAsync(c=>c.UserId==owner.Id&&c.AchievementBadgeId==badgeId,token))throw new AuthApiException(403,"badge_not_claimed","Claim this badge before equipping it.");
            var stats=await Statistics(owner,Now(),token);
            if(b.Category==BadgeCategory.Streak&&stats.Progress[BadgeCategory.Streak]<b.RequiredCount)throw new AuthApiException(409,"badge_locked","This badge needs a longer current streak. Your claim is still saved.");
            p.EquippedBadgeId=badgeId;return true;
        },ct);
        return await Read(owner,ct,"Badge equipped.");
    }
    public async Task<StudentProfileWorkspace> Restore(AccountProfile owner,string date,CancellationToken ct)
    {
        if(!DateOnly.TryParseExact(date,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out var missed))throw new AuthApiException(400,"invalid_restore_date","Choose one of the missed days shown in Profile.");
        await unit.RunAsync(owner.Email,async token=>{
            var preferences=await LockPreferences(owner.Id,token);var now=Now();var today=Day(owner,now);var month=new DateOnly(today.Year,today.Month,1);
            if(await db.StreakRestorations.AnyAsync(r=>r.UserId==owner.Id&&r.RestoredDate==missed,token))return true;
            if(await db.StreakActivities.AnyAsync(a=>a.UserId==owner.Id&&a.ActivityDate==missed,token))throw new AuthApiException(409,"restore_not_missing","That day already has study activity.");
            if(!PersonalStreaks.WithinRestoreWindow(missed,today,now,RewardPeriods.Zone(owner.TimeZoneId)))throw new AuthApiException(409,"restore_expired","That day's 48-hour restore window has ended.");
            if(await db.StreakRestorations.CountAsync(r=>r.UserId==owner.Id&&r.RestoreMonth==month,token)>=3)throw new AuthApiException(409,"restore_limit","You've used this month's three restores.");
            await PersonalStreaks.BeforeProductiveDate(db,preferences,owner.Id,RewardPeriods.Zone(owner.TimeZoneId),now,token);
            db.StreakRestorations.Add(new(){UserId=owner.Id,RestoredDate=missed,RestoredAt=now,RestoreMonth=month});return true;
        },ct);
        return await Read(owner,ct,"Streak day restored. No points were added.");
    }
}
