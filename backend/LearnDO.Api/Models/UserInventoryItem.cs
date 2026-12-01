namespace LearnDO.Api.Models;

// One row = one theme or sound that a student has permanently bought.
// The table will be named UserInventory (set later in AppDbContext).
// The class is called UserInventoryItem because one object is one owned item.
public class UserInventoryItem
{
    public int Id { get; set; }

    // The owner. This always comes from the login token, never from the app.
    // Foreign key to Users. If the account is deleted, its inventory is deleted too (cascade).
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    // The item that was bought (a theme or a sound).
    // Foreign key to ShopItems with RESTRICT: an item that someone owns can never be deleted.
    public int ShopItemId { get; set; }
    public ShopItem ShopItem { get; set; } = null!;

    // When the item was bought (UTC).
    // There is NO PricePaid column. The negative ShopPurchase row in PointTransactions
    // already records what was paid, so a second copy could disagree with it.
    public DateTime PurchasedAt { get; set; } = DateTime.UtcNow;
}