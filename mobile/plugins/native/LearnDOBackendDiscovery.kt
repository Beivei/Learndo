package com.learndo.studentdemo

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import java.net.Inet4Address
import java.net.InetAddress
import java.net.UnknownHostException
import java.util.concurrent.Executors
import okhttp3.Dns

/** App-only DNS. Android's default trust manager and hostname verifier are unchanged. */
class LearnDOBackendDiscovery private constructor(app: Application) : Dns {
 private val manager=app.getSystemService(Context.NSD_SERVICE) as NsdManager
 private val connectivity=app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
 private val main=Handler(Looper.getMainLooper())
 private val executor=Executors.newSingleThreadExecutor()
 private val cache=DiscoveryRouteCache()
 private val transport=DiscoveryHttpPolicy(HOST,cache,Runnable { main.post { schedule() } })
 private val wifi=mutableSetOf<Network>()
 private var generation=0
 private var discovery:NsdManager.DiscoveryListener?=null
 private val subscriptions=mutableMapOf<String,Any>()
 private val restart=Runnable{startDiscovery()}

 companion object {
  const val HOST=DiscoveryIdentity.HOST
  const val SERVER_ID=DiscoveryIdentity.SERVER_ID
  @Volatile private var installed=false
  @JvmStatic fun install(app: Application) {
   if(installed)return
   installed=true
   val resolver=LearnDOBackendDiscovery(app)
   OkHttpClientProvider.setOkHttpClientFactory(OkHttpClientFactory {
    resolver.transport.build(OkHttpClientProvider.createClientBuilder(),resolver)
   })
   resolver.startNetworkMonitoring()
  }
 }
 override fun lookup(hostname:String):List<InetAddress> {
  if(hostname!=HOST)return Dns.SYSTEM.lookup(hostname)
  try{return cache.await(8000)}catch(error:InterruptedException){Thread.currentThread().interrupt();throw UnknownHostException("LearnDO discovery interrupted.")}
 }
 private fun schedule(delay:Long=350){main.removeCallbacks(restart);main.postDelayed(restart,delay)}
 private fun startNetworkMonitoring(){
  connectivity.registerNetworkCallback(NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build(),object:ConnectivityManager.NetworkCallback(){
   override fun onAvailable(network:Network){main.post{wifi.add(network);transport.clear();schedule()}}
   override fun onLost(network:Network){main.post{wifi.remove(network);transport.clear();schedule()}}
  })
 }
 private fun startDiscovery(){
  generation++;val epoch=generation;transport.clear()
  discovery?.let{try{manager.stopServiceDiscovery(it)}catch(_:Exception){}};discovery=null
  if(Build.VERSION.SDK_INT>=34)subscriptions.values.forEach{try{manager.unregisterServiceInfoCallback(it as NsdManager.ServiceInfoCallback)}catch(_:Exception){}}
  subscriptions.clear()
  if(wifi.isEmpty())return
  val listener=object:NsdManager.DiscoveryListener{
   override fun onDiscoveryStarted(type:String){}
   override fun onDiscoveryStopped(type:String){}
   override fun onStopDiscoveryFailed(type:String,code:Int){}
   override fun onStartDiscoveryFailed(type:String,code:Int){main.post{if(epoch==generation)schedule(2000)}}
   override fun onServiceLost(info:NsdServiceInfo){main.post{if(epoch==generation&&info.serviceName==DiscoveryIdentity.SERVICE_NAME){transport.clear();schedule()}}}
   override fun onServiceFound(info:NsdServiceInfo){main.post{
    if(epoch!=generation||info.serviceName!=DiscoveryIdentity.SERVICE_NAME)return@post
    val key=info.serviceName+if(Build.VERSION.SDK_INT>=33)info.network.toString() else "legacy"
    if(subscriptions.containsKey(key))return@post
    if(Build.VERSION.SDK_INT>=34){
     val callback=object:NsdManager.ServiceInfoCallback{
      override fun onServiceInfoCallbackRegistrationFailed(code:Int){main.post{if(epoch==generation){subscriptions.remove(key);schedule(2000)}}}
      override fun onServiceInfoCallbackUnregistered(){}
      override fun onServiceLost(){main.post{if(epoch==generation){transport.clear();schedule()}}}
      override fun onServiceUpdated(item:NsdServiceInfo){main.post{if(epoch==generation)accept(item)}}
     };subscriptions[key]=callback
     try{manager.registerServiceInfoCallback(info,executor,callback)}catch(_:Exception){subscriptions.remove(key);schedule(2000)}
    }else{
     subscriptions[key]=true
     @Suppress("DEPRECATION")
     manager.resolveService(info,object:NsdManager.ResolveListener{
      override fun onResolveFailed(item:NsdServiceInfo,code:Int){main.post{if(epoch==generation){subscriptions.remove(key);schedule(2000)}}}
      override fun onServiceResolved(item:NsdServiceInfo){main.post{if(epoch==generation)accept(item)}}
     })
    }
   }}
  }
  discovery=listener
  try{manager.discoverServices(DiscoveryIdentity.SERVICE_TYPE,NsdManager.PROTOCOL_DNS_SD,listener)}catch(_:Exception){Log.w("LearnDO discovery","Local discovery unavailable.");schedule(2000)}
 }
 private fun accept(info:NsdServiceInfo){
  if(Build.VERSION.SDK_INT>=33&&info.network!=null&&!wifi.contains(info.network))return
  val txt=info.attributes.mapValues{(_,v)->if(v!=null&&v.size<=80)v.toString(Charsets.UTF_8) else ""}
  if(!DiscoveryPolicy.accepts(info.serviceType,info.serviceName,info.port,txt,SERVER_ID))return
  @Suppress("DEPRECATION")
  val found=if(Build.VERSION.SDK_INT>=34)info.hostAddresses else listOfNotNull(info.host)
  val safe=found.filter{it is Inet4Address&&DiscoveryPolicy.privateIpv4(it.address)}.distinctBy{it.hostAddress}
  if(safe.isNotEmpty())transport.update(safe)
 }
}
