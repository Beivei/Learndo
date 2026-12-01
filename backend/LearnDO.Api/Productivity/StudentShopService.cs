using System.Globalization;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

public sealed record StudentShopItemView(string Id, string Code, string Name, string? Description, string Kind,
    int Price, bool IsDefault, bool IsActive, bool Owned, bool Equipped);
public sealed record StudentShopWorkspace(StudentShopItemView[] Items, int Balance, string? EquippedTheme,
    string? EquippedSound, bool SoundEffectsEnabled, StudentAppearance? Appearance = null, Dictionary<string, ProfileImageView>? Images = null,
    string[]? ActiveImageSlots = null)
{
    public StudentShopWorkspace WithActiveUploads(string[] slots) => this with {
        ActiveImageSlots = slots,
        Items = Items.Select(item => item.Equipped && slots.Contains(item.Kind) ? item with { Equipped = false } : item).ToArray(),
        Appearance = Appearance is null ? null : Appearance with {
            ProfileBall = slots.Contains("profileBall") ? null : Appearance.ProfileBall,
            Banner = slots.Contains("banner") ? null : Appearance.Banner
        }
    };
}
public sealed record EquipShopInput(string Kind, int? ItemId);
public sealed record ReviewedPurchaseInput(int ExpectedPrice);
public sealed record SoundPreferenceInput(bool Enabled);

