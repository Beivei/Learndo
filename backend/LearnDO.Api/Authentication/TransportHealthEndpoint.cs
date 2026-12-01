namespace LearnDO.Api.Authentication;

public static class TransportHealthEndpoint
{
    // No account, database, mail configuration or secret is read by this probe.
    public static IEndpointConventionBuilder MapTransportHealth(this IEndpointRouteBuilder routes) =>
        routes.MapGet("/api/health", (HttpResponse response) => {
            response.Headers.CacheControl = "no-store";
            return Results.Ok(new { status = "ok" });
        });
}
