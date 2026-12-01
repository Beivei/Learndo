#if LEARNDO_ISOLATED_PREPARATION
namespace LearnDO.Api.Development;

public static class IsolatedServiceSafety
{
    // Inspect descriptors only, before Build. Never instantiate a factory or a key provider.
    public static void Validate(IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        var orange = environment.EnvironmentName == DiscoveryTestStartup.EnvironmentName;
        if (orange)
        {
            if (configuration["LearnDOTest:Environment"] != DiscoveryTestStartup.EnvironmentName
                || !configuration.GetValue<bool>("LearnDOTest:ActivationApproved")
                || !configuration.GetValue<bool>("StudentAuthentication:Enabled")
                || !configuration.GetValue<bool>("StudentAuthentication:ActivationPoliciesConfirmed")
                || configuration.GetValue<bool>("StudentEmail:Gmail:Enabled")
                || configuration.GetValue<bool>("StudentAuthentication:AllowIsolatedTestHttp")
                || configuration.GetValue<bool>("LearnDOTest:ProductionDiscoveryEnabled"))
                throw new DiscoveryTestStartupException("service_safety_configuration_mismatch");
        }
        else if (environment.EnvironmentName != IsolatedStartup.EnvironmentName
            || !bool.TryParse(configuration["StudentAuthentication:Enabled"], out var enabled) || enabled)
            throw new IsolatedStartupException("service_safety_configuration_mismatch");

        foreach (var descriptor in services)
        {
            var implementation = descriptor.IsKeyedService ? descriptor.KeyedImplementationType : descriptor.ImplementationType;
            var instance = descriptor.IsKeyedService ? descriptor.KeyedImplementationInstance : descriptor.ImplementationInstance;
            if (UsesDataProtection(descriptor.ServiceType)
                || UsesDataProtection(implementation)
                || UsesDataProtection(instance?.GetType()))
                throw new IsolatedStartupException("key_ring_registration_not_permitted");

            // A factory could conceal a key-ring warmup. Only the framework web host is approved.
            if (descriptor.ServiceType == typeof(IHostedService)
                && !(implementation?.FullName == "Microsoft.AspNetCore.Hosting.GenericWebHostService"
                    && implementation.Assembly.GetName().Name == "Microsoft.AspNetCore.Hosting"))
                throw new IsolatedStartupException("unreviewed_hosted_service");
        }
    }

    private static bool UsesDataProtection(Type? type) => type is not null &&
        (type.Namespace?.StartsWith("Microsoft.AspNetCore.DataProtection", StringComparison.Ordinal) == true
            || (type.IsGenericType && type.GetGenericArguments().Any(UsesDataProtection)));
}
#endif
