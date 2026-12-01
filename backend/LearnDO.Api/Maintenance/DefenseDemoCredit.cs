using System.Data;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using MySqlConnector;

[assembly: InternalsVisibleTo("LearnDO.Api.Tests")]

namespace LearnDO.Api.Maintenance;

public static class DefenseDemoCredit
{
    public const int ReferenceId = 20261130;
    private const int Credit = 5000;

    public sealed record Result(bool Applied, int[] Balances);
    private sealed record Account(int Id, string Zone, int Balance, int DemoRows, int MatchingDemoRows);

    // The repository copy retains the credit logic for isolated tests.
    internal static async Task<Result> ApplyAsync(
        MySqlConnection connection, string[] emails, DateTime now, CancellationToken token)
    {
        if (connection.State != ConnectionState.Open || emails.Length != 2 ||
            emails.Distinct(StringComparer.Ordinal).Count() != 2)
            throw new InvalidOperationException("invalid_defense_scope");

        var locks = new List<string>(emails.Length);
        try
        {
            // Match the existing auth and reward service locks so a demo account
            // cannot purchase, complete work or change identity during the grant.
            foreach (var email in emails.Order(StringComparer.Ordinal))
            {
                var key = "ldauth:" + Convert.ToHexString(SHA256.HashData(
                    Encoding.UTF8.GetBytes(connection.Database + "\0" + email)))[..56];
                using var command = new MySqlCommand("SELECT GET_LOCK(@key, 5)", connection);
                command.Parameters.AddWithValue("@key", key);
                if (Convert.ToInt32(await command.ExecuteScalarAsync(token)) != 1)
                    throw new InvalidOperationException("defense_account_busy");
                locks.Add(key);
            }

            await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, token);
            var accounts = new List<Account>(emails.Length);
            foreach (var email in emails)
                accounts.Add(await ReadAccount(connection, transaction, email, token));

            if (accounts.Select(a => a.Id).Distinct().Count() != 2)
                throw new InvalidOperationException("invalid_defense_scope");

            if (accounts.All(a => a.DemoRows == 1 && a.MatchingDemoRows == 1))
                return new Result(false, accounts.Select(a => a.Balance).ToArray());

            if (accounts.Any(a => a.DemoRows != 0))
                throw new InvalidOperationException("defense_credit_history_unexpected");

            // The reviewed starting balance for each account is zero. Refuse to
            // top up a balance that has changed or to replace a credit after spending.
            if (accounts.Any(a => a.Balance != 0))
                throw new InvalidOperationException("defense_starting_balance_changed");

            foreach (var account in accounts)
            {
                using var insert = new MySqlCommand("""
                    INSERT INTO pointtransactions (UserId, Amount, Reason, ReferenceId, RewardDate, CreatedAt)
                    VALUES (@user, @amount, @reason, @reference, @date, @now)
                    """, connection, transaction);
                insert.Parameters.AddWithValue("@user", account.Id);
                insert.Parameters.AddWithValue("@amount", Credit);
                insert.Parameters.AddWithValue("@reason", (int)PointTransactionReason.DemoCredit);
                insert.Parameters.AddWithValue("@reference", ReferenceId);
                var rewardDate = TimeZoneInfo.ConvertTimeFromUtc(now, RewardPeriods.Zone(account.Zone)).Date;
                insert.Parameters.AddWithValue("@date", rewardDate);
                insert.Parameters.AddWithValue("@now", now);
                if (await insert.ExecuteNonQueryAsync(token) != 1)
                    throw new InvalidOperationException("defense_credit_insert_failed");
            }

            foreach (var email in emails)
            {
                var account = await ReadAccount(connection, transaction, email, token);
                if (account.Balance != Credit || account.DemoRows != 1 || account.MatchingDemoRows != 1)
                    throw new InvalidOperationException("defense_credit_verification_failed");
            }

            await transaction.CommitAsync(token);
            return new Result(true, [Credit, Credit]);
        }
        finally
        {
            // The wrapper disables connection pooling. Release all acquired locks
            // on this connection even if acquisition or the credit fails halfway.
            foreach (var key in locks)
            {
                using var release = new MySqlCommand("SELECT RELEASE_LOCK(@key)", connection);
                release.Parameters.AddWithValue("@key", key);
                try { await release.ExecuteScalarAsync(CancellationToken.None); }
                catch (MySqlException) { await connection.CloseAsync(); break; }
                catch (InvalidOperationException) { await connection.CloseAsync(); break; }
            }
        }
    }

    private static async Task<Account> ReadAccount(
        MySqlConnection connection, MySqlTransaction transaction, string email, CancellationToken token)
    {
        int id;
        string zone;
        using (var find = new MySqlCommand("""
            SELECT Id, TimeZoneId FROM users
            WHERE BINARY Email=@email AND EmailConfirmedAt IS NOT NULL FOR UPDATE
            """, connection, transaction))
        {
            find.Parameters.AddWithValue("@email", email);
            await using var reader = await find.ExecuteReaderAsync(token);
            if (!await reader.ReadAsync(token))
                throw new InvalidOperationException("defense_account_unavailable");
            id = reader.GetInt32(0);
            zone = reader.GetString(1);
            if (await reader.ReadAsync(token))
                throw new InvalidOperationException("defense_account_ambiguous");
        }

        using var ledger = new MySqlCommand("""
            SELECT COALESCE(SUM(Amount),0),
                   COUNT(CASE WHEN Reason=@reason THEN 1 END),
                   COUNT(CASE WHEN Reason=@reason AND ReferenceId=@reference AND Amount=@credit THEN 1 END)
            FROM pointtransactions WHERE UserId=@user
            """, connection, transaction);
        ledger.Parameters.AddWithValue("@user", id);
        ledger.Parameters.AddWithValue("@reason", (int)PointTransactionReason.DemoCredit);
        ledger.Parameters.AddWithValue("@reference", ReferenceId);
        ledger.Parameters.AddWithValue("@credit", Credit);
        await using var totals = await ledger.ExecuteReaderAsync(token);
        await totals.ReadAsync(token);
        return new Account(id, zone, totals.GetInt32(0), totals.GetInt32(1), totals.GetInt32(2));
    }
}

