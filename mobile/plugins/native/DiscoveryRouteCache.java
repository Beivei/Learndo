package com.learndo.studentdemo;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.*;
import java.util.concurrent.TimeUnit;

/** A small process-local cache. Discovery hints never replace certificate authentication. */
public final class DiscoveryRouteCache {
 private List<InetAddress> peers=Collections.emptyList();
 private long revision;
 public synchronized long revision(){return revision;}
 public synchronized List<InetAddress> snapshot(){return new ArrayList<>(peers);}
 public synchronized boolean contains(InetAddress ip){return peers.contains(ip);}
 private static boolean same(List<InetAddress> a,List<InetAddress> b){return new HashSet<>(a).equals(new HashSet<>(b));}
 public synchronized long revisionFor(List<InetAddress> addresses){return !peers.isEmpty()&&same(peers,addresses)?revision:-1;}
 public synchronized boolean update(List<InetAddress> next,Runnable evictIdle){
  List<InetAddress> clean=new ArrayList<>(new LinkedHashSet<>(next));
  if(clean.isEmpty())throw new IllegalArgumentException("Empty routes are cleared explicitly.");
  if(same(peers,clean))return false;
  // Evict only idle sockets before waking DNS waiters. Active operations are never cancelled/replayed.
  evictIdle.run();peers=Collections.unmodifiableList(clean);revision++;notifyAll();return true;
 }
 public synchronized void clear(Runnable evictIdle){evictIdle.run();peers=Collections.emptyList();revision++;notifyAll();}
 public synchronized boolean invalidateIfCurrent(long expected,Runnable evictIdle){
  if(expected<0||expected!=revision||peers.isEmpty())return false;
  clear(evictIdle);return true;
 }
 public synchronized List<InetAddress> await(long milliseconds)throws UnknownHostException,InterruptedException{
  long end=System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(milliseconds);
  while(peers.isEmpty()){
   long left=end-System.nanoTime();if(left<=0)throw new UnknownHostException("LearnDO backend unavailable on this Wi-Fi. Retry when the laptop is ready.");
   TimeUnit.NANOSECONDS.timedWait(this,left);
  }return new ArrayList<>(peers);
 }
}
