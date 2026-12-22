#pragma once
#include <stdint.h>
#include <math.h>
#include <string.h>
// All angles use 0.1 degree at the external joint, except motor ticks.
namespace ma {
constexpr int N=6;
constexpr int lo[N]={-1250,-450,-350,-600,-900,-130},hi[N]={1250,450,150,200,900,120};
constexpr int factor[N]={1,3,2,1,1,1};
constexpr int vMax[N]={150,80,100,120,180,60};
struct Config {uint32_t id;int16_t zero[N],sign[N],lower[N],upper[N];};
inline int encode(const Config &c,int j,int q){return c.zero[j]+c.sign[j]*lroundf(q*factor[j]*4096.f/3600);}
inline int decode(const Config &c,int j,int ticks){return lroundf((ticks-c.zero[j])*c.sign[j]*3600.f/(4096*factor[j]));}
inline bool valid(const Config &c){
 if(c.id!=0x56335331)return false;
 for(int j=0;j<N;j++){
 if(c.zero[j]<40||c.zero[j]>4055||abs(c.sign[j])!=1||c.lower[j]>=0||c.upper[j]<=0||c.lower[j]<lo[j]||c.upper[j]>hi[j])return false;
 for(int a=0;a<2;a++){int t=encode(c,j,a?c.upper[j]:c.lower[j]);if(t<32||t>4063)return false;}}
 return true;
}
inline float dz(int n){int x=abs(n);if(x<=88)return 0;float a=fminf(1,(x-88)/424.f);return n<0?-a*a:a*a;}
inline int clip(int x,int l,int u){return x<l?l:x>u?u:x;}
enum Mode{IDLE,PC,PAD,STOPPED};
inline bool timeout(Mode mode,uint32_t now,uint32_t pc,uint32_t btn){
 return (mode==PC&&now-pc>320)||(mode==PAD&&now-btn>220);
}
inline bool inside(const Config& c,const int* a){for(int i=0;i<N;i++)if(a[i]<c.lower[i]||a[i]>c.upper[i])return false;return true;}
inline void slew(const Config& c,float* cmd,const int* goal,float dt){
 for(int i=0;i<N;i++){float step=vMax[i]*fminf(.04f,dt);cmd[i]=fmaxf(c.lower[i],fminf(c.upper[i],cmd[i]+fmaxf(-step,fminf(step,goal[i]-cmd[i]))));}}
inline uint8_t check(const uint8_t* p,int n){uint8_t s=0;while(n--)s+=*p++;return ~s;}
inline bool packet(const uint8_t* r,int id){return r[0]==255&&r[1]==255&&r[2]==id&&r[3]==40&&check(r+2,41)==r[43];}
inline void goals(uint8_t* p,const Config& cfg,float* cmd){
 p[0]=p[1]=255;p[2]=254;p[3]=52;p[4]=131;p[5]=41;p[6]=7;
 for(int j=0;j<N;j++){int k=7+j*8,t=encode(cfg,j,lroundf(cmd[j]));int v=vMax[j]*factor[j]*4096/3600;
 p[k]=j+1;p[k+1]=8;p[k+2]=t;p[k+3]=t>>8;p[k+4]=p[k+5]=0;p[k+6]=v;p[k+7]=v>>8;}
 p[55]=check(p+2,53);
}
}
