using System.Globalization;
using LearnDO.Api.Authentication;
using Xunit;

namespace LearnDO.Api.Tests;

public sealed class EmailCodeTests
{
    [Fact]
    public void Issue_uses_six_ascii_digits_and_approved_clock_window()
    {
        var clock = new ManualTimeProvider(Fixtures.Now); using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), clock);
        for (var i = 0; i < 32; i++)
        {
            var issued = codes.Issue(Fixtures.Binding());
            Assert.Equal(6, issued.Code.Reveal().Length);
            Assert.All(issued.Code.Reveal(), c => Assert.InRange(c, '0', '9'));
            Assert.Equal(Fixtures.Now + TimeSpan.FromMinutes(10), issued.Proof.ExpiresAt);
            Assert.True(codes.Verify(issued.Proof, Fixtures.Binding(), issued.Code.Reveal(), Fixtures.Open));
        }
    }

    [Theory]
    [InlineData("000000")] [InlineData("000001")] [InlineData("012345")] [InlineData("999999")]
    public void Leading_zero_and_range_vectors_round_trip(string code)
    {
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), new ManualTimeProvider(Fixtures.Now));
        var issued = codes.Protect(Fixtures.Binding(), code);
        Assert.True(codes.Verify(issued.Proof, Fixtures.Binding(), code, Fixtures.Open));
        Assert.False(codes.Verify(issued.Proof, Fixtures.Binding(), code == "000000" ? "000001" : "000000", Fixtures.Open));
    }

    [Theory]
    [InlineData(null)] [InlineData("")] [InlineData("12345")] [InlineData("1234567")]
    [InlineData(" 123456")] [InlineData("123 56")] [InlineData("１２３４５６")] [InlineData("12345a")]
    public void Malformed_codes_are_not_reinterpreted(string? value)
    {
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), new ManualTimeProvider(Fixtures.Now));
        var issued = codes.Protect(Fixtures.Binding(), "123456");
        Assert.False(codes.Verify(issued.Proof, Fixtures.Binding(), value, Fixtures.Open));
    }

    [Fact]
    public void Purpose_recipient_challenge_generation_and_ordinal_case_are_bound()
    {
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), new ManualTimeProvider(Fixtures.Now));
        var issued = codes.Protect(Fixtures.Binding(), "000012");
        foreach (var binding in new[] { Fixtures.Binding(EmailCodePurpose.PasswordRecovery), Fixtures.Binding(EmailCodePurpose.ExistingAccountVerification), Fixtures.Binding(recipient: "opaque-recipient-B"),
            Fixtures.Binding(recipient: "OPAQUE-RECIPIENT-A"), Fixtures.Binding(challenge: "challenge-B"), Fixtures.Binding(generation: 2) })
            Assert.False(codes.Verify(issued.Proof, binding, "000012", Fixtures.Open));
    }

    [Fact]
    public void Length_prefixed_fields_do_not_allow_concatenation_ambiguity()
    {
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), new ManualTimeProvider(Fixtures.Now));
        var a = Fixtures.Binding(recipient: "ab", challenge: "c"); var b = Fixtures.Binding(recipient: "a", challenge: "bc");
        var issued = codes.Protect(a, "123456"); Assert.False(codes.Verify(issued.Proof, b, "123456", Fixtures.Open));
    }

    [Fact]
    public void Exact_ten_minute_expiry_and_sixty_second_resend_boundaries_are_enforced()
    {
        var clock = new ManualTimeProvider(Fixtures.Now); using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), clock);
        var issued = codes.Protect(Fixtures.Binding(), "123456");
        clock.Advance(TimeSpan.FromSeconds(60) - TimeSpan.FromTicks(1)); Assert.False(codes.CanResend(issued.Proof));
        clock.Advance(TimeSpan.FromTicks(1)); Assert.True(codes.CanResend(issued.Proof));
        clock.Set(Fixtures.Now + TimeSpan.FromMinutes(10) - TimeSpan.FromTicks(1)); Assert.True(codes.Verify(issued.Proof, Fixtures.Binding(), "123456", Fixtures.Open));
        clock.Advance(TimeSpan.FromTicks(1)); Assert.False(codes.Verify(issued.Proof, Fixtures.Binding(), "123456", Fixtures.Open));
        clock.Set(Fixtures.Now - TimeSpan.FromTicks(1)); Assert.False(codes.Verify(issued.Proof, Fixtures.Binding(), "123456", Fixtures.Open));
    }

    [Theory]
    [InlineData(1)] [InlineData(9)] [InlineData(10)] [InlineData(1_234_567)] [InlineData(9_999_999)]
    public void Fractional_issue_time_is_canonical_before_mac_and_survives_datetime6_round_trip(int fractionalTicks)
    {
        var clock = new ManualTimeProvider(Fixtures.Now.AddTicks(fractionalTicks));
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), clock);
        var issued = codes.Issue(Fixtures.Binding());
        Assert.Equal(Fixtures.Now, issued.Proof.IssuedAt);
        Assert.Equal(Fixtures.Now + TimeSpan.FromMinutes(10), issued.Proof.ExpiresAt);
        Assert.Equal(0, issued.Proof.IssuedAt.UtcTicks % TimeSpan.TicksPerSecond);
        var persisted = new EmailCodeProof(issued.Proof.KeyId, SimulateDateTime6RoundTrip(issued.Proof.IssuedAt),
            SimulateDateTime6RoundTrip(issued.Proof.ExpiresAt), issued.Proof.ExportVerifier());
        Assert.Equal(issued.Proof.IssuedAt, persisted.IssuedAt);
        Assert.Equal(issued.Proof.ExpiresAt, persisted.ExpiresAt);
        Assert.True(codes.Verify(persisted, Fixtures.Binding(), issued.Code.Reveal(), Fixtures.Open));
    }

    [Fact]
    public void Canonical_issue_time_is_utc_even_when_the_clock_returns_another_offset()
    {
        var clock = new ManualTimeProvider(Fixtures.Now.ToOffset(TimeSpan.FromHours(8)).AddTicks(1_234_567));
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), clock);
        var issued = codes.Issue(Fixtures.Binding());
        Assert.Equal(Fixtures.Now, issued.Proof.IssuedAt);
        Assert.Equal(TimeSpan.Zero, issued.Proof.IssuedAt.Offset);
        Assert.True(codes.Verify(issued.Proof, Fixtures.Binding(), issued.Code.Reveal(), Fixtures.Open));
    }

    [Fact]
    public void Canonical_issue_time_floors_fractional_instants_before_the_unix_epoch()
    {
        var clock = new ManualTimeProvider(DateTimeOffset.UnixEpoch.AddTicks(-1));
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), clock);
        var issued = codes.Issue(Fixtures.Binding());
        Assert.Equal(DateTimeOffset.UnixEpoch.AddSeconds(-1), issued.Proof.IssuedAt);
        Assert.True(codes.Verify(issued.Proof, Fixtures.Binding(), issued.Code.Reveal(), Fixtures.Open));
    }

    [Fact]
    public void Persisted_fractional_clock_challenge_keeps_exact_canonical_expiry_and_resend_boundaries()
    {
        var clock = new ManualTimeProvider(Fixtures.Now.AddTicks(9_999_999));
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), clock);
        var issued = codes.Protect(Fixtures.Binding(), "001234");
        var persisted = new EmailCodeProof(issued.Proof.KeyId, SimulateDateTime6RoundTrip(issued.Proof.IssuedAt),
            SimulateDateTime6RoundTrip(issued.Proof.ExpiresAt), issued.Proof.ExportVerifier());
        clock.Set(persisted.IssuedAt.AddSeconds(60).AddTicks(-1)); Assert.False(codes.CanResend(persisted));
        clock.Advance(TimeSpan.FromTicks(1)); Assert.True(codes.CanResend(persisted));
        clock.Set(persisted.ExpiresAt.AddTicks(-1)); Assert.True(codes.Verify(persisted, Fixtures.Binding(), "001234", Fixtures.Open));
        clock.Advance(TimeSpan.FromTicks(1)); Assert.False(codes.Verify(persisted, Fixtures.Binding(), "001234", Fixtures.Open));
        clock.Advance(TimeSpan.FromTicks(1)); Assert.False(codes.Verify(persisted, Fixtures.Binding(), "001234", Fixtures.Open));
    }

    [Fact]
    public void Fractional_persisted_timestamp_changes_are_refused_instead_of_rounded_into_a_valid_mac()
    {
        var clock = new ManualTimeProvider(Fixtures.Now.AddMinutes(1));
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), clock);
        var issued = codes.Protect(Fixtures.Binding(), "001234");
        clock.Advance(TimeSpan.FromMinutes(1));
        foreach (var proof in new[] {
            new EmailCodeProof(issued.Proof.KeyId, issued.Proof.IssuedAt.AddTicks(1), issued.Proof.ExpiresAt.AddTicks(1), issued.Proof.ExportVerifier()),
            new(issued.Proof.KeyId, issued.Proof.IssuedAt.AddTicks(10), issued.Proof.ExpiresAt.AddTicks(10), issued.Proof.ExportVerifier()),
            new(issued.Proof.KeyId, issued.Proof.IssuedAt, issued.Proof.ExpiresAt.AddTicks(1), issued.Proof.ExportVerifier()) })
        {
            Assert.False(codes.Verify(proof, Fixtures.Binding(), "001234", Fixtures.Open));
            Assert.False(codes.CanResend(proof));
        }
    }

    // In-memory simulation only: DATETIME has no time zone and six fractional
    // decimal digits. Reconstruct under the application's explicit UTC convention.
    // Canonical whole seconds are unchanged by either fractional rounding or truncation.
    private static DateTimeOffset SimulateDateTime6RoundTrip(DateTimeOffset value)
    {
        var storedText = value.UtcDateTime.ToString("yyyy-MM-dd HH:mm:ss.ffffff", CultureInfo.InvariantCulture);
        var returned = DateTime.ParseExact(storedText, "yyyy-MM-dd HH:mm:ss.ffffff", CultureInfo.InvariantCulture, DateTimeStyles.None);
        Assert.Equal(DateTimeKind.Unspecified, returned.Kind);
        return new DateTimeOffset(DateTime.SpecifyKind(returned, DateTimeKind.Utc));
    }

    [Fact]
    public void Supplied_attempt_and_terminal_state_guards_do_not_claim_to_persist_state()
    {
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), new ManualTimeProvider(Fixtures.Now));
        var issued = codes.Protect(Fixtures.Binding(), "123456");
        Assert.True(codes.Verify(issued.Proof, Fixtures.Binding(), "123456", new(4, false, false)));
        foreach (var state in new[] { new EmailCodeState(5, false, false), new(0, true, false), new(0, false, true) })
            Assert.False(codes.Verify(issued.Proof, Fixtures.Binding(), "123456", state));
        Assert.Throws<ArgumentOutOfRangeException>(() => codes.Verify(issued.Proof, Fixtures.Binding(), "123456", new(-1, false, false)));
    }

    [Fact]
    public void Digest_key_and_timestamp_tampering_are_rejected()
    {
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), new ManualTimeProvider(Fixtures.Now));
        var issued = codes.Protect(Fixtures.Binding(), "123456"); var proof = issued.Proof;
        var corrupt = proof.ExportVerifier(); corrupt[0] ^= 1;
        foreach (var tampered in new[] { new EmailCodeProof(proof.KeyId, proof.IssuedAt, proof.ExpiresAt, corrupt),
            new("unit-b", proof.IssuedAt, proof.ExpiresAt, proof.ExportVerifier()),
            new("unknown", proof.IssuedAt, proof.ExpiresAt, proof.ExportVerifier()),
            new(proof.KeyId, proof.IssuedAt, proof.ExpiresAt + TimeSpan.FromMinutes(1), proof.ExportVerifier()),
            new(proof.KeyId, proof.IssuedAt - TimeSpan.FromSeconds(1), proof.ExpiresAt - TimeSpan.FromSeconds(1), proof.ExportVerifier()) })
            Assert.False(codes.Verify(tampered, Fixtures.Binding(), "123456", Fixtures.Open));
    }

    [Fact]
    public void Key_material_and_verifiers_are_defensively_copied_and_key_retirement_is_explicit()
    {
        var keys = Fixtures.Keys(); var clock = new ManualTimeProvider(Fixtures.Now);
        using var a = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, keys, clock);
        var issued = a.Protect(Fixtures.Binding(), "123456");
        keys["unit-a"][0] ^= 1; var exported = issued.Proof.ExportVerifier(); exported[0] ^= 1;
        Assert.True(a.Verify(issued.Proof, Fixtures.Binding(), "123456", Fixtures.Open));
        using var rotated = new EmailCodeProtector(new() { CurrentKeyId = "unit-b" }, Fixtures.Keys(), clock);
        Assert.True(rotated.Verify(issued.Proof, Fixtures.Binding(), "123456", Fixtures.Open));
        using var retired = new EmailCodeProtector(new() { CurrentKeyId = "unit-b" }, new Dictionary<string, byte[]> { ["unit-b"] = Fixtures.Keys()["unit-b"] }, clock);
        Assert.False(retired.Verify(issued.Proof, Fixtures.Binding(), "123456", Fixtures.Open));
        a.Dispose(); Assert.Throws<ObjectDisposedException>(() => a.Verify(issued.Proof, Fixtures.Binding(), "123456", Fixtures.Open));
    }
}
