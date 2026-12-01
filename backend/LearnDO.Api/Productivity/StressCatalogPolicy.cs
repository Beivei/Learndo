namespace LearnDO.Api.Productivity;

// Eligibility is distinct from historical inventory. Never deletes or refunds ownership.
public static class StressCatalogPolicy
{
    public const string Default = "stress_slime";
    public static bool Active(string? code) => code is Default or "stress_pancake" or "stress_marshmallow" or "stress_pop_it";
    public static bool NewCode(string? code) => code is "stress_marshmallow" or "stress_pop_it";
    public static bool Free(string? code) => code == Default;
    public static string Fallback(string? code) => Active(code) ? code! : Default;
    public static string[] Eligible(IEnumerable<string> owned) => new[] { Default }.Concat(owned.Where(Active)).Distinct(StringComparer.Ordinal).ToArray();
}
