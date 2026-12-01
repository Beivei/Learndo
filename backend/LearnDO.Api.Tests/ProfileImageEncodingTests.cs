using System.Buffers.Binary;
using System.IO.Compression;
using LearnDO.Api.Authentication;
using LearnDO.Api.Productivity;
using Xunit;

namespace LearnDO.Api.Tests;

public class ProfileImageEncodingTests
{
    [Theory]
    [InlineData(192, 192)]
    [InlineData(480, 160)]
    public void Output_png_contains_exact_rgb_rows_and_only_required_chunks(int width, int height)
    {
        var input = new byte[width * height * 3];
        new Random(42).NextBytes(input);
        var output = ProfileImages.EncodePixels(input, width, height);
        Assert.Equal("89504E470D0A1A0A", Convert.ToHexString(output[..8]));
        var offset = 8;
        foreach (var expected in new[] { "IHDR", "IDAT", "IEND" }) {
            int length = BinaryPrimitives.ReadInt32BigEndian(output.AsSpan(offset));
            Assert.Equal(expected, System.Text.Encoding.ASCII.GetString(output, offset + 4, 4));
            if (expected == "IHDR") {
                Assert.Equal(width, BinaryPrimitives.ReadInt32BigEndian(output.AsSpan(offset+8)));
                Assert.Equal(height, BinaryPrimitives.ReadInt32BigEndian(output.AsSpan(offset+12)));
            }
            if (expected == "IDAT") {
                using var payload = new MemoryStream(output, offset+8, length);
                using var z = new ZLibStream(payload, CompressionMode.Decompress);
                var row = new byte[width*3];
                for (var y=0; y<height; y++) {
                    Assert.Equal(0, z.ReadByte());
                    z.ReadExactly(row);
                    Assert.Equal(input[(y*row.Length)..((y+1)*row.Length)], row);
                }
                Assert.Equal(-1, z.ReadByte());
            }
            offset += length + 12;
        }
        Assert.Equal(output.Length, offset);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(192*192*3-1)]
    [InlineData(192*192*3+1)]
    public void Refuses_unexpected_pixel_counts(int length) =>
        Assert.Throws<AuthApiException>(() => ProfileImages.EncodePixels(new byte[length], 192, 192));
}
