using System.Buffers.Binary;
using System.Diagnostics;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Xunit;

namespace LearnDO.Api.Tests;

public sealed class PasswordTests(ITestOutputHelper output)
{
    [Fact]
    public async Task Actual_framework_v3_hash_has_reviewed_algorithm_salt_and_iteration_metadata()
    {
        var user = new User(); var hashing = Fixtures.Hashing();
        var hash = await hashing.HashNewAsync(user, Fixtures.Password, TestContext.Current.CancellationToken);
        var payload = Convert.FromBase64String(hash.Reveal());
        Assert.Equal(1, payload[0]);
        Assert.Equal(2u, BinaryPrimitives.ReadUInt32BigEndian(payload.AsSpan(1, 4))); // HMAC-SHA512
        Assert.Equal(220_000u, BinaryPrimitives.ReadUInt32BigEndian(payload.AsSpan(5, 4)));
        Assert.Equal(16u, BinaryPrimitives.ReadUInt32BigEndian(payload.AsSpan(9, 4)));
        Assert.Equal(13 + 16 + 32, payload.Length);
        Assert.Equal(PasswordVerificationResult.Success, hashing.Verify(user, hash.Reveal(), Fixtures.Password));
        var native = new PasswordHasher<User>();
        Assert.Equal(PasswordVerificationResult.Success, native.VerifyHashedPassword(user, hash.Reveal(), Fixtures.Password));
    }

    [Fact]
    public async Task Separate_hashes_have_fresh_salts_and_wrong_or_modified_values_fail()
    {
        var user = new User(); var hashing = Fixtures.Hashing();
        var a = await hashing.HashNewAsync(user, Fixtures.Password, TestContext.Current.CancellationToken);
        var b = await hashing.HashNewAsync(user, Fixtures.Password, TestContext.Current.CancellationToken);
        Assert.False(a.Reveal() == b.Reveal());
        Assert.Equal(PasswordVerificationResult.Failed, hashing.Verify(user, a.Reveal(), Fixtures.Password + "x"));
        var corrupt = Convert.FromBase64String(a.Reveal()); corrupt[^1] ^= 1;
        Assert.Equal(PasswordVerificationResult.Failed, hashing.Verify(user, Convert.ToBase64String(corrupt), Fixtures.Password));
    }

    [Theory]
    [InlineData(null)] [InlineData("")] [InlineData("invalid-base64")] [InlineData("AQ==")] [InlineData("AAAA")]
    public void Malformed_or_missing_hashes_are_safe_failures(string? hash)
        => Assert.Equal(PasswordVerificationResult.Failed, Fixtures.Hashing().Verify(new User(), hash, Fixtures.Password));

    [Fact]
    public void Framework_signals_rehash_without_mutating_the_user()
    {
        var user = new User();
        var old = new PasswordHasher<User>(Options.Create(new PasswordHasherOptions
        {
            CompatibilityMode = PasswordHasherCompatibilityMode.IdentityV3, IterationCount = 100_000
        }));
        user.PasswordHash = old.HashPassword(user, Fixtures.Password); var before = user.PasswordHash;
        Assert.Equal(PasswordVerificationResult.SuccessRehashNeeded, Fixtures.Hashing().Verify(user, user.PasswordHash, Fixtures.Password));
        Assert.True(before == user.PasswordHash);
    }

    [Theory]
    [InlineData("A😀Z", 3)] [InlineData("🇵🇭", 2)] [InlineData("e\u0301", 2)]
    [InlineData("👩‍👩‍👧‍👦", 7)] [InlineData("", 0)]
    public void Counts_unicode_code_points_rather_than_utf16_units_or_visible_glyphs(string value, int expected)
        => Assert.Equal(expected, AuthPasswordPolicy.CountCodePoints(value));

    [Fact]
    public void Unpaired_surrogates_are_rejected_instead_of_replaced()
    {
        // Construct at runtime: attribute metadata serializes strings as UTF-8.
        foreach (var value in new[] { new string('\uD800', 1), new string('\uDC00', 1), "good" + new string('\uD800', 1) + "text" })
            Assert.Equal(PasswordFailure.InvalidUnicode, Assert.Throws<PasswordPolicyException>(() => AuthPasswordPolicy.CountCodePoints(value)).Failure);
    }

    [Fact]
    public async Task Fifteen_supplementary_code_points_pass_but_fourteen_fail()
    {
        var policy = Fixtures.Policy();
        var fifteen = string.Concat(Enumerable.Repeat("😀", 15));
        Assert.Equal(fifteen, await policy.PrepareNewAsync(fifteen, TestContext.Current.CancellationToken));
        var exception = await Assert.ThrowsAsync<PasswordPolicyException>(() => policy.PrepareNewAsync(string.Concat(Enumerable.Repeat("😀", 14)), TestContext.Current.CancellationToken).AsTask());
        Assert.Equal(PasswordFailure.TooShort, exception.Failure);
    }

