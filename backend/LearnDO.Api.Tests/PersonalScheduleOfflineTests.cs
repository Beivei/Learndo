using System.Reflection;
using LearnDO.Api.Data;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using LearnDO.Api.Migrations;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Xunit;

namespace LearnDO.Api.Tests;

public sealed class PersonalScheduleOfflineTests
{
    static AppDbContext Context() => new(new DbContextOptionsBuilder<AppDbContext>().UseMySql(
        "Server=127.0.0.1;Database=learndo_model_fixture;User ID=not_a_login;Password=not_a_credential;",new MySqlServerVersion(new Version(8,0,36))).Options);
    [Fact] public void Subject_ownership_is_part_of_the_actual_composite_foreign_key()
    {
        using var db=Context();var model=db.Model;var c=model.FindEntityType(typeof(Class))!;
        var fk=Assert.Single(c.GetForeignKeys(),f=>f.PrincipalEntityType.ClrType==typeof(PersonalSubject));
        Assert.Equal(new[]{"UserId","PersonalSubjectId"},fk.Properties.Select(p=>p.Name));
        Assert.Equal(new[]{"UserId","Id"},fk.PrincipalKey.Properties.Select(p=>p.Name));
        Assert.False(c.FindProperty("PersonalSubjectId")!.IsNullable);
        Assert.True(c.FindProperty("Version")!.IsConcurrencyToken);
        Assert.True(model.FindEntityType(typeof(PersonalSubject))!.FindProperty("Version")!.IsConcurrencyToken);
    }
    [Fact] public void Receipt_key_is_account_scoped_and_result_storage_is_bounded()
    {
        using var db=Context();var r=db.Model.FindEntityType(typeof(ScheduleOperationReceipt))!;
        Assert.Equal(new[]{"UserId","OperationId"},r.FindPrimaryKey()!.Properties.Select(p=>p.Name));
        Assert.Equal(36,r.FindProperty("OperationId")!.GetMaxLength());Assert.Equal(64,r.FindProperty("RequestHash")!.GetMaxLength());Assert.Equal(16000,r.FindProperty("ResultJson")!.GetMaxLength());
        Assert.DoesNotContain(r.GetProperties(),p=>p.Name.Contains("Password")||p.Name.Contains("RequestJson")||p.Name.Contains("Document"));
    }
    static string Hash(ScheduleOperationInput input)=>(string)typeof(StudentScheduleService).GetMethod("RequestHash",BindingFlags.NonPublic|BindingFlags.Static)!.Invoke(null,[input])!;
    static ScheduleOperationInput Input()=>new("1f131d82-0e67-4613-aacc-fa71ec02e857","createSubject",null,null,null,null,new("SYN","Synthetic",null),[new("row-a",1,"08:00","09:00",null)]);
    [Fact] public void Canonical_request_hash_is_stable_for_the_same_frozen_request() => Assert.Equal(Hash(Input()),Hash(Input()));
    [Fact] public void Canonical_request_hash_binds_subject_text() => Assert.NotEqual(Hash(Input()),Hash(Input() with{Subject=new("OTHER","Synthetic",null)}));
    [Fact] public void Canonical_request_hash_binds_kind_targets_and_versions()
    {
        var i=Input();foreach(var different in new[]{i with{Kind="addMeeting"},i with{SubjectId=1},i with{ExpectedSubjectVersion=2},i with{MeetingId=1},i with{ExpectedMeetingVersion=3}})Assert.NotEqual(Hash(i),Hash(different));
    }
    [Fact] public void Canonical_request_hash_binds_time_row_identity_and_conflict_acknowledgement()
    {
        var i=Input();Assert.NotEqual(Hash(i),Hash(i with{Meetings=[new("row-a",1,"10:00","11:00",null)]}));Assert.NotEqual(Hash(i),Hash(i with{Meetings=[new("row-b",1,"08:00","09:00",null)]}));Assert.NotEqual(Hash(i),Hash(i with{AcceptedConflicts="changed"}));
    }
    [Fact] public void Migration_stages_nullable_backfill_before_required_relationship()
    {
        var ops=new AddPersonalScheduleSubjectsAndReceipts().UpOperations.ToList();
        var column=Assert.Single(ops.OfType<AddColumnOperation>(),o=>o.Name=="PersonalSubjectId");Assert.True(column.IsNullable);
        var sql=string.Join("\n",ops.OfType<SqlOperation>().Select(o=>o.Sql));
        Assert.Contains("SELECT `Id`,`UserId`,`CourseCode`,`CourseName`,`ProfessorName`,1 FROM `Classes`",sql);Assert.DoesNotContain("GROUP BY",sql);Assert.DoesNotContain("DELETE",sql);
        var alter=Assert.Single(ops.OfType<AlterColumnOperation>(),o=>o.Name=="PersonalSubjectId");Assert.False(alter.IsNullable);
        Assert.True(ops.IndexOf(alter)>ops.FindLastIndex(o=>o is SqlOperation));Assert.True(ops.FindIndex(o=>o is AddForeignKeyOperation)>ops.IndexOf(alter));
    }
    [Fact] public void Migration_defaults_and_ascii_receipt_identity_match_the_actual_model()
    {
        var ops=new AddPersonalScheduleSubjectsAndReceipts().UpOperations;
        var subjects=Assert.Single(ops.OfType<CreateTableOperation>(),o=>o.Name=="PersonalSubjects");
        Assert.Equal(1,Assert.Single(subjects.Columns,c=>c.Name=="Version").DefaultValue);
        var receipts=Assert.Single(ops.OfType<CreateTableOperation>(),o=>o.Name=="ScheduleOperationReceipts");
        using var db=Context();var model=db.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(ScheduleOperationReceipt))!;
        foreach(var name in new[]{"OperationId","RequestHash"}){
            var column=Assert.Single(receipts.Columns,c=>c.Name==name);
            Assert.Equal("ascii_bin",column.Collation);Assert.Equal("ascii",column["MySql:CharSet"]);
            Assert.Equal("ascii",model.FindProperty(name)!["MySql:CharSet"]);
        }
    }
    [Fact] public void Actual_mysql_provider_generates_forward_sql_offline_without_destructive_data_changes()
    {
        using var db=Context();var sql=db.GetService<IMigrator>().GenerateScript(
            "20261105121217_AddProfileCosmeticsAndStressObjects","20261119143403_UpdateApprovedStressCatalog");
        Assert.Contains("CREATE TABLE `PersonalSubjects`",sql);
        Assert.Contains("CREATE TABLE `ScheduleOperationReceipts`",sql);
        Assert.Contains("CHARACTER SET ascii COLLATE ascii_bin",sql);
        Assert.Contains("SELECT `Id`,`UserId`,`CourseCode`,`CourseName`,`ProfessorName`,1 FROM `Classes`",sql);
        Assert.Contains("stress_marshmallow",sql);Assert.Contains("stress_pop_it",sql);
        Assert.DoesNotContain("DELETE FROM",sql);Assert.DoesNotContain("DROP TABLE",sql);
        Assert.DoesNotContain("UPDATE `Users`",sql);Assert.DoesNotContain("UPDATE `PointTransactions`",sql);
    }
    [Fact] public void Automatic_down_refuses_destruction_of_replay_protection() => Assert.Throws<InvalidOperationException>(()=>new AddPersonalScheduleSubjectsAndReceipts().DownOperations);
}
