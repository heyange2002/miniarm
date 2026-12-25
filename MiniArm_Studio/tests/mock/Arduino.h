#pragma once
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <cassert>
#include <deque>
#include <string>
uint32_t clockms=100,subticks=0;
uint32_t millis(){return clockms;}
uint32_t micros(){return ++subticks;}
void delay(int d){clockms+=d;}
#define SERIAL_8N1 0
struct UART {
 int encoders[6]={2048,2048,2048,2048,2048,2048},sent[6]={};
 std::deque<unsigned char> r;int writes=0;bool bad=false,hot=false;
 void begin(int,int=0,int=0,int=0){}
 void setTxBufferSize(int){}
 int available(){return r.size();}
 int read(){if(r.empty())return -1;int c=r.front();r.pop_front();return c;}
 void flush(){}
 void printf(const char*,...){}
 void print(char){}
 void println(const char*){}
 void write(uint8_t* a,int n){
  int sum=0;for(int i=2;i<n;i++)sum+=a[i];assert((sum&255)==255);
  if(n==56){writes++;assert(a[4]==131&&a[5]==41&&a[6]==7);
   for(int i=0;i<6;i++){int k=7+8*i;assert(a[k]==i+1&&a[k+3]<16&&a[k+6]+256*a[k+7]>0);sent[i]=a[k+2]+256*a[k+3];}
   return;}
  assert(n==8&&a[4]==2&&a[5]==33&&a[6]==38);
  int position=encoders[a[2]-1];
  uint8_t data[44]={255,255,a[2],40};data[5+7]=1;data[5+23]=position&255;data[5+24]=position>>8;data[5+29]=120;data[5+30]=hot?65:30;int check=0;
  for(int i=2;i<43;i++)check+=data[i];data[43]=~check;if(bad)data[43]^=2;
  for(auto v:data)r.push_back(v);
 }
}Serial,Serial2;
