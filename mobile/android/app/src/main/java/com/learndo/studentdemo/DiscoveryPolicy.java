package com.learndo.studentdemo;
import java.util.Map;

/** Only selects routing hints. TLS must still authenticate the production server. */
public final class DiscoveryPolicy {
 private DiscoveryPolicy(){}
 public static boolean accepts(String type,String name,int port,Map<String,String> txt,String expectedId){
  return type!=null&&type.replaceAll("\\.$","").equals("_learndo._tcp")
   &&expectedId!=null&&expectedId.matches("[a-f0-9]{32}")&&txt!=null
   &&("LearnDO-"+expectedId.substring(0,8)).equals(name)&&port==DiscoveryIdentity.PORT
   &&"learndo".equals(txt.get("app"))&&"1".equals(txt.get("v"))&&expectedId.equals(txt.get("id"));
 }
 public static boolean privateIpv4(byte[] address){
  if(address==null||address.length!=4)return false;
  int a=address[0]&255,b=address[1]&255;
  return a==10||(a==172&&b>=16&&b<=31)||(a==192&&b==168);
 }
}