    [Theory]
    [InlineData(15)] [InlineData(64)] [InlineData(128)]
    public async Task Explicit_boundary_lengths_accept_spaces_and_no_composition_requirement(int length)
    {
        var value = new string('a', length - 1) + " ";
        Assert.Equal(value, await Fixtures.Policy().PrepareNewAsync(value, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task Overlength_is_rejected_and_never_truncated()
    {
        var screening = new ScreeningDouble(); var policy = Fixtures.Policy(checker: screening);
        var exception = await Assert.ThrowsAsync<PasswordPolicyException>(() => policy.PrepareNewAsync(new string('a', 129), TestContext.Current.CancellationToken).AsTask());
        Assert.Equal(PasswordFailure.TooLong, exception.Failure); Assert.Null(screening.LastCandidate);
        var hashing = Fixtures.Hashing(policy); var user = new User();
        var password = new string('a', 127) + "b"; var stored = await hashing.HashNewAsync(user, password, TestContext.Current.CancellationToken);
        Assert.Equal(PasswordVerificationResult.Failed, hashing.Verify(user, stored.Reveal(), new string('a', 127) + "c"));
        Assert.Equal(PasswordVerificationResult.Failed, hashing.Verify(user, stored.Reveal(), password + "z"));
    }

    [Fact]
    public async Task Leading_trailing_spaces_and_case_are_not_changed()
    {
        const string password = "  synthetic passphrase stays exact  ";
        var hashing = Fixtures.Hashing(); var user = new User(); var stored = await hashing.HashNewAsync(user, password, TestContext.Current.CancellationToken);
        Assert.Equal(PasswordVerificationResult.Success, hashing.Verify(user, stored.Reveal(), password));
        Assert.Equal(PasswordVerificationResult.Failed, hashing.Verify(user, stored.Reveal(), password.Trim()));
        Assert.Equal(PasswordVerificationResult.Failed, hashing.Verify(user, stored.Reveal(), password.ToUpperInvariant()));
    }

    [Fact]
    public async Task Preserve_exact_and_nfc_are_explicit_distinct_choices()
    {
        var decomposed = string.Concat(Enumerable.Repeat("e\u0301", 15));
        var composed = new string('é', 15); var user = new User();
        var exact = Fixtures.Hashing(Fixtures.Policy(PasswordNormalizationMode.PreserveExact));
        var exactHash = await exact.HashNewAsync(user, decomposed, TestContext.Current.CancellationToken);
        Assert.Equal(PasswordVerificationResult.Failed, exact.Verify(user, exactHash.Reveal(), composed));
        var nfc = Fixtures.Hashing(Fixtures.Policy(PasswordNormalizationMode.UnicodeNfc));
        var nfcHash = await nfc.HashNewAsync(user, decomposed, TestContext.Current.CancellationToken);
        Assert.Equal(PasswordVerificationResult.Success, nfc.Verify(user, nfcHash.Reveal(), composed));
    }

    [Fact]
    public async Task Selected_nfc_policy_checks_length_after_normalization()
    {
        var decomposed = string.Concat(Enumerable.Repeat("e\u0301", 8)); // 16 raw points, 8 after NFC.
        Assert.Equal(decomposed, await Fixtures.Policy().PrepareNewAsync(decomposed, TestContext.Current.CancellationToken));
        var exception = await Assert.ThrowsAsync<PasswordPolicyException>(() => Fixtures.Policy(PasswordNormalizationMode.UnicodeNfc).PrepareNewAsync(decomposed, TestContext.Current.CancellationToken).AsTask());
        Assert.Equal(PasswordFailure.TooShort, exception.Failure);
    }

    [Theory]
    [InlineData(PasswordScreeningStatus.CommonOrCompromised, PasswordFailure.CommonOrCompromised)]
    [InlineData(PasswordScreeningStatus.Unavailable, PasswordFailure.ScreeningUnavailable)]
    public async Task Screening_blocks_rejected_and_unavailable_results(PasswordScreeningStatus status, PasswordFailure failure)
    {
        var policy = Fixtures.Policy(checker: new ScreeningDouble(status));
        var exception = await Assert.ThrowsAsync<PasswordPolicyException>(() => Fixtures.Hashing(policy).HashNewAsync(new User(), Fixtures.Password, TestContext.Current.CancellationToken).AsTask());
        Assert.Equal(failure, exception.Failure);
    }

    [Fact]
    public async Task Screening_receives_the_entire_selected_representation_and_cancellation_is_honored()
    {
        var checker = new ScreeningDouble(); var policy = Fixtures.Policy(checker: checker);
        await policy.PrepareNewAsync(Fixtures.Password, TestContext.Current.CancellationToken); Assert.True(checker.LastCandidate == Fixtures.Password);
        using var cancellation = new CancellationTokenSource(); cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => policy.PrepareNewAsync(Fixtures.Password, cancellation.Token).AsTask());
    }

    [Fact]
    public async Task PBKDF2_220000_performance_sample_is_measurement_not_a_latency_guarantee()
    {
        const int samples = 5; var hashing = Fixtures.Hashing(); var user = new User(); double hashingMs = 0, verificationMs = 0;
        for (var i = 0; i < samples; i++)
        {
            var watch = Stopwatch.StartNew(); var stored = await hashing.HashNewAsync(user, Fixtures.Password, TestContext.Current.CancellationToken); hashingMs += watch.Elapsed.TotalMilliseconds;
            watch.Restart(); Assert.Equal(PasswordVerificationResult.Success, hashing.Verify(user, stored.Reveal(), Fixtures.Password)); verificationMs += watch.Elapsed.TotalMilliseconds;
        }
        output.WriteLine(FormattableString.Invariant($"PERF PBKDF2-HMAC-SHA512 iterations=220000 samples={samples} hash_mean_ms={hashingMs / samples:F3} verify_mean_ms={verificationMs / samples:F3}"));
    }
}
