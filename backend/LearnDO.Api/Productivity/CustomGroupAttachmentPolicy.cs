using System.Buffers.Binary;
using System.IO.Compression;
using System.Xml;
using System.Xml.Linq;
using LearnDO.Api.Authentication;

namespace LearnDO.Api.Productivity;

public sealed record GroupAttachmentInput(string Kind, string? Title, string? Url, string? FileName, byte[]? Content);
public sealed record GroupAttachmentsInput(GroupAttachmentInput[]? Items);
public sealed record GroupAttachmentView(int Id, string Kind, string Title, string? Url, string? FileName, string? MimeType, int ByteCount);
public sealed record GroupAttachmentContent(GroupAttachmentView Attachment, byte[]? Content);

public static class CustomGroupAttachmentPolicy
{
    public const int FileLimit = 5 * 1024 * 1024;
    public const int BatchLimit = 8 * 1024 * 1024;
    public const int TaskLimit = 24 * 1024 * 1024;
    public const int GroupLimit = 128 * 1024 * 1024;
    public const int RequestLimit = 12 * 1024 * 1024;
    public const int MaxFilesPerTask = 20;
    public const int MaxFilesPerGroup = 200;
    public const int MaxBatchSize = 4;

    public static (string Kind, string Title, string? Url, string? FileName, string? MimeType, byte[]? Content) Validate(GroupAttachmentInput? item)
    {
        if (item is null) throw Invalid();
        var title = item.Title?.Trim();
        if (title is not null && (title.Length > 150 || title.Any(char.IsControl))) throw Invalid();

        if (item.Kind == "link")
        {
            if (item.Content is not null || item.FileName is not null || !TryHttps(item.Url, out var url)) throw Invalid();
            return ("link", string.IsNullOrEmpty(title) ? url.IdnHost : title, url.AbsoluteUri, null, null, null);
        }

        if (item.Kind is not ("media" or "file") || item.Url is not null ||
            item.Content is not { Length: > 0 and <= FileLimit } bytes || item.FileName is not { } fileName ||
            fileName.Length is < 1 or > 150 || fileName != fileName.Trim() ||
            fileName.IndexOfAny(['/', '\\', ':', '*', '?', '"', '<', '>', '|']) >= 0 ||
            fileName.Any(c => char.IsControl(c) || char.GetUnicodeCategory(c) == System.Globalization.UnicodeCategory.Format)) throw Invalid();

        var extension = Path.GetExtension(fileName).ToLowerInvariant();
        var mime = (item.Kind, extension) switch
        {
            ("media", ".jpg" or ".jpeg") when IsJpeg(bytes) => "image/jpeg",
            ("media", ".png") when IsPng(bytes) => "image/png",
            ("media", ".mp4") when IsMp4(bytes) => "video/mp4",
            ("file", ".pdf") when IsPdf(bytes) => "application/pdf",
            ("file", ".docx") when IsOffice(bytes, "word/document.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml") =>
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ("file", ".xlsx") when IsOffice(bytes, "xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml") =>
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            _ => throw Invalid(),
        };
        return (item.Kind, string.IsNullOrEmpty(title) ? fileName : title, null, fileName, mime, bytes);
    }

    static bool TryHttps(string? value, out Uri uri)
    {
        uri = null!;
        if (value is null || value.Length > 2048 || value.Any(char.IsControl) || value.Contains('\\') ||
            !Uri.TryCreate(value.Trim(), UriKind.Absolute, out var absolute) ||
            absolute.Scheme != Uri.UriSchemeHttps || absolute.UserInfo.Length != 0 ||
            string.IsNullOrEmpty(absolute.Host) || absolute.AbsoluteUri.Length > 2048) return false;
        uri = absolute;
        return true;
    }

