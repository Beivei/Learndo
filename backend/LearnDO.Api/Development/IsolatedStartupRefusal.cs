#if LEARNDO_ISOLATED_PREPARATION
namespace LearnDO.Api.Development;

public static class IsolatedStartupRefusal
{
    // Configuration refusal, deliberately distinct from a CLR crash. No exception text is printed.
    public const int ExitCode = 78;

    public static int Report(TextWriter error, DiscoveryTestStartupException refusal)
    {
        var reason = refusal.Code == "activation_pending" ? "activation_pending" : "configuration_rejected";
        error.WriteLine($"Orange test startup refused ({reason}). Exit code {ExitCode}.");
        return ExitCode;
    }

    public static int Report(TextWriter error, IsolatedStartupException refusal)
    {
        var reason = refusal.Code == "activation_pending" ? "activation_pending" : "configuration_rejected";
        error.WriteLine($"Isolated startup refused ({reason}). Exit code {ExitCode}.");
        return ExitCode;
    }
}
#endif
