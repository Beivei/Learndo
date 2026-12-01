using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Models;

[PrimaryKey(nameof(UserId), nameof(Slot))]
public class ProfileImage
{
    public int UserId { get; set; }
    [ForeignKey(nameof(UserId))] public User User { get; set; } = null!;
    [MaxLength(16)] public required string Slot { get; set; }
    [MaxLength(64)] public required string Digest { get; set; }
    [Column(TypeName = "mediumblob")] public required byte[] Png { get; set; }
    public bool Active { get; set; }
}