    static bool IsJpeg(ReadOnlySpan<byte> bytes)
    {
        if (!bytes.StartsWith(new byte[] { 255, 216, 255 }) || !bytes.EndsWith(new byte[] { 255, 217 })) return false;
        var at = 2;
        while (at < bytes.Length && bytes[at++] == 255)
        {
            while (at < bytes.Length && bytes[at] == 255) at++;
            if (at >= bytes.Length - 2) return false;
            var marker = bytes[at++];
            if (marker is 0 or 216 or 217 or 218) return false;
            var length = BinaryPrimitives.ReadUInt16BigEndian(bytes[at..]);
            if (length < 2 || length > bytes.Length - at) return false;
            if (marker is 0xc0 or 0xc1 or 0xc2)
            {
                if (length < 8) return false;
                return ImageSizeAllowed(BinaryPrimitives.ReadUInt16BigEndian(bytes[(at + 5)..]),
                    BinaryPrimitives.ReadUInt16BigEndian(bytes[(at + 3)..]));
            }
            at += length;
        }
        return false;
    }

    static bool ImageSizeAllowed(uint width, uint height) =>
        width is > 0 and <= 8192 && height is > 0 and <= 8192 && (long)width * height <= 32_000_000;

    static bool IsPng(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length < 45 || !bytes.StartsWith(new byte[] { 137,80,78,71,13,10,26,10 }) ||
            BinaryPrimitives.ReadUInt32BigEndian(bytes[8..]) != 13 || !bytes[12..16].SequenceEqual("IHDR"u8)) return false;
        var width = BinaryPrimitives.ReadUInt32BigEndian(bytes[16..]);
        var height = BinaryPrimitives.ReadUInt32BigEndian(bytes[20..]);
        return ImageSizeAllowed(width, height)
            && bytes[^12..].SequenceEqual(new byte[] { 0,0,0,0,73,69,78,68,174,66,96,130 });
    }

    static bool IsPdf(ReadOnlySpan<byte> bytes) => bytes.Length >= 16 && bytes.StartsWith("%PDF-"u8)
        && bytes[^Math.Min(bytes.Length, 1024)..].LastIndexOf("%%EOF"u8) >= 0;

    static bool IsMp4(ReadOnlySpan<byte> bytes)
    {
        var at = 0;
        var hasData = false;
        var hasMovie = false;
        while (at <= bytes.Length - 8)
        {
            var size = BinaryPrimitives.ReadUInt32BigEndian(bytes[at..]);
            var kind = bytes.Slice(at + 4, 4);
            if (size < 8 || size > bytes.Length - at) return false;
            if (at == 0 && (!kind.SequenceEqual("ftyp"u8) || size < 16)) return false;
            if (kind.SequenceEqual("mdat"u8)) hasData = size > 8;
            if (kind.SequenceEqual("moov"u8)) hasMovie = size > 8;
            at += (int)size;
        }
        return at == bytes.Length && hasData && hasMovie;
    }

    static bool IsOffice(byte[] bytes, string part, string contentType)
    {
        if (!bytes.AsSpan().StartsWith("PK\x03\x04"u8)) return false;
        try
        {
            using var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
            if (zip.Entries.Count is 0 or > 256 || zip.Entries.Sum(entry => entry.Length) > 24L * 1024 * 1024) return false;
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var entry in zip.Entries)
            {
                var name = entry.FullName;
                if (!names.Add(name) || name.StartsWith('/') || name.Contains('\\') || name.Contains(':') || name.Split('/').Contains("..") ||
                    name.Contains("/embeddings/", StringComparison.OrdinalIgnoreCase) ||
                    name.EndsWith(".bin", StringComparison.OrdinalIgnoreCase)) return false;
            }
            if (zip.GetEntry(part) is null || zip.GetEntry("[Content_Types].xml") is not { Length: > 0 and <= 32_768 } types) return false;
            using var xml = XmlReader.Create(types.Open(), new XmlReaderSettings
            {
                DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = 32_768, CloseInput = true
            });
            XNamespace ns = "http://schemas.openxmlformats.org/package/2006/content-types";
            return XDocument.Load(xml).Root?.Elements(ns + "Override").Any(entry =>
                (string?)entry.Attribute("PartName") == "/" + part && (string?)entry.Attribute("ContentType") == contentType) == true;
        }
        catch (Exception ex) when (ex is InvalidDataException or XmlException or IOException or OverflowException) { return false; }
    }

    internal static AuthApiException Invalid() => new(400, "invalid_group_attachment",
        "Choose a supported file up to 5 MiB or enter a valid HTTPS link.");
}
