package com.learndo.studentdemo;
import java.net.*;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.security.cert.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import javax.net.ssl.*;
import okhttp3.*;

/** Uses the actual production cache/interceptor classes with loopback-only TLS fixtures. */
public final class ProductionDiscoveryTests {
 static int assertions;static final String HOST=DiscoveryIdentity.HOST;
 static void check(boolean value,String name){if(!value)throw new AssertionError(name);System.out.println("PASS "+(++assertions)+" "+name);}
 static InetAddress ip(String s)throws Exception{return InetAddress.getByName(s);}
 static List<InetAddress> ips(String s)throws Exception{return List.of(ip(s));}
 static OkHttpClient.Builder trusted(String pem)throws Exception{
  CertificateFactory factory=CertificateFactory.getInstance("X.509");X509Certificate cert;try(InputStream input=Files.newInputStream(Path.of(pem))){cert=(X509Certificate)factory.generateCertificate(input);}
  KeyStore keys=KeyStore.getInstance(KeyStore.getDefaultType());keys.load(null);keys.setCertificateEntry("app-root",cert);
  TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tm.init(keys);X509TrustManager manager=(X509TrustManager)tm.getTrustManagers()[0];SSLContext tls=SSLContext.getInstance("TLS");tls.init(null,new TrustManager[]{manager},null);
  return new OkHttpClient.Builder().sslSocketFactory(tls.getSocketFactory(),manager); // HostnameVerifier remains default; production policy selects HTTP/1.1.
 }
 static String request(OkHttpClient c,int port,String path,String method)throws Exception{
  RequestBody body=method.equals("GET")?null:RequestBody.create(MediaType.get("text/plain"),"synthetic-state");
  try(Response response=c.newCall(new Request.Builder().url("https://"+HOST+":"+port+path).method(method,body).build()).execute()){return response.code()+":"+response.body().string();}
 }
 static String get(OkHttpClient c,int p,String s)throws Exception{return request(c,p,s,"GET");}
 static boolean fails(OkHttpClient c,int p,String path,String method)throws Exception{try{request(c,p,path,method);return false;}catch(IOException expected){return true;}}
 static int count(String json,String key){var m=java.util.regex.Pattern.compile("\""+java.util.regex.Pattern.quote(key)+"\":(\\d+)").matcher(json);return m.find()?Integer.parseInt(m.group(1)):0;}
 public static void main(String[] args)throws Exception{
  int port=Integer.parseInt(args[0]);String root=args[1],oldRoot=args[2];
  Map<String,String> txt=Map.of("app","learndo","v","1","id",DiscoveryIdentity.SERVER_ID);
  check(DiscoveryPolicy.accepts("_learndo._tcp.",DiscoveryIdentity.SERVICE_NAME,7443,txt,DiscoveryIdentity.SERVER_ID),"production service identity accepted");
  check(!DiscoveryPolicy.accepts("_learndo._tcp",DiscoveryIdentity.SERVICE_NAME,7444,txt,DiscoveryIdentity.SERVER_ID),"experimental port rejected");
  check(!DiscoveryPolicy.accepts("_learndo._tcp","LearnDO-a9684fa4",7443,Map.of("app","learndo","v","1","id","a9684fa46c6a40968eaa56afd1bb5943"),DiscoveryIdentity.SERVER_ID),"experimental advertisement rejected");
  check(!DiscoveryPolicy.accepts("_other._tcp",DiscoveryIdentity.SERVICE_NAME,7443,txt,DiscoveryIdentity.SERVER_ID),"other service type rejected");
  check(!DiscoveryPolicy.accepts(null,null,7443,null,DiscoveryIdentity.SERVER_ID),"missing metadata rejected");
  check(!DiscoveryPolicy.accepts("_learndo._tcp",DiscoveryIdentity.SERVICE_NAME,7443,Map.of("app","learndo","v","2","id",DiscoveryIdentity.SERVER_ID),DiscoveryIdentity.SERVER_ID),"unknown protocol version rejected");
  check(!DiscoveryPolicy.privateIpv4(ip("127.0.0.1").getAddress()),"production refuses loopback advertisement");
  check(!DiscoveryPolicy.privateIpv4(ip("8.8.8.8").getAddress()),"production refuses public advertisement");
  check(!DiscoveryPolicy.privateIpv4(ip("169.254.1.1").getAddress()),"production refuses link-local advertisement");
  for(String value:List.of("10.0.0.1","172.16.0.1","172.31.255.254","192.168.0.4"))check(DiscoveryPolicy.privateIpv4(ip(value).getAddress()),"private IPv4 accepted "+value);
  check(!DiscoveryPolicy.privateIpv4(ip("172.32.0.1").getAddress()),"private-range boundary rejected");
  var waitCache=new DiscoveryRouteCache();var later=Executors.newSingleThreadExecutor();
  Future<List<InetAddress>> delayed=later.submit(()->waitCache.await(500));Thread.sleep(30);waitCache.update(ips("127.0.0.1"),()->{});check(delayed.get().equals(ips("127.0.0.1")),"delayed service startup wakes DNS waiter");waitCache.clear(()->{});
  long start=System.nanoTime();try{waitCache.await(45);throw new AssertionError("timeout required");}catch(UnknownHostException e){check(TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-start)<600,"unavailable discovery fails within bounded wait");}
  later.shutdownNow();
  var cache=new DiscoveryRouteCache();var rediscovery=new AtomicInteger();var transport=new DiscoveryHttpPolicy(HOST,cache,rediscovery::incrementAndGet);
  Dns dns=name->name.equals(HOST)?await(cache):Dns.SYSTEM.lookup(name);
  OkHttpClient client=transport.build(trusted(root),dns);
  check(!client.retryOnConnectionFailure()&&!client.followRedirects()&&!client.followSslRedirects(),"automatic transport retries and redirects disabled");
  check(client.protocols().equals(List.of(Protocol.HTTP_1_1)),"production client prevents multiplexing new calls onto old active connections");
  check(client.hostnameVerifier()==new OkHttpClient().hostnameVerifier(),"default hostname verifier preserved");
  transport.update(ips("127.0.0.1"));check(get(client,port,"/get").equals("200:A"),"strict HTTPS first leaf works");
  check(transport.idleCount()>0,"keep-alive connection is pooled");
  long first=cache.revision();check(!transport.update(ips("127.0.0.1"))&&first==cache.revision(),"unchanged advertisement preserves healthy pool");
  check(transport.update(ips("127.0.0.2"))&&transport.idleCount()==0,"address update evicts idle connection without Wi-Fi callback");
  check(get(client,port,"/get").equals("200:B"),"next request reaches new address with renewed leaf under same root");
  check(!cache.invalidateIfCurrent(first,transport::evictIdle)&&cache.contains(ip("127.0.0.2")),"old failure cannot erase new route");
  // An active A operation is not cancelled on update. Its later lost reply must not wipe B.
  transport.update(ips("127.0.0.1"));ExecutorService active=Executors.newSingleThreadExecutor();Future<Boolean> old=active.submit(()->fails(client,port,"/hold-drop","POST"));
  OkHttpClient directA=trusted(root).dns(name->ipsUnchecked("127.0.0.1")).build();
  int observed=0;for(int n=0;n<200;n++){observed=count(get(directA,port,"/counts"),"A/hold-drop");if(observed>0)break;Thread.sleep(10);}check(observed==1,"one mutation is active at old address");
  transport.update(ips("127.0.0.2"));check(!old.isDone(),"address update does not cancel active mutation");check(get(client,port,"/get").equals("200:B"),"new calls use new address while old call finishes");get(directA,port,"/release");check(old.get(10,TimeUnit.SECONDS),"lost old reply surfaces as failure");
  check(cache.contains(ip("127.0.0.2")),"late reused-connection failure keeps new route");check(get(client,port,"/get").equals("200:B"),"connection released after update cannot redirect later calls to A");active.shutdownNow();
  check(fails(client,port,"/drop","POST"),"committed mutation with lost reply returns error");
  check(cache.snapshot().isEmpty()&&rediscovery.get()==1,"current reused connection failure clears cache and schedules discovery");transport.update(ips("127.0.0.2"));
  check(count(get(client,port,"/counts"),"B/drop")==1,"lost-reply mutation was received exactly once");
  check(request(client,port,"/retry503","POST").startsWith("503:"),"503 Retry-After 0 returned without replaying POST");
  check(count(get(client,port,"/counts"),"B/retry503")==1,"503 POST arrived exactly once");
  check(request(client,port,"/retry503","DELETE").startsWith("503:"),"503 Retry-After 0 returned without replaying DELETE");
  check(count(get(client,port,"/counts"),"B/retry503")==2,"DELETE also arrived exactly once");
  try(Response response=client.newCall(new Request.Builder().url("https://"+HOST+":"+port+"/retry503").delete().build()).execute()){check(response.code()==503,"bodyless DELETE is also protected from 503 replay");}
  check(count(get(client,port,"/counts"),"B/retry503")==3,"bodyless DELETE arrived exactly once");
  check(fails(client,port,"/die-get","GET"),"pooled GET socket failure is reported");check(cache.snapshot().isEmpty()&&rediscovery.get()==2,"pooled GET failure also triggers fresh discovery");transport.update(ips("127.0.0.2"));
  check(get(client,port,"/get").equals("200:B"),"explicit next read succeeds after rediscovery");
  transport.update(ips("127.0.0.3"));check(fails(client,port,"/get","GET"),"trusted chain with wrong hostname rejected");
  var badRoot=trusted(oldRoot).dns(name->ipsUnchecked("127.0.0.2")).build();check(fails(badRoot,port,"/get","GET"),"experimental root cannot trust production server");
  var badHost=trusted(root).dns(name->ipsUnchecked("127.0.0.2")).build();try{badHost.newCall(new Request.Builder().url("https://learndo-study-test.local:"+port+"/get").build()).execute().close();throw new AssertionError("test hostname accepted");}catch(SSLPeerUnverifiedException e){check(true,"experimental hostname cannot authenticate production leaf");}
  transport.update(ips("127.0.0.1"));var socket=new ServerSocket(0,1,ip("127.0.0.1"));int closedPort=socket.getLocalPort();socket.close();int prior=rediscovery.get();check(fails(client,closedPort,"/get","GET"),"connection refused returned as error");check(cache.snapshot().isEmpty()&&rediscovery.get()==prior+1,"connect failure invalidates current route once");
  client.connectionPool().evictAll();directA.connectionPool().evictAll();badRoot.connectionPool().evictAll();badHost.connectionPool().evictAll();
  System.out.println("RESULT "+assertions+"/"+assertions+" PASS; loopback transport tests, not physical hotspot reassignment.");
 }
 static List<InetAddress> await(DiscoveryRouteCache cache)throws UnknownHostException{try{return cache.await(500);}catch(InterruptedException e){Thread.currentThread().interrupt();throw new UnknownHostException("Interrupted");}}
 static List<InetAddress> ipsUnchecked(String s)throws UnknownHostException{return List.of(InetAddress.getByName(s));}
}
