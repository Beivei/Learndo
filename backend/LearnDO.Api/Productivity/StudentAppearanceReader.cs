using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

// Call only AFTER the caller's existing group/profile authorization. Ordinary reads acquire no reward locks.
public static class StudentAppearanceReader
{
    public static async Task<Dictionary<int,StudentAppearance>> Read(AppDbContext db, int[] userIds, DateTime now, CancellationToken ct, bool expandedStress = false)
    {
        var result=userIds.Distinct().ToDictionary(id=>id,_=>new StudentAppearance());
        if(result.Count==0)return result;
        var preferences=await db.UserPreferences.AsNoTracking().Where(p=>Enumerable.Contains(userIds,p.UserId)).ToArrayAsync(ct);
        var inventory=await db.UserInventory.AsNoTracking().Where(i=>Enumerable.Contains(userIds,i.UserId)).Select(i=>new{i.UserId,i.ShopItemId}).ToArrayAsync(ct);
        var items=await db.ShopItems.AsNoTracking().ToArrayAsync(ct);
        var claims=await db.UserBadgeClaims.AsNoTracking().Where(c=>Enumerable.Contains(userIds,c.UserId)).Select(c=>new{c.UserId,c.AchievementBadgeId}).ToArrayAsync(ct);
        var badges=await db.AchievementBadges.AsNoTracking().ToArrayAsync(ct);
        var streakOwners=preferences.Where(p=>badges.Any(b=>b.Id==p.EquippedBadgeId&&b.Category==BadgeCategory.Streak)).Select(p=>p.UserId).ToArray();
        var activities=await db.StreakActivities.AsNoTracking().Where(a=>Enumerable.Contains(streakOwners,a.UserId)).Select(a=>new{a.UserId,a.ActivityDate}).ToArrayAsync(ct);
        var restores=await db.StreakRestorations.AsNoTracking().Where(r=>Enumerable.Contains(streakOwners,r.UserId)).Select(r=>new{r.UserId,r.RestoredDate}).ToArrayAsync(ct);
        var zones=await db.Users.AsNoTracking().Where(u=>Enumerable.Contains(streakOwners,u.Id)).Select(u=>new{u.Id,u.TimeZoneId}).ToDictionaryAsync(u=>u.Id,u=>u.TimeZoneId,ct);
        foreach(var p in preferences){
            string? Equipped(ShopItemType kind){
                var item=items.FirstOrDefault(i=>i.Id==CosmeticCatalog.Equipped(p,kind)&&i.ItemType==kind&&CosmeticCatalog.Valid(i));
                if(kind==ShopItemType.StressObject&&(item?.IsActive!=true||StressCatalogPolicy.Free(item?.Code)||!expandedStress&&StressCatalogPolicy.NewCode(item?.Code)))return null;
                return item is not null&&(item.IsDefault||inventory.Any(i=>i.UserId==p.UserId&&i.ShopItemId==item.Id))&&!item.IsDefault?item.Code:null;
            }
            var badge=badges.FirstOrDefault(b=>b.Id==p.EquippedBadgeId&&claims.Any(c=>c.UserId==p.UserId&&c.AchievementBadgeId==b.Id));
            if(badge?.Category==BadgeCategory.Streak){
                var day=DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(RewardPeriods.Utc(now),RewardPeriods.Zone(zones[p.UserId])));
                var count=PersonalStreaks.Count(activities.Where(a=>a.UserId==p.UserId).Select(a=>a.ActivityDate),restores.Where(r=>r.UserId==p.UserId).Select(r=>r.RestoredDate),day);
                if(count.Current<badge.RequiredCount)badge=null;
            }
            result[p.UserId]=new(Equipped(ShopItemType.NameDesign),Equipped(ShopItemType.Nameplate),Equipped(ShopItemType.ProfileBall),
                Equipped(ShopItemType.Banner),Equipped(ShopItemType.StressObject),badge?.Code??"badge_learner");
        }
        return result;
    }
}
