using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using LearnDO.Api.Authentication;
using LearnDO.Api.Models;
using LearnDO.Api.Productivity;
using Microsoft.EntityFrameworkCore;
using Xunit;
namespace LearnDO.Api.Tests.Stage3;

public sealed class StudentCosmeticTests
{
    static CancellationToken CT=>TestContext.Current.CancellationToken;
    static async Task<LoginResponse> Account(AuthTestHost h){var e=h.NewEmail();await h.Register(e);return await h.Login(e);}
    static async Task<HttpResponseMessage> Send(AuthTestHost h,string token,string path,object? input=null,string method="POST",bool expanded=true){
        using var q=new HttpRequestMessage(new HttpMethod(method),path);q.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);
        if(expanded){q.Headers.Add("X-LearnDO-Expanded-Shop","1");q.Headers.Add("X-LearnDO-Stress-Catalog","2");}if(input is not null)q.Content=JsonContent.Create(input);return await h.Client.SendAsync(q,CT);
    }
    static async Task<T> Ok<T>(AuthTestHost h,string token,string path,object? input=null,string method="POST"){
        using var r=await Send(h,token,path,input,method);Assert.Equal(HttpStatusCode.OK,r.StatusCode);return(await r.Content.ReadFromJsonAsync<T>(CT))!;
    }
    static Task<StudentShopWorkspace> Shop(AuthTestHost h,string t)=>Ok<StudentShopWorkspace>(h,t,"/api/shop",method:"GET");
    static Task<StudentShopWorkspace> Buy(AuthTestHost h,string t,int id,int price)=>Ok<StudentShopWorkspace>(h,t,$"/api/shop/items/{id}/purchase-reviewed",new{expectedPrice=price});
    static Task<StudentShopWorkspace> Equip(AuthTestHost h,string t,string kind,int? id)=>Ok<StudentShopWorkspace>(h,t,"/api/shop/equip",new{kind,itemId=id});
    static async Task Funds(AuthTestHost h,int user,int points){await using var d=h.Database();d.PointTransactions.Add(new(){UserId=user,Amount=points,Reason=PointTransactionReason.FocusCompleted,ReferenceId=994301,RewardDate=new(2026,11,4),CreatedAt=h.Clock.GetUtcNow().UtcDateTime});await d.SaveChangesAsync(CT);}

    [Fact] public async Task Expanded_catalog_has_exact_approved_prices_and_legacy_clients_keep_the_ten_original_items(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);var s=await Shop(h,a.Token);Assert.Equal(26,s.Items.Length);Assert.Equal(0,s.Balance);
        foreach(var item in CosmeticCatalog.Items){var v=s.Items.Single(x=>x.Code==item.Code);Assert.Equal(item.Price,v.Price);Assert.Equal(item.Price==0,v.Owned);Assert.Equal(CosmeticCatalog.Kind(item.Type),v.Kind);}
        using var legacy=await Send(h,a.Token,"/api/shop",method:"GET",expanded:false);var old=(await legacy.Content.ReadFromJsonAsync<StudentShopWorkspace>(CT))!;Assert.Equal(10,old.Items.Length);Assert.All(old.Items,i=>Assert.True(i.Kind is "theme" or "sound"));
        await using var db=h.Database();Assert.False(await db.UserInventory.AnyAsync(i=>i.UserId==a.User.Id,CT));Assert.False(await db.PointTransactions.AnyAsync(i=>i.UserId==a.User.Id,CT));
    }
    [Fact] public async Task Independent_mixed_collection_equipment_preserves_identity_and_other_slots_and_defaults_are_free(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);await Funds(h,a.User.Id,2000);
        foreach(var item in new[]{CosmeticCatalog.Items[0],CosmeticCatalog.Items[5],CosmeticCatalog.Items[10],CosmeticCatalog.Items[3]}){await Buy(h,a.Token,item.Id,item.Price);await Equip(h,a.Token,CosmeticCatalog.Kind(item.Type),item.Id);}
        var s=await Shop(h,a.Token);Assert.Equal(500,s.Balance);Assert.Equal(new StudentAppearance("name_starlight","nameplate_notebook","ball_pixel_pulse","banner_night_sky"),s.Appearance);
        var reset=await Equip(h,a.Token,"nameplate",null);Assert.Null(reset.Appearance!.Nameplate);Assert.Equal("name_starlight",reset.Appearance.NameDesign);Assert.Equal(500,reset.Balance);
        await using var db=h.Database();Assert.Equal(a.User.FullName,(await db.Users.SingleAsync(u=>u.Id==a.User.Id,CT)).FullName);Assert.Equal(4,await db.UserInventory.CountAsync(i=>i.UserId==a.User.Id,CT));
    }
    [Fact] public async Task New_items_enforce_ownership_type_affordability_and_reviewed_price(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);await Funds(h,a.User.Id,200);var item=CosmeticCatalog.Items[0];
        using(var r=await Send(h,a.Token,"/api/shop/equip",new{kind="nameDesign",itemId=item.Id}))Assert.Equal(HttpStatusCode.Forbidden,r.StatusCode);
        using(var r=await Send(h,a.Token,"/api/shop/equip",new{kind="banner",itemId=item.Id}))Assert.Equal(HttpStatusCode.NotFound,r.StatusCode);
        using(var r=await Send(h,a.Token,$"/api/shop/items/{item.Id}/purchase-reviewed",new{expectedPrice=0,price=0,balance=9000}))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
        using(var r=await Send(h,a.Token,"/api/shop/items/1004/purchase-reviewed",new{expectedPrice=650}))Assert.Equal(HttpStatusCode.Conflict,r.StatusCode);
        var s=await Shop(h,a.Token);Assert.Equal(200,s.Balance);Assert.All(s.Items.Where(i=>!i.IsDefault),i=>Assert.False(i.Owned));
    }
    [Fact] public async Task Concurrent_new_purchases_are_idempotent_and_cannot_double_spend(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);await Funds(h,a.User.Id,450);
        var all=await Task.WhenAll(Buy(h,a.Token,1003,450),Buy(h,a.Token,1003,450),Buy(h,a.Token,1003,450));Assert.All(all,s=>Assert.Equal(0,s.Balance));
        await using var db=h.Database();Assert.Single(await db.UserInventory.Where(i=>i.UserId==a.User.Id).ToArrayAsync(CT));Assert.Single(await db.PointTransactions.Where(p=>p.UserId==a.User.Id&&p.Reason==PointTransactionReason.ShopPurchase).ToArrayAsync(CT));
    }
    [Fact] public async Task Appearance_is_visible_to_authorized_members_in_custom_groups_without_private_profile_data(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);var b=await Account(h);var stranger=await Account(h);await Funds(h,a.User.Id,1000);await Buy(h,a.Token,1003,450);await Equip(h,a.Token,"profileBall",1003);
        var custom=await Ok<CustomGroupView>(h,a.Token,"/api/custom-groups",new{name="Appearance fixture"});await Ok<CustomGroupView>(h,b.Token,"/api/custom-groups/join",new{code=custom.JoinCode});
        var memberView=await Ok<CustomGroupView>(h,b.Token,$"/api/custom-groups/{custom.Id}",method:"GET");Assert.Equal("ball_lunar_orbit",memberView.Members.Single(m=>m.UserId==a.User.Id).Appearance!.ProfileBall);Assert.Null(memberView.Members.Single(m=>m.UserId==b.User.Id).Appearance!.ProfileBall);
        using(var denied=await Send(h,stranger.Token,$"/api/custom-groups/{custom.Id}",method:"GET"))Assert.Equal(HttpStatusCode.NotFound,denied.StatusCode);
    }
    [Fact] public async Task Stress_object_is_frozen_per_round_and_surprise_uses_only_owned_or_free_objects(){
        await using var h=await AuthTestHost.Start();var a=await Account(h);await Funds(h,a.User.Id,250);await Buy(h,a.Token,1014,200);await Equip(h,a.Token,"stressObject",1014);
        await Ok<StudentMoodWorkspace>(h,a.Token,"/api/study-mood/check-in",new{choice="stressed"});var round=await Ok<StudentMoodWorkspace>(h,a.Token,"/api/study-mood/stress-start-reviewed",new{surprise=false});Assert.Equal("stress_pancake",round.StressObjectCode);
        await Equip(h,a.Token,"stressObject",null);await h.Restart();var restored=await Ok<StudentMoodWorkspace>(h,a.Token,"/api/study-mood",method:"GET");Assert.Equal(round.StressBreakStartedAt,restored.StressBreakStartedAt);Assert.Equal("stress_pancake",restored.StressObjectCode);
        var repeat=await Ok<StudentMoodWorkspace>(h,a.Token,"/api/study-mood/stress-start-reviewed",new{surprise=true});Assert.Equal("stress_pancake",repeat.StressObjectCode);Assert.Equal(round.StressBreakStartedAt,repeat.StressBreakStartedAt);
        for(var n=0;n<10;n++){await Ok<StudentMoodWorkspace>(h,a.Token,"/api/study-mood/stress-cancel");var selected=await Ok<StudentMoodWorkspace>(h,a.Token,"/api/study-mood/stress-start-reviewed",new{surprise=true,objectCode="stress_cute_cat"});Assert.Contains(selected.StressObjectCode,new[]{"stress_slime","stress_pancake"});}
        h.Clock.Advance(TimeSpan.FromSeconds(15));var done=await Ok<StudentMoodWorkspace>(h,a.Token,"/api/study-mood/stress-complete");Assert.Equal(1800,done.CooldownSeconds);Assert.Equal(50,(await Shop(h,a.Token)).Balance);
        await using var db=h.Database();Assert.False(await db.StreakActivities.AnyAsync(s=>s.UserId==a.User.Id,CT));Assert.Equal(2,await db.PointTransactions.CountAsync(p=>p.UserId==a.User.Id,CT));
    }
}
