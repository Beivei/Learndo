using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LearnDO.Api.Migrations
{
    /// <inheritdoc />
    public partial class RetireLegacyClassGroups : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SectionBlockedUsers");

            migrationBuilder.DropTable(
                name: "SectionClassMeetings");

            migrationBuilder.DropTable(
                name: "SectionContentChangeRequests");

            migrationBuilder.DropTable(
                name: "SectionJoinRequestSubjects");

            migrationBuilder.DropTable(
                name: "SectionMemberSemesterStatuses");

            migrationBuilder.DropTable(
                name: "SectionResources");

            migrationBuilder.DropTable(
                name: "SectionStreakRestores");

            migrationBuilder.DropTable(
                name: "SectionTaskCompletions");

            migrationBuilder.DropTable(
                name: "SectionWeekParticipants");

            migrationBuilder.DropTable(
                name: "SectionJoinRequests");

            migrationBuilder.DropTable(
                name: "SectionSubjectEnrollments");

            migrationBuilder.DropTable(
                name: "SectionTasks");

            migrationBuilder.DropTable(
                name: "SectionWeeks");

            migrationBuilder.DropTable(
                name: "SectionMembers");

            migrationBuilder.DropTable(
                name: "SectionSubjects");

            migrationBuilder.DropTable(
                name: "SectionSemesters");

            migrationBuilder.DropTable(
                name: "Sections");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
            => throw new System.InvalidOperationException("Class Groups history requires a separately verified private archive restore.");
    }
}
