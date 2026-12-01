using System.Security.Cryptography;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;
namespace LearnDO.Api.Authentication;
public sealed partial class StudentAuthService
{
    private static AuthApiException InvalidRecovery()=>new(400,"invalid_recovery","This recovery request is unavailable. Restart password recovery.");
    private static AuthApiException ExpiredRecovery()=>new(400,"recovery_expired","This password reset request has expired. Restart password recovery.");
    private RecoveryGrantProtector GrantProtector()
    {
        var key=Convert.FromBase64String(options.CodeKeyBase64);
        try{return new(options.CodeKeyId,key,clock);}finally{CryptographicOperations.ZeroMemory(key);}
    }
    private static RecoveryGrantBinding GrantBinding(PasswordResetToken p,User user)=>
        new(user.Id,p.Id,user.Email,p.RequestTokenHash!,p.Generation!.Value,AuthUtc.Read(p.CreatedAt),AuthUtc.Read(p.ExpiresAt));
    private static void RequireGrant(RecoveryGrantProtector protector,PasswordResetToken p,User user,string ticket,bool justConsumedHere=false)
    {
        // Only FinishRecovery's final check uses the locally consumed state. Entry
        // and pre-write checks ALWAYS validate actual persisted consumption.
        var result=protector.Verify(ticket,GrantBinding(p,user),new(!justConsumedHere&&p.UsedAt!=null,p.InvalidatedAt!=null,p.FailedAttempts));
        if(result!=RecoveryGrantResult.Valid)throw result==RecoveryGrantResult.Expired?ExpiredRecovery():InvalidRecovery();
    }
    public async Task<RecoveryGrantReceipt> VerifyRecoveryAsync(VerifyCodeRequest request,CancellationToken token)
    {
        var email=AuthInput.Email(request.Email);
        var started=System.Diagnostics.Stopwatch.GetTimestamp();
        try { return await unit.RunAsync(email,async ct=>{
            var user=await UserForUpdate(email,ct);
            if(user is null||!AuthInput.SameIdentity(user.Email,email)||user.EmailConfirmedAt is null)throw AuthApiException.InvalidCode();
            var challenge=await RecoveryForUpdate(user.Id,ct);
            VerifyRecoveryCode(challenge,user,request);
            using var protector=GrantProtector();var issued=protector.Issue(GrantBinding(challenge!,user));
            return new RecoveryGrantReceipt(issued.Token.Reveal(),issued.ServerNow,issued.ExpiresAt);
        },token); }
        finally {
            // Same bounded response floor as Forgot: do not expose the obvious
            // unknown-account versus challenge-lookup timing difference.
            var remaining=TimeSpan.FromMilliseconds(350)-System.Diagnostics.Stopwatch.GetElapsedTime(started);
            if(remaining>TimeSpan.Zero)await Task.Delay(remaining,token);
        }
    }
    public async Task<bool> ResetVerifiedAsync(VerifiedResetPasswordRequest request,CancellationToken token)
    {
        var email=AuthInput.Email(request.Email);
        return await unit.RunAsync(email,async ct=>{
            var user=await UserForUpdate(email,ct);
            if(user is null||!AuthInput.SameIdentity(user.Email,email)||user.EmailConfirmedAt is null)throw InvalidRecovery();
            var challenge=await RecoveryForUpdate(user.Id,ct);
            if(!RecoveryMetadataValid(challenge)||!ReceiptMatches(request.RequestToken,challenge!.RequestTokenHash)||request.Generation!=challenge.Generation)throw InvalidRecovery();
            using var protector=GrantProtector();RequireGrant(protector,challenge,user,request.RecoveryToken);
            ValidateResetConfirmation(request.NewPassword,request.ConfirmNewPassword);
            await FinishRecovery(user,challenge,request.NewPassword,
                ()=>RequireGrant(protector,challenge,user,request.RecoveryToken),
                ()=>RequireGrant(protector,challenge,user,request.RecoveryToken,justConsumedHere:true),ct);
            return true;
        },token);
    }
    private void ValidateResetConfirmation(string? password,string? confirmation)
    {
        AuthPasswordPolicy.CountCodePoints(password??string.Empty);AuthPasswordPolicy.CountCodePoints(confirmation??string.Empty);
        var n=options.PasswordPolicy().Normalization==PasswordNormalizationMode.UnicodeNfc;
        if(!string.Equals(n?(password??string.Empty).Normalize(System.Text.NormalizationForm.FormC):password,
            n?(confirmation??string.Empty).Normalize(System.Text.NormalizationForm.FormC):confirmation,StringComparison.Ordinal))
            throw new AuthApiException(400,"password_confirmation","The two passwords do not match.");
    }
    private async Task FinishRecovery(User user,PasswordResetToken challenge,string password,Action revalidate,Action deadline,CancellationToken ct)
    {
        var hash=await passwords.HashNewAsync(user,password,ct);
        revalidate();
        var now=AuthUtc.Now(clock);user.PasswordHash=hash.Reveal();challenge.UsedAt=now;
        await InvalidateOtherRecovery(user.Id,challenge.Id,ct);
        await db.UserSessions.Where(s=>s.UserId==user.Id&&s.RevokedAt==null)
            .ExecuteUpdateAsync(set=>set.SetProperty(s=>s.RevokedAt,(DateTime?)now),ct);
        // Flush tracked password/consumption inside the STILL-UNCOMMITTED transaction.
        // The outer unit sees no pending changes, so the deadline check is immediately
        // before its commit rather than before a potentially slow SaveChanges call.
        await db.SaveChangesAsync(ct);
        deadline(); // Refusal here rolls back ALL changes; never CommitState=true.
    }
}
