package com.learndo.studentdemo;

import java.io.IOException;
import java.net.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import okhttp3.*;
import okhttp3.EventListener;
import okio.BufferedSink;

/** Shared by Android and loopback tests. Keeps normal TLS/hostname verification and RN's cookie jar. */
public final class DiscoveryHttpPolicy {
 private final String host;
 private final DiscoveryRouteCache cache;
 private final Runnable rediscover;
 private final ConnectionPool pool=new ConnectionPool();
 private final Map<Connection,Long> births=Collections.synchronizedMap(new WeakHashMap<>());
 public DiscoveryHttpPolicy(String host,DiscoveryRouteCache cache,Runnable rediscover){this.host=host;this.cache=cache;this.rediscover=rediscover;}
 public void evictIdle(){pool.evictAll();}
 public int idleCount(){return pool.idleConnectionCount();}
 public boolean update(List<InetAddress> peers){return cache.update(peers,this::evictIdle);}
 public void clear(){cache.clear(this::evictIdle);}
 private void failed(long revision){if(cache.invalidateIfCurrent(revision,this::evictIdle))rediscover.run();}
 private static final class OnceBody extends RequestBody {
  private final RequestBody body;
  OnceBody(RequestBody body){this.body=body;}
  @Override public MediaType contentType(){return body.contentType();}
  @Override public long contentLength()throws IOException{return body.contentLength();}
  @Override public boolean isDuplex(){return body.isDuplex();}
  @Override public boolean isOneShot(){return true;}
  @Override public void writeTo(BufferedSink sink)throws IOException{body.writeTo(sink);}
 }
 public OkHttpClient build(OkHttpClient.Builder base,Dns dns){
  // HTTP/1.1 prevents a new request from multiplexing onto an old, still-active HTTP/2 socket.
  // Idle-only eviction then preserves in-flight work while routing new calls to the new address.
  return base.dns(dns).connectionPool(pool).protocols(Collections.singletonList(Protocol.HTTP_1_1))
   .retryOnConnectionFailure(false).followRedirects(false).followSslRedirects(false)
   .connectTimeout(10,TimeUnit.SECONDS).readTimeout(35,TimeUnit.SECONDS).writeTimeout(20,TimeUnit.SECONDS)
   .addInterceptor(chain->{
    Request request=chain.request();String method=request.method();
    if(request.url().host().equals(host)&&!method.equals("GET")&&!method.equals("HEAD")){
     RequestBody body=request.body();if(body==null)body=RequestBody.create(null,new byte[0]);
     // Also prevents HTTP503/421 follow-ups: retryOnConnectionFailure(false) alone is insufficient.
     request=request.newBuilder().method(method,new OnceBody(body)).build();
    }return chain.proceed(request);
   })
   .eventListenerFactory(call->{
    if(!call.request().url().host().equals(host))return EventListener.NONE;
    return new EventListener(){
     long attempt=cache.revision(),acquired=-2;
     @Override public void callStart(Call call){attempt=cache.revision();}
     @Override public void dnsEnd(Call call,String hostname,List<InetAddress> addresses){attempt=cache.revisionFor(addresses);}
     @Override public void connectStart(Call call,InetSocketAddress address,Proxy proxy){if(!cache.contains(address.getAddress()))attempt=-1;}
     @Override public void connectionAcquired(Call call,Connection connection){
      long seed=cache.contains(connection.route().socketAddress().getAddress())?attempt:-1;
      synchronized(births){Long known=births.get(connection);if(known==null){known=seed;births.put(connection,known);}acquired=known;}
     }
     @Override public void connectionReleased(Call call,Connection connection){
      Long born; synchronized(births){born=births.get(connection);}
      // A connection that was active at an address update is retired once released, never cancelled.
      if(born!=null&&born!=cache.revision())evictIdle();
     }
     @Override public void connectFailed(Call call,InetSocketAddress address,Proxy proxy,Protocol protocol,IOException failure){failed(attempt);}
     @Override public void callFailed(Call call,IOException failure){failed(acquired==-2?attempt:acquired);}
    };
   }).build();
 }
}
