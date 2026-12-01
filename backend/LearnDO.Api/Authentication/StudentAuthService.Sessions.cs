using System.Security.Cryptography;
using LearnDO.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Authentication;

public sealed partial class StudentAuthService
{
    public async Task<LoginResponse> LoginAsync(LoginRequest request, CancellationToken token)
    {
        var email = AuthInput.Email(request.Email);
        loginLimiter.Check(email);
        return await unit.RunAsync(email, async ct =>
        {
            var user = await UserForUpdate(email, ct);
            var match = user is not null && AuthInput.SameIdentity(user.Email, email) && user.PasswordHash is not null;
            var verified = passwords.Verify(match ? user! : dummy.User, match ? user!.PasswordHash : dummy.Hash, request.Password);
            if (user is null || !AuthInput.SameIdentity(user.Email, email) || user.EmailConfirmedAt == null
                || verified == PasswordVerificationResult.Failed)
                throw AuthApiException.InvalidLogin();
            var now = AuthUtc.Now(clock); var window = expiry.Window(AuthUtc.Read(now), AuthUtc.Read(now));
            var credential = SessionTokenProtector.Generate();
            var session = new UserSession { UserId = user.Id, TokenHash = credential.ExportVerifier(),
                CreatedAt = now, LastSeenAt = now, IdleExpiresAt = window.IdleExpiresAt.UtcDateTime,
                AbsoluteExpiresAt = window.AbsoluteExpiresAt.UtcDateTime };
            db.UserSessions.Add(session);
            return new LoginResponse(credential.Token.Reveal(), window.IdleExpiresAt, window.AbsoluteExpiresAt, Profile(user));
        }, token);
    }
    public async Task<AuthenticatedAccount?> AuthenticateAsync(string? rawToken, CancellationToken token)
    {
        if (!SessionTokenProtector.TryGetVerifier(rawToken, out var digest)) return null;
        try
        {
            var owner = await db.UserSessions.AsNoTracking().Where(s => s.TokenHash == digest)
                .Select(s => new { s.UserId, s.User.Email }).SingleOrDefaultAsync(token);
            if (owner is null) return null;
            var email = AuthInput.Email(owner.Email);
            return await unit.RunAsync<AuthenticatedAccount?>(email, async ct =>
            {
                var user = await UserForUpdate(email, ct);
                var session = await SessionForUpdate(digest, ct);
                if (user is null || user.Id != owner.UserId || user.EmailConfirmedAt == null || session is null
                    || session.UserId != user.Id || !ReceiptMatches(rawToken, session.TokenHash)) return null;
                var now = AuthUtc.Now(clock);
                if (!expiry.IsActive(AuthUtc.Read(session.CreatedAt), AuthUtc.Read(session.LastSeenAt), session.RevokedAt != null)
                    || AuthUtc.Read(now) >= AuthUtc.Read(session.IdleExpiresAt)
                    || AuthUtc.Read(now) >= AuthUtc.Read(session.AbsoluteExpiresAt)) return null;
                var window = expiry.Window(AuthUtc.Read(session.CreatedAt), AuthUtc.Read(now));
                var absolute = window.AbsoluteExpiresAt < AuthUtc.Read(session.AbsoluteExpiresAt)
                    ? window.AbsoluteExpiresAt : AuthUtc.Read(session.AbsoluteExpiresAt);
                var idle = window.IdleExpiresAt < absolute ? window.IdleExpiresAt : absolute;
                session.LastSeenAt = now; session.IdleExpiresAt = idle.UtcDateTime;
                // The original absolute deadline never slides when the session is used.
                return new AuthenticatedAccount(Profile(user), session.Id);
            }, token);
        }
        finally { CryptographicOperations.ZeroMemory(digest); }
    }
    public async Task<bool> LogoutAsync(string? rawToken, CancellationToken token)
    {
        if (!SessionTokenProtector.TryGetVerifier(rawToken, out var digest)) return false;
        try
        {
            var owner = await db.UserSessions.AsNoTracking().Where(s => s.TokenHash == digest)
                .Select(s => new { s.UserId, s.User.Email }).SingleOrDefaultAsync(token);
            if (owner is null) return false;
            var email = AuthInput.Email(owner.Email);
            return await unit.RunAsync(email, async ct =>
            {
                var user = await UserForUpdate(email, ct);
                var session = await SessionForUpdate(digest, ct);
                if (user is null || user.Id != owner.UserId || session is null || session.UserId != user.Id
                    || !ReceiptMatches(rawToken, session.TokenHash)) return false;
                if (session.RevokedAt == null) session.RevokedAt = AuthUtc.Now(clock);
                return true;
            }, token);
        }
        finally { CryptographicOperations.ZeroMemory(digest); }
    }
    private async Task<UserSession?> SessionForUpdate(byte[] digest, CancellationToken token) =>
        (await db.UserSessions.FromSqlInterpolated($"SELECT * FROM UserSessions WHERE TokenHash = {digest} FOR UPDATE")
            .ToListAsync(token)).SingleOrDefault();
}

