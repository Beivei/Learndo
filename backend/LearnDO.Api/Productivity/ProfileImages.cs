using System.Buffers.Binary;
using System.IO.Compression;
using System.Security.Cryptography;
using LearnDO.Api.Authentication;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Productivity;

public record ProfileImageInput(string? ExpectedDigest, byte[]? Pixels);
public record ProfileImageView(string Digest, byte[] Png, bool Active);

public static class ProfileImages
{
    public static Task<Dictionary<string, ProfileImageView>> Read(AppDbContext db, int owner, CancellationToken ct) =>
        db.Set<ProfileImage>().AsNoTracking().Where(i => i.UserId == owner)
            .ToDictionaryAsync(i => i.Slot, i => new ProfileImageView(i.Digest, i.Png, i.Active), ct);

    public static async Task Save(AppDbContext db, AuthIdentityTransaction unit, AccountProfile owner,
        string slot, ProfileImageInput input, CancellationToken ct)
    {
        var (width, height) = slot switch {
            "profileBall" => (192, 192), "banner" => (480, 160),
            _ => throw InvalidImage()
        };
        var png = input.Pixels is null ? null : EncodePixels(input.Pixels, width, height);
        await unit.RunAsync(owner.Email, async token => {
            var table = db.Set<ProfileImage>();
            var row = await table.SingleOrDefaultAsync(i => i.UserId == owner.Id && i.Slot == slot, token);
            if (row?.Digest != input.ExpectedDigest)
                throw new AuthApiException(409, "image_changed", "Refresh before changing this image.");
            if (png is not null) {
                var digest = Convert.ToHexString(SHA256.HashData(input.Pixels!));
                if (row is null) {
                    row = new ProfileImage { UserId = owner.Id, Slot = slot, Digest = digest, Png = png };
                    table.Add(row);
                } else { row.Digest = digest; row.Png = png; }
            }
            if (row is null) throw InvalidImage();
            row.Active = true;
            return true;
        }, ct);
    }

    static AuthApiException InvalidImage() => new(400, "invalid_profile_image", "Choose a new profile image.");

    // The wire format is a fixed-size RGB raster. No client file headers, metadata, paths or codecs enter storage.
    public static byte[] EncodePixels(byte[] pixels, int width, int height)
    {
        if (pixels.Length != checked(width * height * 3)) throw InvalidImage();
        using var output = new MemoryStream();
        output.Write(new byte[] {137,80,78,71,13,10,26,10});
        var header = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(header, width);
        BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(4), height);
        header[8] = 8; header[9] = 2;
        Chunk(output, "IHDR"u8, header);
        using var compressed = new MemoryStream();
        using (var z = new ZLibStream(compressed, CompressionLevel.Fastest, true)) {
            for (int y = 0; y < height; y++) {
                z.WriteByte(0);
                z.Write(pixels, y * width * 3, width * 3);
            }
        }
        Chunk(output, "IDAT"u8, compressed.ToArray());
        Chunk(output, "IEND"u8, []);
        return output.ToArray();
    }
    static void Chunk(Stream output, ReadOnlySpan<byte> type, ReadOnlySpan<byte> data)
    {
        Span<byte> number = stackalloc byte[4];
        BinaryPrimitives.WriteInt32BigEndian(number, data.Length);
        output.Write(number); output.Write(type); output.Write(data);
        uint crc = uint.MaxValue;
        foreach (var b in type) crc = UpdateCrc(crc, b);
        foreach (var b in data) crc = UpdateCrc(crc, b);
        BinaryPrimitives.WriteUInt32BigEndian(number, ~crc);
        output.Write(number);
    }
    static uint UpdateCrc(uint crc, byte b)
    {
        crc ^= b;
        for (var bit = 0; bit < 8; bit++) crc = (crc >> 1) ^ ((crc & 1) == 0 ? 0U : 0xEDB88320U);
        return crc;
    }
}
