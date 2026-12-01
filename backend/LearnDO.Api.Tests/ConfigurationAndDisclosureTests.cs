using System.Text.Json;
using LearnDO.Api.Authentication;
using Xunit;

namespace LearnDO.Api.Tests;

public sealed class ConfigurationAndDisclosureTests
{
    [Fact]
    public void Password_normalization_and_maximum_have_no_implicit_runtime_policy()
    {
        Assert.Throws<ArgumentException>(() => new PasswordPolicyOptions().Validate());
        Assert.Throws<ArgumentException>(() => new PasswordPolicyOptions { MaximumCodePoints = 128 }.Validate());
        Assert.Throws<ArgumentException>(() => new PasswordPolicyOptions { MaximumCodePoints = 63, Normalization = PasswordNormalizationMode.PreserveExact }.Validate());
        new PasswordPolicyOptions { MaximumCodePoints = 64, Normalization = PasswordNormalizationMode.UnicodeNfc }.Validate();
        Assert.Throws<ArgumentOutOfRangeException>(() => new PasswordHashingOptions { IterationCount = 219_999 }.Validate());
        new PasswordHashingOptions().Validate();
    }

    [Fact]
    public void Approved_code_limits_keys_and_context_are_validated()
    {
        Assert.Throws<ArgumentException>(() => new EmailCodeOptions().Validate());
        Assert.Throws<ArgumentException>(() => new EmailCodeOptions { CurrentKeyId = "unit-a", Digits = 7 }.Validate());
        Assert.Throws<ArgumentException>(() => new EmailCodeOptions { CurrentKeyId = "unit-a", MaximumFailedAttempts = 6 }.Validate());
        Assert.Throws<ArgumentException>(() => new EmailCodeOptions { CurrentKeyId = "unit-a", Lifetime = TimeSpan.FromMinutes(11) }.Validate());
        Assert.Throws<ArgumentException>(() => new EmailCodeOptions { CurrentKeyId = "unit-a", ResendCooldown = TimeSpan.Zero }.Validate());
        var clock = new ManualTimeProvider(Fixtures.Now);
        Assert.Throws<ArgumentException>(() => new EmailCodeProtector(new() { CurrentKeyId = "missing" }, Fixtures.Keys(), clock));
        Assert.Throws<ArgumentException>(() => new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, new Dictionary<string, byte[]> { ["unit-a"] = new byte[31] }, clock));
        Assert.Throws<ArgumentOutOfRangeException>(() => Fixtures.Binding(generation: 0));
        Assert.Throws<ArgumentOutOfRangeException>(() => Fixtures.Binding((EmailCodePurpose)99));
        Assert.Throws<ArgumentException>(() => Fixtures.Binding(recipient: "\uD800"));
        Assert.Throws<ArgumentException>(() => new EmailCodeProof("unit-a", Fixtures.Now, Fixtures.Now, new byte[31]));
    }

    [Fact]
    public void Session_duration_configuration_is_required_and_ordered()
    {
        Assert.Throws<ArgumentException>(() => new SessionExpiryOptions().Validate());
        Assert.Throws<ArgumentException>(() => new SessionExpiryOptions { IdleTimeout = TimeSpan.Zero, AbsoluteLifetime = TimeSpan.FromHours(1) }.Validate());
        Assert.Throws<ArgumentException>(() => new SessionExpiryOptions { IdleTimeout = TimeSpan.FromHours(2), AbsoluteLifetime = TimeSpan.FromHours(1) }.Validate());
        new SessionExpiryOptions { IdleTimeout = TimeSpan.FromMinutes(5), AbsoluteLifetime = TimeSpan.FromHours(1) }.Validate();
    }

    [Fact]
    public void Ordinary_formatting_and_json_do_not_reveal_secret_values()
    {
        using var codes = new EmailCodeProtector(new() { CurrentKeyId = "unit-a" }, Fixtures.Keys(), new ManualTimeProvider(Fixtures.Now));
        var code = codes.Protect(Fixtures.Binding(), "000012"); var session = SessionTokenProtector.Generate();
        var canary = new SensitiveValue("synthetic-canary-never-log");
        var values = new object[] { code, code.Code, code.Proof, session, session.Token, canary, Fixtures.Binding() };
        var rendered = string.Join("|", values.Select(v => v.ToString())) + JsonSerializer.Serialize(values);
        foreach (var secret in new[] { code.Code.Reveal(), session.Token.Reveal(), canary.Reveal(), Convert.ToBase64String(Fixtures.Keys()["unit-a"]) })
            Assert.False(rendered.Contains(secret, StringComparison.Ordinal));
        Assert.Equal("{}", JsonSerializer.Serialize(canary));
    }

    [Fact]
    public async Task Untrusted_screening_errors_are_not_attached_or_echoed()
    {
        foreach (var failure in new Exception[] { new InvalidOperationException("synthetic-sensitive-checker-input"), new OperationCanceledException("synthetic-sensitive-checker-input") })
        {
            var checker = new ScreeningDouble { Failure = failure };
            var exception = await Assert.ThrowsAsync<PasswordPolicyException>(() => Fixtures.Policy(checker: checker).PrepareNewAsync(Fixtures.Password, TestContext.Current.CancellationToken).AsTask());
            Assert.Equal(PasswordFailure.ScreeningUnavailable, exception.Failure);
            Assert.Null(exception.InnerException);
            Assert.False(exception.ToString().Contains("synthetic-sensitive-checker-input", StringComparison.Ordinal));
            Assert.False(exception.ToString().Contains(Fixtures.Password, StringComparison.Ordinal));
        }
    }

    [Fact]
    public async Task Cooperative_screening_cancellation_preserves_the_token_without_untrusted_exception_metadata()
    {
        using var cancellation = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
        var policy = Fixtures.Policy(checker: new CancellingScreeningDouble(cancellation));
        var exception = await Assert.ThrowsAnyAsync<OperationCanceledException>(() => policy.PrepareNewAsync(Fixtures.Password, cancellation.Token).AsTask());
        Assert.Equal(cancellation.Token, exception.CancellationToken);
        Assert.Null(exception.InnerException);
        Assert.False(exception.ToString().Contains("synthetic-cancellation-input", StringComparison.Ordinal));
        Assert.False(exception.ToString().Contains("synthetic-inner-input", StringComparison.Ordinal));
    }
}
