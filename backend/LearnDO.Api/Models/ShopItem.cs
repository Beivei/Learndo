namespace LearnDO.Api.Models;

// What kind of item the shop sells.
// There is NO Badge value on purpose: badges are earned, not bought.
// Achievement badges live in their own table (AchievementBadges), added in migration 2.
public enum ShopItemType
{
    Theme = 0,
    Sound = 1,
    NameDesign = 2,
    Nameplate = 3,
    ProfileBall = 4,
    Banner = 5,
    StressObject = 6
}

// One item in the Reward Shop catalog. Example: the theme "Cosmic Galaxy" or the sound "Bubble Pop".
// The table will be named ShopItems.
// The server decides the price. The phone never sends a price.
public class ShopItem
{
    public int Id { get; set; }

    // A stable name that never changes. The mobile app uses it to find the item's
    // colors or sound file. Example: theme_cosmic_galaxy
    // It must be unique (unique index, set later in AppDbContext).
    public string Code { get; set; } = string.Empty;

    // The name shown to the student. Example: Cosmic Galaxy
    public string Name { get; set; } = string.Empty;

    // Optional short text shown in the shop. Maximum 200 characters (set later in AppDbContext).
    public string? Description { get; set; }

    // Existing values stay fixed. Stage6C adds appearance/object types, never badges.
    public ShopItemType ItemType { get; set; }

    // Price in points. The server decides it. Free items use 0.
    // It must never be negative. A database CHECK constraint will enforce this (set later in AppDbContext).
    // Changing a price later only affects future buyers. Past purchases stay unchanged.
    public int Price { get; set; }

    // The position of the item in the shop list. Smaller numbers come first.
    public int SortOrder { get; set; }

    // True for the free defaults (Classic Blue and Classic Ding).
    // Every student has these automatically, so they never get a UserInventory row.
    // A null ActiveThemeId or EquippedSoundId in UserPreferences means "use the default".
    public bool IsDefault { get; set; }

    // False hides the item from the shop and blocks NEW purchases.
    // Students who already own it keep it and can still equip it.
    // We never delete ShopItems rows.
    public bool IsActive { get; set; } = true;

    // Stored in UTC time.
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
