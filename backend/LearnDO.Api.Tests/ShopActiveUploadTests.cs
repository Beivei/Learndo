using LearnDO.Api.Productivity;
using Xunit;

namespace LearnDO.Api.Tests;

public class ShopActiveUploadTests
{
    [Theory]
    [InlineData("banner")]
    [InlineData("profileBall")]
    public void UploadOverridesOnlyItsSlotAndPreservesThePurchasedSelection(string slot)
    {
        var items = new[] { "banner", "profileBall", "nameplate" }.Select((kind, index) =>
            new StudentShopItemView(index.ToString(), kind + "_owned", kind, null, kind, 99, false, true, true, true)).ToArray();
        var saved = new StudentShopWorkspace(items, 47, null, null, true,
            new StudentAppearance(Nameplate: items[2].Code, ProfileBall: items[1].Code, Banner: items[0].Code));
        var active = saved.WithActiveUploads([slot]);
        Assert.Null(slot == "banner" ? active.Appearance!.Banner : active.Appearance!.ProfileBall);
        Assert.NotNull(active.ActiveImageSlots);
        Assert.Equal(slot, Assert.Single(active.ActiveImageSlots));
        Assert.All(active.Items, x => { Assert.True(x.Owned); Assert.Equal(x.Kind != slot, x.Equipped); });
        Assert.Equal(saved.Balance, active.Balance);
        Assert.Equal(saved.Items, saved.WithActiveUploads([]).Items);
        Assert.Equal(saved.Appearance, saved.WithActiveUploads([]).Appearance);
        Assert.Equal(active.Appearance, saved.WithActiveUploads([slot]).Appearance);
        Assert.Null(active.Images);
    }
}
