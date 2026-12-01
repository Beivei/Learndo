using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;
namespace LearnDO.Api.Data;

public partial class AppDbContext
{
    public DbSet<PersonalSubject> PersonalSubjects => Set<PersonalSubject>();
    public DbSet<ScheduleOperationReceipt> ScheduleOperationReceipts => Set<ScheduleOperationReceipt>();
    static void ConfigurePersonalSchedule(ModelBuilder m)
    {
        m.Entity<PersonalSubject>(e => {
            e.HasAlternateKey(x => new { x.UserId, x.Id });
            e.Property(x => x.Code).HasMaxLength(20).IsRequired();
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.Property(x => x.Professor).HasMaxLength(100);
            e.Property(x => x.Version).IsConcurrencyToken().HasDefaultValue(1);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.ToTable("PersonalSubjects", t => t.HasCheckConstraint("CK_PersonalSubjects_Version", "`Version` >= 1"));
        });
        m.Entity<Class>(e => {
            e.Property(x => x.Version).IsConcurrencyToken().HasDefaultValue(1);
            e.HasOne(x => x.PersonalSubject).WithMany().HasForeignKey(x => new { x.UserId, x.PersonalSubjectId })
                .HasPrincipalKey(x => new { x.UserId, x.Id }).OnDelete(DeleteBehavior.Cascade);
            e.ToTable("Classes", t => t.HasCheckConstraint("CK_Classes_Version", "`Version` >= 1"));
        });
        m.Entity<ScheduleOperationReceipt>(e => {
            e.HasKey(x => new { x.UserId, x.OperationId });
            e.Property(x => x.OperationId).HasMaxLength(36).UseCollation("ascii_bin").HasCharSet("ascii").IsRequired();
            e.Property(x => x.RequestHash).HasMaxLength(64).UseCollation("ascii_bin").HasCharSet("ascii").IsRequired();
            e.Property(x => x.Kind).HasMaxLength(30).IsRequired();
            e.Property(x => x.ResultJson).HasMaxLength(16000);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.CommittedAt);
        });
    }
}
