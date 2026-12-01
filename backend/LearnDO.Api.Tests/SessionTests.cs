using LearnDO.Api.Authentication;
using Xunit;

namespace LearnDO.Api.Tests;

public sealed class SessionTests
{
    [Fact]
    public void Generated_credentials_are_256_bit_versioned_base64url_and_verify_only_against_their_own_digest()
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < 64; i++)
        {
            var credential = SessionTokenProtector.Generate(); var token = credential.Token.Reveal();
            Assert.Equal(47, token.Length); Assert.StartsWith("ld1_", token);
            Assert.Equal(32, credential.ExportVerifier().Length);
            Assert.True(SessionTokenProtector.Verify(token, credential.ExportVerifier())); Assert.True(seen.Add(token));
            Assert.False(SessionTokenProtector.Verify(SessionTokenProtector.Generate().Token.Reveal(), credential.ExportVerifier()));
        }
        // Finite uniqueness checks do not prove entropy; generation uses the BCL CSPRNG directly.
    }

    [Fact]
    public void Tampered_prefix_suffix_digest_and_noncanonical_encodings_are_rejected()
    {
        var credential = SessionTokenProtector.Generate(); var token = credential.Token.Reveal(); var digest = credential.ExportVerifier();
        var corrupt = credential.ExportVerifier(); corrupt[0] ^= 1;
        Assert.False(SessionTokenProtector.Verify(token, corrupt));
        foreach (var wrong in new string?[] { null, "", " " + token, token + "=", token + "\n", "LD1_" + token[4..], token[..10] + "!" + token[11..], token[..^1] })
            Assert.False(SessionTokenProtector.Verify(wrong, digest));
        Assert.False(SessionTokenProtector.Verify(token, new byte[31]));
        // A 32-byte payload has two padding bits in the final base64 character.
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
        var last = alphabet.IndexOf(token[^1]);
        var noncanonical = token[..^1] + alphabet[last | 1];
        Assert.False(SessionTokenProtector.Verify(noncanonical, digest));
        var exported = credential.ExportVerifier(); exported[0] ^= 1;
        Assert.True(SessionTokenProtector.Verify(token, credential.ExportVerifier()));
    }

    [Fact]
    public void Explicit_test_durations_expire_at_equality_and_activity_never_extends_absolute_lifetime()
    {
        var clock = new ManualTimeProvider(Fixtures.Now);
        // Candidate durations for unit tests only; not runtime approval/defaults.
        var expiry = new SessionExpiryPolicy(new() { IdleTimeout = TimeSpan.FromMinutes(30), AbsoluteLifetime = TimeSpan.FromHours(8) }, clock);
        clock.Advance(TimeSpan.FromMinutes(30) - TimeSpan.FromTicks(1)); Assert.True(expiry.IsActive(Fixtures.Now, Fixtures.Now, false));
        clock.Advance(TimeSpan.FromTicks(1)); Assert.False(expiry.IsActive(Fixtures.Now, Fixtures.Now, false));
        var lastSeen = Fixtures.Now + TimeSpan.FromHours(8) - TimeSpan.FromMinutes(1);
        var window = expiry.Window(Fixtures.Now, lastSeen);
        Assert.Equal(Fixtures.Now + TimeSpan.FromHours(8), window.IdleExpiresAt);
        clock.Set(window.AbsoluteExpiresAt - TimeSpan.FromTicks(1)); Assert.True(expiry.IsActive(Fixtures.Now, lastSeen, false));
        Assert.False(expiry.IsActive(Fixtures.Now, lastSeen, true));
        clock.Advance(TimeSpan.FromTicks(1)); Assert.False(expiry.IsActive(Fixtures.Now, lastSeen, false));
    }

    [Fact]
    public void Future_or_inconsistent_activity_is_not_treated_as_authenticated_state()
    {
        var expiry = new SessionExpiryPolicy(new() { IdleTimeout = TimeSpan.FromMinutes(5), AbsoluteLifetime = TimeSpan.FromHours(1) }, new ManualTimeProvider(Fixtures.Now));
        Assert.False(expiry.IsActive(Fixtures.Now + TimeSpan.FromSeconds(1), Fixtures.Now + TimeSpan.FromSeconds(1), false));
        Assert.False(expiry.IsActive(Fixtures.Now, Fixtures.Now + TimeSpan.FromSeconds(1), false));
        Assert.False(expiry.IsActive(Fixtures.Now, Fixtures.Now - TimeSpan.FromSeconds(1), false));
    }

    [Fact]
    public void Last_seen_before_creation_returns_an_expired_window_and_inactive_session_without_throwing()
    {
        var clock = new ManualTimeProvider(Fixtures.Now);
        var expiry = new SessionExpiryPolicy(new() { IdleTimeout = TimeSpan.FromMinutes(5), AbsoluteLifetime = TimeSpan.FromHours(1) }, clock);
        var created = Fixtures.Now.ToOffset(TimeSpan.FromHours(8));
        var invalidLastSeen = Fixtures.Now.AddTicks(-1);
        var window = expiry.Window(created, invalidLastSeen);
        Assert.Equal(Fixtures.Now, window.IdleExpiresAt);
        Assert.Equal(Fixtures.Now, window.AbsoluteExpiresAt);
        foreach (var instant in new[] { Fixtures.Now.AddTicks(-1), Fixtures.Now, Fixtures.Now.AddTicks(1) })
        {
            clock.Set(instant);
            Assert.False(expiry.IsActive(created, invalidLastSeen, false));
            Assert.False(expiry.IsActive(created, invalidLastSeen, true));
        }
    }
}
