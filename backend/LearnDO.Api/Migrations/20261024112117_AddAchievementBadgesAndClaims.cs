using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddAchievementBadgesAndClaims : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AchievementBadges",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    Code = table.Column<string>(type: "varchar(50)", maxLength: 50, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Name = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false, collation: "utf8mb4_unicode_ci"),
                    Description = table.Column<string>(type: "varchar(200)", maxLength: 200, nullable: true, collation: "utf8mb4_unicode_ci"),
                    Category = table.Column<int>(type: "int", nullable: false),
                    RequiredCount = table.Column<int>(type: "int", nullable: false),
                    IsDefault = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    IsActive = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AchievementBadges", x => x.Id);
                    table.CheckConstraint("CK_AchievementBadges_RequiredCount_NonNegative", "`RequiredCount` >= 0");
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateTable(
                name: "UserBadgeClaims",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    AchievementBadgeId = table.Column<int>(type: "int", nullable: false),
                    ClaimedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserBadgeClaims", x => x.Id);
                    table.ForeignKey(
                        name: "FK_UserBadgeClaims_AchievementBadges_AchievementBadgeId",
                        column: x => x.AchievementBadgeId,
                        principalTable: "AchievementBadges",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_UserBadgeClaims_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("Relational:Collation", "utf8mb4_unicode_ci");

            migrationBuilder.CreateIndex(
                name: "IX_AchievementBadges_Category_SortOrder",
                table: "AchievementBadges",
                columns: new[] { "Category", "SortOrder" });

            migrationBuilder.CreateIndex(
                name: "IX_AchievementBadges_Code",
                table: "AchievementBadges",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_UserBadgeClaims_AchievementBadgeId",
                table: "UserBadgeClaims",
                column: "AchievementBadgeId");

            migrationBuilder.CreateIndex(
                name: "IX_UserBadgeClaims_UserId_AchievementBadgeId",
                table: "UserBadgeClaims",
                columns: new[] { "UserId", "AchievementBadgeId" },
                unique: true);

                            // ---------- Seed: the 21 approved achievement badges ----------
            // Id is left out on purpose: MySQL assigns 1 to 21 automatically.
            // Category: Default = 0, Streak = 1, Task = 2, Focus = 3,
            //           WeeklyBonus = 4, OnTimeTask = 5.
            migrationBuilder.InsertData(
                table: "AchievementBadges",
                columns: new[]
                {
                    "Code", "Name", "Description", "Category",
                    "RequiredCount", "IsDefault", "SortOrder", "IsActive", "CreatedAt"
                },
                values: new object[,]
                {
                    // ----- Default (free, no claim needed) -----
                    { "badge_learner", "Learner",
                      "The starting badge every student has.",
                      0, 0, true, 1, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },

                    // ----- Streak (needs a CURRENT streak) -----
                    { "badge_consistent_learner", "Consistent Learner",
                      "Reach a 7-day streak.",
                      1, 7, false, 1, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_study_champion", "Study Champion",
                      "Reach a 30-day streak.",
                      1, 30, false, 2, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_streak_master", "Streak Master",
                      "Reach a 100-day streak.",
                      1, 100, false, 3, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_legendary_learner", "Legendary Learner",
                      "Reach a 200-day streak.",
                      1, 200, false, 4, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },

                    // ----- Task (first completions) -----
                    { "badge_task_beginner", "Task Beginner",
                      "Complete 10 tasks.",
                      2, 10, false, 1, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_task_master", "Task Master",
                      "Complete 50 tasks.",
                      2, 50, false, 2, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_task_expert", "Task Expert",
                      "Complete 100 tasks.",
                      2, 100, false, 3, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_task_legend", "Task Legend",
                      "Complete 250 tasks.",
                      2, 250, false, 4, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },

                    // ----- Focus (valid completed 25-minute sessions) -----
                    { "badge_focus_beginner", "Focus Beginner",
                      "Complete 10 Focus sessions.",
                      3, 10, false, 1, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_focus_expert", "Focus Expert",
                      "Complete 25 Focus sessions.",
                      3, 25, false, 2, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_focus_master", "Focus Master",
                      "Complete 50 Focus sessions.",
                      3, 50, false, 3, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_focus_legend", "Focus Legend",
                      "Complete 100 Focus sessions.",
                      3, 100, false, 4, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },

                    // ----- Weekly bonus (successful weeks) -----
                    { "badge_weekly_starter", "Weekly Starter",
                      "Earn 1 weekly bonus.",
                      4, 1, false, 1, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_weekly_achiever", "Weekly Achiever",
                      "Earn 5 weekly bonuses.",
                      4, 5, false, 2, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_weekly_master", "Weekly Master",
                      "Earn 10 weekly bonuses.",
                      4, 10, false, 3, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_weekly_champion", "Weekly Champion",
                      "Earn 20 weekly bonuses.",
                      4, 20, false, 4, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },

                    // ----- On-time task (first completions on or before the deadline) -----
                    { "badge_time_keeper", "Time Keeper",
                      "Finish 10 tasks on time.",
                      5, 10, false, 1, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_deadline_hero", "Deadline Hero",
                      "Finish 20 tasks on time.",
                      5, 20, false, 2, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_deadline_master", "Deadline Master",
                      "Finish 50 tasks on time.",
                      5, 50, false, 3, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) },
                    { "badge_deadline_legend", "Deadline Legend",
                      "Finish 100 tasks on time.",
                      5, 100, false, 4, true, new DateTime(2026, 10, 24, 0, 0, 0, DateTimeKind.Utc) }
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "UserBadgeClaims");

            migrationBuilder.DropTable(
                name: "AchievementBadges");
        }
    }
}
