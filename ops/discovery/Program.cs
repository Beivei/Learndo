using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text.Json;
internal static class Program {
 static readonly string W=Path.GetFullPath(Path.Combine(AppContext.BaseDirectory,".."));
 [UnmanagedFunctionPointer(CallingConvention.Winapi)] delegate void Complete(uint status,IntPtr context,IntPtr instance);
 [StructLayout(LayoutKind.Sequential)]struct Request{public uint Version,InterfaceIndex;public IntPtr Instance,Callback,Context,Credentials;[MarshalAs(UnmanagedType.Bool)]public bool Unicast;}
 [DllImport("dnsapi.dll",CharSet=CharSet.Unicode)]static extern IntPtr DnsServiceConstructInstance(string service,string host,IntPtr ipv4,IntPtr ipv6,ushort port,ushort priority,ushort weight,uint count,IntPtr keys,IntPtr values);
 [DllImport("dnsapi.dll")]static extern uint DnsServiceRegister(IntPtr request,IntPtr cancel);
 [DllImport("dnsapi.dll")]static extern uint DnsServiceDeRegister(IntPtr request,IntPtr cancel);
 [DllImport("dnsapi.dll")]static extern void DnsServiceFreeInstance(IntPtr instance);
 static readonly List<IntPtr> Memory=[];static Complete? Callback; // Never free async callback memory before process exit.
 static void Log(object item)=>File.AppendAllText(W+"/production-discovery-events.jsonl",JsonSerializer.Serialize(item)+"\n");
 static bool Private(IPAddress ip){var b=ip.GetAddressBytes();return b.Length==4&&(b[0]==10||(b[0]==172&&b[1]>=16&&b[1]<=31)||(b[0]==192&&b[1]==168));}
 static (IPAddress? Ip,int Index) Network(){var nic=NetworkInterface.GetAllNetworkInterfaces().FirstOrDefault(n=>n.Name=="Wi-Fi"&&n.OperationalStatus==OperationalStatus.Up);return(nic?.GetIPProperties().UnicastAddresses.FirstOrDefault(a=>a.Address.AddressFamily==AddressFamily.InterNetwork&&Private(a.Address))?.Address,nic?.GetIPProperties().GetIPv4Properties().Index??0);}
 static JsonElement Identity()=>JsonDocument.Parse(File.ReadAllText(W+"/production-identity.json")).RootElement.Clone();
 static bool IdentityValid(JsonElement i)=>i.GetProperty("Host").GetString()=="learndo-study.local"&&i.GetProperty("Port").GetInt32()==7443&&i.GetProperty("Database").GetString()=="learndo_study"&&i.GetProperty("ServerId").GetString()=="71a4db73e959445496840dc133bbc142";
 static int Worker(string[] args){
  var parent=Process.GetProcessById(int.Parse(args[1]));var ip=IPAddress.Parse(args[2]);if(!Private(ip))return 2;var identity=Identity();
  IntPtr Alloc(int size){var p=Marshal.AllocHGlobal(size);Memory.Add(p);return p;}IntPtr Strings(string[] values){var p=Alloc(values.Length*IntPtr.Size);for(int n=0;n<values.Length;n++){var s=Marshal.StringToHGlobalUni(values[n]);Memory.Add(s);Marshal.WriteIntPtr(p,n*IntPtr.Size,s);}return p;}
  var address=Alloc(4);Marshal.Copy(ip.GetAddressBytes(),0,address,4);var id=identity.GetProperty("ServerId").GetString()!;
  var instance=DnsServiceConstructInstance(identity.GetProperty("ServiceName").GetString()+"._learndo._tcp.local",Dns.GetHostName().ToLowerInvariant()+".local",address,IntPtr.Zero,7443,0,0,3,Strings(["app","v","id"]),Strings(["learndo","1",id]));
  if(instance==IntPtr.Zero)return 3;var done=new ManualResetEventSlim();uint status=uint.MaxValue;
  Callback=(s,_,copy)=>{status=s;if(copy!=IntPtr.Zero)DnsServiceFreeInstance(copy);done.Set();};var request=Alloc(Marshal.SizeOf<Request>());
  Marshal.StructureToPtr(new Request{Version=1,InterfaceIndex=uint.Parse(args[3]),Instance=instance,Callback=Marshal.GetFunctionPointerForDelegate(Callback),Unicast=false},request,false);
  var result=DnsServiceRegister(request,IntPtr.Zero);if((result!=9506&&result!=0)||!done.Wait(TimeSpan.FromSeconds(12))||status!=0)return 4;
  Log(new{Utc=DateTimeOffset.UtcNow,Registered=true,Address=ip.ToString(),Port=7443,Id=id});
  while(!parent.HasExited)Thread.Sleep(1000);
  done.Reset();DnsServiceDeRegister(request,IntPtr.Zero);done.Wait(TimeSpan.FromSeconds(5));GC.KeepAlive(Callback);return 0;
 }
 static int Main(string[] args){try{
  var identity=Identity();if(!IdentityValid(identity))return 2;
  if(args.Length==1&&args[0]=="--self-test"){
   if(!Private(IPAddress.Parse("192.168.1.2"))||Private(IPAddress.Loopback)||Private(IPAddress.Parse("8.8.8.8")))return 2;
   Console.WriteLine("PASS: production identity, port and private-interface policy; no advertisement published.");return 0;
  }
  // Neither parent nor worker may advertise until the separate production activation is approved.
  if(!File.Exists(W+"/production-activation-approval.json"))throw new InvalidOperationException("Separate production activation approval is missing.");
  var approval=JsonDocument.Parse(File.ReadAllText(W+"/production-activation-approval.json")).RootElement;
  if(!approval.GetProperty("ExplicitUserApproval").GetBoolean()||approval.GetProperty("ServerId").GetString()!=identity.GetProperty("ServerId").GetString())return 2;
  if(args.Length==4&&args[0]=="--worker")return Worker(args);
  if(args.Length!=2||args[0]!="--parent")return 2;var owner=Process.GetProcessById(int.Parse(args[1]));
  Process? child=null;string? current=null;int failures=0;DateTime next=DateTime.MinValue;
  try{while(!owner.HasExited){
   var (ip,index)=Network();string? key=ip==null?null:ip+"/"+index;
   if(key!=current||(child!=null&&child.HasExited)){
    if(child!=null){if(!child.HasExited)child.Kill(true);child.Dispose();child=null;}current=key;failures++;next=DateTime.UtcNow.AddSeconds(Math.Min(failures,10));
   }
   if(ip!=null&&child==null&&DateTime.UtcNow>=next){var start=new ProcessStartInfo(Environment.ProcessPath ?? "dotnet"){UseShellExecute=false,CreateNoWindow=true};start.ArgumentList.Add(typeof(Program).Assembly.Location);foreach(var a in new[]{"--worker",Environment.ProcessId.ToString(),ip.ToString(),index.ToString()})start.ArgumentList.Add(a);child=Process.Start(start);next=DateTime.UtcNow.AddSeconds(2);}
   Thread.Sleep(1500);
  }return 0;}finally{if(child!=null){if(!child.HasExited)child.Kill(true);child.Dispose();}}
 }catch{Console.WriteLine("Discovery stopped safely; private values withheld.");return 1;}}
}
