using LearnDO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LearnDO.Api.Data;

// AppDbContext is the bridge between our C# code and the MySQL database.
public partial class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    // Each DbSet becomes one table in the database.
    public DbSet<ProfileImage> ProfileImages => Set<ProfileImage>();
    public DbSet<User> Users => Set<User>();
    public DbSet<UserPreferences> UserPreferences => Set<UserPreferences>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<PendingRegistration> PendingRegistrations => Set<PendingRegistration>();
    public DbSet<UserSession> UserSessions => Set<UserSession>();
    public DbSet<Class> Classes => Set<Class>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<FocusSession> FocusSessions => Set<FocusSession>();
    public DbSet<PointTransaction> PointTransactions => Set<PointTransaction>();
    public DbSet<StreakActivity> StreakActivities => Set<StreakActivity>();
    public DbSet<StreakRestoration> StreakRestorations => Set<StreakRestoration>();
    public DbSet<ShopItem> ShopItems => Set<ShopItem>();
    public DbSet<UserInventoryItem> UserInventory => Set<UserInventoryItem>();
    public DbSet<AchievementBadge> AchievementBadges => Set<AchievementBadge>();
    public DbSet<UserBadgeClaim> UserBadgeClaims => Set<UserBadgeClaim>();
    public DbSet<DailyStudyMood> DailyStudyMoods => Set<DailyStudyMood>();
    public DbSet<CustomGroupAttachment> CustomGroupAttachments => Set<CustomGroupAttachment>();
    public DbSet<CustomGroupOperation> CustomGroupOperations => Set<CustomGroupOperation>();
    public DbSet<CustomGroup> CustomGroups => Set<CustomGroup>();
    public DbSet<CustomGroupMember> CustomGroupMembers => Set<CustomGroupMember>();
    public DbSet<CustomGroupTask> CustomGroupTasks => Set<CustomGroupTask>();
    public DbSet<CustomGroupAssignment> CustomGroupAssignments => Set<CustomGroupAssignment>();

    // Here we set column sizes, unique indexes and relationships.
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder); ConfigurePersonalSchedule(modelBuilder);

        // Keep the original LearnDO database collation. DO NOT REMOVE.
        modelBuilder.UseCollation("utf8mb4_unicode_ci");

        modelBuilder.Entity<CustomGroupAttachment>(e => {
            e.Property(x=>x.Kind).IsRequired().HasMaxLength(8);
            e.Property(x=>x.Title).IsRequired().HasMaxLength(150);
            e.Property(x=>x.Url).HasMaxLength(2048);
            e.Property(x=>x.FileName).HasMaxLength(150);
            e.Property(x=>x.MimeType).HasMaxLength(100);
            e.Property(x=>x.Content).HasColumnType("mediumblob");
            e.HasOne(x=>x.Task).WithMany().HasForeignKey(x=>x.CustomGroupTaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x=>x.UploadedBy).WithMany().HasForeignKey(x=>x.UploadedByUserId).OnDelete(DeleteBehavior.SetNull);
        });
        modelBuilder.Entity<CustomGroupOperation>(e => {
            e.HasKey(x => new { x.UserId, x.OperationId });
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<CustomGroup>(e => {
            e.Property(x => x.Description).HasMaxLength(1000);
            e.Property(x=>x.Name).IsRequired().HasMaxLength(100); e.Property(x=>x.JoinCode).IsRequired().HasMaxLength(12); e.HasIndex(x=>x.JoinCode).IsUnique();
            e.HasOne(x=>x.Owner).WithMany().HasForeignKey(x=>x.OwnerUserId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<CustomGroupMember>(e => {
            e.Property(x => x.Status).HasDefaultValue(CustomMembershipStatus.Active);
            e.HasIndex(x=>new{x.CustomGroupId,x.UserId}).IsUnique(); e.HasOne(x=>x.CustomGroup).WithMany().HasForeignKey(x=>x.CustomGroupId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x=>x.User).WithMany().HasForeignKey(x=>x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<CustomGroupTask>(e => {
            e.Property(x=>x.Title).IsRequired().HasMaxLength(150); e.Property(x=>x.Description).HasMaxLength(1000);
            e.HasOne(x=>x.CustomGroup).WithMany().HasForeignKey(x=>x.CustomGroupId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x=>x.CreatedBy).WithMany().HasForeignKey(x=>x.CreatedByUserId).OnDelete(DeleteBehavior.SetNull);
            e.ToTable("CustomGroupTasks",t=>t.HasCheckConstraint("CK_CustomGroupTasks_Version","`Version` >= 1"));
        });
        modelBuilder.Entity<CustomGroupAssignment>(e => {
            e.HasIndex(x=>new{x.CustomGroupTaskId,x.UserId}).IsUnique();
            e.HasOne(x=>x.CustomGroupTask).WithMany().HasForeignKey(x=>x.CustomGroupTaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x=>x.User).WithMany().HasForeignKey(x=>x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<DailyStudyMood>(entity =>
        {
            entity.Property(m => m.StressObjectCode).HasMaxLength(50);
            entity.HasOne(m => m.User).WithMany().HasForeignKey(m => m.UserId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(m => new { m.UserId, m.LocalDate }).IsUnique();
            entity.HasIndex(m => new { m.UserId, m.LastStressBreakCompletedAt });
            entity.ToTable("DailyStudyMoods", t => t.HasCheckConstraint("CK_DailyStudyMoods_Choice",
                "(`Choice` IS NULL AND `CheckedInAt` IS NULL) OR (`Choice` BETWEEN 0 AND 3 AND `CheckedInAt` IS NOT NULL)"));
        });

        // ---------- Users ----------
        modelBuilder.Entity<User>(entity =>
        {
            entity.Property(u => u.Email).IsRequired().HasMaxLength(255);
            entity.Property(u => u.EmailConfirmedAt).HasColumnType("datetime(6)");
            entity.Property(u => u.PasswordHash).HasMaxLength(255);
            entity.Property(u => u.FullName).IsRequired().HasMaxLength(150);
            entity.Property(u => u.TimeZoneId).IsRequired().HasMaxLength(64);

            // No two accounts can use the same email.
            entity.HasIndex(u => u.Email).IsUnique();
        });

        // ---------- UserPreferences ----------
        modelBuilder.Entity<UserPreferences>(entity =>
        {
            // One user has exactly one preferences row.
            // If the user is deleted, their preferences are deleted too.
            entity.HasOne(p => p.User)
                  .WithOne(u => u.Preferences)
                  .HasForeignKey<UserPreferences>(p => p.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            // This unique index is what makes it truly one-to-one.
            entity.HasIndex(p => p.UserId).IsUnique();

            entity.HasOne<ShopItem>().WithMany().HasForeignKey(p => p.EquippedNameDesignId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ShopItem>().WithMany().HasForeignKey(p => p.EquippedNameplateId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ShopItem>().WithMany().HasForeignKey(p => p.EquippedProfileBallId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ShopItem>().WithMany().HasForeignKey(p => p.EquippedBannerId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<ShopItem>().WithMany().HasForeignKey(p => p.EquippedStressObjectId).OnDelete(DeleteBehavior.Restrict);

            // Equipped items. All three columns are nullable: NULL means the free default
            // (Classic Blue, Classic Ding, Learner). The database only checks that the row exists.
            // The service checks item type, ownership, badge claim and streak eligibility.
            // RESTRICT: a catalog row that is still equipped can NOT be deleted.
            // ShopItem and AchievementBadge have no lists back to UserPreferences, so WithMany() is empty.

            // ActiveThemeId -> ShopItems.Id (a Theme).
            entity.HasOne(p => p.ActiveTheme)
                  .WithMany()
                  .HasForeignKey(p => p.ActiveThemeId)
                  .OnDelete(DeleteBehavior.Restrict);

            // EquippedSoundId -> ShopItems.Id (a Sound).
            entity.HasOne(p => p.EquippedSound)
                  .WithMany()
                  .HasForeignKey(p => p.EquippedSoundId)
                  .OnDelete(DeleteBehavior.Restrict);

            // EquippedBadgeId -> AchievementBadges.Id (NEVER ShopItems: badges are earned, not bought).
            entity.HasOne(p => p.EquippedBadge)
                  .WithMany()
                  .HasForeignKey(p => p.EquippedBadgeId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        // ---------- PasswordResetTokens ----------
        modelBuilder.Entity<PasswordResetToken>(entity =>
        {
            entity.Property(t => t.CodeHash).IsRequired().HasMaxLength(255);
            entity.Property(t => t.RequestTokenHash).HasColumnType("binary(32)");
            entity.Property(t => t.CodeKeyId).HasMaxLength(32);
            entity.Property(t => t.InvalidatedAt).HasColumnType("datetime(6)");

            // Preserve legacy rows with no proof metadata; never treat them as new proofs.
            // New metadata is complete and purpose-bound (1 = ownership, 2 = recovery).
            entity.ToTable("PasswordResetTokens", t =>
            {
                t.HasCheckConstraint("CK_PasswordResetTokens_ChallengeMetadata",
                    "(`Purpose` IS NULL AND `RequestTokenHash` IS NULL AND `CodeKeyId` IS NULL AND `Generation` IS NULL) OR " +
                    "(`Purpose` IS NOT NULL AND `Purpose` IN (1, 2) AND `RequestTokenHash` IS NOT NULL AND " +
                    "`CodeKeyId` IS NOT NULL AND CHAR_LENGTH(`CodeKeyId`) >= 1 AND `Generation` IS NOT NULL AND `Generation` >= 1)");
                t.HasCheckConstraint("CK_PasswordResetTokens_FailedAttempts",
                    "`Purpose` IS NULL OR `FailedAttempts` BETWEEN 0 AND 5");
                t.HasCheckConstraint("CK_PasswordResetTokens_CodeWindow",
                    "`Purpose` IS NULL OR (MICROSECOND(`CreatedAt`) = 0 AND `ExpiresAt` = DATE_ADD(`CreatedAt`, INTERVAL 10 MINUTE))");
            });

            // One user, many reset tokens.
            entity.HasOne(t => t.User)
                  .WithMany(u => u.PasswordResetTokens)
                  .HasForeignKey(t => t.UserId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        // ---------- PendingRegistrations ----------
        modelBuilder.Entity<PendingRegistration>(entity =>
        {
            // Email follows exactly the existing Users email collation/uniqueness.
            // This row's Id + receipt hash + generation bind the original attempt.
            entity.Property(p => p.Email).IsRequired().HasMaxLength(255);
            entity.Property(p => p.FullName).IsRequired().HasMaxLength(150);
            entity.Property(p => p.PasswordHash).HasMaxLength(255);
            entity.Property(p => p.RequestTokenHash).IsRequired().HasColumnType("binary(32)");
            entity.Property(p => p.CodeMac).IsRequired().HasColumnType("binary(32)");
            entity.Property(p => p.CodeKeyId).IsRequired().HasMaxLength(32);
            entity.HasIndex(p => p.Email).IsUnique();

            entity.ToTable("PendingRegistrations", t =>
            {
                t.HasCheckConstraint("CK_PendingRegistrations_Generation", "`Generation` >= 1");
                t.HasCheckConstraint("CK_PendingRegistrations_FailedAttempts", "`FailedAttempts` BETWEEN 0 AND 5");
                t.HasCheckConstraint("CK_PendingRegistrations_CodeWindow",
                    "MICROSECOND(`IssuedAt`) = 0 AND `ExpiresAt` = DATE_ADD(`IssuedAt`, INTERVAL 10 MINUTE)");
                t.HasCheckConstraint("CK_PendingRegistrations_PasswordHash",
                    "`PasswordHash` IS NOT NULL OR `ConsumedAt` IS NOT NULL OR `InvalidatedAt` IS NOT NULL");
            });
        });

        // ---------- UserSessions ----------
        modelBuilder.Entity<UserSession>(entity =>
        {
            entity.Property(s => s.TokenHash).IsRequired().HasColumnType("binary(32)");
            entity.HasIndex(s => s.TokenHash).IsUnique();
            entity.HasOne(s => s.User)
                  .WithMany()
                  .HasForeignKey(s => s.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.ToTable("UserSessions", t =>
            {
                t.HasCheckConstraint("CK_UserSessions_TimeWindow",
                    "`CreatedAt` <= `LastSeenAt` AND `LastSeenAt` < `IdleExpiresAt` AND `IdleExpiresAt` <= `AbsoluteExpiresAt`");
                t.HasCheckConstraint("CK_UserSessions_RevokedAt", "`RevokedAt` IS NULL OR `RevokedAt` >= `CreatedAt`");
            });
        });

        // ---------- Classes ----------
        modelBuilder.Entity<Class>(entity =>
        {
            entity.Property(c => c.CourseCode).IsRequired().HasMaxLength(20);
            entity.Property(c => c.CourseName).IsRequired().HasMaxLength(150);
            entity.Property(c => c.ProfessorName).HasMaxLength(100);
            entity.Property(c => c.Room).HasMaxLength(50);

            // One user, many classes.
            // If the user is deleted, their classes are deleted too.
            entity.HasOne(c => c.User)
                  .WithMany(u => u.Classes)
                  .HasForeignKey(c => c.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            // A normal (NOT unique) index. We often ask for "this student's classes on this day".
            // It is not unique on purpose: overlapping classes are allowed (approved decision),
            // and each meeting is its own row.
            entity.HasIndex(c => new { c.UserId, c.DayOfWeek });
        });

        // ---------- Tasks ----------
        modelBuilder.Entity<TaskItem>(entity =>
        {
            // The C# class is TaskItem, but the table is named "Tasks".
            entity.ToTable("Tasks");

            entity.Property(t => t.Title).IsRequired().HasMaxLength(150);
            entity.Property(t => t.Description).HasMaxLength(1000);
            entity.Property(t => t.SubjectCode).HasMaxLength(20);
            entity.Property(t => t.SubjectName).HasMaxLength(150);

            // One user, many tasks.
            // If the user account is deleted, their tasks are deleted too.
            // (A student deleting ONE task is different: that is a soft delete, see DeletedAt.)
            entity.HasOne(t => t.User)
                  .WithMany(u => u.Tasks)
                  .HasForeignKey(t => t.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            // Normal (NOT unique) indexes for the questions we ask most often:
            // "this student's tasks by status" (Pending / Completed tabs)
            entity.HasIndex(t => new { t.UserId, t.Status });
            // "this student's tasks by deadline" (sorting, Dashboard Upcoming Deadlines)
            entity.HasIndex(t => new { t.UserId, t.DueAt });
            // "this student's tasks originally due in a given week" (weekly bonus)
            entity.HasIndex(t => new { t.UserId, t.OriginalDueWeekStart });
        });

        // ---------- FocusSessions ----------
        modelBuilder.Entity<FocusSession>(entity =>
        {
            // One user can have many Focus sessions.
            // Deleting the user also deletes their Focus sessions.
            entity.HasOne(f => f.User)
                  .WithMany(u => u.FocusSessions)
                  .HasForeignKey(f => f.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            // Non-unique indexes for faster searches.
            entity.HasIndex(f => new { f.UserId, f.Status });
            entity.HasIndex(f => new { f.UserId, f.EndedAt });
        });

        // ---------- PointTransactions ----------
        modelBuilder.Entity<PointTransaction>(entity =>
        {
            // One user, many point transactions.
            // If the user account is deleted, their point history is deleted too.
            entity.HasOne(p => p.User)
                  .WithMany(u => u.PointTransactions)
                  .HasForeignKey(p => p.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            // UNIQUE index: the database refuses a second row with the same
            // student + reason + reference. This blocks duplicate rewards
            // (same task, same Focus session, same week) and buying the same item twice.
            // ReferenceId is never empty, so this rule always works.
            entity.HasIndex(p => new { p.UserId, p.Reason, p.ReferenceId }).IsUnique();

            // Normal (NOT unique) index, used to add up a reward day's points for the daily caps.
            entity.HasIndex(p => new { p.UserId, p.Reason, p.RewardDate });
        });

        // ---------- StreakActivities ----------
        modelBuilder.Entity<StreakActivity>(entity =>
        {
            // One user, many productive days.
            // If the user account is deleted, their streak days are deleted too.
            entity.HasOne(s => s.User)
                  .WithMany(u => u.StreakActivities)
                  .HasForeignKey(s => s.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            // UNIQUE index: only one streak credit per student per local date.
            entity.HasIndex(s => new { s.UserId, s.ActivityDate }).IsUnique();
        });

        // ---------- StreakRestorations ----------
        // Missed local dates that a student restored by hand.
        // A restore bridges a gap in the streak. It is NOT a productive day,
        // so it never creates a StreakActivity row and never awards points.
        modelBuilder.Entity<StreakRestoration>(entity =>
        {
            entity.ToTable("StreakRestorations");

            // One user, many restores.
            // If the user account is deleted, their restores are deleted too.
            entity.HasOne(r => r.User)
                  .WithMany(u => u.StreakRestorations)
                  .HasForeignKey(r => r.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            // UNIQUE index: a student can restore each missed date only once.
            entity.HasIndex(r => new { r.UserId, r.RestoredDate }).IsUnique();

            // Normal (NOT unique) index, used to count restores used in a local month.
            entity.HasIndex(r => new { r.UserId, r.RestoreMonth });
        });

        // ---------- ShopItems ----------
        // The catalog of themes and sounds. The SERVER owns names and prices.
        modelBuilder.Entity<ShopItem>(entity =>
        {
            // Table name plus a database rule: a price can never be negative.
            entity.ToTable("ShopItems", t =>
                t.HasCheckConstraint("CK_ShopItems_Price_NonNegative", "`Price` >= 0"));

            entity.Property(s => s.Code).IsRequired().HasMaxLength(50);
            entity.Property(s => s.Name).IsRequired().HasMaxLength(100);
            entity.Property(s => s.Description).HasMaxLength(200);

            // Code is the stable key the mobile app uses to find the right
            // colors or sound file. No two items can share a Code.
            entity.HasIndex(s => s.Code).IsUnique();

            // Normal (NOT unique) index, for listing items by type in display order.
            entity.HasIndex(s => new { s.ItemType, s.SortOrder });
        });

        // ---------- UserInventory ----------
        // Which themes and sounds each student has bought.
        // Free defaults (Classic Blue, Classic Ding) have NO row here.
        modelBuilder.Entity<UserInventoryItem>(entity =>
        {
            entity.ToTable("UserInventory");

            // One user, many bought items.
            // If the user account is deleted, their inventory rows are deleted too.
            entity.HasOne(i => i.User)
                  .WithMany(u => u.UserInventory)
                  .HasForeignKey(i => i.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            // A shop item that students own can NOT be deleted (RESTRICT).
            // ShopItem has no list of inventory rows, so WithMany() is empty.
            entity.HasOne(i => i.ShopItem)
                  .WithMany()
                  .HasForeignKey(i => i.ShopItemId)
                  .OnDelete(DeleteBehavior.Restrict);

            // UNIQUE index: a student can own each item only once.
            entity.HasIndex(i => new { i.UserId, i.ShopItemId }).IsUnique();
        });

        // ---------- AchievementBadges ----------
        // The catalog of badges. Badges are EARNED and claimed for free, never bought.
        // The SERVER owns names and milestones.
        modelBuilder.Entity<AchievementBadge>(entity =>
        {
            // Table name plus a database rule: a milestone can never be negative.
            entity.ToTable("AchievementBadges", t =>
                t.HasCheckConstraint("CK_AchievementBadges_RequiredCount_NonNegative", "`RequiredCount` >= 0"));

            entity.Property(b => b.Code).IsRequired().HasMaxLength(50);
            entity.Property(b => b.Name).IsRequired().HasMaxLength(100);
            entity.Property(b => b.Description).HasMaxLength(200);

            // Code is the stable key the mobile app uses to find the right icon.
            // No two badges can share a Code.
            entity.HasIndex(b => b.Code).IsUnique();

            // Normal (NOT unique) index, for listing badges by category in display order.
            entity.HasIndex(b => new { b.Category, b.SortOrder });
        });

        // ---------- UserBadgeClaims ----------
        // Which badges each student has claimed. A claim is a permanent record.
        // The free default Learner badge has NO row here.
        modelBuilder.Entity<UserBadgeClaim>(entity =>
        {
            entity.ToTable("UserBadgeClaims");

            // One user, many claimed badges.
            // If the user account is deleted, their claims are deleted too.
            entity.HasOne(c => c.User)
                  .WithMany(u => u.UserBadgeClaims)
                  .HasForeignKey(c => c.UserId)
                  .OnDelete(DeleteBehavior.Cascade);

            // A badge that students have claimed can NOT be deleted (RESTRICT).
            // AchievementBadge has no list of claims, so WithMany() is empty.
            entity.HasOne(c => c.AchievementBadge)
                  .WithMany()
                  .HasForeignKey(c => c.AchievementBadgeId)
                  .OnDelete(DeleteBehavior.Restrict);

            // UNIQUE index: a student can claim each badge only once.
            entity.HasIndex(c => new { c.UserId, c.AchievementBadgeId }).IsUnique();
        });

    }
}
