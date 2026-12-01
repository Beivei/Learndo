using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace LearnDO.Api.Authentication;

// HIBP range protocol: only the first five SHA-1 hex characters leave the backend.
// SHA-1 is NOT used for password storage; PasswordHasher remains Identity V3 PBKDF2.
// This client has no logging handler, redirects, credential, certificate bypass or API key.
public sealed class PwnedPasswordChecker(HttpClient client, bool ownsClient = false) : ICompromisedPasswordChecker, IDisposable
{
    public async ValueTask<PasswordScreeningStatus> CheckAsync(string candidate, CancellationToken cancellationToken)
    {
        var digest = SHA1.HashData(Encoding.UTF8.GetBytes(candidate));
        try
        {
            var hex = Convert.ToHexString(digest);
            using var request = new HttpRequestMessage(HttpMethod.Get, "https://api.pwnedpasswords.com/range/" + hex[..5]);
            request.Headers.Add("Add-Padding", "true");
            request.Headers.UserAgent.ParseAdd("LearnDO/0.1");
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            if (response.StatusCode != HttpStatusCode.OK) return PasswordScreeningStatus.Unavailable;
            await response.Content.LoadIntoBufferAsync(1_048_576, cancellationToken);
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            var seen = 0; var found = false;
            foreach (var raw in body.Split('\n'))
            {
                var line = raw.TrimEnd('\r');
                if (line.Length == 0) continue;
                var colon = line.IndexOf(':');
                if (colon != 35 || !line[..colon].All(Uri.IsHexDigit)
                    || !ulong.TryParse(line[(colon + 1)..], NumberStyles.None, CultureInfo.InvariantCulture, out var count))
                    return PasswordScreeningStatus.Unavailable;
                seen++;
                if (count > 0 && string.Equals(line[..35], hex[5..], StringComparison.OrdinalIgnoreCase)) found = true;
            }
            return seen == 0 ? PasswordScreeningStatus.Unavailable
                : found ? PasswordScreeningStatus.CommonOrCompromised : PasswordScreeningStatus.NotFound;
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        { throw new OperationCanceledException(cancellationToken); }
        catch { return PasswordScreeningStatus.Unavailable; }
        finally { CryptographicOperations.ZeroMemory(digest); }
    }
    public void Dispose() { if (ownsClient) client.Dispose(); }
}

