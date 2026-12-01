using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Maintenance;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;
using Xunit;

namespace LearnDO.Api.Tests.Stage3;

public sealed class DefenseDemoCreditTests
{
    private static CancellationToken CT => TestContext.Current.CancellationToken;

    private static async Task<LoginResponse> NewAccount(AuthTestHost host)
    {
        var email = host.NewEmail();
        await host.Register(email);
        return await host.Login(email);
    }

    private static async Task<DefenseDemoCredit.Result> Apply(AuthTestHost host, params string[] emails)
    {
        await using var db = host.Database();
        var connection = (MySqlConnection)db.Database.GetDbConnection();
        await connection.OpenAsync(CT);
        return await DefenseDemoCredit.ApplyAsync(connection, emails, host.Clock.GetUtcNow().UtcDateTime, CT);
    }

    private static async Task<T> Get<T>(AuthTestHost host, string path, string token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        request.Headers.Add("X-LearnDO-Expanded-Shop", "1");
        request.Headers.Add("X-LearnDO-Stress-Catalog", "2");
        using var response = await host.Client.SendAsync(request, CT);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>(CT))!;
    }

    private static async Task<int> BuyAndEquip(AuthTestHost host, LoginResponse account)
    {
        var shop = await Get<StudentShopWorkspace>(host, "/api/shop", account.Token);
        Assert.Equal(5000, shop.Balance);
        var item = shop.Items.First(i => i.Kind == "theme" && i.Price > 0 && i.IsActive);
        for (var attempt = 0; attempt < 2; ++attempt)
        {
            using var response = await host.Post($"/api/shop/items/{item.Id}/purchase-reviewed",
                new { expectedPrice = item.Price }, account.Token);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var updated = (await response.Content.ReadFromJsonAsync<StudentShopWorkspace>(CT))!;
            Assert.Equal(5000 - item.Price, updated.Balance);
        }
        using var equipped = await host.Post("/api/shop/equip", new { kind = item.Kind, itemId = int.Parse(item.Id) }, account.Token);
        Assert.Equal(HttpStatusCode.OK, equipped.StatusCode);
        Assert.Equal(item.Code, (await equipped.Content.ReadFromJsonAsync<StudentShopWorkspace>(CT))!.EquippedTheme);
        return item.Price;
    }

    [Fact]
    public async Task One_time_credit_funds_shop_without_creating_rewards_or_progress()
    {
        await using var host = await AuthTestHost.Start();
        var a = await NewAccount(host);
        var b = await NewAccount(host);
        var outsider = await NewAccount(host);

        var results = await Task.WhenAll(Apply(host, a.User.Email, b.User.Email), Apply(host, b.User.Email, a.User.Email));
        Assert.Single(results, r => r.Applied);
        Assert.All(results, r => Assert.Equal(new[] { 5000, 5000 }, r.Balances));

        var tasks = await Get<StudentTaskWorkspace>(host, "/api/tasks", a.Token);
        Assert.Equal(5000, tasks.PointsBalance);
        Assert.Equal(0, tasks.TaskPointsThisPeriod);
        var focus = await Get<StudentFocusWorkspace>(host, "/api/focus", a.Token);
        Assert.Equal(5000, focus.PointsBalance);
        Assert.Equal(0, focus.FocusPointsThisPeriod);
        var profile = await Get<StudentProfileWorkspace>(host, "/api/profile", a.Token);
        Assert.Equal(0, profile.Streak.Current);
        Assert.All(profile.Badges, badge => Assert.Equal(0, badge.Progress));
        Assert.Equal(0, (await Get<StudentShopWorkspace>(host, "/api/shop", outsider.Token)).Balance);

        var price = await BuyAndEquip(host, a);
        var retry = await Apply(host, a.User.Email, b.User.Email);
        Assert.False(retry.Applied);
        Assert.Equal(new[] { 5000 - price, 5000 }, retry.Balances);

        using var response = await host.Post("/api/defense/demo-credit", new { }, a.Token);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        await using var db = host.Database();
        var ledger = await db.PointTransactions.Where(p => p.UserId == a.User.Id || p.UserId == b.User.Id).ToArrayAsync(CT);
        Assert.Equal(3, ledger.Length);
        Assert.Equal(2, ledger.Count(p => p.Reason == PointTransactionReason.DemoCredit && p.ReferenceId == DefenseDemoCredit.ReferenceId));
        Assert.Single(ledger, p => p.Reason == PointTransactionReason.ShopPurchase && p.Amount == -price);
        Assert.False(await db.StreakActivities.AnyAsync(x => x.UserId == a.User.Id || x.UserId == b.User.Id, CT));
        Assert.False(await db.UserBadgeClaims.AnyAsync(x => x.UserId == a.User.Id || x.UserId == b.User.Id, CT));
    }

    [Fact]
    public async Task Rejects_changed_start_balance_and_refuses_partial_credit_without_writes()
    {
        await using var host = await AuthTestHost.Start();
        var a = await NewAccount(host);
        var b = await NewAccount(host);
        await using var db = host.Database();
        var row = new PointTransaction
        {
            UserId = b.User.Id, Amount = 10, Reason = PointTransactionReason.FocusCompleted,
            ReferenceId = 1, RewardDate = new DateOnly(2026, 11, 4)
        };
        db.PointTransactions.Add(row);
        await db.SaveChangesAsync(CT);

        var unsafeBalance = await Assert.ThrowsAsync<InvalidOperationException>(() => Apply(host, a.User.Email, b.User.Email));
        Assert.Equal("defense_starting_balance_changed", unsafeBalance.Message);
        Assert.False(await db.PointTransactions.AnyAsync(p => p.UserId == a.User.Id, CT));

        row.Amount = 5000;
        row.Reason = PointTransactionReason.DemoCredit;
        row.ReferenceId = DefenseDemoCredit.ReferenceId;
        await db.SaveChangesAsync(CT);

        var partial = await Assert.ThrowsAsync<InvalidOperationException>(() => Apply(host, a.User.Email, b.User.Email));
        Assert.Equal("defense_credit_history_unexpected", partial.Message);
        Assert.False(await db.PointTransactions.AnyAsync(p => p.UserId == a.User.Id, CT));
        Assert.Single(await db.PointTransactions.Where(p => p.UserId == b.User.Id).ToArrayAsync(CT));
    }

    [Fact]
    public async Task Existing_runtime_reads_credit_value_and_purchases()
    {
        await using var host = await AuthTestHost.Start();
        var account = await NewAccount(host);
        await using var db = host.Database();
        // The previous runtime does not name this enum member. Test its actual
        // persistence and wallet path by running this method with that binary.
        db.PointTransactions.Add(new PointTransaction
        {
            UserId = account.User.Id, Amount = 5000, Reason = (PointTransactionReason)6,
            ReferenceId = 20261130, RewardDate = new DateOnly(2026, 11, 4)
        });
        await db.SaveChangesAsync(CT);
        var price = await BuyAndEquip(host, account);
        Assert.Single(await db.PointTransactions.Where(p =>
            p.UserId == account.User.Id && p.Reason == PointTransactionReason.ShopPurchase && p.Amount == -price).ToArrayAsync(CT));
    }
}

