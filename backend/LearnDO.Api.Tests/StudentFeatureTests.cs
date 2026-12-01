using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

public sealed class StudentFeatureTests
{
    static CancellationToken CT => TestContext.Current.CancellationToken;
    static object Meeting(int day = 1, string start = "08:00", string end = "09:00", string code = "OOP", string? accepted = null) =>
        new { courseCode = code, courseName = "Programming", professorName = "Prof. Example", dayOfWeek = day, startTime = start, endTime = end, room = "Room 1", acceptedConflicts = accepted };
    static async Task<HttpResponseMessage> Send(AuthTestHost h, string method, string path, string? token = null, object? body = null)
    {
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null) request.Content = JsonContent.Create(body);
        return await h.Client.SendAsync(request, CT);
    }
    static async Task<T> Ok<T>(AuthTestHost h, string method, string path, string token, object? body = null)
    {
        using var response = await Send(h, method, path, token, body);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>(CT))!;
    }
    static async Task<LoginResponse> Account(AuthTestHost h) { var email = h.NewEmail(); await h.Register(email); return await h.Login(email); }
    static Task<StudentShopWorkspace> Shop(AuthTestHost h, string token) => Ok<StudentShopWorkspace>(h, "GET", "/api/shop", token);
    static async Task<StudentShopWorkspace> Purchase(AuthTestHost h, string token, string id)
    {
        var price = (await Shop(h, token)).Items.Single(i => i.Id == id).Price;
        return await Ok<StudentShopWorkspace>(h, "POST", "/api/shop/items/" + id + "/purchase-reviewed", token, new { expectedPrice = price });
    }
    static Task<StudentShopWorkspace> Equip(AuthTestHost h, string token, string kind, int? id) => Ok<StudentShopWorkspace>(h, "POST", "/api/shop/equip", token, new { kind, itemId = id });
    static async Task Credit(AuthTestHost h, int owner, int points)
    {
        await using var db = h.Database();
        // Explicit isolated-fixture funds only; this host refuses the live database.
        db.PointTransactions.Add(new PointTransaction { UserId = owner, Amount = points, Reason = PointTransactionReason.FocusCompleted,
            ReferenceId = 99991, RewardDate = new DateOnly(2026, 11, 4), CreatedAt = h.Clock.GetUtcNow().UtcDateTime });
        await db.SaveChangesAsync(CT);
    }
    [Fact]
    public async Task Shop_reads_actual_catalog_wallet_and_free_defaults_without_creating_rows()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); await Credit(h, a.User.Id, 20);
        // Explicit missing-preferences fixture: registration now creates the row,
        // but a read must still never silently repair a missing one.
        await using(var setup=h.Database())await setup.UserPreferences.Where(p=>p.UserId==a.User.Id).ExecuteDeleteAsync(CT);
        await using (var directDb = h.Database()) {
            var service = new StudentShopService(directDb, new AuthIdentityTransaction(directDb,
                Microsoft.Extensions.Logging.Abstractions.NullLogger<AuthIdentityTransaction>.Instance), h.Clock);
            Assert.Equal(20, (await service.Read(a.User, CT)).Balance);
        }
        var shop = await Shop(h, a.Token); Assert.Equal(20, shop.Balance); Assert.Equal(10, shop.Items.Length);
        Assert.Equal(2, shop.Items.Count(i => i.IsDefault && i.Owned && i.Equipped));
        Assert.Null(shop.EquippedTheme); Assert.Null(shop.EquippedSound);
        await using var db = h.Database(); Assert.False(await db.UserInventory.AnyAsync(i => i.UserId == a.User.Id, CT)); Assert.False(await db.UserPreferences.AnyAsync(p => p.UserId == a.User.Id, CT));
    }
    [Fact]
    public async Task Shop_rejects_insufficient_funds_and_ignores_forged_balance_price_owner()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var b = await Account(h); await Credit(h, a.User.Id, 20);
        var item = (await Shop(h, a.Token)).Items.Single(i => i.Code == "sound_bubble_pop");
        using var response = await Send(h, "POST", "/api/shop/items/" + item.Id + "/purchase-reviewed", a.Token, new { userId = b.User.Id, price = 0, balance = 6000, expectedPrice = item.Price });
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode); Assert.Equal(20, (await Shop(h, a.Token)).Balance); Assert.Equal(0, (await Shop(h, b.Token)).Balance);
        await using var db = h.Database(); Assert.False(await db.UserInventory.AnyAsync(i => i.UserId == a.User.Id, CT));
    }
    [Fact]
    public async Task Shop_purchase_retries_debit_once_and_equipment_never_charges()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); await Credit(h, a.User.Id, 500);
        var item = (await Shop(h, a.Token)).Items.Single(i => i.Code == "sound_bubble_pop");
        Assert.Equal(400, (await Purchase(h, a.Token, item.Id)).Balance); Assert.Equal(400, (await Purchase(h, a.Token, item.Id)).Balance);
        var equipped = await Equip(h, a.Token, "sound", int.Parse(item.Id)); Assert.Equal("sound_bubble_pop", equipped.EquippedSound);
        Assert.Equal(400, (await Equip(h, a.Token, "sound", int.Parse(item.Id))).Balance);
        Assert.Null((await Equip(h, a.Token, "sound", null)).EquippedSound);
        var defaultItem = equipped.Items.Single(i => i.Code == "theme_classic_blue");
        Assert.Null((await Equip(h, a.Token, "theme", int.Parse(defaultItem.Id))).EquippedTheme);
        await using var db = h.Database(); Assert.Single(await db.UserInventory.Where(i => i.UserId == a.User.Id).ToArrayAsync(CT));
        var debit = Assert.Single(await db.PointTransactions.Where(p => p.UserId == a.User.Id && p.Reason == PointTransactionReason.ShopPurchase).ToArrayAsync(CT));
        Assert.Equal(-100, debit.Amount); Assert.Equal(int.Parse(item.Id), debit.ReferenceId);
    }
    [Fact]
    public async Task Concurrent_repeated_purchases_have_one_inventory_and_one_debit()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); await Credit(h, a.User.Id, 100);
        var item = (await Shop(h, a.Token)).Items.Single(i => i.Code == "sound_bubble_pop");
        var results = await Task.WhenAll(Purchase(h, a.Token, item.Id), Purchase(h, a.Token, item.Id), Purchase(h, a.Token, item.Id));
        Assert.All(results, r => Assert.Equal(0, r.Balance));
        await using var db = h.Database(); Assert.Single(await db.UserInventory.Where(i => i.UserId == a.User.Id).ToArrayAsync(CT));
        Assert.Single(await db.PointTransactions.Where(p => p.UserId == a.User.Id && p.Reason == PointTransactionReason.ShopPurchase).ToArrayAsync(CT));
    }
    [Fact]
    public async Task Concurrent_different_purchases_cannot_double_spend()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); await Credit(h, a.User.Id, 250);
        var items = (await Shop(h, a.Token)).Items;
        var responses = await Task.WhenAll(Send(h, "POST", "/api/shop/items/" + items.Single(i => i.Code == "sound_bubble_pop").Id + "/purchase-reviewed", a.Token, new { expectedPrice = items.Single(i => i.Code == "sound_bubble_pop").Price }),
            Send(h, "POST", "/api/shop/items/" + items.Single(i => i.Code == "sound_gentle_chimes").Id + "/purchase-reviewed", a.Token, new { expectedPrice = items.Single(i => i.Code == "sound_gentle_chimes").Price }));
        try { Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict); }
        finally { foreach (var r in responses) r.Dispose(); }
        var shop = await Shop(h, a.Token); Assert.True(shop.Balance is 50 or 150); Assert.Single(shop.Items, i => i.Owned && !i.IsDefault);
    }
    [Fact]
    public async Task Ownership_type_missing_items_and_badges_cannot_be_equipped_or_purchased()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var b = await Account(h); await Credit(h, a.User.Id, 100);
        var sound = (await Shop(h, a.Token)).Items.Single(i => i.Code == "sound_bubble_pop"); await Purchase(h, a.Token, sound.Id);
        using var notOwned = await Send(h, "POST", "/api/shop/equip", b.Token, new { kind = "sound", itemId = int.Parse(sound.Id) }); Assert.Equal(HttpStatusCode.Forbidden, notOwned.StatusCode);
        using var type = await Send(h, "POST", "/api/shop/equip", a.Token, new { kind = "theme", itemId = int.Parse(sound.Id) }); Assert.Equal(HttpStatusCode.NotFound, type.StatusCode);
        using var badge = await Send(h, "POST", "/api/shop/equip", a.Token, new { kind = "badge", itemId = 1 }); Assert.Equal(HttpStatusCode.BadRequest, badge.StatusCode);
        using var missing = await Send(h, "POST", "/api/shop/items/2147483647/purchase-reviewed", a.Token, new { expectedPrice = 0 }); Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.False((await Shop(h, b.Token)).Items.Single(i => i.Id == sound.Id).Owned);
    }
    [Fact]
    public async Task Sound_preference_changes_are_owned_persistent_and_free()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); var b = await Account(h);
        var changed = await Ok<StudentShopWorkspace>(h, "POST", "/api/shop/sound-effects", a.Token, new { enabled = false, userId = b.User.Id });
        Assert.False(changed.SoundEffectsEnabled); await h.Restart(); Assert.False((await Shop(h, a.Token)).SoundEffectsEnabled);
        Assert.True((await Shop(h, b.Token)).SoundEffectsEnabled); Assert.Equal(0, changed.Balance);
    }
    [Fact]
    public async Task Inactive_items_block_new_purchase_but_keep_existing_ownership_and_equipment()
    {
        var h = await AuthTestHost.Start(); var itemId = 0; var code = "test_" + Guid.NewGuid().ToString("N");
        try {
            var a = await Account(h); await Credit(h, a.User.Id, 100);
            await using (var db = h.Database()) {
                var item = new ShopItem { Code = code, Name = "Isolated catalog fixture", ItemType = ShopItemType.Sound, Price = 80, IsActive = false };
                db.ShopItems.Add(item); await db.SaveChangesAsync(CT); itemId = item.Id;
                File.AppendAllText(Environment.GetEnvironmentVariable("LEARNDO_AUTH_TEST_LEDGER")!, JsonSerializer.Serialize(new { CatalogFixtureId = itemId, Code = code }) + "\n");
            }
            Assert.DoesNotContain((await Shop(h, a.Token)).Items, i => i.Code == code);
            using (var blocked = await Send(h, "POST", "/api/shop/items/" + itemId + "/purchase-reviewed", a.Token, new { expectedPrice = 80 })) Assert.Equal(HttpStatusCode.NotFound, blocked.StatusCode);
            await using (var db = h.Database()) { var item = await db.ShopItems.SingleAsync(i => i.Id == itemId, CT); item.IsActive = true; await db.SaveChangesAsync(CT); }
            Assert.Equal(20, (await Purchase(h, a.Token, itemId.ToString())).Balance);
            await using (var db = h.Database()) { var item = await db.ShopItems.SingleAsync(i => i.Id == itemId, CT); item.IsActive = false; await db.SaveChangesAsync(CT); }
            var owned = (await Shop(h, a.Token)).Items.Single(i => i.Code == code); Assert.True(owned.Owned); Assert.False(owned.IsActive);
            Assert.Equal(code, (await Equip(h, a.Token, "sound", itemId)).EquippedSound);
            Assert.Equal(20, (await Ok<StudentShopWorkspace>(h, "POST", "/api/shop/items/" + itemId + "/purchase-reviewed", a.Token, new { expectedPrice = 80 })).Balance);
        }
        finally {
            await h.DisposeAsync();
            if (itemId != 0) { await using var db = h.Database(); await db.ShopItems.Where(i => i.Id == itemId && i.Code == code).ExecuteDeleteAsync(CancellationToken.None); }
        }
    }
    [Fact]
    public async Task Inconsistent_purchase_history_refuses_without_another_charge_or_inventory()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); await Credit(h, a.User.Id, 500);
        var item = (await Shop(h, a.Token)).Items.Single(i => i.Code == "sound_bubble_pop");
        await using (var db = h.Database()) { db.PointTransactions.Add(new PointTransaction { UserId = a.User.Id, Amount = -100, Reason = PointTransactionReason.ShopPurchase, ReferenceId = int.Parse(item.Id), RewardDate = new DateOnly(2026, 11, 4) }); await db.SaveChangesAsync(CT); }
        using var response = await Send(h, "POST", "/api/shop/items/" + item.Id + "/purchase-reviewed", a.Token, new { expectedPrice = item.Price }); Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var current = await Shop(h, a.Token); Assert.Equal(400, current.Balance); Assert.False(current.Items.Single(i => i.Id == item.Id).Owned);
    }
    [Fact]
    public async Task Concurrent_task_reward_and_purchase_share_the_same_wallet_lock()
    {
        await using var h = await AuthTestHost.Start(); var a = await Account(h); await Credit(h, a.User.Id, 80);
        var tasks = await Ok<StudentTaskWorkspace>(h, "POST", "/api/tasks", a.Token, new { title = "Isolated task", dueDate = "2026-11-06", priority = "normal", status = "pending" });
        var id = Assert.Single(tasks.Tasks).Id; var item = (await Shop(h, a.Token)).Items.Single(i => i.Code == "sound_bubble_pop");
        var responses = await Task.WhenAll(Send(h, "POST", "/api/tasks/" + id + "/completion", a.Token, new { completed = true }), Send(h, "POST", "/api/shop/items/" + item.Id + "/purchase-reviewed", a.Token, new { expectedPrice = item.Price }));
        try { Assert.Equal(HttpStatusCode.OK, responses[0].StatusCode); Assert.True(responses[1].StatusCode is HttpStatusCode.OK or HttpStatusCode.Conflict); }
        finally { foreach (var r in responses) r.Dispose(); }
        // If purchase arrived before the reward it may be retried; either ordering charges exactly once.
        Assert.Equal(0, (await Purchase(h, a.Token, item.Id)).Balance);
        await using var db = h.Database();
        Assert.Single(await db.PointTransactions.Where(p => p.UserId == a.User.Id && p.Reason == PointTransactionReason.TaskCompleted).ToArrayAsync(CT));
        Assert.Single(await db.PointTransactions.Where(p => p.UserId == a.User.Id && p.Reason == PointTransactionReason.ShopPurchase).ToArrayAsync(CT));
    }
    [Theory]
    [InlineData("GET", "/api/schedule")]
    [InlineData("POST", "/api/schedule/operations")]
    [InlineData("GET", "/api/shop")]
    [InlineData("POST", "/api/shop/items/1/purchase-reviewed")]
    [InlineData("POST", "/api/shop/equip")]
    public async Task Feature_endpoints_require_current_session(string method, string path)
    {
        await using var h = await AuthTestHost.Start();
        using var response = await Send(h, method, path, body: Meeting()); Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var a = await Account(h); h.Clock.Advance(TimeSpan.FromDays(8));
        using var expired = await Send(h, method, path, a.Token, Meeting()); Assert.Equal(HttpStatusCode.Unauthorized, expired.StatusCode);
    }
}