public sealed class StudentShopService(AppDbContext db, AuthIdentityTransaction unit, TimeProvider clock)
{
    static AuthApiException Missing() => new(404, "item_unavailable", "This Shop item is not available.");
    static AuthApiException Integrity() => new(409, "shop_history_unavailable", "Your purchase history needs checking. No points were spent.");
    async Task<UserPreferences> LockPreferences(int owner, CancellationToken ct)
    {
        var preferences = (await db.UserPreferences.FromSqlInterpolated($"SELECT * FROM UserPreferences WHERE UserId={owner} FOR UPDATE")
            .ToListAsync(ct)).SingleOrDefault();
        if (preferences is null) { preferences = new UserPreferences { UserId = owner }; db.UserPreferences.Add(preferences); }
        return preferences;
    }
    static bool Valid(ShopItem item) => CosmeticCatalog.Valid(item);
    public async Task<StudentShopWorkspace> Read(AccountProfile owner, CancellationToken ct, bool includeImages = false)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var owned = await db.UserInventory.AsNoTracking().Where(i => i.UserId == owner.Id).Select(i => i.ShopItemId).ToArrayAsync(ct);
        // Explicit LINQ avoids C# 14 selecting the ReadOnlySpan Contains overload,
        // which EF Core 9's expression interpreter cannot evaluate.
        var catalog = await db.ShopItems.AsNoTracking().Where(s => s.IsActive || s.IsDefault || Enumerable.Contains(owned, s.Id))
            .OrderBy(s => s.ItemType).ThenBy(s => s.SortOrder).ThenBy(s => s.Id).ToArrayAsync(ct);
        var preferences = await db.UserPreferences.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == owner.Id, ct);
        var balance = await db.PointTransactions.Where(p => p.UserId == owner.Id).SumAsync(p => (int?)p.Amount, ct) ?? 0;
        bool Owns(ShopItem item) => StressCatalogPolicy.Free(item.Code) || item.IsDefault || owned.Contains(item.Id);
        var theme = catalog.FirstOrDefault(s => s.Id == preferences?.ActiveThemeId && s.ItemType == ShopItemType.Theme && Owns(s));
        var sound = catalog.FirstOrDefault(s => s.Id == preferences?.EquippedSoundId && s.ItemType == ShopItemType.Sound && Owns(s));
        var equippedStress=catalog.FirstOrDefault(i=>i.ItemType==ShopItemType.StressObject&&i.Id==preferences?.EquippedStressObjectId&&(i.IsActive||StressCatalogPolicy.Free(i.Code))&&StressCatalogPolicy.Active(i.Code)&&Owns(i))?.Code??StressCatalogPolicy.Default;
        var items = catalog.Where(Valid).Where(i=>i.ItemType!=ShopItemType.StressObject||i.IsActive||StressCatalogPolicy.Free(i.Code)).Select(s => new StudentShopItemView(s.Id.ToString(CultureInfo.InvariantCulture), s.Code, s.Name, s.Description,
            CosmeticCatalog.Kind(s.ItemType), StressCatalogPolicy.Free(s.Code) ? 0 : s.Price, s.IsDefault || StressCatalogPolicy.Free(s.Code), s.IsActive, Owns(s),
            s.ItemType == ShopItemType.Theme ? (theme?.Id == s.Id || theme is null && s.IsDefault) : s.ItemType == ShopItemType.Sound
                ? (sound?.Id == s.Id || sound is null && s.IsDefault) : s.ItemType==ShopItemType.StressObject ? s.Code==equippedStress : Owns(s) && CosmeticCatalog.Equipped(preferences,s.ItemType)==s.Id)).ToArray();
        var appearance=(await StudentAppearanceReader.Read(db,[owner.Id],clock.GetUtcNow().UtcDateTime,ct, true))[owner.Id];
        // Keep ownership, the effective selection and optional editor previews in the same snapshot.
        var images = includeImages ? await ProfileImages.Read(db, owner.Id, ct) : null;
        var slots = images is null
            ? await db.ProfileImages.AsNoTracking().Where(i => i.UserId == owner.Id && i.Active).Select(i => i.Slot).ToArrayAsync(ct)
            : images.Where(i => i.Value.Active).Select(i => i.Key).ToArray();
        var workspace = new StudentShopWorkspace(items, balance, theme?.IsDefault == false ? theme.Code : null,
            sound?.IsDefault == false ? sound.Code : null, preferences?.SoundEffectsEnabled ?? true, appearance, images);
        await transaction.CommitAsync(ct);
        return workspace.WithActiveUploads(slots);
    }
    public async Task<StudentShopWorkspace> Purchase(AccountProfile owner, int id, CancellationToken ct, int expectedPrice, bool includeImages = false)
    {
        await unit.RunAsync(owner.Email, async token =>
        {
            // Shared with task rewards: identity first, preference row next, then the item.
            await LockPreferences(owner.Id, token);
            var item = (await db.ShopItems.FromSqlInterpolated($"SELECT * FROM ShopItems WHERE Id={id} FOR UPDATE").ToListAsync(token)).SingleOrDefault();
            if (item is null || !Valid(item)) throw Missing();
            var owned = await db.UserInventory.AnyAsync(i => i.UserId == owner.Id && i.ShopItemId == id, token);
            // Repeating a completed purchase is safe, even if the catalog item was subsequently hidden.
            if (StressCatalogPolicy.Free(item.Code) || item.IsDefault || owned) return true;
            if (!item.IsActive) throw Missing();
            if(expectedPrice!=item.Price)throw new AuthApiException(409,"price_changed","This item's price changed. Refresh the Shop before buying. No points were spent.");
            if (item.Price <= 0 || await db.PointTransactions.AnyAsync(p => p.UserId == owner.Id
                && p.Reason == PointTransactionReason.ShopPurchase && p.ReferenceId == id, token)) throw Integrity();
            var balance = await db.PointTransactions.Where(p => p.UserId == owner.Id).SumAsync(p => (int?)p.Amount, token) ?? 0;
            if (balance < item.Price) throw new AuthApiException(409, "insufficient_points", "Not enough points for this item. No points were spent.");
            var now = clock.GetUtcNow().UtcDateTime;
            var zone = TimeZoneInfo.FindSystemTimeZoneById(owner.TimeZoneId);
            db.PointTransactions.Add(new PointTransaction { UserId = owner.Id, Reason = PointTransactionReason.ShopPurchase,
                ReferenceId = id, Amount = -item.Price, RewardDate = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(now, zone)), CreatedAt = now });
            db.UserInventory.Add(new UserInventoryItem { UserId = owner.Id, ShopItemId = id, PurchasedAt = now });
            return true;
        }, ct);
        return await Read(owner, ct, includeImages);
    }
    public async Task<StudentShopWorkspace> Equip(AccountProfile owner, EquipShopInput input, CancellationToken ct, bool includeImages = false)
    {
        var kind = CosmeticCatalog.Type(input.Kind) ?? throw new AuthApiException(400, "invalid_equipment", "Choose an appearance or sound to equip.");
        await unit.RunAsync(owner.Email, async token =>
        {
            var preferences = await LockPreferences(owner.Id, token);
            int? equipped = null;
            if (input.ItemId is { } id)
            {
                var item = await db.ShopItems.SingleOrDefaultAsync(s => s.Id == id, token);
                if (item is null || item.ItemType != kind || !Valid(item) || kind==ShopItemType.StressObject&&!item.IsActive&&!StressCatalogPolicy.Free(item.Code)) throw Missing();
                if (!StressCatalogPolicy.Free(item.Code) && !item.IsDefault && !await db.UserInventory.AnyAsync(i => i.UserId == owner.Id && i.ShopItemId == id, token))
                    throw new AuthApiException(403, "item_not_owned", "Own this item before equipping it.");
                equipped = item.IsDefault || StressCatalogPolicy.Free(item.Code) ? null : item.Id;
            }
            CosmeticCatalog.Equip(preferences,kind,equipped);
            if (input.Kind is "banner" or "profileBall") {
                var image = await db.ProfileImages.SingleOrDefaultAsync(i => i.UserId == owner.Id && i.Slot == input.Kind, token);
                if (image != null) image.Active = false;
            }
            return true;
        }, ct);
        return await Read(owner, ct, includeImages);
    }
    public async Task<StudentShopWorkspace> SoundPreference(AccountProfile owner, bool enabled, CancellationToken ct, bool includeImages = false)
    {
        await unit.RunAsync(owner.Email, async token => { (await LockPreferences(owner.Id, token)).SoundEffectsEnabled = enabled; return true; }, ct);
        return await Read(owner, ct, includeImages);
    }
}
