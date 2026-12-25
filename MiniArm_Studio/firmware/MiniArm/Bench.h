#pragma once
#include <Arduino.h>
#include <Bluepad32.h>
#include <Preferences.h>
#include "Logic.h"
#include "Fence.h"
// Factory profile never sends servo writes. Enable only after the documented bench gates.
#ifndef MA_MOTION
#define MA_MOTION 0
#endif
using namespace ma;
Preferences prefs;
Config cfg={};
Mode owner=IDLE;
ControllerPtr pad=nullptr;
uint8_t trusted[6]={},addr[6]={};
bool bound=false,paired=false,cal=false;
uint32_t lastPc=0,lastPad=0,lastStep=0,lastTx=0,combo=0,rest=0,windowEnd=0,idleSince=0,seq=0;
int ticks[6],volts[6],tempC[6],err[6],torque[6],stype[6],currentRaw[6],q[6],goal[6],stick[6];
float cmd[6]={},padPos[6]={};
bool ok[6]={},lb=false,rb=false,stopKey=false,needRelease=true,edge=false;
const char* faultMsg="NONE";
const char* state[]={"IDLE","PC","PAD","STOP"};
void event(const char* s){Serial.printf("!%s\n",s);}
bool activeRun(){return owner==PC||owner==PAD;}
bool allOk(){for(bool b:ok)if(!b)return false;return true;}
template<typename T> fence::Pose poseOf(const T* a){
 return {a[1]*.1f,a[2]*.1f,a[3]*.1f,a[4]*.1f,a[0]*.1f,a[5]*.1f};
}
const char* fenceError(fence::Hit hit){
 switch(hit){
  case fence::Clear:return nullptr;
  case fence::Floor:return "FENCE_FLOOR";
  case fence::Body:return "FENCE_BODY";
  default:return "FENCE_INVALID";
 }
}
void halt(const char* why){
 // Never disable torque on a gravity-loaded arm. No more trajectory samples.
 if(owner!=STOPPED){owner=STOPPED;faultMsg=why;event(why);}
 combo=rest=0;needRelease=true;edge=false;
}
void standby(){owner=IDLE;faultMsg="NONE";combo=rest=0;needRelease=true;edge=false;event("IDLE");}
void connected(ControllerPtr p){
 if(pad||!p->isGamepad()){p->disconnect();return;}
 auto pr=p->getProperties();
 paired=bound&&!memcmp(pr.btaddr,trusted,6);
 if(!paired&&(!windowEnd||(int32_t)(windowEnd-millis())<=0)){p->disconnect();return;}
 memcpy(addr,pr.btaddr,6);pad=p;combo=rest=0;lastPad=0;needRelease=true;edge=false;event(paired?"BOUND_ONLINE":"VERIFY_PAD");
}
void disconnected(ControllerPtr p){
 if(p==pad){if(owner==PAD)halt("PAD_LOST");pad=nullptr;paired=false;lastPad=combo=rest=0;lb=rb=stopKey=false;memset(stick,0,sizeof(stick));event("PAD_OFFLINE");}
}
// UART2 to the half-duplex adapter. Read contiguous STS registers 33..70.
// Readback mode, torque, position, voltage, temperature and raw current.
bool sample(int j){
 uint8_t a[8]={255,255,(uint8_t)(j+1),4,2,33,38,0};a[7]=check(a+2,5);
 for(int k=0;k<256&&Serial2.available();k++)Serial2.read();
 Serial2.write(a,8);Serial2.flush();uint32_t start=micros();
 uint8_t r[44];int n=0;
 while((uint32_t)(micros()-start)<2700&&n<44){int b=Serial2.read();if(b<0)continue;
 if(n<2&&b!=255){n=0;continue;}r[n++]=b;}
 if(n!=44||!packet(r,j+1))return false;
 uint8_t* d=r+5;
 err[j]=r[4]|d[32];stype[j]=d[0];torque[j]=d[7];ticks[j]=d[23]+256*d[24];
 volts[j]=d[29];tempC[j]=d[30];currentRaw[j]=d[36]+256*d[37];
 if(ticks[j]>4095)return false;
 if(cal)q[j]=decode(cfg,j,ticks[j]);
 return true;
}
const char* feedbackError(){
 if(!allOk())return "BUS_LOST";
 if(!cal)return "CAL_REQUIRED";
 for(int i=0;i<6;i++){
  if(err[i])return "SERVO_ERROR";
  if(stype[i]!=0||torque[i]!=1)return "MODE_TORQUE";
  if(volts[i]<90||volts[i]>126)return "VOLTAGE";
  if(tempC[i]>=60)return "TEMP";
 }
 if(!inside(cfg,q))return "LIMIT";
 return nullptr;
}
const char* problem(){
 if(const char* error=feedbackError())return error;
 return fenceError(fence::path(poseOf(q),poseOf(q),false));
}
// Schedule a single position hold after a fresh, healthy six-axis sample.
// Never synthesize positions from stale or missing encoder feedback.
bool holdPending=false;
void brake(const char* reason){
 if(MA_MOTION&&activeRun())holdPending=true;
 halt(reason);
}
void holdPosition(){
 holdPending=false;
 if(!MA_MOTION||owner!=STOPPED||feedbackError())return;
 for(int i=0;i<N;i++)cmd[i]=padPos[i]=goal[i]=q[i];
 uint8_t packet[56];
 goals(packet,cfg,cmd);
 for(int i=0;i<N;i++){
  packet[9+i*8]=ticks[i]&255;
  packet[10+i*8]=ticks[i]>>8;
 }
 packet[55]=check(packet+2,53);
 Serial2.write(packet,56);
 Serial2.flush();
}
bool armRun(Mode m){
 if(!MA_MOTION){event("READ_ONLY");return false;}
 if(owner!=IDLE||stopKey||windowEnd){event("BUSY");return false;}
 if(const char* e=problem()){event(e);return false;}
 for(int i=0;i<6;i++)cmd[i]=goal[i]=padPos[i]=q[i];
 owner=m;lastPc=idleSince=millis();needRelease=true;edge=false;event(state[owner]);return true;
}
void pollPad(){
 bool upd=BP32.update();uint32_t now=millis();
 if(windowEnd&&(int32_t)(now-windowEnd)>=0){windowEnd=0;BP32.enableNewBluetoothConnections(false);if(pad&&!paired)pad->disconnect();event("PAIR_END");}
 if(!pad||!upd||!pad->hasData())return;
 if(lastPad&&now-lastPad>220){combo=rest=0;if(owner==PAD)halt("PAD_TIMEOUT");}
 lastPad=now;
 stick[0]=pad->axisX();stick[1]=-pad->axisY();stick[2]=-pad->axisRY();stick[3]=pad->axisRX();
 int dp=pad->dpad();stick[4]=(((dp&4)!=0)-((dp&8)!=0))*512;stick[5]=(((dp&1)!=0)-((dp&2)!=0))*512;
 lb=pad->l1();rb=pad->r1();stopKey=pad->b();if(!paired)return;
 if(stopKey){brake("PAD_STOP");return;}
 bool neutral=true;for(int v:stick)if(dz(v)!=0)neutral=false;
 if(owner==STOPPED){
  if(!holdPending&&(strncmp(faultMsg,"FENCE_",6)||!problem())&&neutral&&!lb&&!rb&&pad->miscStart()&&pad->miscSelect()){if(!rest)rest=now;if(now-rest>2000)standby();}else rest=0;
  return;
 }
 if(owner==IDLE&&neutral&&lb&&rb&&!windowEnd){if(!combo)combo=now;if(now-combo>=1500){combo=0;armRun(PAD);}}else combo=0;
 if(owner==PAD){
  if(!lb&&!rb&&neutral){needRelease=false;edge=false;}
  if(!lb||rb){if(edge)needRelease=true;edge=false;for(int j=0;j<6;j++)padPos[j]=goal[j]=lroundf(cmd[j]);}
  else if(!needRelease&&!edge){if(!neutral)needRelease=true;else edge=true;}
 }
}
void serialCmd(char* s){
 if(!strcmp(s,"STOP")){brake("PC_STOP");return;}
 if(!strcmp(s,"RESET")&&owner==STOPPED&&!holdPending&&!stopKey&&!lb&&!rb){
  if(strncmp(faultMsg,"FENCE_",6)||!problem())standby();
  return;
 }
 if(!strcmp(s,"RELEASE")&&owner==PC){standby();return;}
 if(!strcmp(s,"CLAIM")){if(!lb&&!rb&&!combo)armRun(PC);else event("BUSY");return;}
 if(!strcmp(s,"PING")){event("PONG");return;}
 
 if(!strncmp(s,"G ",2)){
  if(owner!=PC){event("NO_OWNER");return;}
  int v[6];char tail;
  if(sscanf(s+2,"%d %d %d %d %d %d %c",v,v+1,v+2,v+3,v+4,v+5,&tail)!=6||!inside(cfg,v)){halt("BAD_GOAL");return;}
  if(const char* e=fenceError(fence::path(poseOf(cmd),poseOf(v),false))){brake(e);return;}
  memcpy(goal,v,sizeof(goal));lastPc=millis();return;
 }
 if(owner!=IDLE){event("BUSY");return;}
 if(!strcmp(s,"PAIR")){windowEnd=millis()+60000;BP32.enableNewBluetoothConnections(true);event("PAIR_OPEN");return;}
 if(!strcmp(s,"BIND")&&windowEnd&&pad&&pad->isConnected()&&lastPad&&millis()-lastPad<220&&!lb&&!rb&&!stopKey){
  if(prefs.putBytes("pad",addr,6)!=6){event("NVS_FAIL");return;}
  memcpy(trusted,addr,6);paired=bound=true;windowEnd=0;BP32.enableNewBluetoothConnections(false);event("BOUND");return;}
 if(!strcmp(s,"UNBIND")){if(bound&&!prefs.remove("pad")){event("NVS_FAIL");return;}bound=paired=false;windowEnd=0;BP32.enableNewBluetoothConnections(false);if(pad)pad->disconnect();BP32.forgetBluetoothKeys();event("UNBOUND");return;}
 if(!strncmp(s,"CAL ",4)&&allOk()){
  Config c={};c.id=0x56335331;char* p=s+4;
  for(int j=0;j<6;j++){
   int16_t* dst[]={&c.zero[j],&c.sign[j],&c.lower[j],&c.upper[j]};
   for(int f=0;f<4;f++){char* n;long x=strtol(p,&n,10);if(n==p||x< -4096||x>4096){event("BAD_CAL");return;}*dst[f]=x;p=n;}
  }
  if(*p||!valid(c)){event("BAD_CAL");return;}
  int mapped[N];
  for(int i=0;i<N;i++)mapped[i]=decode(c,i,ticks[i]);
  if(!inside(c,mapped)||fence::path(poseOf(mapped),poseOf(mapped),false)!=fence::Clear){
   event("BAD_CAL");return;
  }
  if(prefs.putBytes("cfg",&c,sizeof(c))!=sizeof(c)){event("NVS_FAIL");return;}
  memcpy(q,mapped,sizeof(q));cfg=c;cal=true;event("CAL_OK");return;
 }
 event("REJECTED");
}
void getSerial(){
 static char buf[190];static unsigned len;static bool drop;
 for(int i=0;i<220&&Serial.available();i++){int c=Serial.read();if(c=='\r')continue;
 if(c=='\n'){buf[len]=0;if(!drop&&len)serialCmd(buf);drop=false;len=0;}
 else if(c<32||c>126||len>=sizeof(buf)-1)drop=true;else if(!drop)buf[len++]=c;}
}
template<typename T> void pack(const char* k,const T* a){Serial.printf(",\"%s\":[",k);for(int i=0;i<6;i++)Serial.printf("%s%d",i?",":"",(int)a[i]);Serial.print(']');}
void report(){
 const char* why=problem();auto now=millis();
 Serial.printf("{\"v\":1,\"seq\":%lu,\"ms\":%lu,\"mode\":\"%s\",\"alarm\":\"%s\",\"block\":\"%s\",\"motion\":%d,\"cal\":%d,\"pad\":%d,\"pair\":%d,\"lb\":%d,\"rb\":%d,\"b\":%d,\"live\":%d,\"addr\":\"%02X:%02X:%02X:%02X:%02X:%02X\"",++seq,now,state[owner],faultMsg,why?why:"NONE",MA_MOTION,cal,!pad?0:paired?2:1,windowEnd?1:0,lb,rb,edge,addr[0],addr[1],addr[2],addr[3],addr[4],addr[5]);
 Serial.printf(",\"fence\":1");
 pack("ok",ok);pack("raw",ticks);pack("q",q);pack("target",goal);pack("t",tempC);pack("u",volts);pack("i",currentRaw);pack("err",err);pack("torque",torque);pack("sm",stype);pack("axis",stick);
 if(cal){pack("z",cfg.zero);pack("dir",cfg.sign);pack("lo",cfg.lower);pack("hi",cfg.upper);}
 Serial.println("}");
}
void benchSetup(){
 Serial.setTxBufferSize(1536);Serial.begin(115200);Serial2.begin(1000000,SERIAL_8N1,16,17);
 prefs.begin("miniarm1",false);
 cal=prefs.getBytesLength("cfg")==sizeof(cfg)&&prefs.getBytes("cfg",&cfg,sizeof(cfg))==sizeof(cfg)&&valid(cfg);
 bound=prefs.getBytesLength("pad")==6&&prefs.getBytes("pad",trusted,6)==6;
 BP32.setup(&connected,&disconnected);BP32.enableVirtualDevice(false);BP32.enableNewBluetoothConnections(false);
 event("BOOT");
}
void benchLoop(){
 pollPad();uint32_t now=millis();
 if(timeout(owner,now,lastPc,lastPad))halt("TIMEOUT");
 getSerial();now=millis();
 if(now-lastStep>=25){
  float dt=fminf(.04f,(now-lastStep)*.001f);lastStep=now;
  for(int i=0;i<6;i++)ok[i]=sample(i);
  if(activeRun()){
   if(const char* e=problem())brake(e);
   if(timeout(owner,millis(),lastPc,lastPad))halt("TIMEOUT");
  }
  if(owner==PAD){
   if(lb&&!rb&&edge&&!needRelease){
    idleSince=now;
    for(int i=0;i<6;i++){padPos[i]=fminf(cfg.upper[i],fmaxf(cfg.lower[i],padPos[i]+dz(stick[i])*vMax[i]*dt*.5f));goal[i]=lroundf(padPos[i]);}
   }else if(now-idleSince>15000)standby();
  }
  if(activeRun()){
   for(int j=0;j<6;j++)if(fabsf(cmd[j]-q[j])>(j==5?26:55))halt("FOLLOW");
   if(MA_MOTION&&activeRun()){
    float next[N];
    memcpy(next,cmd,sizeof(next));
    slew(cfg,next,goal,dt);
    int actual[N];
    for(int i=0;i<N;i++)actual[i]=decode(cfg,i,encode(cfg,i,lroundf(next[i])));
    const char* risk=fenceError(fence::path(poseOf(q),poseOf(actual),false,true));
    if(!risk){
     // Reserve 150 ms of continued travel, including direct Bluetooth jogs.
     float ahead[N];
     for(int i=0;i<N;i++){
      const float speed=(next[i]-cmd[i])/dt;
      const float projected=next[i]+speed*.15f;
      ahead[i]=fminf(cfg.upper[i],fmaxf(cfg.lower[i],projected));
     }
     risk=fenceError(fence::path(poseOf(next),poseOf(ahead),false));
    }
    if(risk)brake(risk);
    else{
     memcpy(cmd,next,sizeof(cmd));
     uint8_t p[56];goals(p,cfg,cmd);Serial2.write(p,56);Serial2.flush();
    }
   }
  }
  if(holdPending)holdPosition();
 }
 if(now-lastTx>=100){lastTx=now;report();}
 delay(1);
}
