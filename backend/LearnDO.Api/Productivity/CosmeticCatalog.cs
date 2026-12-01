using LearnDO.Api.Models;

namespace LearnDO.Api.Productivity;

public sealed record CosmeticDefinition(int Id, string Code, string Name, ShopItemType Type, int Price, string Collection, string Description);
public sealed record StudentAppearance(string? NameDesign = null, string? Nameplate = null, string? ProfileBall = null,
    string? Banner = null, string? StressObject = null, string BadgeCode = "badge_learner");

// Exact fifteen starting items/prices approved together by the user on November5,2026.
// These definitions are NOT a runtime seeder. Only the separately reviewed migration inserts catalog rows.
public static class CosmeticCatalog
{
    public static readonly CosmeticDefinition[] Items = [
        new(1001,"name_starlight","Starlight Name Design",ShopItemType.NameDesign,150,"Midnight","A deep-violet name with a soft starlight accent."),
        new(1002,"nameplate_crescent","Crescent Nameplate",ShopItemType.Nameplate,250,"Midnight","A quiet crescent and a midnight-sky nameplate."),
        new(1003,"ball_lunar_orbit","Lunar Orbit Profile Ball",ShopItemType.ProfileBall,450,"Midnight","A small moon circles your profile icon."),
        new(1004,"banner_night_sky","Night Sky Banner",ShopItemType.Banner,650,"Midnight","Slow stars drift through an original midnight sky."),
        new(1005,"name_pastel","Pastel Name Design",ShopItemType.NameDesign,150,"Cozy","A warm berry name with a gentle pastel accent."),
        new(1006,"nameplate_notebook","Notebook Nameplate",ShopItemType.Nameplate,250,"Cozy","Cream paper, a tiny bookmark and room for your name."),
        new(1007,"ball_bubble_halo","Bubble Halo Profile Ball",ShopItemType.ProfileBall,450,"Cozy","Soft mint and pink bubbles float around your icon."),
        new(1008,"banner_floating_clouds","Floating Clouds Banner",ShopItemType.Banner,650,"Cozy","Gentle clouds pass through a soft morning sky."),
        new(1009,"name_pixel","Pixel Name Design",ShopItemType.NameDesign,150,"8-Bit","A crisp arcade-inspired name style."),
        new(1010,"nameplate_arcade","Arcade Nameplate",ShopItemType.Nameplate,250,"8-Bit","An original pixel frame in cheerful arcade colors."),
        new(1011,"ball_pixel_pulse","Pixel Pulse Profile Ball",ShopItemType.ProfileBall,450,"8-Bit","Tiny pixel lights pulse around your icon."),
        new(1012,"banner_pixel_garden","Pixel Garden Banner",ShopItemType.Banner,650,"8-Bit","A small pixel garden sways beneath a digital sky."),
        new(1013,"stress_slime","Slime",ShopItemType.StressObject,0,"Stress Break","A soft little slime that squishes with a tap."),
        new(1014,"stress_pancake","Pancake",ShopItemType.StressObject,200,"Stress Break","A cozy pancake with a gentle wobble."),
        new(1016,"stress_marshmallow","Marshmallow",ShopItemType.StressObject,300,"Stress Break","A soft marshmallow with a rubbery squish."),
        new(1017,"stress_pop_it","Pop It",ShopItemType.StressObject,400,"Stress Break","Gentle silicone bubbles with a two-bubble rhythm.")
    ];
    public static bool Valid(ShopItem item) => item.ItemType is ShopItemType.Theme or ShopItemType.Sound
        || Items.Any(i => i.Code == item.Code && i.Type == item.ItemType);
    public static string Kind(ShopItemType type) => type switch {
        ShopItemType.Theme => "theme", ShopItemType.Sound => "sound", ShopItemType.NameDesign => "nameDesign",
        ShopItemType.Nameplate => "nameplate", ShopItemType.ProfileBall => "profileBall", ShopItemType.Banner => "banner",
        ShopItemType.StressObject => "stressObject", _ => "unavailable"
    };
    public static ShopItemType? Type(string kind) => kind switch {
        "theme" => ShopItemType.Theme, "sound" => ShopItemType.Sound, "nameDesign" => ShopItemType.NameDesign,
        "nameplate" => ShopItemType.Nameplate, "profileBall" => ShopItemType.ProfileBall, "banner" => ShopItemType.Banner,
        "stressObject" => ShopItemType.StressObject, _ => null
    };
    public static int? Equipped(UserPreferences? p, ShopItemType kind) => kind switch {
        ShopItemType.Theme => p?.ActiveThemeId, ShopItemType.Sound => p?.EquippedSoundId,
        ShopItemType.NameDesign => p?.EquippedNameDesignId, ShopItemType.Nameplate => p?.EquippedNameplateId,
        ShopItemType.ProfileBall => p?.EquippedProfileBallId, ShopItemType.Banner => p?.EquippedBannerId,
        ShopItemType.StressObject => p?.EquippedStressObjectId, _ => null
    };
    public static void Equip(UserPreferences p, ShopItemType kind, int? id)
    {
        switch (kind) {
            case ShopItemType.Theme: p.ActiveThemeId=id; break;
            case ShopItemType.Sound: p.EquippedSoundId=id; break;
            case ShopItemType.NameDesign: p.EquippedNameDesignId=id; break;
            case ShopItemType.Nameplate: p.EquippedNameplateId=id; break;
            case ShopItemType.ProfileBall: p.EquippedProfileBallId=id; break;
            case ShopItemType.Banner: p.EquippedBannerId=id; break;
            case ShopItemType.StressObject: p.EquippedStressObjectId=id; break;
            default: throw new ArgumentOutOfRangeException(nameof(kind));
        }
    }
}
