using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
namespace LearnDO.Api.Authentication;
public sealed record RecoveryGrantBinding(int UserId,int ChallengeId,string Email,byte[] ReceiptHash,int Generation,
    DateTimeOffset IssuedAt,DateTimeOffset ExpiresAt,EmailCodePurpose Purpose=EmailCodePurpose.PasswordRecovery)
{ public override string ToString()=>"RecoveryGrantBinding [REDACTED]"; }
public readonly record struct RecoveryGrantState(bool Used,bool Invalidated,int FailedAttempts);
public enum RecoveryGrantResult { Invalid, Expired, Valid }
public sealed record IssuedRecoveryGrant(SensitiveValue Token,DateTimeOffset ServerNow,DateTimeOffset ExpiresAt)
{ public override string ToString()=>"IssuedRecoveryGrant [REDACTED]"; }
// The signature grants reset-only access. The locked, persisted challenge enforces single use.
public sealed class RecoveryGrantProtector : IDisposable
{
    private const string Prefix="ldr1_";
    private readonly string keyId;
    private readonly byte[] key;
    private readonly TimeProvider clock;
    private bool disposed;
    public RecoveryGrantProtector(string keyId,ReadOnlySpan<byte> codeKey,TimeProvider clock)
    {
        if(!EmailCodeOptions.IsValidKeyId(keyId)||codeKey.Length<32)throw new ArgumentException("Invalid recovery key configuration.");
        this.keyId=keyId;this.clock=clock;
        key=HMACSHA256.HashData(codeKey,"LearnDO.PasswordRecoveryGrant.Key.v1"u8);
    }
    public IssuedRecoveryGrant Issue(RecoveryGrantBinding b)
    {
        ObjectDisposedException.ThrowIf(disposed,this);
        var now=DateTimeOffset.FromUnixTimeSeconds(clock.GetUtcNow().ToUnixTimeSeconds());
        if(!BindingValid(b)||now<b.IssuedAt||now>=b.ExpiresAt)throw new ArgumentException("Recovery challenge is unavailable.");
        var remaining=b.ExpiresAt-now;var expires=now+(remaining<TimeSpan.FromMinutes(5)?remaining:TimeSpan.FromMinutes(5));
        var id=Encoding.ASCII.GetBytes(keyId);var body=new byte[49+id.Length];body[0]=(byte)id.Length;id.CopyTo(body,1);
        BinaryPrimitives.WriteInt64BigEndian(body.AsSpan(1+id.Length),now.ToUnixTimeSeconds());
        BinaryPrimitives.WriteInt64BigEndian(body.AsSpan(9+id.Length),expires.ToUnixTimeSeconds());
        RandomNumberGenerator.Fill(body.AsSpan(17+id.Length,32));
        var mac=Mac(body,b);var raw=new byte[body.Length+32];body.CopyTo(raw,0);mac.CopyTo(raw,body.Length);
        try{return new(new SensitiveValue(Prefix+Encode(raw)),now,expires);}
        finally{CryptographicOperations.ZeroMemory(body);CryptographicOperations.ZeroMemory(mac);CryptographicOperations.ZeroMemory(raw);}
    }
    public RecoveryGrantResult Verify(string? token,RecoveryGrantBinding b,RecoveryGrantState state)
    {
        ObjectDisposedException.ThrowIf(disposed,this);
        if(!BindingValid(b)||state.Used||state.Invalidated||state.FailedAttempts is <0 or >=5
            ||token is null||token.Length is <115 or >157||!token.StartsWith(Prefix,StringComparison.Ordinal))return RecoveryGrantResult.Invalid;
        var suffix=token[Prefix.Length..];if(suffix.Any(c=>!char.IsAsciiLetterOrDigit(c)&&c is not '-' and not '_'))return RecoveryGrantResult.Invalid;
        byte[] raw;
        try{raw=Convert.FromBase64String(suffix.Replace('-','+').Replace('_','/')+new string('=',(4-suffix.Length%4)%4));}
        catch(FormatException){return RecoveryGrantResult.Invalid;}
        try{
            if(Encode(raw)!=suffix||raw.Length<82||raw[0] is <1 or >32||raw.Length!=81+raw[0])return RecoveryGrantResult.Invalid;
            int n=raw[0],length=49+n;
            if(!raw.AsSpan(1,n).SequenceEqual(Encoding.ASCII.GetBytes(keyId)))return RecoveryGrantResult.Invalid;
            var expected=Mac(raw.AsSpan(0,length),b);
            try{if(!CryptographicOperations.FixedTimeEquals(expected,raw.AsSpan(length,32)))return RecoveryGrantResult.Invalid;}
            finally{CryptographicOperations.ZeroMemory(expected);}
            DateTimeOffset issued,expires;
            try{issued=DateTimeOffset.FromUnixTimeSeconds(BinaryPrimitives.ReadInt64BigEndian(raw.AsSpan(1+n,8)));
                expires=DateTimeOffset.FromUnixTimeSeconds(BinaryPrimitives.ReadInt64BigEndian(raw.AsSpan(9+n,8)));}
            catch(ArgumentOutOfRangeException){return RecoveryGrantResult.Invalid;}
            var maximum=issued<=DateTimeOffset.MaxValue.AddMinutes(-5)?issued.AddMinutes(5):DateTimeOffset.MaxValue;
            if(issued<b.IssuedAt||issued>=b.ExpiresAt||expires!=(maximum<b.ExpiresAt?maximum:b.ExpiresAt)||clock.GetUtcNow()<issued)return RecoveryGrantResult.Invalid;
            return clock.GetUtcNow()>=expires||clock.GetUtcNow()>=b.ExpiresAt?RecoveryGrantResult.Expired:RecoveryGrantResult.Valid;
        }finally{CryptographicOperations.ZeroMemory(raw);}
    }
    private static bool BindingValid(RecoveryGrantBinding b)=>b.Purpose==EmailCodePurpose.PasswordRecovery&&b.UserId>0&&b.ChallengeId>0
        &&b.Generation>0&&b.ReceiptHash is {Length:32}&&!string.IsNullOrEmpty(b.Email)&&b.Email.Length<=255
        &&b.IssuedAt.UtcTicks%TimeSpan.TicksPerSecond==0&&b.ExpiresAt.UtcTicks%TimeSpan.TicksPerSecond==0
        &&b.ExpiresAt-b.IssuedAt==TimeSpan.FromMinutes(10);
    private byte[] Mac(ReadOnlySpan<byte> body,RecoveryGrantBinding b)
    {
        using var stream=new MemoryStream();
        void Field(ReadOnlySpan<byte> value){Span<byte> n=stackalloc byte[4];BinaryPrimitives.WriteInt32BigEndian(n,value.Length);stream.Write(n);stream.Write(value);}
        void Text(string value){var bytes=Encoding.UTF8.GetBytes(value);try{Field(bytes);}finally{CryptographicOperations.ZeroMemory(bytes);}}
        Text("LearnDO.PasswordRecoveryGrant.v1");Text("password-reset-only");Field(body);
        Span<byte> number=stackalloc byte[8];BinaryPrimitives.WriteInt32BigEndian(number,b.UserId);Field(number[..4]);
        BinaryPrimitives.WriteInt32BigEndian(number,b.ChallengeId);Field(number[..4]);Text(b.Email);Field(b.ReceiptHash);
        BinaryPrimitives.WriteInt32BigEndian(number,b.Generation);Field(number[..4]);
        BinaryPrimitives.WriteInt64BigEndian(number,b.IssuedAt.UtcTicks);Field(number);BinaryPrimitives.WriteInt64BigEndian(number,b.ExpiresAt.UtcTicks);Field(number);
        try{return HMACSHA256.HashData(key,stream.GetBuffer().AsSpan(0,(int)stream.Length));}
        finally{CryptographicOperations.ZeroMemory(stream.GetBuffer().AsSpan(0,(int)stream.Length));}
    }
    private static string Encode(ReadOnlySpan<byte> bytes)=>Convert.ToBase64String(bytes).TrimEnd('=').Replace('+','-').Replace('/','_');
    public void Dispose(){if(!disposed){CryptographicOperations.ZeroMemory(key);disposed=true;}}
}
