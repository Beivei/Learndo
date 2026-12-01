using System.Data;
using System.Security.Cryptography;
using System.Text;
using LearnDO.Api.Data;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;

namespace LearnDO.Api.Authentication;

// A single per-identity MySQL lock also covers first-ever registration, when no
// row exists to lock. Actual state changes still use one InnoDB transaction.
// Names include the database, so isolated tests cannot lock live identities.
public sealed class AuthIdentityTransaction(AppDbContext db, ILogger<AuthIdentityTransaction> logger)
{
    public async Task<T> RunAsync<T>(string email, Func<CancellationToken, Task<T>> action, CancellationToken cancellationToken)
    {
        db.ChangeTracker.Clear();
        await db.Database.OpenConnectionAsync(cancellationToken);
        var connection = (MySqlConnection)db.Database.GetDbConnection();
        var key = "ldauth:" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(connection.Database + "\0" + email)))[..56];
        var held = false;
        try
        {
            using (var command = connection.CreateCommand())
            {
                command.CommandText = "SELECT GET_LOCK(@identity, 5)";
                command.Parameters.AddWithValue("@identity", key);
                held = Convert.ToInt32(await command.ExecuteScalarAsync(cancellationToken)) == 1;
            }
            if (!held) throw AuthApiException.Unavailable();
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);
            try
            {
                var result = await action(cancellationToken);
                if (db.ChangeTracker.HasChanges()) await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return result;
            }
            catch (AuthApiException refusal) when (refusal.CommitState)
            {
                // Wrong attempts/authorized expiry cleanup must survive a refused action.
                await db.SaveChangesAsync(CancellationToken.None);
                await transaction.CommitAsync(CancellationToken.None);
                throw;
            }
        }
        finally
        {
            if (held)
            {
                try
                {
                    using var release = connection.CreateCommand();
                    release.CommandText = "SELECT RELEASE_LOCK(@identity)";
                    release.Parameters.AddWithValue("@identity", key);
                    await release.ExecuteScalarAsync(CancellationToken.None);
                }
                catch
                {
                    // Do not leave a named lock in a reusable pooled connection.
                    MySqlConnection.ClearPool(connection);
                    logger.LogWarning("An authentication identity lock could not be released normally; its connection pool was cleared.");
                }
            }
            await db.Database.CloseConnectionAsync();
        }
    }
}

