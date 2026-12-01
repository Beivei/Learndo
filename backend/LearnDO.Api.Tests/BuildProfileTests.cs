using System.Reflection;
using System.Runtime.CompilerServices;
using LearnDO.Api.Development;
using Xunit;
namespace LearnDO.Api.Tests;
public sealed class BuildProfileTests {
 private static string Root([CallerFilePath] string file="") => Path.GetFullPath(Path.Combine(Path.GetDirectoryName(file)!,"../.."));
 [Fact] public void Default_profile_is_isolated_and_invalid_profiles_are_rejected() {
  var props=File.ReadAllText(Path.Combine(Root(),"Directory.Build.props"));
  Assert.Contains("<LearnDOBuildProfile Condition=\"'$(LearnDOBuildProfile)' == ''\">Isolated</LearnDOBuildProfile>",props);
  Assert.Contains("$(MSBuildProjectName)/$(LearnDOBuildProfile)/",props);
  Assert.Contains("ValidateLearnDOBuildProfile",File.ReadAllText(Path.Combine(Root(),"Directory.Build.targets")));
 }
 [Fact] public void Isolated_binary_selects_only_the_dedicated_secret_id_and_scope() {
  var attributes=typeof(IsolatedStartup).Assembly.GetCustomAttributesData();
  var secret=Assert.Single(attributes,a=>a.AttributeType.FullName=="Microsoft.Extensions.Configuration.UserSecrets.UserSecretsIdAttribute");
  Assert.Equal(IsolatedStartup.SecretsId,secret.ConstructorArguments[0].Value);
  Assert.Contains(typeof(IsolatedStartup).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>(),a=>a.Key=="LearnDO.BuildScope"&&a.Value==IsolatedStartup.EnvironmentName);
 }
 [Fact] public void Six_inert_fixtures_are_present_without_historical_directory_dependencies() {
  foreach(var name in new[]{"production-program.baseline.cs.txt","production-auth-registration.baseline.cs.txt"}) Assert.True(File.Exists(Path.Combine(Root(),"backend/LearnDO.Api.Tests/Fixtures",name)));
  foreach(var name in new[]{"observed-grants-20261114.json","original-controller.baseline.cs.txt","schema/source-ef-schema.json","schema/live-readonly-schema.json"}) Assert.True(File.Exists(Path.Combine(Root(),"tools/GrantComparison.Tests/fixtures",name)));
 }
 [Fact] public void Production_and_isolated_keep_separate_locks_with_only_the_approved_patched_driver() {
  var root=Root();var api=System.Xml.Linq.XDocument.Load(Path.Combine(root,"backend/LearnDO.Api/LearnDO.Api.csproj"));
  foreach(var profile in new[]{"Isolated","Production"}) {
   var group=Assert.Single(api.Root!.Elements("ItemGroup"),g=>g.Attribute("Condition")?.Value=="'$(LearnDOBuildProfile)' == '"+profile+"'"&&g.Elements("PackageReference").Any(p=>p.Attribute("Include")?.Value=="MySqlConnector"));
   Assert.Equal("[2.6.1]",Assert.Single(group.Elements("PackageReference")).Attribute("Version")!.Value);
  }
  using var prod=System.Text.Json.JsonDocument.Parse(File.ReadAllBytes(Path.Combine(root,"backend/LearnDO.Api/packages.Production.lock.json")));
  using var isolated=System.Text.Json.JsonDocument.Parse(File.ReadAllBytes(Path.Combine(root,"backend/LearnDO.Api/packages.Isolated.lock.json")));
  Assert.Equal("2.6.1",prod.RootElement.GetProperty("dependencies").GetProperty("net10.0").GetProperty("MySqlConnector").GetProperty("resolved").GetString());
  Assert.Equal(prod.RootElement.GetRawText(),isolated.RootElement.GetRawText());
  foreach(var name in new[]{"appsettings.DiscoveryTest.json","appsettings.LearnDOIsolated.json"})
   Assert.Contains(api.Descendants("Content"),c=>c.Attribute("Update")?.Value==name&&c.Attribute("CopyToPublishDirectory")?.Value=="Never");
 }
}
